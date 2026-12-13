import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileDown,
  History,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  Power,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, FormEvent} from 'react';
import {
  buildGoogleMapsUrl,
  compressImageToDataUrl,
  fmt,
  formatTanggalWaktu,
  formatWaktu,
  siKurirApi,
  toSafeNumber,
} from '../services/api';
import type {AuthSession, DriverLocation, OrderRecord} from '../types/sikurir';
import {downloadWaybillPdf} from '../utils/waybillPdf';
import {LiveMap} from './LiveMap';
import {OrderDetailModal} from './OrderDetailModal';
import {StatusLabel} from './StatusLabel';
import {WhatsAppLink} from './WhatsAppLink';

interface DriverViewProps {
  session: AuthSession;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function DriverView({session, onNotify}: DriverViewProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [myLocation, setMyLocation] = useState<DriverLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string>('-');
  const [activeTab, setActiveTab] = useState<'aktif' | 'riwayat'>('aktif');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string>('');
  const [pdfBusyOrderId, setPdfBusyOrderId] = useState<string>('');
  const [pdfError, setPdfError] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>(session.namaPerusahaan || 'SiKurir');
  const [companyPhone, setCompanyPhone] = useState<string>('');

  // Modal Bukti Pengiriman
  const [proofOrder, setProofOrder] = useState<OrderRecord | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [proofPhoto, setProofPhoto] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [proofLoading, setProofLoading] = useState(false);

  // Modal Gagal
  const [failOrder, setFailOrder] = useState<OrderRecord | null>(null);
  const [failReason, setFailReason] = useState('');
  const [failLoading, setFailLoading] = useState(false);

  const gpsStatusRef = useRef({lat: -6.1972, lng: 106.8231});

  const loadData = useCallback(async () => {
    try {
      const [ordRes, locRes, setupRes] = await Promise.all([
        siKurirApi.getOrders(session.token),
        siKurirApi.getDriverLocations(session.token),
        siKurirApi.getSetupStatus(),
      ]);
      if (!ordRes.success) {
        setLoadError(ordRes.message || 'Gagal memuat daftar tugas driver.');
      } else {
        setLoadError('');
        if (Array.isArray(ordRes.data)) {
          setOrders(ordRes.data.filter(Boolean));
        }
      }
      if (locRes.success && Array.isArray(locRes.data)) {
        const firstLoc = locRes.data[0];
        if (firstLoc) {
          const safeLat = toSafeNumber(firstLoc.lat);
          const safeLng = toSafeNumber(firstLoc.lng);
          setMyLocation({
            ...firstLoc,
            lat: safeLat ?? Number.NaN,
            lng: safeLng ?? Number.NaN,
            status_online: Boolean(firstLoc.status_online),
          });
          if (safeLat !== null && safeLng !== null && (safeLat !== 0 || safeLng !== 0)) {
            gpsStatusRef.current = {lat: safeLat, lng: safeLng};
          }
        } else {
          setMyLocation(null);
        }
      }
      if (setupRes.success && setupRes.data) {
        if (setupRes.data.namaPerusahaan) {
          setCompanyName(setupRes.data.namaPerusahaan);
        }
        if (setupRes.data.noHpPerusahaan !== undefined) {
          setCompanyPhone(setupRes.data.noHpPerusahaan);
        }
      }
      setLastUpdated(
        new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal menghubungi server.');
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 7000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Terkirim' && o.status !== 'Gagal'),
    [orders]
  );
  const historyOrders = useMemo(
    () => orders.filter((o) => o.status === 'Terkirim' || o.status === 'Gagal'),
    [orders]
  );
  const hasInTransit = useMemo(
    () => orders.some((o) => o.status === 'Dalam Perjalanan'),
    [orders]
  );

  // Kirim lokasi GPS otomatis setiap 20 detik ketika ada pesanan berstatus "Dalam Perjalanan"
  const sendCurrentGps = useCallback(
    async (simulateStep = false) => {
      const online = myLocation?.status_online ?? true;
      if (simulateStep) {
        const baseLat = toSafeNumber(gpsStatusRef.current?.lat) ?? -6.1972;
        const baseLng = toSafeNumber(gpsStatusRef.current?.lng) ?? 106.8231;
        const nextLat = baseLat + (Math.random() - 0.45) * 0.0025;
        const nextLng = baseLng + (Math.random() - 0.45) * 0.0025;
        gpsStatusRef.current = {lat: nextLat, lng: nextLng};
        const res = await siKurirApi.updateLocation(session.token, nextLat, nextLng, online);
        if (res.success && res.data) {
          const safeLat = toSafeNumber(res.data.lat);
          const safeLng = toSafeNumber(res.data.lng);
          setMyLocation({
            ...res.data,
            lat: safeLat ?? nextLat,
            lng: safeLng ?? nextLng,
          });
          onNotify('Koordinat GPS diperbarui (Simulasi lapangan).');
        }
        return;
      }

      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const {latitude, longitude} = pos.coords;
            gpsStatusRef.current = {lat: latitude, lng: longitude};
            const res = await siKurirApi.updateLocation(
              session.token,
              latitude,
              longitude,
              online
            );
            if (res.success && res.data) {
              setMyLocation(res.data);
            }
          },
          async () => {
            // Fallback jika izin GPS ditolak saat pengujian di desktop
            const {lat, lng} = gpsStatusRef.current;
            await siKurirApi.updateLocation(session.token, lat, lng, online);
          },
          {enableHighAccuracy: true, timeout: 8000}
        );
      }
    },
    [myLocation?.status_online, onNotify, session.token]
  );

  useEffect(() => {
    if (!hasInTransit) return;
    void sendCurrentGps(false);
    const gpsTimer = window.setInterval(() => {
      void sendCurrentGps(false);
    }, 20000);
    return () => window.clearInterval(gpsTimer);
  }, [hasInTransit, sendCurrentGps]);

  const handleToggleOnline = async () => {
    const nextOnline = !(myLocation?.status_online ?? false);
    try {
      const res = await siKurirApi.toggleDriverOnline(session.token, nextOnline);
      if (res.success && res.data) {
        setMyLocation(res.data);
        onNotify(res.message);
      } else {
        onNotify(res.message, 'error');
      }
    } catch {
      onNotify('Gagal mengubah status online.', 'error');
    }
  };

  const handleQuickStatus = async (order: OrderRecord, nextStatus: 'Diambil' | 'Dalam Perjalanan') => {
    setActionBusyId(order.id_order);
    try {
      const res = await siKurirApi.updateStatus(session.token, order.id_order, nextStatus);
      if (res.success) {
        onNotify(res.message);
        await loadData();
      } else {
        onNotify(res.message, 'error');
      }
    } catch {
      onNotify('Gagal memperbarui status pesanan.', 'error');
    } finally {
      setActionBusyId('');
    }
  };

  const handleDownloadPdf = async (order: OrderRecord) => {
    setPdfError('');
    setPdfBusyOrderId(order.id_order);
    try {
      const filename = await downloadWaybillPdf(order, {
        companyName,
        companyPhone,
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

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 1024, 0.7);
      setProofPhoto(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
    }
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!proofOrder || !recipientName.trim()) return;
    setProofLoading(true);
    try {
      const res = await siKurirApi.uploadProof(
        session.token,
        proofOrder.id_order,
        recipientName.trim(),
        proofPhoto,
        proofNote.trim()
      );
      if (res.success) {
        onNotify(res.message);
        setProofOrder(null);
        setRecipientName('');
        setProofPhoto('');
        setProofNote('');
        await loadData();
      } else {
        onNotify(res.message, 'error');
      }
    } catch {
      onNotify('Gagal mengunggah bukti pengiriman.', 'error');
    } finally {
      setProofLoading(false);
    }
  };

  const handleSubmitFail = async (e: FormEvent) => {
    e.preventDefault();
    if (!failOrder || !failReason.trim()) return;
    setFailLoading(true);
    try {
      const res = await siKurirApi.updateStatus(
        session.token,
        failOrder.id_order,
        'Gagal',
        failReason.trim()
      );
      if (res.success) {
        onNotify(res.message);
        setFailOrder(null);
        setFailReason('');
        await loadData();
      } else {
        onNotify(res.message, 'error');
      }
    } catch {
      onNotify('Gagal melaporkan kendala pengiriman.', 'error');
    } finally {
      setFailLoading(false);
    }
  };

  const isOnline = myLocation?.status_online ?? false;
  const displayedOrders = activeTab === 'aktif' ? activeOrders : historyOrders;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-24 lg:pb-8">
      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
        >
          {loadError}
        </div>
      )}
      {pdfError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
        >
          {pdfError}
        </div>
      )}
      {/* Status Driver & Kontrol GPS */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Status Kesiapan Driver · Terakhir diperbarui {lastUpdated}
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {session.user.nama}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {activeOrders.length} tugas aktif · {historyOrders.length} selesai/riwayat
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleOnline}
              className={`inline-flex min-h-[48px] items-center gap-2.5 rounded-xl px-5 py-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isOnline
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Power className="h-4 w-4" />
              <span>{isOnline ? 'Status: Online' : 'Status: Offline'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Navigation className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>
                {hasInTransit
                  ? 'Pelacakan GPS otomatis aktif setiap 20 detik saat Dalam Perjalanan.'
                  : 'GPS otomatis aktif saat status tugas Dalam Perjalanan.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void sendCurrentGps(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer whitespace-nowrap"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Simulasi Kirim GPS</span>
              </button>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Segarkan</span>
              </button>
            </div>
          </div>
        </div>

        {/* Peta Mini Driver */}
        <div className="lg:col-span-5">
          <LiveMap
            drivers={myLocation ? [myLocation] : []}
            orders={activeOrders}
            heightClass="h-48 lg:h-full min-h-[192px]"
            emptyMessage="Posisi Anda dan titik tujuan aktif akan tampil di sini."
          />
        </div>
      </div>

      {/* Tab Tugas Aktif vs Riwayat */}
      <div className="flex items-center justify-between gap-4">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('aktif')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'aktif'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            <span>Tugas Aktif ({activeOrders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('riwayat')}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'riwayat'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <History className="h-4 w-4" />
            <span>Riwayat ({historyOrders.length})</span>
          </button>
        </div>

        {myLocation && (
          <span className="hidden font-mono text-xs text-slate-500 dark:text-slate-400 sm:inline">
            GPS:{' '}
            {toSafeNumber(myLocation?.lat) !== null && toSafeNumber(myLocation?.lng) !== null
              ? `${fmt(myLocation?.lat, 5)}, ${fmt(myLocation?.lng, 5)}`
              : 'Belum tersedia'}{' '}
            · {formatWaktu(myLocation?.waktu_update || '')}
          </span>
        )}
      </div>

      {/* Daftar Kartu Tugas */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : displayedOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Truck className="mx-auto h-9 w-9 text-slate-400" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            {activeTab === 'aktif'
              ? 'Belum ada tugas pengantaran aktif'
              : 'Belum ada riwayat pengantaran'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tugas baru dari Admin Perusahaan akan muncul otomatis dalam beberapa detik.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {displayedOrders.map((order) => {
            const busy = actionBusyId === order.id_order;
            return (
              <article
                key={order.id_order}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {order?.id_order || '-'}
                        </span>
                        <StatusLabel status={order?.status || 'Menunggu'} compact />
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                        {order?.nama_customer || '-'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      Detail
                    </button>
                  </div>

                  <div className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      <span>{order?.alamat_tujuan || '-'}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">Barang:</strong>{' '}
                      {order?.daftar_barang || '-'}
                    </p>
                    {order?.catatan && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Catatan: {order.catatan}
                      </p>
                    )}
                  </div>

                  {/* Aksi Kontak & Rute Maps */}
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <a
                      href={order?.no_hp_customer ? `tel:${order.no_hp_customer}` : '#'}
                      onClick={(e) => {
                        if (!order?.no_hp_customer) {
                          e.preventDefault();
                          onNotify('Nomor telepon customer belum tersedia.', 'error');
                        }
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Phone className="h-4 w-4" />
                      <span>Telepon</span>
                    </a>
                    <WhatsAppLink
                      phone={order?.no_hp_customer || ''}
                      message={`Halo ${order?.nama_customer || 'Customer'}, saya ${session.user.nama} dari SiKurir akan mengantarkan pesanan ${order?.id_order || ''}.`}
                      recipientLabel={`Customer ${order?.nama_customer || ''}`}
                      onInvalidPhone={(msg) => onNotify(msg, 'error')}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>WhatsApp</span>
                    </WhatsAppLink>
                    <a
                      href={buildGoogleMapsUrl(order?.lat, order?.lng, order?.alamat_tujuan)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Rute Maps</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={pdfBusyOrderId === order.id_order}
                    onClick={() => void handleDownloadPdf(order)}
                    className="mt-2 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <FileDown className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    <span>
                      {pdfBusyOrderId === order.id_order
                        ? 'Membuat PDF...'
                        : 'Unduh Surat Jalan (PDF)'}
                    </span>
                  </button>
                </div>

                {/* Tombol Besar Satu-Tap untuk Driver */}
                {activeTab === 'aktif' && (
                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    {order.status === 'Menunggu' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(order, 'Diambil')}
                        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <PackageCheck className="h-5 w-5" />
                        <span>{busy ? 'Memproses...' : 'Ambil Barang di Gudang'}</span>
                      </button>
                    )}

                    {order.status === 'Diambil' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickStatus(order, 'Dalam Perjalanan')}
                        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Truck className="h-5 w-5" />
                        <span>{busy ? 'Memproses...' : 'Mulai Pengiriman Sekarang'}</span>
                      </button>
                    )}

                    {order.status === 'Dalam Perjalanan' && (
                      <div className="grid gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => {
                            setProofOrder(order);
                            setRecipientName('');
                            setProofPhoto('');
                            setProofNote('');
                          }}
                          className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 sm:col-span-2 cursor-pointer"
                        >
                          <CheckCircle2 className="h-5 w-5" />
                          <span>Terkirim &amp; Bukti</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFailOrder(order);
                            setFailReason('');
                          }}
                          className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
                        >
                          <AlertTriangle className="h-4 w-4" />
                          <span>Gagal</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'riwayat' && (
                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {order.proof
                      ? `Diterima oleh ${order.proof.nama_penerima} · ${formatTanggalWaktu(order.proof.waktu)}`
                      : `Diperbarui ${formatTanggalWaktu(order.diperbarui_pada)}`}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Bottom Nav Mobile khusus Driver */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-2 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden pb-safe">
        <button
          type="button"
          onClick={() => setActiveTab('aktif')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'aktif'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ClipboardList className="h-5 w-5" />
          <span>Tugas Hari Ini</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('riwayat')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'riwayat'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <History className="h-5 w-5" />
          <span>Riwayat</span>
        </button>
      </nav>

      {/* Modal Unggah Bukti Pengiriman */}
      {proofOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleSubmitProof}
            className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Konfirmasi Barang Terkirim
              </h3>
              <button
                type="button"
                onClick={() => setProofOrder(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
              {proofOrder.id_order} · {proofOrder.nama_customer}
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nama Penerima Barang (Wajib)
                </label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Contoh: Ibu Sari / Satpam Gudang"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Foto Bukti Pengiriman (Kamera / Galeri)
                </label>
                <label className="mt-1.5 flex min-h-[100px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800/60">
                  {proofPhoto ? (
                    <div className="space-y-1.5">
                      <img
                        src={proofPhoto}
                        alt="Pratinjau bukti"
                        className="mx-auto max-h-36 rounded-lg object-contain"
                      />
                      <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        Siap diunggah (~{Math.max(1, Math.round((proofPhoto.length * 0.75) / 1024))} KB · maks. 1024px)
                      </div>
                    </div>
                  ) : (
                    <>
                      <Camera className="h-6 w-6 text-slate-400" />
                      <span className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                        Ketuk untuk ambil foto atau pilih gambar
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-400">
                        Kompresi otomatis maks. 1024px (JPEG 70%)
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handlePhotoChange(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Catatan Driver (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Contoh: Diletakkan di pos satpam sesuai arahan penerima"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setProofOrder(null)}
                className="min-h-[46px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={proofLoading}
                className="min-h-[46px] flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {proofLoading ? 'Menyimpan...' : 'Simpan & Selesai'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Alasan Gagal */}
      {failOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleSubmitFail}
            className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Laporkan Pengiriman Gagal
              </h3>
              <button
                type="button"
                onClick={() => setFailOrder(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
              {failOrder.id_order} · {failOrder.nama_customer}
            </p>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Alasan Kegagalan (Wajib Diisi)
              </label>
              <textarea
                required
                rows={3}
                value={failReason}
                onChange={(e) => setFailReason(e.target.value)}
                placeholder="Contoh: Lokasi tutup, penerima tidak dapat dihubungi, alamat tidak ditemukan"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setFailOrder(null)}
                className="min-h-[46px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={failLoading}
                className="min-h-[46px] flex-1 rounded-xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {failLoading ? 'Mengirim...' : 'Kirim Laporan Gagal'}
              </button>
            </div>
          </form>
        </div>
      )}

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        companyName={companyName}
        companyPhone={companyPhone}
        onNotify={onNotify}
      />
    </div>
  );
}
