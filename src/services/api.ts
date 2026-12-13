import type {
  ApiResponse,
  AuditLogEntry,
  AuthSession,
  CustomerSuggestion,
  DashboardSummary,
  DatabaseConnectionStatus,
  DriverLocation,
  OrderRecord,
  OrderStatus,
  PublicTrackedOrder,
  ResetAllDataResult,
  SetupStatusResponse,
  UserAccount,
  UserRole,
} from '../types/sikurir';

export const SESSION_STORAGE_KEY = 'sikurir_session_v2';

export function getSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    const expMs = parsed.expiresAt ? new Date(parsed.expiresAt).getTime() : NaN;
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession | null): void {
  try {
    if (session) {
      const normalized: AuthSession = {
        ...session,
        expiresAt:
          session.expiresAt || new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika penyimpanan browser dibatasi
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Kata sandi harus mengandung kombinasi huruf dan angka.';
  }
  return null;
}

export function generateTempPassword(length = 10): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += all[arr[i] % all.length];
  }
  return `${out.slice(0, length - 2)}A9`;
}

export function getBasePath(): string {
  const raw = (import.meta.env?.BASE_URL || '/').trim();
  if (!raw || raw === '/') return '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function withBasePath(relativePath = ''): string {
  const base = getBasePath();
  const clean = relativePath.replace(/^\/+/, '');
  return `${base}${clean}`;
}

export function getApiUrl(): string {
  return String(import.meta.env?.VITE_API_URL || '').trim();
}

export function buildTrackingLink(tokenLacak: string): string {
  const base = getBasePath();
  if (typeof window === 'undefined') return `${base}?lacak=${encodeURIComponent(tokenLacak)}`;
  return `${window.location.origin}${base}?lacak=${encodeURIComponent(tokenLacak)}`;
}

async function parseJsonResponse<T>(
  response: Response,
  targetLabel: string
): Promise<ApiResponse<T>> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJson =
    contentType.includes('application/json') ||
    contentType.includes('text/json') ||
    contentType.includes('+json');

  if (!isJson) {
    const preview = (await response.text()).slice(0, 180).trim();
    const looksHtml =
      contentType.includes('text/html') ||
      preview.toLowerCase().startsWith('<!doctype') ||
      preview.toLowerCase().startsWith('<html') ||
      preview.startsWith('<');
    if (looksHtml) {
      throw new Error(
        `Server ${targetLabel} mengembalikan halaman HTML, bukan data JSON (HTTP ${response.status}). Pastikan VITE_API_URL berakhiran /exec dan akses Web App disetel ke "Anyone".`
      );
    }
    if (!response.ok) {
      throw new Error(
        `Permintaan ke ${targetLabel} gagal dengan status HTTP ${response.status} (${preview || 'respons kosong'}).`
      );
    }
    throw new Error(
      `Respons ${targetLabel} bukan format JSON (HTTP ${response.status}, tipe: ${contentType || 'tidak diketahui'}).`
    );
  }

  if (!response.ok) {
    let errMessage = `Permintaan ke ${targetLabel} gagal dengan status HTTP ${response.status}.`;
    try {
      const errBody = (await response.json()) as Partial<ApiResponse<T>>;
      if (errBody?.message) {
        errMessage = errBody.message;
      }
    } catch {
      // Abaikan jika JSON error gagal diurai
    }
    return {
      success: false,
      message: errMessage,
      data: undefined,
    };
  }

  try {
    return (await response.json()) as ApiResponse<T>;
  } catch {
    throw new Error(
      `Gagal mengurai JSON dari ${targetLabel} (HTTP ${response.status}).`
    );
  }
}

async function callApi<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
  token?: string
): Promise<ApiResponse<T>> {
  const apiUrl = getApiUrl();
  if (!apiUrl) {
    throw new Error(
      'URL Google Apps Script (VITE_API_URL) belum diatur. Atur VITE_API_URL pada file .env lokal atau GitHub Secrets/Variables.'
    );
  }

  const bodyObj: Record<string, unknown> = {
    action,
    ...payload,
  };
  if (token) {
    bodyObj.token = token;
  }

  let response: Response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(bodyObj),
    });
  } catch {
    throw new Error(
      'Tidak dapat menghubungi URL Google Apps Script (VITE_API_URL). Periksa koneksi internet, pastikan URL berakhiran /exec, dan akses Web App disetel ke "Anyone".'
    );
  }

  return parseJsonResponse<T>(response, 'Google Apps Script');
}

