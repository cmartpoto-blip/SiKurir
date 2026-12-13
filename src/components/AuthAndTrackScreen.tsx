import {
  AlertCircle,
  CheckCircle2,
  Database,
  KeyRound,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {useState} from 'react';
import type {FormEvent} from 'react';
import {siKurirApi, validatePasswordStrength, withBasePath} from '../services/api';
import type {
  AuthSession,
  DatabaseConnectionStatus,
  PublicTrackedOrder,
} from '../types/sikurir';
import {ErrorBoundary} from './ErrorBoundary';
import {PWAInstallButton} from './PWAControls';
import {PublicTrackingPage} from './PublicTrackingPage';

interface AuthAndTrackScreenProps {
  darkMode: boolean;
  onToggleDark: () => void;
  dbStatus: DatabaseConnectionStatus | null;
  needsSetup: boolean;
  setupLoading: boolean;
  setupError: string;
  companyName: string;
  onRetrySetupStatus: () => Promise<void>;
  onLoginSuccess: (session: AuthSession) => void;
}

export function AuthAndTrackScreen({
  darkMode,
  onToggleDark,
  dbStatus,
  needsSetup,
  setupLoading,
  setupError,
  companyName,
  onRetrySetupStatus,
  onLoginSuccess,
}: AuthAndTrackScreenProps) {
  // Form Setup Awal Admin Utama
  const [setupCompany, setSetupCompany] = useState('');
  const [setupCompanyPhone, setSetupCompanyPhone] = useState('');
  const [setupAdminName, setSetupAdminName] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupSubmitting, setSetupSubmitting] = useState(false);
  const [setupSubmitError, setSetupSubmitError] = useState('');

  // Form Login Staff (Admin & Driver)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Form Pelacakan Manual (Nomor Pesanan + 4 digit terakhir No. HP)
  const [trackOrderId, setTrackOrderId] = useState('');
  const [trackLast4, setTrackLast4] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackedResult, setTrackedResult] = useState<{
    order: PublicTrackedOrder;
    nama_perusahaan: string;
    perusahaan_hp: string;
    lookup: {id_order: string; last4_hp: string};
  } | null>(null);

  const setupPasswordError = setupPassword ? validatePasswordStrength(setupPassword) : null;

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSetupSubmitError('');
    const strengthErr = validatePasswordStrength(setupPassword);
    if (strengthErr) {
      setSetupSubmitError(strengthErr);
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setSetupSubmitError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSetupSubmitting(true);
    try {
      const res = await siKurirApi.setupInitialAdmin({
        nama_perusahaan: setupCompany.trim(),
        no_hp_perusahaan: setupCompanyPhone.trim(),
        nama: setupAdminName.trim(),
        username: setupUsername.trim().toLowerCase(),
        password: setupPassword,
        konfirmasi_password: setupConfirmPassword,
      });
      if (!res.success || !res.data) {
        setSetupSubmitError(res.message || 'Gagal menyelesaikan setup awal.');
      } else {
        onLoginSuccess(res.data);
      }
    } catch (err) {
      setSetupSubmitError(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setSetupSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await siKurirApi.login(username.trim(), password);
      if (!res.success || !res.data) {
        setLoginError(res.message || 'Gagal masuk ke sistem.');
      } else {
        onLoginSuccess(res.data);
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Koneksi ke server gagal.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleTrack = async (e: FormEvent) => {
    e.preventDefault();
    setTrackError('');
    const cleanLast4 = trackLast4.replace(/\D/g, '');
    if (cleanLast4.length !== 4) {
      setTrackError('Masukkan tepat 4 digit terakhir nomor HP pemesan.');
      return;
    }
    setTrackLoading(true);
    try {
      const cleanId = trackOrderId.trim().toUpperCase();
      const res = await siKurirApi.trackOrder({
        id_order: cleanId,
        last4_hp: cleanLast4,
      });
      if (!res.success || !res.data?.order) {
        setTrackError(res.message || 'Pesanan tidak ditemukan.');
      } else {
        setTrackedResult({
          order: res.data.order,
          nama_perusahaan: res.data.nama_perusahaan || companyName || 'SiKurir',
          perusahaan_hp: res.data.perusahaan_hp || '',
          lookup: {id_order: cleanId, last4_hp: cleanLast4},
        });
      }
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Gagal melacak pesanan.');
    } finally {
      setTrackLoading(false);
    }
  };

  // Jika customer baru saja melacak pesanan secara manual, tampilkan halaman pelacakan penuh 1 kolom
  if (trackedResult) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <img
                src={withBasePath('assets/aistudio/Logo_Sikurir__Kurir_Kilat_Berwarna_Biru_1e032bd9.png')}
                alt="Logo SiKurir"
                className="h-8 w-8 rounded-lg object-cover"
              />
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                {trackedResult.nama_perusahaan}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <ErrorBoundary areaName="Halaman Pelacakan" onReset={() => setTrackedResult(null)}>
          <PublicTrackingPage
            initialOrder={trackedResult.order}
            initialCompanyName={trackedResult.nama_perusahaan}
            initialCompanyPhone={trackedResult.perusahaan_hp}
            lookupCredentials={trackedResult.lookup}
            onBack={() => setTrackedResult(null)}
          />
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <img
              src={withBasePath('assets/aistudio/Logo_Sikurir__Kurir_Kilat_Berwarna_Biru_1e032bd9.png')}
              alt="Logo SiKurir"
              className="h-9 w-9 rounded-lg object-cover"
            />
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {companyName || 'SiKurir'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onToggleDark}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        {dbStatus && !dbStatus.connected && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
              <div>
                <div className="font-bold">Tidak terhubung ke Google Sheets</div>
                <div className="mt-0.5 text-xs">{dbStatus.message}</div>
                <div className="mt-1 text-[11px] opacity-85">
                  SiKurir membaca dan menulis seluruh data langsung ke Google Sheets melalui Google Apps Script. Atur variabel <span className="font-mono font-semibold">VITE_API_URL</span> di file <span className="font-mono">.env</span> lokal atau GitHub Secrets/Variables lalu jalankan build ulang.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onRetrySetupStatus()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {setupError && (!dbStatus || dbStatus.connected) && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
              <div>
                <div className="font-bold">Gagal Memeriksa Status Server</div>
                <div className="mt-0.5 text-xs">{setupError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onRetrySetupStatus()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}

        {setupLoading ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Memeriksa konfigurasi SiKurir...
            </div>
          </div>
        ) : needsSetup ? (
          /* HALAMAN SETUP AWAL FIRST-RUN */
          <div className="mx-auto max-w-lg space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Setup Awal SiKurir
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Buat akun Admin Utama dan profil perusahaan untuk mulai menggunakan aplikasi.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSetupSubmit} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Perusahaan
                  </label>
                  <input
                    type="text"
                    required
                    value={setupCompany}
                    onChange={(e) => setSetupCompany(e.target.value)}
                    placeholder="Contoh: PT Pengadaan Sejahtera"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    No. WhatsApp / Telepon Perusahaan (Opsional)
                  </label>
                  <input
                    type="tel"
                    value={setupCompanyPhone}
                    onChange={(e) => setSetupCompanyPhone(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="border-t border-slate-200 pt-4 dark:border-slate-800 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nama Lengkap Admin
                    </label>
                    <input
                      type="text"
                      required
                      value={setupAdminName}
                      onChange={(e) => setSetupAdminName(e.target.value)}
                      placeholder="Nama admin"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Username Admin
                    </label>
                    <input
                      type="text"
                      required
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      placeholder="huruf kecil / angka"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Kata Sandi Baru (Minimal 8 karakter, kombinasi huruf &amp; angka)
                  </label>
                  <input
                    type="password"
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Buat kata sandi yang kuat"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  {setupPassword && (
                    <p
                      className={`mt-1 text-xs ${
                        setupPasswordError
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {setupPasswordError || 'Kekuatan kata sandi memenuhi syarat.'}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Konfirmasi Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi baru"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {setupSubmitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                  >
                    {setupSubmitError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={setupSubmitting}
                  className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  {setupSubmitting ? 'Menyimpan Setup Awal...' : 'Simpan & Masuk Sebagai Admin Utama'}
                </button>
              </form>
            </section>
          </div>
        ) : (
          /* HALAMAN LOGIN STAFF + LACAK PESANAN CUSTOMER */
          <>
            <div className="mb-8 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl text-balance">
                Koordinasi Pengantaran Barang &amp; Jasa Retail
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 sm:text-base">
                Masuk sebagai Admin Perusahaan atau Driver, atau lacak status pesanan Anda langsung tanpa perlu akun.
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              {/* Kolom Kiri: Login Staff */}
              <section
                id="masuk"
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Masuk Akun Operasional
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Khusus Admin Perusahaan &amp; Driver terdaftar
                    </p>
                  </div>
                </div>

                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="login-username"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Username
                    </label>
                    <input
                      id="login-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Kata Sandi
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  {loginError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                    >
                      {loginError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loginLoading ? 'Memverifikasi...' : 'Masuk Sekarang'}
                  </button>
                </form>
              </section>

              {/* Kolom Kanan: Lacak Pesanan Customer (Tanpa Login) */}
              <section
                id="lacak"
                className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                    <Search className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Lacak Pesanan (Untuk Customer)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tanpa login. Cukup masukkan Nomor Pesanan &amp; 4 digit terakhir nomor HP Anda.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleTrack} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="track-order-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nomor Pesanan
                    </label>
                    <input
                      id="track-order-id"
                      type="text"
                      required
                      value={trackOrderId}
                      onChange={(e) => setTrackOrderId(e.target.value)}
                      placeholder="Contoh: ORD-2026-0001"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="track-last4"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      4 Digit Terakhir Nomor HP Penerima
                    </label>
                    <input
                      id="track-last4"
                      type="tel"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={trackLast4}
                      onChange={(e) => setTrackLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Contoh: 7801"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-mono text-sm tracking-widest text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  {trackError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                    >
                      {trackError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {trackLoading ? 'Mencari Pesanan...' : 'Lacak Status Pengiriman'}
                  </button>
                </form>

                <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                  Sudah menerima link pelacakan via WhatsApp atau QR Resi? Anda dapat membuka tautan tersebut langsung dari browser tanpa perlu mengisi formulir ini.
                </div>
              </section>
            </div>
          </>
        )}

        {/* Info Koneksi Google Sheets */}
        {dbStatus?.connected && (
          <div className="mx-auto mt-8 flex max-w-2xl items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <Database className="h-3.5 w-3.5" />
            <span>
              Terhubung ke Google Sheets
              {dbStatus.spreadsheetName ? ` (${dbStatus.spreadsheetName})` : ''}
            </span>
          </div>
        )}
      </main>
    </div>
  );
}
