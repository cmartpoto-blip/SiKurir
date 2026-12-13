import {Check, Copy, FileDown, MessageCircle, QrCode, X} from 'lucide-react';
import QRCode from 'qrcode';
import {useEffect, useState} from 'react';
import {buildTrackingLink} from '../services/api';
import type {OrderRecord} from '../types/sikurir';
import {downloadWaybillPdf} from '../utils/waybillPdf';
import {WhatsAppLink} from './WhatsAppLink';

interface QrOrderModalProps {
  order: OrderRecord | null;
  companyName?: string;
  companyPhone?: string;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function QrOrderModal({
  order,
  companyName = 'SiKurir',
  companyPhone = '',
  onClose,
  onNotify,
}: QrOrderModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const trackingUrl = order ? buildTrackingLink(order.token_lacak) : '';

  useEffect(() => {
    if (!trackingUrl) return;
    let active = true;
    QRCode.toDataURL(trackingUrl, {
      width: 260,
      margin: 2,
      color: {dark: '#0F172A', light: '#FFFFFF'},
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [trackingUrl]);

  useEffect(() => {
    setPdfError('');
    setDownloadingPdf(false);
  }, [order?.id_order]);

  if (!order) return null;

  const waMessage = `Halo ${order.nama_customer}, pesanan ${order.id_order} (${order.daftar_barang}) dari ${companyName} siap dipantau. Klik link ini untuk melihat status & posisi pengiriman Anda tanpa perlu login:\n${trackingUrl}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopied(true);
      onNotify('Link pelacakan customer berhasil disalin.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Gagal menyalin link.', 'error');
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
      onNotify(`Surat Jalan ${filename} berhasil diunduh.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membuat PDF Surat Jalan.';
      setPdfError(msg);
      onNotify(msg, 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Link &amp; QR Lacak Customer
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-950">
          <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
            {order.id_order}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {order.nama_customer} · {order.no_hp_customer}
          </div>

          <div className="mx-auto mt-3 flex h-56 w-56 items-center justify-center rounded-xl border border-slate-200 bg-white p-2">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR Lacak ${order.id_order}`} className="h-full w-full" />
            ) : (
              <span className="text-xs text-slate-400">Membuat QR Code...</span>
            )}
          </div>

          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            Cetak QR ini di surat jalan atau kirim tautan ke WhatsApp customer agar mereka dapat memantau paket tanpa login.
          </p>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 break-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {trackingUrl}
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Link Tersalin' : 'Salin Link'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer"
          >
            <FileDown className="h-4 w-4 shrink-0" />
            <span>{downloadingPdf ? 'Membuat PDF...' : 'Unduh Surat Jalan (PDF)'}</span>
          </button>

          <WhatsAppLink
            phone={order.no_hp_customer}
            message={waMessage}
            recipientLabel={`Customer ${order.nama_customer}`}
            onInvalidPhone={(msg) => onNotify(msg, 'error')}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 sm:col-span-2"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Kirim ke WhatsApp Customer</span>
          </WhatsAppLink>
        </div>

        {pdfError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {pdfError}
          </div>
        )}
      </div>
    </div>
  );
}
