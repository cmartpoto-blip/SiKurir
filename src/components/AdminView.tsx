import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  FileDown,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Map as MapIcon,
  MessageCircle,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {
  buildTrackingLink,
  exportOrdersToCsv,
  fmt,
  formatTanggalWaktu,
  formatWaktu,
  generateTempPassword,
  siKurirApi,
  toSafeNumber,
  validatePasswordStrength,
} from '../services/api';
import {downloadWaybillPdf} from '../utils/waybillPdf';
import type {
  AuthSession,
  CustomerSuggestion,
  DashboardSummary,
  DatabaseConnectionStatus,
  DriverLocation,
  OrderRecord,
  OrderStatus,
  UserAccount,
  UserRole,
} from '../types/sikurir';
import {AppsScriptGuideTab} from './AppsScriptGuideTab';
import {LiveMap} from './LiveMap';
import {OrderDetailModal} from './OrderDetailModal';
import {QrOrderModal} from './QrOrderModal';
import {SettingsDangerTab} from './SettingsDangerTab';
import {StatusLabel} from './StatusLabel';
import {WhatsAppLink} from './WhatsAppLink';

type AdminTab = 'dashboard' | 'orders' | 'map' | 'users' | 'reports' | 'guide' | 'settings';

interface AdminViewProps {
  session: AuthSession;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onForceLogout: () => void;
}

const ALL_STATUSES: Array<OrderStatus | 'Semua'> = [
  'Semua',
  'Menunggu',
  'Diambil',
  'Dalam Perjalanan',
  'Terkirim',
  'Gagal',
];

const JAKARTA_PRESETS = [
  {label: 'Sudirman / SCBD', lat: -6.2241, lng: 106.8095},
  {label: 'MH Thamrin / Menteng', lat: -6.1912, lng: 106.8235},
  {label: 'Kuningan / Rasuna Said', lat: -6.2268, lng: 106.8327},
  {label: 'Gatot Subroto', lat: -6.2352, lng: 106.8211},
  {label: 'Cempaka Putih', lat: -6.1782, lng: 106.8732},
  {label: 'Kelapa Gading', lat: -6.1574, lng: 106.9085},
];

