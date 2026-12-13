import {KeyRound, LogOut, Moon, Sun} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {AdminView} from './components/AdminView';
import {AuthAndTrackScreen} from './components/AuthAndTrackScreen';
import {DriverView} from './components/DriverView';
import {ErrorBoundary} from './components/ErrorBoundary';
import {OfflineBanner, PWAInstallButton} from './components/PWAControls';
import {PublicTrackingPage} from './components/PublicTrackingPage';
import {
  getBasePath,
  getSavedSession,
  saveSession,
  SESSION_STORAGE_KEY,
  siKurirApi,
  validatePasswordStrength,
  withBasePath,
} from './services/api';
import type {AuthSession, DatabaseConnectionStatus} from './types/sikurir';

export default function App() {
  const trackingToken = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('lacak')?.trim() || '';
  }, []);

  const [session, setSession] = useState<AuthSession | null>(() => getSavedSession());
  const [dbStatus, setDbStatus] = useState<DatabaseConnectionStatus | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupLoading, setSetupLoading] = useState(
    () => !getSavedSession() && !trackingToken
  );
  const [setupError, setSetupError] = useState('');
  const [companyName, setCompanyName] = useState('SiKurir');

  // State ganti password wajib saat login pertama
  const [oldPassInput, setOldPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [changePassLoading, setChangePassLoading] = useState(false);
  const [changePassError, setChangePassError] = useState('');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sikurir_dark') === '1';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<{msg: string; type: 'success' | 'error'} | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('sikurir_dark', '1');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('sikurir_dark', '0');
    }
  }, [darkMode]);

  const fetchSetupStatus = useCallback(async () => {
    setSetupLoading(true);
    setSetupError('');
    try {
      const dbRes = await siKurirApi.getDbStatus();
      if (dbRes.success && dbRes.data) {
        setDbStatus(dbRes.data);
        if (!dbRes.data.connected) {
          setNeedsSetup(false);
          setSetupError(dbRes.data.message);
          return;
        }
      }

      const res = await siKurirApi.getSetupStatus();
      if (!res.success || !res.data) {
        setSetupError(res.message || 'Gagal memeriksa status awal SiKurir.');
      } else {
        setNeedsSetup(res.data.needsSetup);
        if (res.data.namaPerusahaan) {
          setCompanyName(res.data.namaPerusahaan);
        } else {
          setCompanyName('SiKurir');
        }
      }
    } catch (err) {
      setSetupError(
        err instanceof Error
          ? err.message
          : 'Tidak dapat terhubung ke server untuk memeriksa status setup.'
      );
    } finally {
      setSetupLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session && !trackingToken) {
      void fetchSetupStatus();
    }
  }, [fetchSetupStatus, session, trackingToken]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SESSION_STORAGE_KEY) {
        setSession(getSavedSession());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({msg, type});
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const handleLoginSuccess = (nextSession: AuthSession) => {
    saveSession(nextSession);
    setSession(nextSession);
    setNeedsSetup(false);
    if (nextSession.namaPerusahaan) {
      setCompanyName(nextSession.namaPerusahaan);
    }
    notify(`Selamat datang, ${nextSession.user.nama}`);
  };

  const handleLogout = async () => {
    if (session?.token) {
      try {
        await siKurirApi.logout(session.token);
      } catch {
        // Abaikan kegagalan jaringan saat logout lokal
      }
    }
    saveSession(null);
    setSession(null);
    void fetchSetupStatus();
  };

  const handleForceChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setChangePassError('');
    const errStrength = validatePasswordStrength(newPassInput);
    if (errStrength) {
      setChangePassError(errStrength);
      return;
    }
    if (newPassInput !== confirmPassInput) {
      setChangePassError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setChangePassLoading(true);
    try {
      const res = await siKurirApi.changePassword(
        session.token,
        oldPassInput,
        newPassInput
      );
      if (!res.success || !res.data?.user) {
        setChangePassError(res.message || 'Gagal memperbarui kata sandi.');
      } else {
        const updatedSession: AuthSession = {
          ...session,
          user: res.data.user,
        };
        saveSession(updatedSession);
        setSession(updatedSession);
        setOldPassInput('');
        setNewPassInput('');
        setConfirmPassInput('');
        notify('Kata sandi baru disimpan. Akun Anda siap digunakan.');
      }
    } catch (err) {
      setChangePassError(err instanceof Error ? err.message : 'Gagal terhubung ke server.');
    } finally {
      setChangePassLoading(false);
    }
  };

  // Mode tautan langsung customer: /?lacak=TOKEN
  if (trackingToken) {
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
                SiKurir Lacak Pengiriman
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
              aria-label={darkMode ? 'Mode Terang' : 'Mode Gelap'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>
        <ErrorBoundary areaName="Halaman Pelacakan">
          <PublicTrackingPage
            initialToken={trackingToken}
            onBack={() => {
              window.location.href = getBasePath();
            }}
          />
        </ErrorBoundary>
        <OfflineBanner />
      </div>
    );
  }

  const roleLabel = session?.user.role === 'admin' ? 'Admin Perusahaan' : 'Driver';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {!session ? (
        <AuthAndTrackScreen
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          dbStatus={dbStatus}
          needsSetup={needsSetup}
          setupLoading={setupLoading}
          setupError={setupError}
          companyName={companyName}
          onRetrySetupStatus={fetchSetupStatus}
          onLoginSuccess={handleLoginSuccess}
        />
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
              <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                <img
                  src={withBasePath('assets/aistudio/Logo_Sikurir__Kurir_Kilat_Berwarna_Biru_1e032bd9.png')}
                  alt="Logo SiKurir"
                  className="h-8 w-8 rounded-lg object-cover"
                />
                <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {session.namaPerusahaan || companyName || 'SiKurir'}
                </span>
              </div>

              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {session.user.nama}
                </span>
                <span aria-hidden="true">·</span>
                <span>{roleLabel}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton compact />
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                  aria-label={darkMode ? 'Mode Terang' : 'Mode Gelap'}
                >
                  {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          </header>

          {session.user.wajib_ganti_password ? (
            <main className="mx-auto max-w-md px-4 py-10">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h1 className="text-base font-bold text-slate-900 dark:text-white">
                      Wajib Ganti Kata Sandi Sementara
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Demi keamanan, ubah password sementara Anda sebelum melanjutkan.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleForceChangePassword} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Kata Sandi Sementara Saat Ini
                    </label>
                    <input
                      type="password"
                      required
                      value={oldPassInput}
                      onChange={(e) => setOldPassInput(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Kata Sandi Baru (Min. 8 karakter, huruf + angka)
                    </label>
                    <input
                      type="password"
                      required
                      value={newPassInput}
                      onChange={(e) => setNewPassInput(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Ulangi Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmPassInput}
                      onChange={(e) => setConfirmPassInput(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  {changePassError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                    >
                      {changePassError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={changePassLoading}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {changePassLoading ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                  </button>
                </form>
              </section>
            </main>
          ) : session.user.role === 'admin' ? (
            <ErrorBoundary areaName="Dashboard Admin">
              <AdminView
                session={session}
                onNotify={notify}
                onForceLogout={() => {
                  saveSession(null);
                  setSession(null);
                  void fetchSetupStatus();
                }}
              />
            </ErrorBoundary>
          ) : (
            <main className="px-4 py-6 sm:px-6">
              <ErrorBoundary areaName="Tampilan Driver">
                <DriverView session={session} onNotify={notify} />
              </ErrorBoundary>
            </main>
          )}
        </>
      )}

      {toast && (
        <div
          role="alert"
          className={`fixed right-4 top-16 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg ${
            toast.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'
          }`}
        >
          {toast.msg}
        </div>
      )}

      <OfflineBanner />
    </div>
  );
}