export const siKurirApi = {
  async getDbStatus(): Promise<ApiResponse<DatabaseConnectionStatus>> {
    const checkedAt = new Date().toISOString();
    const apiUrl = getApiUrl();

    if (!apiUrl) {
      const msg =
        'Tidak terhubung ke Google Sheets. Environment variable VITE_API_URL belum diatur.';
      return {
        success: true,
        message: msg,
        data: {
          connected: false,
          configured: false,
          message: msg,
          checkedAt,
        },
      };
    }

    try {
      const separator = apiUrl.includes('?') ? '&' : '?';
      const response = await fetch(`${apiUrl}${separator}action=health`, {
        method: 'GET',
        redirect: 'follow',
      });
      const parsed = await parseJsonResponse<Record<string, unknown>>(
        response,
        'Google Apps Script'
      );
      const data =
        typeof parsed.data === 'object' && parsed.data !== null ? parsed.data : {};

      if (!parsed.success || data.spreadsheetConnected === false) {
        const errMsg =
          parsed.message || 'Gagal terhubung ke Google Sheets melalui Apps Script.';
        return {
          success: true,
          message: errMsg,
          data: {
            connected: false,
            configured: true,
            spreadsheetName:
              typeof data.spreadsheetName === 'string' ? data.spreadsheetName : undefined,
            spreadsheetId:
              typeof data.spreadsheetId === 'string' ? data.spreadsheetId : undefined,
            missingSheets: Array.isArray(data.missingSheets)
              ? (data.missingSheets as string[])
              : undefined,
            message: errMsg,
            checkedAt,
          },
        };
      }

      const missingSheets = Array.isArray(data.missingSheets)
        ? (data.missingSheets as string[])
        : [];
      const spreadsheetName =
        typeof data.spreadsheetName === 'string' ? data.spreadsheetName : 'Google Sheets';
      const okMsg =
        missingSheets.length > 0
          ? `Terhubung ke Google Sheets (${spreadsheetName}), tetapi sheet belum lengkap: ${missingSheets.join(', ')}. Jalankan setupSheets() di Apps Script.`
          : `Terhubung ke Google Sheets (${spreadsheetName}).`;

      return {
        success: true,
        message: okMsg,
        data: {
          connected: true,
          configured: true,
          spreadsheetName,
          spreadsheetId:
            typeof data.spreadsheetId === 'string' ? data.spreadsheetId : undefined,
          missingSheets,
          message: okMsg,
          checkedAt,
        },
      };
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Gagal menghubungi URL Google Apps Script (VITE_API_URL).';
      return {
        success: true,
        message: errMsg,
        data: {
          connected: false,
          configured: true,
          message: errMsg,
          checkedAt,
        },
      };
    }
  },
  getSetupStatus() {
    return callApi<SetupStatusResponse>('getSetupStatus');
  },
  setupInitialAdmin(data: {
    nama_perusahaan: string;
    no_hp_perusahaan?: string;
    nama: string;
    username: string;
    password: string;
    konfirmasi_password: string;
  }) {
    return callApi<AuthSession>('setupInitialAdmin', data);
  },
  login(username: string, password: string) {
    return callApi<AuthSession>('login', {username, password});
  },
  changePassword(token: string, password_lama: string, password_baru: string) {
    return callApi<{user: UserAccount}>(
      'changePassword',
      {password_lama, password_baru},
      token
    );
  },
  logout(token: string) {
    return callApi('logout', {}, token);
  },
  getDashboard(token: string) {
    return callApi<DashboardSummary>('getDashboard', {}, token);
  },
  getOrders(token: string) {
    return callApi<OrderRecord[]>('getOrders', {}, token);
  },
  getCustomerSuggestions(token: string, queryPhone: string) {
    return callApi<CustomerSuggestion[]>(
      'getCustomerSuggestions',
      {q: queryPhone},
      token
    );
  },
  createOrder(
    token: string,
    data: {
      nama_customer: string;
      no_hp_customer: string;
      alamat_tujuan: string;
      lat: number;
      lng: number;
      catatan: string;
      id_driver: string;
      items: Array<{nama_barang: string; qty: number; satuan: string}>;
    }
  ) {
    return callApi<OrderRecord>('createOrder', data, token);
  },
  updateOrder(
    token: string,
    data: {
      id_order: string;
      nama_customer?: string;
      no_hp_customer?: string;
      alamat_tujuan?: string;
      lat?: number;
      lng?: number;
      catatan?: string;
      items?: Array<{nama_barang: string; qty: number; satuan: string}>;
    }
  ) {
    return callApi<OrderRecord>('updateOrder', data, token);
  },
  assignDriver(token: string, id_order: string, id_driver: string) {
    return callApi<OrderRecord>('assignDriver', {id_order, id_driver}, token);
  },
  updateStatus(token: string, id_order: string, status: OrderStatus, catatan = '') {
    return callApi<OrderRecord>('updateStatus', {id_order, status, catatan}, token);
  },
  updateLocation(token: string, lat: number, lng: number, status_online = true) {
    return callApi<DriverLocation>('updateLocation', {lat, lng, status_online}, token);
  },
  toggleDriverOnline(token: string, status_online: boolean) {
    return callApi<DriverLocation>('toggleDriverOnline', {status_online}, token);
  },
  getDriverLocations(token: string) {
    return callApi<DriverLocation[]>('getDriverLocations', {}, token);
  },
  trackOrder(params: {token_lacak?: string; id_order?: string; last4_hp?: string}) {
    return callApi<{
      order: PublicTrackedOrder;
      nama_perusahaan: string;
      perusahaan_hp: string;
    }>('trackOrder', params);
  },
  uploadProof(
    token: string,
    id_order: string,
    nama_penerima: string,
    foto_base64: string,
    catatan_driver = ''
  ) {
    return callApi<OrderRecord>(
      'uploadProof',
      {id_order, nama_penerima, foto_base64, catatan_driver},
      token
    );
  },
  getReport(
    token: string,
    filters: {start_date?: string; end_date?: string; id_driver?: string; status?: string}
  ) {
    return callApi<OrderRecord[]>('getReport', filters, token);
  },
  getUsers(token: string, role?: UserRole) {
    return callApi<UserAccount[]>('getUsers', role ? {role} : {}, token);
  },
  createUser(
    token: string,
    data: {nama: string; username: string; password: string; role: UserRole; no_hp: string; alamat?: string}
  ) {
    return callApi<UserAccount>('createUser', data, token);
  },
  updateUser(
    token: string,
    data: {
      id: string;
      nama?: string;
      no_hp?: string;
      alamat?: string;
      role?: UserRole;
      status_aktif?: boolean;
      reset_password?: string;
    }
  ) {
    return callApi<UserAccount>('updateUser', data, token);
  },
  deleteUser(token: string, id: string) {
    return callApi('deleteUser', {id}, token);
  },
  updateCompanySettings(
    token: string,
    data: {nama_perusahaan: string; no_hp_perusahaan: string}
  ) {
    return callApi('updateCompanySettings', data, token);
  },
  resetAllData(token: string, konfirmasi: string, password: string) {
    return callApi<ResetAllDataResult>('resetAllData', {konfirmasi, password}, token);
  },
  getAuditLogs(token: string) {
    return callApi<AuditLogEntry[]>('getAuditLogs', {}, token);
  },
};

