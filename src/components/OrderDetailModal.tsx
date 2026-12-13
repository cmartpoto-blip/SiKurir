import {
  Check,
  Copy,
  ExternalLink,
  FileDown,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  QrCode,
  Truck,
  X,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  buildGoogleMapsUrl,
  buildTrackingLink,
  formatTanggalWaktu,
  toSafeNumber,
} from '../services/api';
import type {OrderRecord} from '../types/sikurir';
import {downloadWaybillPdf} from '../utils/waybillPdf';
import {DeliveryProofCard} from './DeliveryProofCard';
import {ErrorBoundary} from './ErrorBoundary';
import {LiveMap} from './LiveMap';
import {StatusLabel} from './StatusLabel';
import {WhatsAppLink} from './WhatsAppLink';

interface OrderDetailModalProps {
  order: OrderRecord | null;
  onClose: () => void;
  companyName?: string;
  companyPhone?: string;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
  onOpenQr?: (order: OrderRecord) => void;
}

export function OrderDetailModal({
  order,
  onClose,
  companyName = 'SiKurir',
  companyPhone = '',
  onNotify,
  onOpenQr,
}: OrderDetailModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  useEffect(() => {
    setPdfError('');
    setDownloadingPdf(false);
  }, [order?.id_order]);

  if (!order) return null;

  const showLiveMap =
    order.status === 'Dalam Perjalanan' &&
    order.driver_location &&
    toSafeNumber(order.driver_location.lat) !== null &&
    toSafeNumber(order.driver_location.lng) !== null;

  const trackingUrl = order.token_lacak ? buildTrackingLink(order.token_lacak) : '';

  const handleCopyTracking = async () => {
    if (!trackingUrl) return;
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Abaikan jika clipboard ditolak
    }
  };

  const handleDownloadPdf = async () => {
    setPdfError('');
    setDownloadingPdf(true);
    try {
      const filename = await downloadWaybillPdf(order, {
        companyName,
        companyPhone,
      });
      onNotify?.(`Surat Jalan ${filename} berhasil diunduh.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membuat PDF Surat Jalan.';
      setPdfError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-mono text-base font-semibold text-slate-900 dark:text-white">
                {order.id_order}
              </h3>
              <StatusLabel status={order.status} />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tanggal {order.tanggal} · Diperbarui {formatTanggalWaktu(order.diperbarui_pada)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
            aria-label="Tutup detail"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Penerima / Customer
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {order.nama_customer}
              </div>
              {order.no_hp_customer && (
                <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {order.no_hp_customer}
                </div>
              )}
              <div className="flex items-start gap-1.5 text-sm text-slate-600 dark:text-slate-300">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>{order.alamat_tujuan}</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {order.no_hp_customer && (
                  <>
                    <a
                      href={`tel:${order.no_hp_customer}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>Telepon</span>
                    </a>
                    <WhatsAppLink
                      phone={order.no_hp_customer}
                      message={
                        trackingUrl
                          ? `Halo ${order.nama_customer}, pantau status pengiriman pesanan ${order.id_order} melalui link berikut:\n${trackingUrl}`
                          : `Halo ${order.nama_customer}, informasi pengiriman pesanan ${order.id_order}.`
                      }
                      recipientLabel={`Customer ${order.nama_customer}`}
                      onInvalidPhone={onNotify ? (msg) => onNotify(msg, 'error') : undefined}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Kirim WA</span>
                    </WhatsAppLink>
                  </>
                )}
                <a
                  href={buildGoogleMapsUrl(order.lat, order.lng, order.alamat_tujuan)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Google Maps</span>
                </a>
                {trackingUrl && (
                  <button
                    type="button"
                    onClick={() => void handleCopyTracking()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
                  </button>
                )}
                {onOpenQr && trackingUrl && (
                  <button
                    type="button"
                    onClick={() => onOpenQr(order)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR Resi</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{downloadingPdf ? 'Membuat PDF...' : 'Unduh Surat Jalan (PDF)'}</span>
                </button>
              </div>
              {pdfError && (
                <div
                  role="alert"
                  className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  {pdfError}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Driver Bertugas
              </div>
              {order.nama_driver ? (
                <>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Truck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    <span>{order.nama_driver}</span>
                  </div>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {order.hp_driver || '-'}
                  </p>
                  {order.hp_driver && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a
                        href={`tel:${order.hp_driver}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Hubungi Driver</span>
                      </a>
                      <WhatsAppLink
                        phone={order.hp_driver}
                        message={`Halo Pak ${order.nama_driver}, menanyakan status pengiriman ${order.id_order}.`}
                        recipientLabel={`Driver ${order.nama_driver}`}
                        onInvalidPhone={onNotify ? (msg) => onNotify(msg, 'error') : undefined}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WA Driver</span>
                      </WhatsAppLink>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Belum ada driver yang ditugaskan.
                </p>
              )}
              {companyPhone && (
                <div className="pt-2">
                  <WhatsAppLink
                    phone={companyPhone}
                    message={`Halo Admin SiKurir, butuh bantuan untuk pesanan ${order.id_order}.`}
                    recipientLabel="Perusahaan"
                    onInvalidPhone={onNotify ? (msg) => onNotify(msg, 'error') : undefined}
                    className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    Hubungi Admin Perusahaan ({companyPhone})
                  </WhatsAppLink>
                </div>
              )}
            </div>
          </div>

          {showLiveMap && order.driver_location && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Posisi Driver Langsung
              </h4>
              <LiveMap
                drivers={[order.driver_location]}
                orders={[order]}
                heightClass="h-60"
              />
            </div>
          )}

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Package className="h-4 w-4 text-slate-500" />
              <span>Daftar Barang Pengadaan</span>
            </div>
            {order.items && order.items.length > 0 ? (
              <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2">Nama Barang</th>
                      <th className="px-3.5 py-2 text-right">Jumlah</th>
                      <th className="px-3.5 py-2">Satuan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {order.items.map((item) => (
                      <tr key={item.id_item} className="text-slate-800 dark:text-slate-200">
                        <td className="px-3.5 py-2">{item.nama_barang}</td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                          {item.qty}
                        </td>
                        <td className="px-3.5 py-2 text-slate-500 dark:text-slate-400">
                          {item.satuan}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {order.daftar_barang}
              </p>
            )}
            {order.catatan && (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">Catatan:</strong>{' '}
                {order.catatan}
              </p>
            )}
          </div>

          {(order.proof || order.status === 'Terkirim') && (
            <ErrorBoundary areaName="Bukti Pengiriman">
              <DeliveryProofCard
                orderId={order.id_order}
                status={order.status}
                proof={order.proof}
                driverName={order.nama_driver}
                logs={order.logs}
                compact
                onNotify={onNotify}
              />
            </ErrorBoundary>
          )}

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Riwayat Status Pengiriman
            </h4>
            <ol className="mt-3 space-y-3">
              {(order.logs || []).map((log) => (
                <li key={log.id_log} className="flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.status}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        oleh {log.oleh_user}
                      </span>
                    </div>
                    {log.catatan && (
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{log.catatan}</p>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {formatTanggalWaktu(log.waktu)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
