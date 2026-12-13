import {AlertTriangle, Check, CheckCircle2, Copy, Download, ExternalLink, RefreshCw, XCircle} from 'lucide-react';
import {useMemo, useState} from 'react';
import gasSource from '../../apps-script/Code.gs?raw';
import {getBasePath} from '../services/api';
import type {DatabaseConnectionStatus} from '../types/sikurir';

interface AppsScriptGuideTabProps {
  dbStatus: DatabaseConnectionStatus | null;
  onCheckDbStatus: () => Promise<DatabaseConnectionStatus | null>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRefreshAll: () => Promise<void>;
}

function buildManifestSnippet(base: string): string {
  return `{
  "id": "${base}",
  "name": "SiKurir — Koordinasi Pengantaran Barang",
  "short_name": "SiKurir",
  "description": "Aplikasi koordinasi pengantaran barang retail untuk Admin, Driver, dan Customer.",
  "start_url": "${base}",
  "scope": "${base}",
  "display": "standalone",
  "background_color": "#F8FAFC",
  "theme_color": "#1D4ED8",
  "lang": "id",
  "icons": [
    { "src": "${base}pwa-192x192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "${base}pwa-512x512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "${base}pwa-maskable-512x512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}`;
}

function buildSwSnippet(base: string): string {
  return `const CACHE_NAME = 'sikurir-shell-v1';
const ASSETS = ['${base}', '${base}index.html', '${base}assets/aistudio/Logo_Sikurir__Kurir_Kilat_Berwarna_Biru_1e032bd9.png', '${base}manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});`;
}

