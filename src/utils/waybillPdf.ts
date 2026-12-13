import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import {buildTrackingLink, formatTanggalWaktu} from '../services/api';
import type {OrderRecord} from '../types/sikurir';

export interface WaybillPdfOptions {
  companyName?: string;
  companyPhone?: string;
}

export interface GeneratedWaybillPdf {
  doc: jsPDF;
  filename: string;
  trackingUrl: string;
  hasQr: boolean;
}

export function sanitizePdfFilenamePart(value: string): string {
  return String(value || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_');
}

export async function generateWaybillPdfDoc(
  order: OrderRecord | null | undefined,
  options: WaybillPdfOptions = {}
): Promise<GeneratedWaybillPdf> {
  if (!order || !String(order.id_order || '').trim()) {
    throw new Error('Data pesanan belum termuat atau tidak lengkap untuk membuat PDF.');
  }

  if (!String(order.nama_customer || '').trim() && !String(order.alamat_tujuan || '').trim()) {
    throw new Error('Data penerima dan alamat tujuan pesanan belum lengkap.');
  }

  const companyName = String(options.companyName || 'SiKurir').trim() || 'SiKurir';
  const companyPhone = String(options.companyPhone || '').trim();
  const trackingUrl = order.token_lacak ? buildTrackingLink(order.token_lacak) : '';

  let qrDataUrl = '';
  if (trackingUrl) {
    try {
      qrDataUrl = await QRCode.toDataURL(trackingUrl, {
        width: 240,
        margin: 1,
        color: {dark: '#0F172A', light: '#FFFFFF'},
      });
    } catch {
      throw new Error('Gagal membuat QR Code link pelacakan untuk PDF Surat Jalan.');
    }
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 16;

  // Header Perusahaan & Identitas Surat Jalan
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(companyName, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Telp / WA Perusahaan: ${companyPhone || '-'}`, margin, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('SURAT JALAN PENGIRIMAN', pageW - margin, y, {align: 'right'});

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(order.id_order, pageW - margin, y + 6, {align: 'right'});

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tanggal: ${order.tanggal || '-'}`, pageW - margin, y + 11, {align: 'right'});

  y += 16;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 7;

  // Info Customer + Driver + Catatan (kiri) & QR Code (kanan)
  const qrSize = 34;
  const infoMaxW = qrDataUrl ? contentW - qrSize - 10 : contentW;
  const infoStartY = y;

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('KEPADA / PENERIMA (CUSTOMER)', margin, y);
  y += 5;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const custNameLines = doc.splitTextToSize(order.nama_customer || '-', infoMaxW) as string[];
  doc.text(custNameLines, margin, y);
  y += custNameLines.length * 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No. HP / WA: ${order.no_hp_customer || '-'}`, margin, y);
  y += 5;

  const addrLines = doc.splitTextToSize(
    `Alamat Tujuan: ${order.alamat_tujuan || '-'}`,
    infoMaxW
  ) as string[];
  doc.text(addrLines, margin, y);
  y += addrLines.length * 4.6 + 2;

  const driverText = `Driver Bertugas: ${order.nama_driver || 'Belum ditugaskan'}${
    order.hp_driver ? ` (${order.hp_driver})` : ''
  }`;
  const driverLines = doc.splitTextToSize(driverText, infoMaxW) as string[];
  doc.text(driverLines, margin, y);
  y += driverLines.length * 4.6 + 1.5;

  const noteText = `Catatan: ${order.catatan ? order.catatan : 'Tidak ada catatan khusus.'}`;
  const noteLines = doc.splitTextToSize(noteText, infoMaxW) as string[];
  doc.text(noteLines, margin, y);
  y += noteLines.length * 4.5 + 2;

  if (qrDataUrl) {
    const qrX = pageW - margin - qrSize;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(qrX - 1.5, infoStartY - 1.5, qrSize + 3, qrSize + 10);
    doc.addImage(qrDataUrl, 'PNG', qrX, infoStartY, qrSize, qrSize);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Scan QR untuk lacak', qrX + qrSize / 2, infoStartY + qrSize + 4.5, {
      align: 'center',
    });
    if (order.token_lacak) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(order.token_lacak, qrX + qrSize / 2, infoStartY + qrSize + 7.5, {
        align: 'center',
      });
    }
  }

  y = Math.max(y + 4, infoStartY + qrSize + 13);

  // Tabel Daftar Barang
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('DAFTAR BARANG YANG DIKIRIM', margin, y);
  y += 4;

  const rows =
    order.items && order.items.length > 0
      ? order.items.map((it, i) => ({
          no: String(i + 1),
          nama: String(it.nama_barang || '-'),
          qty: String(it.qty ?? 1),
          satuan: String(it.satuan || '-'),
        }))
      : [
          {
            no: '1',
            nama: String(order.daftar_barang || '-'),
            qty: '1',
            satuan: 'paket',
          },
        ];

  const colNo = 12;
  const colQty = 20;
  const colSat = 28;
  const colNama = contentW - colNo - colQty - colSat;

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(margin, topY, contentW, 8, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('No', margin + 3, topY + 5.4);
    doc.text('Nama Barang', margin + colNo + 2, topY + 5.4);
    doc.text('Qty', margin + colNo + colNama + colQty - 3, topY + 5.4, {align: 'right'});
    doc.text('Satuan', margin + colNo + colNama + colQty + 3, topY + 5.4);
    return topY + 8;
  };

  y = drawTableHeader(y);

  rows.forEach((row) => {
    const nameLines = doc.splitTextToSize(row.nama, colNama - 4) as string[];
    const rowH = Math.max(8, nameLines.length * 4.5 + 3.5);
    if (y + rowH > pageH - 54) {
      doc.addPage();
      y = drawTableHeader(16);
    }
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentW, rowH);
    doc.line(margin + colNo, y, margin + colNo, y + rowH);
    doc.line(margin + colNo + colNama, y, margin + colNo + colNama, y + rowH);
    doc.line(margin + colNo + colNama + colQty, y, margin + colNo + colNama + colQty, y + rowH);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(row.no, margin + 3, y + 5.3);
    doc.text(nameLines, margin + colNo + 2, y + 5.3);
    doc.text(row.qty, margin + colNo + colNama + colQty - 3, y + 5.3, {align: 'right'});
    doc.text(row.satuan, margin + colNo + colNama + colQty + 3, y + 5.3);
    y += rowH;
  });

  y += 10;
  if (y > pageH - 52) {
    doc.addPage();
    y = 20;
  }

  // Kolom Tanda Tangan Pengirim & Penerima
  const sigBoxW = (contentW - 12) / 2;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.rect(margin, y, sigBoxW, 34);
  doc.rect(margin + sigBoxW + 12, y, sigBoxW, 34);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Pengirim / Hormat Kami,', margin + sigBoxW / 2, y + 6, {align: 'center'});
  doc.text('Penerima Barang,', margin + sigBoxW + 12 + sigBoxW / 2, y + 6, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `( ${order.dibuat_oleh || companyName} )`,
    margin + sigBoxW / 2,
    y + 29,
    {align: 'center'}
  );
  doc.text(
    '( Nama Jelas & Tanda Tangan )',
    margin + sigBoxW + 12 + sigBoxW / 2,
    y + 29,
    {align: 'center'}
  );

  // Footer info pelacakan
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dokumen Surat Jalan · ${companyName} · Dibuat ${formatTanggalWaktu(new Date().toISOString())}`,
    margin,
    pageH - 13
  );
  if (trackingUrl) {
    doc.text(`Link Pelacakan Customer: ${trackingUrl}`, margin, pageH - 8.5);
  }

  const filename = `SuratJalan_${sanitizePdfFilenamePart(order.id_order)}.pdf`;
  return {doc, filename, trackingUrl, hasQr: Boolean(qrDataUrl)};
}

export async function downloadWaybillPdf(
  order: OrderRecord | null | undefined,
  options: WaybillPdfOptions = {}
): Promise<string> {
  const {doc, filename} = await generateWaybillPdfDoc(order, options);
  doc.save(filename);
  return filename;
}
