export type UserRole = 'admin' | 'driver';

export type OrderStatus =
  | 'Menunggu'
  | 'Diambil'
  | 'Dalam Perjalanan'
  | 'Terkirim'
  | 'Gagal';

export interface UserAccount {
  id: string;
  nama: string;
  username: string;
  role: UserRole;
  no_hp: string;
  alamat?: string;
  status_aktif: boolean;
  wajib_ganti_password: boolean;
  is_primary_admin?: boolean;
  dibuat_pada: string;
}

export interface OrderItem {
  id_item: string;
  id_order: string;
  nama_barang: string;
  qty: number;
  satuan: string;
}

export interface StatusLogEntry {
  id_log: string;
  id_order: string;
  status: OrderStatus | string;
  waktu: string;
  oleh_user: string;
  catatan: string;
}

export interface DriverLocation {
  id_driver: string;
  nama_driver?: string;
  no_hp?: string;
  lat: number;
  lng: number;
  waktu_update: string;
  status_online: boolean;
}

export interface DeliveryProof {
  id_bukti: string;
  id_order: string;
  file_id?: string;
  link_foto_drive: string;
  nama_penerima: string;
  waktu: string;
  catatan_driver?: string;
}

export interface OrderRecord {
  id_order: string;
  tanggal: string;
  nama_customer: string;
  no_hp_customer: string;
  token_lacak: string;
  alamat_tujuan: string;
  lat: number;
  lng: number;
  daftar_barang: string;
  catatan: string;
  id_driver: string;
  nama_driver?: string;
  hp_driver?: string;
  status: OrderStatus;
  dibuat_oleh: string;
  diperbarui_pada: string;
  items: OrderItem[];
  logs: StatusLogEntry[];
  proof?: DeliveryProof | null;
  driver_location?: DriverLocation | null;
}

export interface PublicTrackedOrder {
  id_order: string;
  tanggal: string;
  nama_customer: string;
  no_hp_tersamar: string;
  alamat_tujuan: string;
  lat: number;
  lng: number;
  daftar_barang: string;
  catatan: string;
  nama_driver: string;
  hp_driver: string;
  status: OrderStatus;
  diperbarui_pada: string;
  items: OrderItem[];
  logs: StatusLogEntry[];
  proof?: DeliveryProof | null;
  driver_location?: DriverLocation | null;
}

export interface CustomerSuggestion {
  nama_customer: string;
  no_hp_customer: string;
  alamat_tujuan: string;
  lat: number;
  lng: number;
}

export interface DashboardSummary {
  totalHariIni: number;
  totalSemua: number;
  perStatus: Record<OrderStatus, number>;
  driverAktif: number;
  totalDriver: number;
  grafikHarian: Array<{tanggal: string; label: string; total: number; terkirim: number}>;
  namaPerusahaan: string;
  perusahaanHp: string;
}

export interface SetupStatusResponse {
  needsSetup: boolean;
  namaPerusahaan: string;
  noHpPerusahaan: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
}

export interface AuthSession {
  token: string;
  expiresAt: string;
  user: UserAccount;
  namaPerusahaan?: string;
}

export interface AuditLogEntry {
  id_audit: string;
  waktu: string;
  aksi: string;
  oleh_admin: string;
  detail: string;
  link_backup: string;
}

export interface ResetAllDataResult {
  linkBackup: string;
  jumlahBarisDihapus: number;
  fileDriveDihapus?: number;
}

export interface DatabaseConnectionStatus {
  connected: boolean;
  configured: boolean;
  spreadsheetName?: string;
  spreadsheetId?: string;
  missingSheets?: string[];
  message: string;
  checkedAt: string;
}

