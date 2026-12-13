import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Lock,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import type {FormEvent} from 'react';
import {formatTanggalWaktu, siKurirApi} from '../services/api';
import type {
  AuditLogEntry,
  AuthSession,
  DatabaseConnectionStatus,
  ResetAllDataResult,
} from '../types/sikurir';

interface SettingsDangerTabProps {
  session: AuthSession;
  dbStatus: DatabaseConnectionStatus | null;
  initialCompanyName?: string;
  initialCompanyPhone?: string;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onCompanyUpdated?: () => Promise<void>;
  onForceLogout: () => void;
}

export function SettingsDangerTab({
  session,
  dbStatus,
  initialCompanyName = '',
  initialCompanyPhone = '',
  onNotify,
  onCompanyUpdated,
  onForceLogout,
}: SettingsDangerTabProps) {
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logsError, setLogsError] = useState('');

  const [companyName, setCompanyName] = useState(initialCompanyName);
  const [companyPhone, setCompanyPhone] = useState(initialCompanyPhone);
  const [savingCompany, setSavingCompany] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetResult, setResetResult] = useState<ResetAllDataResult | null>(null);

  useEffect(() => {
    setCompanyName(initialCompanyName);
  }, [initialCompanyName]);

  useEffect(() => {
    setCompanyPhone(initialCompanyPhone);
  }, [initialCompanyPhone]);

  const loadAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await siKurirApi.getAuditLogs(session.token);
      if (res.success && Array.isArray(res.data)) {
        setLogsError('');
        setAuditLogs(res.data);
      } else {
        setLogsError(res.message || 'Gagal memuat AuditLog.');
      }
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Gagal memuat AuditLog.');
    } finally {
      setLoadingLogs(false);
    }
  }, [session.token]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleSaveCompany = async (e: FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      onNotify('Nama perusahaan tidak boleh kosong.', 'error');
      return;
    }
    setSavingCompany(true);
    try {
      const res = await siKurirApi.updateCompanySettings(session.token, {
        nama_perusahaan: companyName.trim(),
        no_hp_perusahaan: companyPhone.trim(),
      });
      if (res.success) {
        onNotify(res.message);
        if (onCompanyUpdated) await onCompanyUpdated();
      } else {
        onNotify(res.message || 'Gagal menyimpan pengaturan perusahaan.', 'error');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan perusahaan.',
        'error'
      );
    } finally {
      setSavingCompany(false);
    }
  };

  const canConfirm = confirmText.trim() === 'RESET' && adminPassword.length > 0 && !submitting;

  const handleResetAll = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await siKurirApi.resetAllData(
        session.token,
        confirmText.trim(),
        adminPassword
      );
      if (!res.success || !res.data) {
        setErrorMsg(res.message || 'Reset data gagal.');
        return;
      }
      setResetResult(res.data);
      setModalOpen(false);
      setConfirmText('');
      setAdminPassword('');
      onNotify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat mereset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hasil Reset & Link Cadangan Otomatis (jika baru saja reset) */}
      {resetResult && (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/40">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                Reset Penuh Berhasil Diselesaikan
              </h3>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
                Sebanyak <strong className="font-mono">{resetResult.jumlahBarisDihapus}</strong> baris data transaksi, pengaturan, serta seluruh akun pengguna telah dikosongkan. Unduh cadangan Anda sekarang, lalu klik tombol di bawah untuk kembali ke halaman <strong>Setup Awal</strong>.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <a
                  href={resetResult.linkBackup}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Buka File Backup di Google Drive</span>
                </a>
                <button
                  type="button"
                  onClick={onForceLogout}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-600 dark:bg-slate-900 dark:text-emerald-200 cursor-pointer"
                >
                  <span>Lanjutkan ke Setup Awal</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Pengaturan Perusahaan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Profil Perusahaan &amp; Kontak Bantuan
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Nama dan nomor WhatsApp perusahaan ditampilkan di halaman pelacakan customer dan pesan WhatsApp.
        </p>

        <form onSubmit={handleSaveCompany} className="mt-4 grid gap-4 sm:grid-cols-12 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nama Perusahaan
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Contoh: PT Pengadaan Nusantara"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              No. WhatsApp / Telepon Perusahaan
            </label>
            <input
              type="tel"
              value={companyPhone}
              onChange={(e) => setCompanyPhone(e.target.value)}
              placeholder="0812xxxxxxxx"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={savingCompany}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{savingCompany ? 'Menyimpan...' : 'Simpan Profil'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Informasi Konfigurasi Aktif */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Informasi Sesi &amp; Penyimpanan
        </h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-slate-500 dark:text-slate-400">Admin yang Sedang Login</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white">
              {session.user.nama} {session.user.is_primary_admin ? '(Admin Utama)' : ''}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
              Username: {session.user.username}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-slate-500 dark:text-slate-400">Status Database Google Sheets</div>
            <div
              className={`mt-1 font-semibold ${
                dbStatus?.connected
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {dbStatus?.connected
                ? 'Terhubung ke Google Sheets'
                : 'Tidak terhubung ke Google Sheets'}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {dbStatus?.connected
                ? dbStatus.spreadsheetName || 'Google Sheets via Apps Script (VITE_API_URL)'
                : dbStatus?.message || 'Atur environment variable VITE_API_URL'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-slate-500 dark:text-slate-400">Kebijakan Reset Penuh</div>
            <div className="mt-1 font-semibold text-slate-900 dark:text-white">
              Kosongkan Semua &amp; Kembali ke Setup Awal
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Termasuk semua akun admin &amp; driver, setelah backup otomatis dibuat.
            </div>
          </div>
        </div>
      </section>

      {/* Zona Berbahaya */}
      <section className="rounded-2xl border border-rose-300 bg-white p-5 dark:border-rose-900/80 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <h3 className="text-base font-bold">Zona Berbahaya</h3>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Gunakan fitur <strong>Reset Semua Data</strong> untuk membersihkan seluruh transaksi, pengaturan, dan akun pengguna agar aplikasi kembali ke halaman <strong>Setup Awal</strong>. Sistem otomatis membuat file cadangan terlebih dahulu sebelum mengosongkan data.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setConfirmText('');
              setAdminPassword('');
              setModalOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4" />
            <span>Reset Semua Data</span>
          </button>
        </div>

        <div className="mt-4 grid gap-4 border-t border-rose-100 pt-4 text-xs dark:border-rose-950 sm:grid-cols-2">
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Data yang Akan Dikosongkan:
            </h4>
            <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>• Semua baris data di Orders, OrderItems, StatusLog, DriverLocation, Proofs, Pengaturan</li>
              <li>• Seluruh foto bukti pengiriman di folder Google Drive (dipindah ke Trash)</li>
              <li>• Semua akun pengguna di sheet Users (termasuk Admin saat ini) → kembali ke Setup Awal</li>
              <li>• Semua token sesi login &amp; cache, serta reset counter nomor pesanan ke ORD-0001</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Yang Tetap Aman &amp; Dipertahankan:
            </h4>
            <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>• Struktur 8 sheet dan baris header kolom (baris ke-1)</li>
              <li>• Cadangan otomatis (<span className="font-mono">Backup_SiKurir_[tanggal_jam]</span>)</li>
              <li>• Catatan riwayat aksi pada sheet <span className="font-mono">AuditLog</span></li>
            </ul>
          </div>
        </div>
      </section>

      {/* AuditLog Riwayat Reset */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              AuditLog Aktivitas Reset
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tidak ikut terhapus saat reset
          </span>
        </div>

        {logsError && (
          <div className="border-b border-rose-200 bg-rose-50 px-5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {logsError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Aksi</th>
                <th className="px-4 py-3">Admin Pelaksana</th>
                <th className="px-4 py-3">Rincian</th>
                <th className="px-4 py-3 text-right">Cadangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loadingLogs ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Memuat AuditLog...
                  </td>
                </tr>
              ) : auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Belum ada riwayat reset data yang tercatat.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id_audit}>
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatTanggalWaktu(log.waktu)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-rose-700 dark:text-rose-400">
                      {log.aksi}
                    </td>
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                      {log.oleh_admin}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {log.detail}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {log.link_backup ? (
                        <a
                          href={log.link_backup}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          <span>Unduh</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dialog Konfirmasi Berlapis */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleResetAll}
            className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl dark:border-rose-900 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 className="text-base font-bold">Konfirmasi Reset Semua Data</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200">
              Tindakan ini membuat cadangan otomatis terlebih dahulu, lalu mengosongkan semua pesanan, item, log status, lokasi driver, bukti pengiriman, pengaturan perusahaan, serta <strong>seluruh akun pengguna termasuk akun Anda</strong>. Aplikasi akan kembali ke halaman <strong>Setup Awal</strong>.
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  1. Ketik kata <span className="font-mono font-bold text-rose-700 dark:text-rose-400">RESET</span> untuk melanjutkan
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Ketik RESET"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-rose-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  2. Masukkan ulang kata sandi Admin (<span className="font-mono">{session.user.username}</span>)
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Kata sandi admin Anda"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-rose-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!canConfirm}
                className="min-h-[44px] flex-1 rounded-xl bg-rose-600 text-sm font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {submitting ? 'Memproses Backup & Reset...' : 'Ya, Reset Semua Data'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
