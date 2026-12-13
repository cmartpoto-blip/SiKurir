import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  Truck,
} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {
  buildGoogleMapsUrl,
  formatTanggalWaktu,
  siKurirApi,
} from '../services/api';
import type {OrderStatus, PublicTrackedOrder} from '../types/sikurir';
import {DeliveryProofCard} from './DeliveryProofCard';
import {ErrorBoundary} from './ErrorBoundary';
import {LiveMap} from './LiveMap';
import {WhatsAppLink} from './WhatsAppLink';

interface PublicTrackingPageProps {
  initialToken?: string;
  initialOrder?: PublicTrackedOrder;
  initialCompanyName?: string;
  initialCompanyPhone?: string;
  lookupCredentials?: {id_order: string; last4_hp: string};
  onBack?: () => void;
}

function getStatusHeroConfig(status: OrderStatus) {
  switch (status) {
    case 'Menunggu':
      return {
        icon: Clock,
        title: 'Menunggu Penugasan / Pengambilan',
        desc: 'Pesanan sudah tercatat dan sedang disiapkan oleh tim gudang.',
        boxClass:
          'border-slate-300 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100',
        iconClass: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
      };
    case 'Diambil':
      return {
        icon: PackageCheck,
        title: 'Barang Sudah Diambil Driver',
        desc: 'Driver telah menerima barang dari gudang dan bersiap berangkat.',
        boxClass:
          'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100',
        iconClass: 'bg-amber-200/80 text-amber-900 dark:bg-amber-900 dark:text-amber-200',
      };
    case 'Dalam Perjalanan':
      return {
        icon: Truck,
        title: 'Sedang Dalam Perjalanan',
        desc: 'Driver sedang menuju lokasi tujuan Anda. Peta lokasi diperbarui otomatis.',
        boxClass:
          'border-blue-300 bg-blue-50 text-blue-950 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100',
        iconClass: 'bg-blue-200/80 text-blue-900 dark:bg-blue-900 dark:text-blue-200',
      };
    case 'Terkirim':
      return {
        icon: CheckCircle2,
        title: 'Barang Telah Terkirim',
        desc: 'Pengantaran selesai. Bukti penerimaan tertera di bawah ini.',
        boxClass:
          'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100',
        iconClass: 'bg-emerald-200/80 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200',
      };
    case 'Gagal':
      return {
        icon: AlertTriangle,
        title: 'Pengantaran Terkendala',
        desc: 'Pengiriman belum dapat diselesaikan. Silakan hubungi admin perusahaan atau driver.',
        boxClass:
          'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100',
        iconClass: 'bg-rose-200/80 text-rose-900 dark:bg-rose-900 dark:text-rose-200',
      };
  }
}