export function AppsScriptGuideTab({
  dbStatus,
  onCheckDbStatus,
  onNotify,
  onRefreshAll,
}: AppsScriptGuideTabProps) {
  const [testing, setTesting] = useState(false);
  const [activeSnippet, setActiveSnippet] = useState<'codegs' | 'manifest' | 'sw'>('codegs');
  const [copied, setCopied] = useState(false);

  const basePath = useMemo(() => getBasePath(), []);
  const manifestSnippet = useMemo(() => buildManifestSnippet(basePath), [basePath]);
  const swSnippet = useMemo(() => buildSwSnippet(basePath), [basePath]);

  const currentCode =
    activeSnippet === 'codegs'
      ? gasSource
      : activeSnippet === 'manifest'
      ? manifestSnippet
      : swSnippet;

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const latest = await onCheckDbStatus();
      await onRefreshAll();
      if (latest?.connected) {
        onNotify(latest.message || 'Terhubung ke Google Sheets.');
      } else {
        onNotify(latest?.message || 'Tidak terhubung ke Google Sheets.', 'error');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memeriksa koneksi Google Sheets.',
        'error'
      );
    } finally {
      setTesting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onNotify('Kode berhasil disalin ke clipboard.');
    } catch {
      onNotify('Gagal menyalin kode.', 'error');
    }
  };

  const handleDownloadCodeGs = () => {
    const blob = new Blob([gasSource], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const isConnected = Boolean(dbStatus?.connected);
  const missingSheets = dbStatus?.missingSheets || [];

  return (
    <div className="space-y-6">
      {/* Status Koneksi Google Sheets (Langsung dari Browser via VITE_API_URL) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              {isConnected ? (
                missingSheets.length > 0 ? (
                  <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                )
              ) : (
                <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              )}
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {isConnected
                  ? 'Terhubung ke Google Sheets'
                  : 'Tidak terhubung ke Google Sheets'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {dbStatus?.message ||
                'Memeriksa status koneksi ke Web App Google Apps Script dari konfigurasi VITE_API_URL...'}
            </p>
            {dbStatus?.spreadsheetName && (
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Spreadsheet: {dbStatus.spreadsheetName}
                {dbStatus.spreadsheetId ? ` (ID: ${dbStatus.spreadsheetId})` : ''}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
            <span>{testing ? 'Menguji Koneksi...' : 'Uji Koneksi Sekarang'}</span>
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          Seluruh data (<strong>Users</strong>, <strong>Orders</strong>, <strong>OrderItems</strong>,{' '}
          <strong>StatusLog</strong>, <strong>DriverLocation</strong>, <strong>Proofs</strong>,{' '}
          <strong>Pengaturan</strong>, dan <strong>AuditLog</strong>) dibaca dan ditulis langsung dari browser ke Google Apps Script menggunakan{' '}
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            VITE_API_URL
          </span>{' '}
          tanpa server backend tambahan. Link pelacakan memakai query string (<span className="font-mono">?lacak=...</span>) agar tetap valid di hosting statis seperti GitHub Pages.
        </div>
      </section>

      {/* Panduan Pemula Langkah demi Langkah */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Panduan Pemasangan Google Sheets &amp; SiKurir
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Mulai dari Spreadsheet kosong hingga menghubungkan URL Web App Apps Script ke frontend statis / GitHub Pages.
            </p>
          </div>

          <ol className="space-y-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong className="text-slate-900 dark:text-white">1. Buat Google Spreadsheet Baru</strong>
              <p className="mt-0.5">
                Buka <span className="font-mono">sheets.new</span> di browser, beri nama misalnya <em>Database SiKurir</em>.
              </p>
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">2. Pasang Script Code.gs</strong>
              <p className="mt-0.5">
                Klik menu <strong>Extensions → Apps Script</strong>, hapus kode bawaan, lalu tempel seluruh isi <strong>Code.gs</strong> di samping kanan. Simpan (<span className="font-mono">Ctrl+S</span>).
              </p>
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">3. Jalankan Skrip Setup Struktur Sheet</strong>
              <p className="mt-0.5">
                Pilih fungsi <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">setupSheets</span> pada dropdown di atas editor, lalu klik <strong>Run</strong>. Beri izin akses Spreadsheet &amp; Google Drive. Fungsi ini membuat 8 sheet dengan baris header kosong (tanpa data contoh).
              </p>
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">4. Deploy Web App &amp; Atur VITE_API_URL</strong>
              <p className="mt-0.5">
                Klik <strong>Deploy → New deployment</strong> → pilih tipe <strong>Web app</strong>. Setel <em>Execute as: Me</em> dan <em>Who has access: Anyone</em>. Salin URL <span className="font-mono">.../exec</span>, simpan ke <span className="font-mono font-semibold">VITE_API_URL</span> di file <span className="font-mono">.env</span> lokal atau GitHub Repository Secrets/Variables, lalu build/deploy ulang.
              </p>
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">5. Setup Awal Admin Utama &amp; Tambah Driver Pertama</strong>
              <p className="mt-0.5">
                Saat aplikasi dibuka pertama kali dengan sheet Users kosong, halaman <strong>Setup Awal SiKurir</strong> muncul otomatis. Buat akun Admin Utama, lalu buka menu <strong>Pengguna → Tambah Pengguna</strong> untuk mendaftarkan Driver pertama dengan password sementara.
              </p>
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">6. Pasang PWA di HP Driver</strong>
              <p className="mt-0.5">
                Buka aplikasi di Chrome Android lalu ketuk <strong>Pasang Aplikasi</strong> / <strong>Tambahkan ke Layar Utama</strong>; di iPhone Safari ketuk <strong>Share → Add to Home Screen</strong>. Customer tidak perlu login—cukup kirim link pelacakan atau cetak QR resi.
              </p>
            </li>
          </ol>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Catatan Keamanan &amp; Konsistensi Data
            </h4>
            <p>
              <strong>Keamanan:</strong> Seluruh kata sandi di-hash dengan SHA-256 + salt, pelacakan manual dibatasi 5 percobaan salah (blokir 10 menit), dan halaman Setup Awal terkunci permanen setelah Admin Utama dibuat.
            </p>
            <p>
              <strong>Konsistensi Langsung:</strong> Pembacaan pesanan &amp; <span className="font-mono">token_lacak</span> selalu membaca langsung dari sheet <span className="font-mono">Orders</span> dengan pengamanan <span className="font-mono">LockService</span> dan <span className="font-mono">SpreadsheetApp.flush()</span>.
            </p>
          </div>
        </div>

        {/* Viewer Kode Code.gs / Manifest / SW */}
        <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setActiveSnippet('codegs')}
                className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  activeSnippet === 'codegs'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Code.gs
              </button>
              <button
                type="button"
                onClick={() => setActiveSnippet('manifest')}
                className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  activeSnippet === 'manifest'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                manifest.json
              </button>
              <button
                type="button"
                onClick={() => setActiveSnippet('sw')}
                className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  activeSnippet === 'sw'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                sw.js
              </button>
            </div>

            <div className="flex items-center gap-2">
              {activeSnippet === 'codegs' && (
                <button
                  type="button"
                  onClick={handleDownloadCodeGs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Code.gs</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
            </div>
          </div>

          <pre className="max-h-[520px] flex-1 overflow-auto bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
            <code>{currentCode}</code>
          </pre>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <span>Struktur folder: /apps-script/Code.gs · /public/assets/aistudio/ · /src/*</span>
            <a
              href="https://script.google.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              <span>Buka Google Apps Script</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