export function formatWaktu(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'});
}

export function formatTanggalWaktu(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function normalizePhoneID(input: string): string {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) {
    return digits;
  }
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export interface WhatsAppLinkResult {
  valid: boolean;
  normalizedPhone: string;
  url: string;
  warning?: string;
}

export function validateAndBuildWhatsAppUrl(phone: string, text = ''): WhatsAppLinkResult {
  const normalizedPhone = normalizePhoneID(phone);
  if (!normalizedPhone) {
    return {
      valid: false,
      normalizedPhone: '',
      url: '',
      warning: 'Nomor WhatsApp belum diisi atau tidak mengandung angka yang valid.',
    };
  }
  if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
    return {
      valid: false,
      normalizedPhone,
      url: '',
      warning: `Nomor WhatsApp tidak valid (${normalizedPhone.length} digit setelah normalisasi). Nomor harus terdiri dari 10 hingga 15 digit.`,
    };
  }
  const encoded = text ? `?text=${encodeURIComponent(text)}` : '';
  return {
    valid: true,
    normalizedPhone,
    url: `https://wa.me/${normalizedPhone}${encoded}`,
  };
}

export function buildWhatsAppUrl(phone: string, text = ''): string {
  const normalized = normalizePhoneID(phone);
  const encoded = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${normalized}${encoded}`;
}

export function toSafeNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return typeof num === 'number' && Number.isFinite(num) ? num : null;
}

export function fmt(n: unknown, d = 5): string {
  const num = toSafeNumber(n);
  return num !== null ? num.toFixed(d) : '-';
}

export function buildGoogleMapsUrl(lat: unknown, lng: unknown, address?: string): string {
  const safeLat = toSafeNumber(lat);
  const safeLng = toSafeNumber(lng);
  if (safeLat !== null && safeLng !== null && (safeLat !== 0 || safeLng !== 0)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${safeLat},${safeLng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || 'Indonesia')}`;
}

