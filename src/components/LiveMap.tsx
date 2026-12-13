import L from 'leaflet';
import {Crosshair} from 'lucide-react';
import {useEffect, useRef} from 'react';
import {fmt, formatWaktu, toSafeNumber} from '../services/api';
import type {DriverLocation, OrderRecord, PublicTrackedOrder} from '../types/sikurir';

interface LiveMapProps {
  drivers?: DriverLocation[];
  orders?: Array<OrderRecord | PublicTrackedOrder>;
  heightClass?: string;
  emptyMessage?: string;
}

function createDriverIcon(online: boolean, label: string) {
  const bg = online ? '#1D4ED8' : '#64748B';
  const ring = online ? '#DBEAFE' : '#E2E8F0';
  return L.divIcon({
    className: 'sikurir-map-marker',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${bg};color:#fff;padding:4px 8px;border-radius:8px;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 10px rgba(15,23,42,0.22);border:2px solid #fff;">
        ${label}
      </div>
      <div style="width:14px;height:14px;border-radius:9999px;background:${bg};border:3px solid ${ring};margin-top:3px;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createOrderIcon(orderId: string, status: string) {
  const color =
    status === 'Terkirim'
      ? '#16A34A'
      : status === 'Gagal'
      ? '#DC2626'
      : status === 'Dalam Perjalanan'
      ? '#D97706'
      : '#334155';
  return L.divIcon({
    className: 'sikurir-order-marker',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:#fff;color:#0F172A;padding:3px 7px;border-radius:6px;font-size:10px;font-weight:600;font-family:monospace;white-space:nowrap;border:1.5px solid ${color};box-shadow:0 2px 6px rgba(15,23,42,0.16);">
        ${orderId}
      </div>
      <div style="width:10px;height:10px;transform:rotate(45deg);background:${color};margin-top:-3px;border:1.5px solid #fff;"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export function LiveMap({
  drivers = [],
  orders = [],
  heightClass = 'h-80 lg:h-[440px]',
  emptyMessage,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFittedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [-6.2088, 106.8456],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  const safeDrivers = Array.isArray(drivers) ? drivers : [];
  const safeOrders = Array.isArray(orders) ? orders : [];

  const getValidPoint = (latVal: unknown, lngVal: unknown): [number, number] | null => {
    const lat = toSafeNumber(latVal);
    const lng = toSafeNumber(lngVal);
    if (lat === null || lng === null) return null;
    if (lat === 0 && lng === 0) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return [lat, lng];
  };

  const fitBoundsToMarkers = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = [];
    safeDrivers.forEach((d) => {
      const pt = d ? getValidPoint(d.lat, d.lng) : null;
      if (pt) pts.push(pt);
    });
    safeOrders.forEach((o) => {
      const pt = o ? getValidPoint(o.lat, o.lng) : null;
      if (pt) pts.push(pt);
    });
    if (pts.length === 1) {
      map.setView(pts[0], 14, {animate: true});
    } else if (pts.length > 1) {
      map.fitBounds(L.latLngBounds(pts), {padding: [42, 42], maxZoom: 15});
    }
  };

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    let validCount = 0;

    safeOrders.forEach((order) => {
      if (!order) return;
      const pt = getValidPoint(order.lat, order.lng);
      if (!pt) return;
      validCount += 1;
      const marker = L.marker(pt, {
        icon: createOrderIcon(order.id_order || '-', order.status || 'Menunggu'),
      });
      marker.bindPopup(
        `<div style="min-width:190px;font-family:sans-serif;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;margin-bottom:2px;">${order.id_order || '-'} (${order.status || '-'})</div>
          <div style="color:#334155;font-weight:600;">${order.nama_customer || ''}</div>
          <div style="color:#475569;margin-top:3px;">${order.alamat_tujuan || '-'}</div>
        </div>`
      );
      marker.addTo(group);
    });

    safeDrivers.forEach((drv) => {
      if (!drv) return;
      const pt = getValidPoint(drv.lat, drv.lng);
      if (!pt) return;
      validCount += 1;
      const [lat, lng] = pt;
      const label = drv.nama_driver || drv.id_driver || 'Driver';
      const marker = L.marker(pt, {
        icon: createDriverIcon(Boolean(drv.status_online), label),
      });
      marker.bindPopup(
        `<div style="min-width:180px;font-family:sans-serif;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;">${label}</div>
          <div style="margin-top:2px;">Status: <strong>${drv.status_online ? 'Online' : 'Offline'}</strong></div>
          <div style="color:#64748B;margin-top:2px;">Update GPS: ${formatWaktu(drv.waktu_update || '')}</div>
          <div style="color:#64748B;font-family:monospace;font-size:11px;">${fmt(lat, 5)}, ${fmt(lng, 5)}</div>
        </div>`
      );
      marker.addTo(group);
    });

    if (!hasFittedRef.current && validCount > 0) {
      fitBoundsToMarkers();
      hasFittedRef.current = true;
    }
  }, [drivers, orders]);

  const hasPoints =
    safeDrivers.some((d) => Boolean(d && getValidPoint(d.lat, d.lng))) ||
    safeOrders.some((o) => Boolean(o && getValidPoint(o.lat, o.lng)));

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      {hasPoints && (
        <button
          type="button"
          onClick={fitBoundsToMarkers}
          className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 cursor-pointer"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span>Pusatkan Peta</span>
        </button>
      )}
      {!hasPoints && emptyMessage && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-50/80 p-6 text-center dark:bg-slate-950/80">
          <p className="max-w-sm text-sm text-slate-600 dark:text-slate-300">{emptyMessage}</p>
        </div>
      )}
    </div>
  );
}