export function AdminView({session, onNotify, onForceLogout}: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [dbStatus, setDbStatus] = useState<DatabaseConnectionStatus | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [driverLocations, setDriverLocations] = useState<DriverLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('-');

  // Filter pesanan & modal QR/Detail
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'Semua'>('Semua');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [qrOrder, setQrOrder] = useState<OrderRecord | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState('');
  const [pdfBusyOrderId, setPdfBusyOrderId] = useState('');
  const [pdfError, setPdfError] = useState('');

  // Modal Buat / Edit Pesanan (Customer tanpa akun)
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [formCustomerName, setFormCustomerName] = useState('');
  const [formCustomerPhone, setFormCustomerPhone] = useState('');
  const [customerSuggestions, setCustomerSuggestions] = useState<CustomerSuggestion[]>([]);
  const [formAlamat, setFormAlamat] = useState('');
  const [formLat, setFormLat] = useState(-6.2088);
  const [formLng, setFormLng] = useState(106.8456);
  const [formDriverId, setFormDriverId] = useState('');
  const [formCatatan, setFormCatatan] = useState('');
  const [formItems, setFormItems] = useState<Array<{nama_barang: string; qty: number; satuan: string}>>([
    {nama_barang: '', qty: 1, satuan: 'unit'},
  ]);
  const [savingOrder, setSavingOrder] = useState(false);

  // Modal Tugaskan Driver
  const [assignModalOrder, setAssignModalOrder] = useState<OrderRecord | null>(null);
  const [assignDriverId, setAssignDriverId] = useState('');

  // Tab Pengguna (Admin & Driver)
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [uRole, setURole] = useState<UserRole>('driver');
  const [uNama, setUNama] = useState('');
  const [uUsername, setUUsername] = useState('');
  const [uHp, setUHp] = useState('');
  const [uAlamat, setUAlamat] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uAktif, setUAktif] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // Modal Reset Password Pengguna & Konfirmasi Hapus Pengguna
  const [resetPassUser, setResetPassUser] = useState<UserAccount | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');
  const [resetPassSaving, setResetPassSaving] = useState(false);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<UserAccount | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  // Filter Laporan
  const [repStart, setRepStart] = useState('');
  const [repEnd, setRepEnd] = useState('');
  const [repDriver, setRepDriver] = useState('');
  const [repStatus, setRepStatus] = useState('');
  const [reportRows, setReportRows] = useState<OrderRecord[]>([]);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');

  const checkDbStatus = useCallback(async (): Promise<DatabaseConnectionStatus | null> => {
    try {
      const res = await siKurirApi.getDbStatus();
      if (res.success && res.data) {
        setDbStatus(res.data);
        return res.data;
      }
    } catch {
      const fallbackStatus: DatabaseConnectionStatus = {
        connected: false,
        configured: false,
        message: 'Tidak dapat memeriksa status koneksi Google Sheets.',
        checkedAt: new Date().toISOString(),
      };
      setDbStatus(fallbackStatus);
      return fallbackStatus;
    }
    return null;
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [statusRes, dashRes, ordRes, usrRes, locRes] = await Promise.all([
        siKurirApi.getDbStatus(),
        siKurirApi.getDashboard(session.token),
        siKurirApi.getOrders(session.token),
        siKurirApi.getUsers(session.token),
        siKurirApi.getDriverLocations(session.token),
      ]);
      if (statusRes.success && statusRes.data) {
        setDbStatus(statusRes.data);
      }
      const firstErr = [dashRes, ordRes, usrRes, locRes].find((r) => !r.success);
      if (firstErr) {
        setLoadError(firstErr.message || 'Gagal memuat sebagian data dari server.');
      } else {
        setLoadError('');
      }
      if (dashRes.success && dashRes.data) setDashboard(dashRes.data);
      if (ordRes.success && Array.isArray(ordRes.data)) setOrders(ordRes.data);
      if (usrRes.success && Array.isArray(usrRes.data)) setUsers(usrRes.data);
      if (locRes.success && Array.isArray(locRes.data)) setDriverLocations(locRes.data);
      setLastUpdated(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    void loadAll();
    const timer = window.setInterval(() => {
      void loadAll();
    }, 7000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const drivers = useMemo(() => users.filter((u) => u.role === 'driver'), [users]);
  const admins = useMemo(() => users.filter((u) => u.role === 'admin'), [users]);
  const filteredUsers = useMemo(
    () => (userRoleFilter === 'all' ? users : users.filter((u) => u.role === userRoleFilter)),
    [userRoleFilter, users]
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'Semua' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.id_order.toLowerCase().includes(q) ||
        (o.nama_customer || '').toLowerCase().includes(q) ||
        (o.no_hp_customer || '').toLowerCase().includes(q) ||
        o.alamat_tujuan.toLowerCase().includes(q) ||
        o.daftar_barang.toLowerCase().includes(q) ||
        (o.nama_driver || '').toLowerCase().includes(q)
      );
    });
  }, [orders, searchQuery, statusFilter]);

  const loadReport = useCallback(async () => {
    setReportLoading(true);
    setReportError('');
    try {
      const res = await siKurirApi.getReport(session.token, {
        start_date: repStart,
        end_date: repEnd,
        id_driver: repDriver,
        status: repStatus,
      });
      if (!res.success) {
        setReportError(res.message || 'Gagal memuat laporan.');
      } else if (Array.isArray(res.data)) {
        setReportRows(res.data);
      }
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setReportLoading(false);
    }
  }, [repDriver, repEnd, repStart, repStatus, session.token]);

  useEffect(() => {
    if (tab === 'reports') {
      void loadReport();
    }
  }, [loadReport, tab]);

  // Autocomplete riwayat customer saat mengetik no. HP
  const handleCustomerPhoneInput = async (phoneVal: string) => {
    setFormCustomerPhone(phoneVal);
    const digits = phoneVal.replace(/\D/g, '');
    if (digits.length < 3) {
      setCustomerSuggestions([]);
      return;
    }
    try {
      const res = await siKurirApi.getCustomerSuggestions(session.token, digits);
      if (res.success && Array.isArray(res.data)) {
        setCustomerSuggestions(res.data);
      }
    } catch {
      setCustomerSuggestions([]);
    }
  };

  const openCreateOrder = () => {
    setEditingOrder(null);
    setFormCustomerName('');
    setFormCustomerPhone('');
    setCustomerSuggestions([]);
    setFormAlamat('');
    setFormLat(-6.2088);
    setFormLng(106.8456);
    setFormDriverId('');
    setFormCatatan('');
    setFormItems([{nama_barang: '', qty: 1, satuan: 'unit'}]);
    setOrderModalOpen(true);
  };

  const openEditOrder = (ord: OrderRecord) => {
    setEditingOrder(ord);
    setFormCustomerName(ord.nama_customer);
    setFormCustomerPhone(ord.no_hp_customer);
    setCustomerSuggestions([]);
    setFormAlamat(ord.alamat_tujuan || '');
    setFormLat(toSafeNumber(ord.lat) ?? -6.2088);
    setFormLng(toSafeNumber(ord.lng) ?? 106.8456);
    setFormDriverId(ord.id_driver);
    setFormCatatan(ord.catatan);
    setFormItems(
      ord.items && ord.items.length > 0
        ? ord.items.map((it) => ({
            nama_barang: it.nama_barang,
            qty: it.qty,
            satuan: it.satuan,
          }))
        : [{nama_barang: ord.daftar_barang, qty: 1, satuan: 'paket'}]
    );
    setOrderModalOpen(true);
  };

  const handleSaveOrder = async (e: FormEvent) => {
    e.preventDefault();
    const validItems = formItems.filter((it) => it.nama_barang.trim().length > 0);
    if (
      !formCustomerName.trim() ||
      !formCustomerPhone.trim() ||
      !formAlamat.trim() ||
      validItems.length === 0
    ) {
      onNotify('Nama customer, no. HP/WA, alamat, dan minimal 1 barang wajib diisi.', 'error');
      return;
    }

    setSavingOrder(true);
    try {
      const res = editingOrder
        ? await siKurirApi.updateOrder(session.token, {
            id_order: editingOrder.id_order,
            nama_customer: formCustomerName.trim(),
            no_hp_customer: formCustomerPhone.trim(),
            alamat_tujuan: formAlamat.trim(),
            lat: formLat,
            lng: formLng,
            catatan: formCatatan.trim(),
            items: validItems,
          })
        : await siKurirApi.createOrder(session.token, {
            nama_customer: formCustomerName.trim(),
            no_hp_customer: formCustomerPhone.trim(),
            alamat_tujuan: formAlamat.trim(),
            lat: formLat,
            lng: formLng,
            catatan: formCatatan.trim(),
            id_driver: formDriverId,
            items: validItems,
          });

      if (res.success && res.data) {
        onNotify(res.message);
        setOrderModalOpen(false);
        await loadAll();
        if (!editingOrder) {
          setQrOrder(res.data);
        }
      } else {
        onNotify(res.message || 'Gagal menyimpan pesanan.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghubungi server.', 'error');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignModalOrder) return;
    try {
      const res = await siKurirApi.assignDriver(
        session.token,
        assignModalOrder.id_order,
        assignDriverId
      );
      if (res.success) {
        onNotify(res.message);
        setAssignModalOrder(null);
        await loadAll();
      } else {
        onNotify(res.message, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menugaskan driver.', 'error');
    }
  };

  const handleCopyOrderLink = async (ord: OrderRecord) => {
    try {
      await navigator.clipboard.writeText(buildTrackingLink(ord.token_lacak));
      setCopiedOrderId(ord.id_order);
      onNotify(`Link pelacakan ${ord.id_order} disalin.`);
      window.setTimeout(() => setCopiedOrderId(''), 1800);
    } catch {
      onNotify('Gagal menyalin link.', 'error');
    }
  };

  const openCreateUser = () => {
    setEditingUser(null);
    setURole('driver');
    setUNama('');
    setUUsername('');
    setUHp('');
    setUAlamat('');
    setUPassword(generateTempPassword());
    setUAktif(true);
    setUserModalOpen(true);
  };

  const openEditUser = (usr: UserAccount) => {
    setEditingUser(usr);
    setURole(usr.role);
    setUNama(usr.nama);
    setUUsername(usr.username);
    setUHp(usr.no_hp);
    setUAlamat(usr.alamat || '');
    setUPassword('');
    setUAktif(usr.status_aktif);
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) {
      const passErr = validatePasswordStrength(uPassword);
      if (passErr) {
        onNotify(passErr, 'error');
        return;
      }
    }
    setSavingUser(true);
    try {
      const res = editingUser
        ? await siKurirApi.updateUser(session.token, {
            id: editingUser.id,
            nama: uNama.trim(),
            no_hp: uHp.trim(),
            alamat: uAlamat.trim(),
            role: editingUser.is_primary_admin ? 'admin' : uRole,
            status_aktif: editingUser.is_primary_admin ? true : uAktif,
          })
        : await siKurirApi.createUser(session.token, {
            nama: uNama.trim(),
            username: uUsername.trim().toLowerCase(),
            password: uPassword,
            role: uRole,
            no_hp: uHp.trim(),
            alamat: uAlamat.trim(),
          });

      if (res.success) {
        onNotify(res.message);
        setUserModalOpen(false);
        await loadAll();
      } else {
        onNotify(res.message || 'Gagal menyimpan pengguna.', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal terhubung ke server.', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (usr: UserAccount) => {
    try {
      const res = await siKurirApi.updateUser(session.token, {
        id: usr.id,
        status_aktif: !usr.status_aktif,
      });
      if (res.success) {
        onNotify(res.message);
        await loadAll();
      } else {
        onNotify(res.message, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'error');
    }
  };

  const handleResetUserPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetPassUser) return;
    const errPass = validatePasswordStrength(resetPassValue);
    if (errPass) {
      onNotify(errPass, 'error');
      return;
    }
    setResetPassSaving(true);
    try {
      const res = await siKurirApi.updateUser(session.token, {
        id: resetPassUser.id,
        reset_password: resetPassValue,
      });
      if (res.success) {
        onNotify(
          `Password sementara ${resetPassUser.nama} diatur ulang. Pengguna wajib menggantinya saat login berikutnya.`
        );
        setResetPassUser(null);
      } else {
        onNotify(res.message, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mereset password.', 'error');
    } finally {
      setResetPassSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteConfirmUser) return;
    setDeletingUser(true);
    try {
      const res = await siKurirApi.deleteUser(session.token, deleteConfirmUser.id);
      if (res.success) {
        onNotify(res.message);
        setDeleteConfirmUser(null);
        await loadAll();
      } else {
        onNotify(res.message, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
    } finally {
      setDeletingUser(false);
    }
  };

  const navItems: Array<{id: AdminTab; label: string; icon: typeof LayoutDashboard}> = [
    {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
    {id: 'orders', label: 'Pesanan', icon: Package},
    {id: 'map', label: 'Peta Live', icon: MapIcon},
    {id: 'users', label: 'Pengguna', icon: Users},
    {id: 'reports', label: 'Laporan', icon: FileSpreadsheet},
    {id: 'guide', label: 'Apps Script & Panduan', icon: BookOpen},
    {id: 'settings', label: 'Pengaturan', icon: Settings},
  ];

  const maxChart = Math.max(
    1,
    ...(dashboard?.grafikHarian.map((g) => g.total) || [1])
  );
  const companyName = dashboard?.namaPerusahaan || session.namaPerusahaan || 'SiKurir';

  const handleDownloadWaybillPdf = async (ord: OrderRecord) => {
    setPdfError('');
    setPdfBusyOrderId(ord.id_order);
    try {
      const filename = await downloadWaybillPdf(ord, {
        companyName,
        companyPhone: dashboard?.perusahaanHp || '',
      });
      onNotify(`Surat Jalan ${filename} berhasil diunduh.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membuat PDF Surat Jalan.';
      setPdfError(msg);
      onNotify(msg, 'error');
    } finally {
      setPdfBusyOrderId('');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-57px)] flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex lg:flex-col lg:justify-between">
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 space-y-2">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                dbStatus?.connected ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            />
            <span
              className={`font-semibold ${
                dbStatus?.connected
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {dbStatus
                ? dbStatus.connected
                  ? 'Terhubung ke Google Sheets'
                  : 'Tidak terhubung ke Google Sheets'
                : 'Memeriksa Google Sheets...'}
            </span>
          </div>
          {dbStatus?.spreadsheetName && (
            <div className="truncate font-mono text-[11px] text-slate-500">
              {dbStatus.spreadsheetName}
            </div>
          )}
          <div>Sinkronisasi otomatis 7 detik</div>
          <div className="font-mono text-[11px]">Terakhir: {lastUpdated}</div>
        </div>
      </aside>

      {/* Konten Utama */}
      <div className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-8">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* Banner Status Koneksi Database Google Sheets */}
          {dbStatus && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                !dbStatus.connected
                  ? 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
                  : dbStatus.missingSheets && dbStatus.missingSheets.length > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {!dbStatus.connected ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                ) : dbStatus.missingSheets && dbStatus.missingSheets.length > 0 ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <div>
                  <div className="font-bold flex items-center gap-1.5">
                    <Database className="h-3.5 w-3.5" />
                    <span>
                      Status Database:{' '}
                      {dbStatus.connected
                        ? 'Terhubung ke Google Sheets'
                        : 'Tidak terhubung ke Google Sheets'}
                    </span>
                  </div>
                  <div className="mt-0.5 opacity-90">{dbStatus.message}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {tab !== 'guide' && (!dbStatus.connected || (dbStatus.missingSheets?.length ?? 0) > 0) && (
                  <button
                    type="button"
                    onClick={() => setTab('guide')}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 cursor-pointer"
                  >
                    Panduan Apps Script
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void checkDbStatus()}
                  className="rounded-lg border border-current/20 px-3 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  Uji Koneksi
                </button>
              </div>
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
              >
                Muat Ulang
              </button>
            </div>
          )}

          {/* Header Kontekstual */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {navItems.find((n) => n.id === tab)?.label}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {companyName} · Terakhir diperbarui {lastUpdated}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Segarkan</span>
              </button>
              <button
                type="button"
                onClick={openCreateOrder}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Pesanan Baru</span>
              </button>
            </div>
          </div>

          {/* 1. DASHBOARD */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              {drivers.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
                  <div>
                    <strong>Langkah Pertama:</strong> Belum ada akun Driver. Tambahkan driver di menu{' '}
                    <strong>Pengguna</strong> sebelum membuat dan menugaskan pesanan.
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('users')}
                    className="rounded-xl bg-blue-700 px-3.5 py-2 font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    Tambah Driver Sekarang
                  </button>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Pengiriman Hari Ini
                  </div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {loading ? '-' : dashboard?.totalHariIni ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Total keseluruhan: {dashboard?.totalSemua ?? 0} pesanan
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Sedang Dalam Perjalanan
                  </div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {loading ? '-' : dashboard?.perStatus['Dalam Perjalanan'] ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Diambil: {dashboard?.perStatus.Diambil ?? 0} · Menunggu:{' '}
                    {dashboard?.perStatus.Menunggu ?? 0}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Berhasil Terkirim
                  </div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {loading ? '-' : dashboard?.perStatus.Terkirim ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Kendala / Gagal: {dashboard?.perStatus.Gagal ?? 0}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Driver Aktif (Online)
                  </div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {loading ? '-' : `${dashboard?.driverAktif ?? 0}/${dashboard?.totalDriver ?? 0}`}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Armada siap menerima tugas
                  </div>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Grafik Pengiriman 5 Hari Terakhir
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Perbandingan total pesanan vs selesai terkirim
                  </p>

                  <div className="mt-6 flex h-44 items-end justify-between gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
                    {(dashboard?.grafikHarian || []).map((g) => {
                      const totalH = Math.round((g.total / maxChart) * 120);
                      const doneH = Math.round((g.terkirim / maxChart) * 120);
                      return (
                        <div key={g.tanggal} className="flex flex-1 flex-col items-center gap-1.5">
                          <div className="flex items-end gap-1" style={{height: 124}}>
                            <div
                              title={`Total: ${g.total}`}
                              className="w-4 rounded-t bg-slate-300 dark:bg-slate-700"
                              style={{height: Math.max(6, totalH)}}
                            />
                            <div
                              title={`Terkirim: ${g.terkirim}`}
                              className="w-4 rounded-t bg-blue-700 dark:bg-blue-500"
                              style={{height: Math.max(4, doneH)}}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {g.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-300 dark:bg-slate-700" />
                      Total Pesanan
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-blue-700 dark:bg-blue-500" />
                      Terkirim
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Sebaran Status &amp; Armada Terkini
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab('map')}
                      className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                      Buka Peta Penuh
                    </button>
                  </div>
                  <LiveMap
                    drivers={driverLocations}
                    orders={orders.filter((o) => o.status !== 'Terkirim')}
                    heightClass="h-56"
                    emptyMessage="Belum ada pesanan aktif atau driver di peta."
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Pengiriman Terbaru
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                  >
                    Kelola Semua Pesanan
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">No. Pesanan</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Driver</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {orders.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                            Belum ada pesanan. Klik <strong>Pesanan Baru</strong> untuk membuat pengiriman pertama.
                          </td>
                        </tr>
                      ) : (
                        orders.slice(0, 5).map((ord) => (
                          <tr
                            key={ord.id_order}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {ord.id_order}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {ord.nama_customer}
                              </div>
                              <div className="max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                                {ord.daftar_barang}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {ord.nama_driver || (
                                <span className="text-amber-700 dark:text-amber-400">
                                  Belum ditugaskan
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusLabel status={ord.status} compact />
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => setQrOrder(ord)}
                                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
                              >
                                Link/QR
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedOrder(ord)}
                                className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                              >
                                Detail
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. KELOLA PESANAN */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor pesanan, customer, no. HP, barang, atau driver..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ALL_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        statusFilter === st
                          ? 'bg-slate-900 text-white dark:bg-blue-700'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Pesanan</th>
                        <th className="px-4 py-3">Customer &amp; Alamat</th>
                        <th className="px-4 py-3">Barang</th>
                        <th className="px-4 py-3">Driver</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                            Belum ada pesanan yang sesuai.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const trackLink = buildTrackingLink(ord.token_lacak);
                          const waMessage = `Halo ${ord.nama_customer}, pantau status pengiriman pesanan ${ord.id_order} (${ord.daftar_barang}) dari ${companyName} di link berikut:\n${trackLink}`;
                          return (
                            <tr
                              key={ord.id_order}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-4 py-3 align-top whitespace-nowrap">
                                <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                  {ord.id_order}
                                </div>
                                <div className="font-mono text-[11px] text-slate-400">
                                  {ord.tanggal}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {ord.nama_customer}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {ord.no_hp_customer}
                                </div>
                                <div className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
                                  {ord.alamat_tujuan}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top max-w-xs text-xs text-slate-700 dark:text-slate-300">
                                {ord.daftar_barang}
                              </td>
                              <td className="px-4 py-3 align-top text-xs whitespace-nowrap">
                                {ord.nama_driver ? (
                                  <span className="font-medium text-slate-800 dark:text-slate-200">
                                    {ord.nama_driver}
                                  </span>
                                ) : (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    Belum ditugaskan
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <StatusLabel status={ord.status} compact />
                              </td>
                              <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <WhatsAppLink
                                    phone={ord.no_hp_customer}
                                    message={waMessage}
                                    recipientLabel={`Customer ${ord.nama_customer}`}
                                    title="Kirim ke WhatsApp Customer"
                                    onInvalidPhone={(msg) => onNotify(msg, 'error')}
                                    className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </WhatsAppLink>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyOrderLink(ord)}
                                    title="Salin Link Lacak"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                                  >
                                    {copiedOrderId === ord.id_order ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQrOrder(ord)}
                                    title="QR Code Resi"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                                  >
                                    <QrCode className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={pdfBusyOrderId === ord.id_order}
                                    onClick={() => void handleDownloadWaybillPdf(ord)}
                                    title="Unduh Surat Jalan (PDF)"
                                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer"
                                  >
                                    <FileDown className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                      {pdfBusyOrderId === ord.id_order
                                        ? 'Membuat PDF...'
                                        : 'Unduh Surat Jalan (PDF)'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAssignModalOrder(ord);
                                      setAssignDriverId(ord.id_driver || '');
                                    }}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    {ord.id_driver ? 'Alihkan' : 'Tugaskan'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditOrder(ord)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                                    title="Edit Pesanan"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedOrder(ord)}
                                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-700 cursor-pointer"
                                  >
                                    Detail
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              {pdfError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  {pdfError}
                </div>
              )}
            </div>
          )}

          {/* 3. PETA LIVE */}
          {tab === 'map' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <LiveMap
                  drivers={driverLocations}
                  orders={orders.filter((o) => o.status !== 'Terkirim')}
                  heightClass="h-[460px]"
                  emptyMessage="Belum ada driver atau pesanan aktif di peta."
                />
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Status Lokasi Driver ({driverLocations.length})
                </h3>
                {driverLocations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada driver yang mengirim koordinat GPS.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {driverLocations.map((loc) => (
                      <div key={loc.id_driver} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Truck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {loc.nama_driver || loc.id_driver}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-semibold ${
                              loc.status_online
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {loc.status_online ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {fmt(loc?.lat, 5)}, {fmt(loc?.lng, 5)} · Update{' '}
                          {formatWaktu(loc?.waktu_update || '')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. MANAJEMEN PENGGUNA (ADMIN & DRIVER ONLY) */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setUserRoleFilter('all')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                      userRoleFilter === 'all'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Semua ({users.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserRoleFilter('admin')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                      userRoleFilter === 'admin'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Admin ({admins.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserRoleFilter('driver')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                      userRoleFilter === 'driver'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Driver ({drivers.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openCreateUser}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Tambah Pengguna</span>
                </button>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Nama &amp; Peran</th>
                        <th className="px-4 py-3">Username</th>
                        <th className="px-4 py-3">No. HP</th>
                        <th className="px-4 py-3">Status Akun</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === session.user.id;
                        const lockedPrimary = Boolean(u.is_primary_admin);
                        return (
                          <tr key={u.id}>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {u.nama}
                                </span>
                                {lockedPrimary && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                                    <Shield className="h-3 w-3" />
                                    Admin Utama
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {u.role === 'admin' ? 'Admin Perusahaan' : 'Driver'} ·{' '}
                                <span className="font-mono text-[11px]">{u.id}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                              {u.username}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                              {u.no_hp || '-'}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="font-semibold">
                                {u.status_aktif ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    Aktif
                                  </span>
                                ) : (
                                  <span className="text-rose-600 dark:text-rose-400">
                                    Nonaktif
                                  </span>
                                )}
                              </div>
                              {u.wajib_ganti_password && (
                                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                  Wajib ganti sandi awal
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditUser(u)}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetPassUser(u);
                                    setResetPassValue(generateTempPassword());
                                  }}
                                  title="Reset Password Sementara"
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  Reset Sandi
                                </button>
                                {!lockedPrimary && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleUserActive(u)}
                                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                                    >
                                      {u.status_aktif ? 'Nonaktifkan' : 'Aktifkan'}
                                    </button>
                                    {!isSelf && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteConfirmUser(u)}
                                        title="Hapus Pengguna"
                                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. LAPORAN & EKSPOR CSV */}
          {tab === 'reports' && (
            <div className="space-y-4">
              {reportError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                  {reportError}
                </div>
              )}

              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500">
                    Dari Tanggal
                  </label>
                  <input
                    type="date"
                    value={repStart}
                    onChange={(e) => setRepStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500">
                    Sampai Tanggal
                  </label>
                  <input
                    type="date"
                    value={repEnd}
                    onChange={(e) => setRepEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500">
                    Filter Driver
                  </label>
                  <select
                    value={repDriver}
                    onChange={(e) => setRepDriver(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">Semua Driver</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500">
                    Status
                  </label>
                  <select
                    value={repStatus}
                    onChange={(e) => setRepStatus(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">Semua Status</option>
                    {ALL_STATUSES.filter((s) => s !== 'Semua').map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportOrdersToCsv(
                        reportRows,
                        `laporan-sikurir-${new Date().toISOString().slice(0, 10)}.csv`
                      )
                    }
                    disabled={reportRows.length === 0}
                    className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Ekspor CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Tanggal</th>
                        <th className="px-4 py-3">No. Pesanan</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Driver</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Penerima</th>
                        <th className="px-4 py-3">Diperbarui</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {reportLoading ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                            Memuat laporan...
                          </td>
                        </tr>
                      ) : reportRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                            Tidak ada data pengiriman pada filter tersebut.
                          </td>
                        </tr>
                      ) : (
                        reportRows.map((row) => (
                          <tr key={row.id_order}>
                            <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                              {row.tanggal}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                              {row.id_order}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
                              {row.nama_customer}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              {row.nama_driver || '-'}
                            </td>
                            <td className="px-4 py-3">
                              <StatusLabel status={row.status} compact />
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              {row.proof?.nama_penerima || '-'}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                              {formatTanggalWaktu(row.diperbarui_pada)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. APPS SCRIPT & PANDUAN */}
          {tab === 'guide' && (
            <AppsScriptGuideTab
              dbStatus={dbStatus}
              onCheckDbStatus={checkDbStatus}
              onNotify={onNotify}
              onRefreshAll={loadAll}
            />
          )}

          {/* 7. PENGATURAN & ZONA BERBAHAYA */}
          {tab === 'settings' && (
            <SettingsDangerTab
              session={session}
              dbStatus={dbStatus}
              initialCompanyName={dashboard?.namaPerusahaan || session.namaPerusahaan || ''}
              initialCompanyPhone={dashboard?.perusahaanHp || ''}
              onNotify={onNotify}
              onCompanyUpdated={loadAll}
              onForceLogout={onForceLogout}
            />
          )}
        </div>
      </div>

      {/* Bottom Nav Mobile Admin */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden pb-safe">
        {navItems
          .filter((n) => ['dashboard', 'orders', 'map', 'users', 'settings'].includes(n.id))
          .map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate max-w-[64px]">{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
      </nav>

      {/* Modal Buat / Edit Pesanan (Customer tanpa akun + Autocomplete) */}
      {orderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveOrder}
            className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingOrder
                  ? `Edit Pesanan ${editingOrder.id_order}`
                  : 'Buat Pesanan Pengiriman Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setOrderModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="relative">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    No. HP / WhatsApp Customer
                  </label>
                  <input
                    type="tel"
                    required
                    value={formCustomerPhone}
                    onChange={(e) => void handleCustomerPhoneInput(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
                      <div className="border-b border-slate-100 px-3 py-1.5 text-[10px] font-semibold text-slate-500 dark:border-slate-700">
                        Saran dari Riwayat Customer
                      </div>
                      {customerSuggestions.map((s) => (
                        <button
                          key={s.no_hp_customer}
                          type="button"
                          onClick={() => {
                            setFormCustomerPhone(s.no_hp_customer);
                            setFormCustomerName(s.nama_customer);
                            setFormAlamat(s.alamat_tujuan || '');
                            setFormLat(toSafeNumber(s.lat) ?? -6.2088);
                            setFormLng(toSafeNumber(s.lng) ?? 106.8456);
                            setCustomerSuggestions([]);
                          }}
                          className="block w-full px-3 py-2 text-left text-xs hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {s.nama_customer} · <span className="font-mono">{s.no_hp_customer}</span>
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-300">
                            {s.alamat_tujuan}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Customer / Perusahaan
                  </label>
                  <input
                    type="text"
                    required
                    value={formCustomerName}
                    onChange={(e) => setFormCustomerName(e.target.value)}
                    placeholder="Contoh: PT Maju Bersama"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {!editingOrder && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Tugaskan Driver (Opsional)
                  </label>
                  <select
                    value={formDriverId}
                    onChange={(e) => setFormDriverId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">-- Pilih nanti --</option>
                    {drivers
                      .filter((d) => d.status_aktif)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nama} ({d.no_hp})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alamat Tujuan Lengkap
                </label>
                <textarea
                  required
                  rows={2}
                  value={formAlamat}
                  onChange={(e) => setFormAlamat(e.target.value)}
                  placeholder="Nama jalan, nomor gedung, lantai, kecamatan"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Titik area cepat:</span>
                  {JAKARTA_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setFormLat(p.lat);
                        setFormLng(p.lng);
                      }}
                      className="rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={formLat}
                    onChange={(e) => setFormLat(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={formLng}
                    onChange={(e) => setFormLng(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Daftar Barang &amp; Jumlah
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormItems([...formItems, {nama_barang: '', qty: 1, satuan: 'unit'}])
                    }
                    className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                  >
                    + Tambah Baris Barang
                  </button>
                </div>
                <div className="mt-2 space-y-2">
                  {formItems.map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Nama barang"
                        value={it.nama_barang}
                        onChange={(e) => {
                          const next = [...formItems];
                          next[idx].nama_barang = e.target.value;
                          setFormItems(next);
                        }}
                        className="col-span-6 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <input
                        type="number"
                        min={1}
                        required
                        value={it.qty}
                        onChange={(e) => {
                          const next = [...formItems];
                          next[idx].qty = Math.max(1, Number(e.target.value));
                          setFormItems(next);
                        }}
                        className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <input
                        type="text"
                        placeholder="Satuan"
                        value={it.satuan}
                        onChange={(e) => {
                          const next = [...formItems];
                          next[idx].satuan = e.target.value;
                          setFormItems(next);
                        }}
                        className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          formItems.length > 1 &&
                          setFormItems(formItems.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Catatan Khusus
                </label>
                <input
                  type="text"
                  value={formCatatan}
                  onChange={(e) => setFormCatatan(e.target.value)}
                  placeholder="Contoh: Masuk lewat loading dock, hubungi Ibu Sari"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="flex gap-3 border-t border-slate-200 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setOrderModalOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingOrder}
                className="min-h-[42px] flex-1 rounded-xl bg-blue-700 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {savingOrder ? 'Menyimpan...' : 'Simpan Pesanan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tugaskan Driver */}
      {assignModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAssignSubmit}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Tugaskan Driver
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {assignModalOrder.id_order} · {assignModalOrder.nama_customer}
            </p>
            <select
              value={assignDriverId}
              onChange={(e) => setAssignDriverId(e.target.value)}
              className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">-- Lepas Penugasan --</option>
              {drivers
                .filter((d) => d.status_aktif)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nama} ({d.no_hp})
                  </option>
                ))}
            </select>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setAssignModalOrder(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[42px] flex-1 rounded-xl bg-blue-700 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                Simpan Tugas
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Tambah / Edit Pengguna (Admin & Driver) */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveUser}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingUser ? `Ubah Pengguna: ${editingUser.nama}` : 'Tambah Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Peran Pengguna
                </label>
                <select
                  value={uRole}
                  disabled={Boolean(editingUser?.is_primary_admin)}
                  onChange={(e) => setURole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="driver">Driver</option>
                  <option value="admin">Admin Perusahaan</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={uNama}
                  onChange={(e) => setUNama(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {!editingUser && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Username Login
                  </label>
                  <input
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    placeholder="Contoh: driver_andi"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nomor HP / WhatsApp
                </label>
                <input
                  type="tel"
                  required
                  value={uHp}
                  onChange={(e) => setUHp(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Keterangan / Armada / Catatan
                </label>
                <input
                  type="text"
                  value={uAlamat}
                  onChange={(e) => setUAlamat(e.target.value)}
                  placeholder="Contoh: Mobil Box B 1234 XY"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {!editingUser && (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Kata Sandi Sementara
                    </label>
                    <button
                      type="button"
                      onClick={() => setUPassword(generateTempPassword())}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Buat Password Acak</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Minimal 8 karakter (huruf + angka). Pengguna wajib menggantinya saat login pertama.
                  </p>
                </div>
              )}

              {editingUser && !editingUser.is_primary_admin && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={uAktif}
                    onChange={(e) => setUAktif(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Akun Aktif (dapat login)</span>
                </label>
              )}
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="min-h-[42px] flex-1 rounded-xl bg-blue-700 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {savingUser ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Reset Password Sementara */}
      {resetPassUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleResetUserPassword}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <KeyRound className="h-5 w-5 text-blue-700 dark:text-blue-400" />
              <h3 className="text-base font-bold">Reset Kata Sandi</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Atur password sementara baru untuk <strong>{resetPassUser.nama}</strong> ({resetPassUser.username}).
            </p>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password Sementara Baru
                </label>
                <button
                  type="button"
                  onClick={() => setResetPassValue(generateTempPassword())}
                  className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                >
                  Buat Acak
                </button>
              </div>
              <input
                type="text"
                required
                value={resetPassValue}
                onChange={(e) => setResetPassValue(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setResetPassUser(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={resetPassSaving}
                className="min-h-[42px] flex-1 rounded-xl bg-blue-700 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {resetPassSaving ? 'Menyimpan...' : 'Reset Sandi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pengguna */}
      {deleteConfirmUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-rose-200 bg-white p-6 shadow-xl dark:border-rose-900 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Hapus Pengguna?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Yakin ingin menghapus akun <strong>{deleteConfirmUser.nama}</strong> ({deleteConfirmUser.username})? Riwayat pengiriman yang pernah ditangani tetap tercatat.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => void handleDeleteUser()}
                className="min-h-[42px] flex-1 rounded-xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingUser ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        companyName={companyName}
        companyPhone={dashboard?.perusahaanHp || ''}
        onNotify={onNotify}
        onOpenQr={(ord) => {
          setSelectedOrder(null);
          setQrOrder(ord);
        }}
      />

      <QrOrderModal
        order={qrOrder}
        companyName={companyName}
        companyPhone={dashboard?.perusahaanHp || ''}
        onClose={() => setQrOrder(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