export function exportOrdersToCsv(orders: OrderRecord[], filename = 'laporan-sikurir.csv'): void {
  const headers = [
    'No. Pesanan',
    'Tanggal',
    'Nama Customer',
    'No. HP Customer',
    'Alamat Tujuan',
    'Daftar Barang',
    'Driver',
    'Status',
    'Catatan',
    'Penerima',
    'Token Lacak',
    'Diperbarui Pada',
  ];

  const escapeCell = (val: unknown) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = orders.map((o) => [
    o.id_order,
    o.tanggal,
    o.nama_customer,
    o.no_hp_customer,
    o.alamat_tujuan,
    o.daftar_barang,
    o.nama_driver || 'Belum ditugaskan',
    o.status,
    o.catatan,
    o.proof?.nama_penerima || '-',
    o.token_lacak,
    formatTanggalWaktu(o.diperbarui_pada),
  ]);

  const csvContent =
    '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function extractGoogleDriveFileId(input: unknown): string {
  const str = String(input ?? '').trim();
  if (!str || str.startsWith('data:image/')) return '';
  const m1 = str.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1) return m1[1];
  const m2 = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m2) return m2[1];
  const m3 = str.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m3) return m3[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(str)) return str;
  return '';
}

export function resolveProofImageUrl(rawValue: unknown, fileId?: unknown): string {
  const explicitId = extractGoogleDriveFileId(fileId);
  if (explicitId) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(explicitId)}&sz=w1000`;
  }

  const str = String(rawValue ?? '').trim();
  if (!str) return '';

  if (str.startsWith('data:image/')) {
    const commaIdx = str.indexOf(',');
    if (commaIdx === -1) return '';
    const payload = str.slice(commaIdx + 1).trim();
    if (payload.length < 32) return '';
    return str;
  }

  const parsedId = extractGoogleDriveFileId(str);
  if (parsedId) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(parsedId)}&sz=w1000`;
  }

  if (str.startsWith('https://') || str.startsWith('http://')) {
    return str;
  }

  return '';
}

export function getProofDownloadUrl(rawValue: unknown, fileId?: unknown): string {
  const explicitId = extractGoogleDriveFileId(fileId) || extractGoogleDriveFileId(rawValue);
  if (explicitId) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(explicitId)}`;
  }
  return resolveProofImageUrl(rawValue, fileId);
}

export function compressImageToDataUrl(
  file: File,
  maxSide = 1024,
  quality = 0.7
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const longestSide = Math.max(img.width || 1, img.height || 1);
        const ratio = Math.min(1, maxSide / longestSide);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
