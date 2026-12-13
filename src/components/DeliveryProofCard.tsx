import {
  Clock,
  Download,
  ImageOff,
  Maximize2,
  RefreshCw,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  formatTanggalWaktu,
  getProofDownloadUrl,
  resolveProofImageUrl,
} from '../services/api';
import type {DeliveryProof, OrderStatus, StatusLogEntry} from '../types/sikurir';

interface DeliveryProofCardProps {
  orderId?: string;
  status?: OrderStatus | string;
  proof?: DeliveryProof | null;
  driverName?: string;
  logs?: StatusLogEntry[];
  showPendingMessage?: boolean;
  compact?: boolean;
  onRefresh?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

function extractDriverNote(proof?: DeliveryProof | null, logs?: StatusLogEntry[]): string {
  const direct = String(proof?.catatan_driver ?? '').trim();
  if (direct) return direct;

  const safeLogs = Array.isArray(logs) ? logs : [];
  const deliveredLogs = safeLogs.filter((lg) => lg?.status === 'Terkirim');
  const lastDelivered = deliveredLogs[deliveredLogs.length - 1];
  const rawNote = String(lastDelivered?.catatan ?? '').trim();
  if (!rawNote) return '';

  const marker = 'Catatan driver:';
  const idx = rawNote.indexOf(marker);
  if (idx !== -1) {
    return rawNote.slice(idx + marker.length).trim();
  }
  return '';
}

export function DeliveryProofCard({
  orderId = '',
  status = '',
  proof = null,
  driverName = '',
  logs = [],
  showPendingMessage = false,
  compact = false,
  onRefresh,
  onNotify,
}: DeliveryProofCardProps) {
  const isDelivered = status === 'Terkirim';
  const baseImageUrl = resolveProofImageUrl(proof?.link_foto_drive, proof?.file_id);
  const downloadUrl = getProofDownloadUrl(proof?.link_foto_drive, proof?.file_id);

  const [retryCount, setRetryCount] = useState(0);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>(() =>
    baseImageUrl ? 'loading' : 'error'
  );
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const effectiveImageUrl = (() => {
    if (!baseImageUrl) return '';
    if (baseImageUrl.startsWith('data:image/') || retryCount === 0) {
      return baseImageUrl;
    }
    const sep = baseImageUrl.includes('?') ? '&' : '?';
    return `${baseImageUrl}${sep}retry=${retryCount}`;
  })();

  useEffect(() => {
    if (!effectiveImageUrl) {
      setImgStatus('error');
      return;
    }
    setImgStatus('loading');
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete) {
      if (imgEl.naturalWidth > 0) {
        setImgStatus('loaded');
      } else {
        setImgStatus('error');
      }
    }
  }, [effectiveImageUrl]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxOpen]);

  if (!isDelivered && (showPendingMessage || !proof)) {
    if (!showPendingMessage) return null;
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <UserCheck className="h-5 w-5 text-slate-400" />
          <span>Bukti Penerimaan Barang</span>
        </div>
        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
          <Clock className="h-4 w-4 shrink-0 text-slate-400" />
          <span>Bukti akan tersedia setelah barang diterima</span>
        </div>
      </section>
    );
  }

  const recipientName = String(proof?.nama_penerima ?? '').trim() || '-';
  const receivedAt = proof?.waktu ? formatTanggalWaktu(proof.waktu) : '-';
  const driverDisplay = String(driverName ?? '').trim() || '-';
  const driverNote = extractDriverNote(proof, logs);

  const handleRetryImage = () => {
    setRetryCount((c) => c + 1);
    onRefresh?.();
  };

  const handleDownloadProof = async () => {
    const targetUrl = baseImageUrl;
    if (!targetUrl) return;
    const safeOrder = (orderId || 'Pengiriman').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `Bukti_${safeOrder}.jpg`;

    setDownloading(true);
    try {
      if (targetUrl.startsWith('data:image/')) {
        const link = document.createElement('a');
        link.href = targetUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        onNotify?.('Foto bukti berhasil diunduh.');
        return;
      }

      const response = await fetch(targetUrl, {mode: 'cors'});
      if (!response.ok) throw new Error('Gagal mengunduh file gambar.');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
      onNotify?.('Foto bukti berhasil diunduh.');
    } catch {
      // Fallback jika CORS memblokir fetch langsung dari browser
      const fallbackHref = downloadUrl || targetUrl;
      const link = document.createElement('a');
      link.href = fallbackHref;
      link.download = filename;
      link.target = '_blank';
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <section
        className={
          compact
            ? 'border-t border-slate-200 pt-4 dark:border-slate-800'
            : 'rounded-2xl border border-emerald-200 bg-white p-5 dark:border-emerald-900/70 dark:bg-slate-900'
        }
      >
        <div
          className={`flex items-center gap-2 font-bold ${
            compact
              ? 'text-sm text-slate-900 dark:text-white'
              : 'text-base text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <UserCheck
            className={`${compact ? 'h-4 w-4' : 'h-5 w-5'} text-emerald-600 dark:text-emerald-400`}
          />
          <span>{compact ? 'Bukti Pengiriman' : 'Bukti Penerimaan Barang'}</span>
        </div>

        <div className="mt-2.5 grid gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Diterima oleh</span>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
              {recipientName}
            </div>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Tanggal &amp; Jam Diterima</span>
            <div className="mt-0.5 font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
              {receivedAt}
            </div>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Nama Driver</span>
            <div className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
              <Truck className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>{driverDisplay}</span>
            </div>
          </div>
          {driverNote && (
            <div className="sm:col-span-2 border-t border-slate-200 pt-2 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">Catatan Driver</span>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                {driverNote}
              </p>
            </div>
          )}
        </div>

        <div className="mt-3">
          {imgStatus === 'error' || !effectiveImageUrl ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center dark:border-slate-700 dark:bg-slate-950">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <ImageOff className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                Foto bukti belum tersedia
              </p>
              <button
                type="button"
                onClick={handleRetryImage}
                className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Coba Muat Ulang</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                {imgStatus === 'loading' && (
                  <div className="flex h-56 w-full animate-pulse flex-col items-center justify-center gap-2 bg-slate-200/80 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <span>Memuat foto bukti pengiriman...</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => imgStatus === 'loaded' && setLightboxOpen(true)}
                  disabled={imgStatus !== 'loaded'}
                  className={`group relative block w-full text-left ${
                    imgStatus === 'loaded' ? 'cursor-zoom-in' : 'pointer-events-none'
                  }`}
                  aria-label={`Perbesar foto bukti pengiriman ${orderId}`}
                >
                  <img
                    ref={imgRef}
                    key={`${effectiveImageUrl}-${retryCount}`}
                    src={effectiveImageUrl}
                    alt={`Bukti pengiriman ${orderId}`}
                    referrerPolicy="no-referrer"
                    onLoad={() => setImgStatus('loaded')}
                    onError={() => setImgStatus('error')}
                    className={`${
                      imgStatus === 'loaded'
                        ? compact
                          ? 'max-h-64 w-full object-contain opacity-100'
                          : 'max-h-80 w-full object-contain opacity-100'
                        : 'absolute inset-0 h-56 w-full object-contain opacity-0'
                    } transition-opacity duration-200`}
                  />
                  {imgStatus === 'loaded' && (
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition group-hover:bg-slate-900">
                      <Maximize2 className="h-3 w-3" />
                      <span>Perbesar</span>
                    </span>
                  )}
                </button>
              </div>

              {imgStatus === 'loaded' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Lihat Layar Penuh</span>
                  </button>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownloadProof()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloading ? 'Mengunduh...' : 'Unduh Bukti'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {lightboxOpen && effectiveImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau penuh bukti pengiriman ${orderId}`}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[80] flex flex-col justify-between bg-slate-950/92 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-3 text-white"
          >
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-slate-300">
                {orderId || 'Bukti Pengiriman'}
              </div>
              <div className="truncate text-sm font-semibold">
                Diterima oleh {recipientName} · {receivedAt}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadProof()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloading ? 'Mengunduh...' : 'Unduh Bukti'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="h-4 w-4" />
                <span>Tutup</span>
              </button>
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-auto my-4 flex max-h-[78vh] w-full max-w-4xl flex-1 items-center justify-center overflow-hidden"
          >
            <img
              src={effectiveImageUrl}
              alt={`Bukti pengiriman ${orderId}`}
              referrerPolicy="no-referrer"
              className="max-h-[78vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>

          <div className="mx-auto w-full max-w-4xl text-center text-xs text-slate-400">
            Driver: {driverDisplay}
            {driverNote ? ` · Catatan: ${driverNote}` : ''}
          </div>
        </div>
      )}
    </>
  );
}
