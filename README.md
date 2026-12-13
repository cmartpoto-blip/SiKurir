# SiKurir — Koordinasi Pengantaran Barang

SiKurir adalah aplikasi web statis (React + Vite + PWA) untuk koordinasi pengantaran barang antara **Admin Perusahaan**, **Driver**, dan **Customer** (pelacakan pengiriman langsung tanpa perlu login). Seluruh data disimpan di **Google Sheets** dan bukti foto di **Google Drive** melalui **Google Apps Script Web App**, tanpa server backend tambahan (`Express` / `server.ts`).

---

## 1. Persiapan Backend Google Apps Script

1. Buka [sheets.new](https://sheets.new) untuk membuat Google Spreadsheet kosong.
2. Di Spreadsheet tersebut, buka menu **Extensions → Apps Script**.
3. Hapus kode bawaan editor lalu tempel seluruh isi file `apps-script/Code.gs` dari repositori ini, kemudian simpan (`Ctrl+S`).
4. Pilih fungsi **`setupSheets`** di toolbar atas editor Apps Script lalu klik **Run** (berikan izin akses Google Sheets & Google Drive). Fungsi ini membuat 8 sheet kosong lengkap dengan baris header tanpa data contoh.
5. Klik **Deploy → New deployment**:
   - **Type**: `Web app`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Klik **Deploy**, lalu salin **Web app URL** yang berakhiran `/exec`. URL inilah yang akan diisi ke variabel `VITE_API_URL`.

> **Penting:** Setiap kali Anda mengubah kode di `apps-script/Code.gs`, pilih **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy** agar perubahan aktif di URL `/exec`.

---

## 2. Cara Mengisi `VITE_API_URL`

Jangan pernah melakukan *commit* file `.env`, `.env.local`, atau URL Apps Script asli ke dalam repositori Git.

### A. Untuk Pengembangan Lokal
Salin `.env.example` menjadi `.env` (atau `.env.local`):

```bash
cp .env.example .env.local
```

Lalu isi nilai `VITE_API_URL` dengan URL Web App Apps Script Anda:

```env
VITE_API_URL=https://script.google.com/macros/s/ID_DEPLOYMENT_ANDA/exec
VITE_BASE=/
```

### B. Untuk GitHub Pages (GitHub Actions)
1. Buka repositori Anda di GitHub.
2. Masuk ke **Settings → Secrets and variables → Actions**.
3. Pada tab **Secrets** (atau **Variables**), klik **New repository secret**:
   - **Name**: `VITE_API_URL`
   - **Secret / Value**: URL `/exec` Google Apps Script Anda.
4. *(Opsional)* Jika Anda ingin menentukan base path khusus secara manual (misalnya untuk custom domain menggunakan `/`), tambahkan Repository Variable bernama `VITE_BASE`. Secara default, workflow otomatis menyesuaikan `VITE_BASE` dengan nama repositori (`/NAMA-REPO/`), atau `/` untuk repositori `<username>.github.io`.

---

## 3. Cara Menjalankan di Lokal

Pastikan **Node.js 20+** sudah terpasang, lalu jalankan:

```bash
# 1. Pasang seluruh dependensi
npm install

# 2. Jalankan server pengembangan Vite (port 3000)
npm run dev
```

Buka browser ke `http://localhost:3000`.

### Menguji Build Produksi & Base Path GitHub Pages di Lokal

Untuk memastikan seluruh aset, ikon PWA, `manifest.json`, service worker, dan routing query string (`?lacak=...`) bekerja dengan base path repositori (misalnya `/sikurir/`):

```bash
# Build produksi dengan base path repo
VITE_BASE=/sikurir/ npm run build

# Jalankan pratinjau produksi lokal
VITE_BASE=/sikurir/ npm run preview
```

Lalu buka `http://localhost:4173/sikurir/`.

---

## 4. Cara Deploy ke GitHub Pages

Proyek ini sudah dilengkapi workflow otomatis di `.github/workflows/deploy.yml`.

1. Pastikan di repositori GitHub Anda menu **Settings → Pages → Build and deployment → Source** sudah dipilih **GitHub Actions**.
2. Pastikan Secret/Variable **`VITE_API_URL`** sudah diisi di **Settings → Secrets and variables → Actions**.
3. Lakukan *push* ke branch **`main`**:

   ```bash
   git add .
   git commit -m "Siapkan SiKurir untuk GitHub Pages"
   git push origin main
   ```

4. Pantau progres di tab **Actions** pada GitHub. Setelah job `build` dan `deploy` selesai, aplikasi dapat diakses di:

   ```text
   https://<username>.github.io/<nama-repo>/
   ```

### Catatan Routing & PWA di GitHub Pages
- Seluruh navigasi pelacakan pelanggan memakai query string (`/?lacak=TOKEN`), sehingga halaman tetap aman saat di-*refresh* tanpa konfigurasi *rewrite* server.
- File `404.html` disertakan otomatis di hasil build `dist/` untuk mengalihkan rute yang tidak ditemukan kembali ke `index.html` sambil mempertahankan query string.
- `manifest.json`, path *service worker* (`sw.js`), dan seluruh ikon PWA otomatis mengikuti `VITE_BASE`.