export function PublicTrackingPage({
  initialToken,
  initialOrder,
  initialCompanyName = 'SiKurir',
  initialCompanyPhone = '',
  lookupCredentials,
  onBack,
}: PublicTrackingPageProps) {
  const [order, setOrder] = useState<PublicTrackedOrder | null>(initialOrder || null);
  const [companyName, setCompanyName] = useState(initialCompanyName);
  const [companyPhone, setCompanyPhone] = useState(initialCompanyPhone);
  const [loading, setLoading] = useState(!initialOrder);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSynced, setLastSynced] = useState('-');

  const fetchLatest = useCallback(
    async (silent = false) => {
      if (!initialToken && !lookupCredentials) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await siKurirApi.trackOrder(
          initialToken
            ? {token_lacak: initialToken}
            : {
                id_order: lookupCredentials?.id_order,
                last4_hp: lookupCredentials?.last4_hp,
              }
        );
        if (!res.success || !res.data?.order) {
          setErrorMsg(res.message || 'Data pesanan tidak ditemukan.');
        } else {
          setErrorMsg('');
          setOrder(res.data.order);
          if (res.data.nama_perusahaan) setCompanyName(res.data.nama_perusahaan);
          if (res.data.perusahaan_hp !== undefined) setCompanyPhone(res.data.perusahaan_hp);
          setLastSynced(
            new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal memuat pembaruan status pengiriman.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [initialToken, lookupCredentials]
  );

  useEffect(() => {
    if (!initialOrder) {
      void fetchLatest(false);
    } else {
      setLastSynced(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }
    const timer = window.setInterval(() => {
      void fetchLatest(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [fetchLatest, initialOrder]);

  const statusHero = order ? getStatusHeroConfig(order.status) : null;
  const StatusIcon = statusHero?.icon || Clock;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-6 sm:py-8">
      {/* Bar Atas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
          )}
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pelacakan Pengiriman · {companyName}
            </div>
            <div className="text-xs font-mono text-slate-400">
              Pembaruan otomatis 10 detik · Terakhir {lastSynced}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchLatest(true)}
          disabled={refreshing || loading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      {/* Pesan Error yang Jelas di Layar */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
        >
          <div>{errorMsg}</div>
          <button
            type="button"
            onClick={() => void fetchLatest(false)}
            className="mt-3 inline-flex min-h-[40px] items-center rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
          >
            Coba Muat Ulang
          </button>
        </div>
      )}

      {loading && !order ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : order && statusHero ? (
        <div className="space-y-5">
          {/* Status Besar & Jelas */}
          <section className={`rounded-2xl border p-5 sm:p-6 ${statusHero.boxClass}`}>
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${statusHero.iconClass}`}
              >
                <StatusIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-sm font-bold tracking-tight opacity-80">
                  {order.id_order} · {order.tanggal}
                </div>
                <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                  {statusHero.title}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed opacity-90">{statusHero.desc}</p>
              </div>
            </div>
          </section>

          {/* Peta Live Driver (Hanya saat status Dalam Perjalanan) */}
          {order.status === 'Dalam Perjalanan' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Posisi Driver Saat Ini
                </h2>
                <a
                  href={buildGoogleMapsUrl(order.lat, order.lng, order.alamat_tujuan)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  Lihat Lokasi Tujuan
                </a>
              </div>
              <LiveMap
                drivers={order.driver_location ? [order.driver_location] : []}
                orders={[order]}
                heightClass="h-64 sm:h-72"
                emptyMessage="Menunggu sinyal GPS terbaru dari driver..."
              />
            </section>
          )}

          {/* Bukti Pengiriman */}
          <ErrorBoundary areaName="Bukti Penerimaan Barang">
            <DeliveryProofCard
              orderId={order.id_order}
              status={order.status}
              proof={order.proof}
              driverName={order.nama_driver}
              logs={order.logs}
              showPendingMessage
              onRefresh={() => void fetchLatest(true)}
            />
          </ErrorBoundary>

          {/* Informasi Penerima & Driver */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Tujuan Pengiriman
              </div>
              <div className="text-base font-bold text-slate-900 dark:text-white">
                {order.nama_customer}{' '}
                <span className="font-mono text-sm font-normal text-slate-500">
                  ({order.no_hp_tersamar})
                </span>
              </div>
              <div className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>{order.alamat_tujuan}</span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                <Package className="h-4 w-4" />
                <span>Barang yang Dikirim</span>
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {order.daftar_barang}
              </p>
              {order.catatan && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Catatan: {order.catatan}
                </p>
              )}
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Driver &amp; Bantuan
              </div>
              <div className="text-base font-semibold text-slate-900 dark:text-white">
                {order.nama_driver
                  ? `Driver: ${order.nama_driver}`
                  : 'Menunggu penugasan driver'}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {order.hp_driver && (
                  <>
                    <a
                      href={`tel:${order.hp_driver}`}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Phone className="h-4 w-4" />
                      <span>Telepon Driver</span>
                    </a>
                    <WhatsAppLink
                      phone={order.hp_driver}
                      message={`Halo Pak ${order.nama_driver}, saya ${order.nama_customer} menanyakan status pesanan ${order.id_order}.`}
                      recipientLabel={`Driver ${order.nama_driver}`}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>WhatsApp Driver</span>
                    </WhatsAppLink>
                  </>
                )}

                {companyPhone && (
                  <WhatsAppLink
                    phone={companyPhone}
                    message={`Halo Admin ${companyName}, saya butuh bantuan untuk pesanan ${order.id_order}.`}
                    recipientLabel={`Perusahaan (${companyName})`}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200 sm:col-span-2"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Hubungi Perusahaan ({companyName})</span>
                  </WhatsAppLink>
                )}
              </div>
            </div>
          </section>

          {/* Riwayat Perjalanan */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Riwayat Status Pengiriman
            </h2>
            <ol className="mt-4 space-y-3.5">
              {(order.logs || []).map((log) => (
                <li
                  key={log.id_log}
                  className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0 dark:border-slate-800"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {log.status}
                    </div>
                    {log.catatan && (
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {log.catatan}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {formatTanggalWaktu(log.waktu)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      ) : null}
    </div>
  );
}
