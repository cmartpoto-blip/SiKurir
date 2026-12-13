/**
 * SiKurir — Backend Google Apps Script (Code.gs)
 * Database: Google Sheets (8 Sheets, tanpa data dummy bawaan)
 * Storage Bukti Foto: Google Drive Folder ("SiKurir_Bukti_Pengiriman")
 * Keamanan: SHA-256 + Salt, Token Sesi, LockService, RBAC, Rate-Limit Pelacakan Manual
 */

const CONFIG = {
  SPREADSHEET_ID: '', // Kosongkan jika script dibuat dari Spreadsheet (Container-bound), atau isi ID Spreadsheet
  DRIVE_FOLDER_NAME: 'Bukti Pengiriman',
  LEGACY_DRIVE_FOLDER_NAME: 'SiKurir_Bukti_Pengiriman',
  PASSWORD_SALT: 'SiKurir_Salt_2026_Secure',
  TOKEN_TTL_SECONDS: 60 * 60 * 12, // 12 jam
  CACHE_TTL_SECONDS: 15,
  TRACK_MAX_FAILS: 5,
  TRACK_LOCK_SECONDS: 600, // 10 menit
};

const SHEETS = {
  USERS: 'Users',
  ORDERS: 'Orders',
  ORDER_ITEMS: 'OrderItems',
  STATUS_LOG: 'StatusLog',
  DRIVER_LOCATION: 'DriverLocation',
  PROOFS: 'Proofs',
  PENGATURAN: 'Pengaturan',
  AUDIT_LOG: 'AuditLog',
};

const VALID_STATUSES = ['Menunggu', 'Diambil', 'Dalam Perjalanan', 'Terkirim', 'Gagal'];

function getSpreadsheet_() {
  if (CONFIG.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function hashPassword_(plainText) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    CONFIG.PASSWORD_SALT + ':' + String(plainText || ''),
    Utilities.Charset.UTF_8
  );
  return raw
    .map(function (b) {
      const v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function validatePasswordStrength_(password) {
  const str = String(password || '');
  if (str.length < 8) return 'Kata sandi minimal 8 karakter.';
  if (!/[A-Za-z]/.test(str) || !/[0-9]/.test(str)) {
    return 'Kata sandi harus mengandung kombinasi huruf dan angka.';
  }
  return '';
}

function generateRandomToken_(len) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const raw = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  let out = '';
  for (let i = 0; i < (len || 12); i++) {
    const code = raw.charCodeAt(i) + (i * 7);
    out += chars.charAt(code % chars.length);
  }
  return out;
}

function maskPhone_(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length <= 4) return 'xxxx';
  const prefix = digits.slice(0, 2);
  const last4 = digits.slice(-4);
  return prefix + 'xx-xxxx-' + last4;
}

function sanitize_(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[<>]/g, '').trim();
}

function jsonOut_(success, message, data) {
  const payload = JSON.stringify({
    success: Boolean(success),
    message: String(message || ''),
    data: data === undefined ? null : data,
  });
  return ContentService.createTextOutput(payload).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = sanitize_(params.action || 'health');
    return routeAction_(action, params);
  } catch (err) {
    return jsonOut_(false, 'Terjadi kesalahan server: ' + err.message, null);
  }
}

function doPost(e) {
  try {
    let body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    const params = Object.assign({}, (e && e.parameter) || {}, body);
    const action = sanitize_(params.action || '');
    return routeAction_(action, params);
  } catch (err) {
    return jsonOut_(false, 'Payload tidak valid: ' + err.message, null);
  }
}

function routeAction_(action, params) {
  if (action === 'health') {
    const ss = getSpreadsheet_();
    if (!ss) {
      return jsonOut_(false, 'Spreadsheet tidak ditemukan. Pastikan CONFIG.SPREADSHEET_ID diisi atau script terpasang di Spreadsheet.', {
        spreadsheetConnected: false,
      });
    }
    const requiredSheets = [
      SHEETS.USERS,
      SHEETS.ORDERS,
      SHEETS.ORDER_ITEMS,
      SHEETS.STATUS_LOG,
      SHEETS.DRIVER_LOCATION,
      SHEETS.PROOFS,
      SHEETS.PENGATURAN,
      SHEETS.AUDIT_LOG,
    ];
    const missingSheets = requiredSheets.filter(function (name) {
      return !ss.getSheetByName(name);
    });
    return jsonOut_(true, 'API SiKurir terhubung ke Google Sheets', {
      timestamp: new Date().toISOString(),
      spreadsheetConnected: true,
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      missingSheets: missingSheets,
    });
  }
  if (action === 'getSetupStatus') {
    return handleGetSetupStatus_();
  }
  if (action === 'setupInitialAdmin') {
    return withLock_(function () { return handleSetupInitialAdmin_(params); });
  }
  if (action === 'login') {
    return handleLogin_(params);
  }
  if (action === 'trackOrder') {
    return handleTrackOrder_(params);
  }

  const session = verifyToken_(params.token);
  if (!session) {
    return jsonOut_(false, 'Sesi berakhir atau token tidak valid. Silakan login kembali.', null);
  }

  if (action === 'logout') {
    return handleLogout_(params.token);
  }
  if (action === 'changePassword') {
    return withLock_(function () { return handleChangePassword_(session, params); });
  }

  // Wajib ganti password sementara sebelum mengakses fitur lain
  const currentUser = sheetToObjects_(SHEETS.USERS, 'users_cache').find(function (u) { return u.id === session.id; });
  if (!currentUser || currentUser.status_aktif === false || String(currentUser.status_aktif).toLowerCase() === 'false') {
    return jsonOut_(false, 'Akun tidak aktif atau telah dihapus.', null);
  }
  if (currentUser.wajib_ganti_password === true || String(currentUser.wajib_ganti_password).toLowerCase() === 'true') {
    return jsonOut_(false, 'Anda wajib mengganti password sementara terlebih dahulu.', null);
  }

  switch (action) {
    case 'getDashboard':
      requireRole_(session, ['admin']);
      return handleGetDashboard_();
    case 'getOrders':
      return handleGetOrders_(session);
    case 'getCustomerSuggestions':
      requireRole_(session, ['admin']);
      return handleGetCustomerSuggestions_(params);
    case 'createOrder':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleCreateOrder_(session, params); });
    case 'updateOrder':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleUpdateOrder_(session, params); });
    case 'assignDriver':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleAssignDriver_(session, params); });
    case 'updateStatus':
      requireRole_(session, ['admin', 'driver']);
      return withLock_(function () { return handleUpdateStatus_(session, params); });
    case 'updateLocation':
      requireRole_(session, ['driver', 'admin']);
      return withLock_(function () { return handleUpdateLocation_(session, params); });
    case 'toggleDriverOnline':
      requireRole_(session, ['driver', 'admin']);
      return withLock_(function () { return handleToggleDriverOnline_(session, params); });
    case 'getDriverLocations':
      return handleGetDriverLocations_(session);
    case 'uploadProof':
      requireRole_(session, ['driver', 'admin']);
      return withLock_(function () { return handleUploadProof_(session, params); });
    case 'getReport':
      requireRole_(session, ['admin']);
      return handleGetReport_(params);
    case 'getUsers':
      requireRole_(session, ['admin']);
      return handleGetUsers_(params);
    case 'createUser':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleCreateUser_(params); });
    case 'updateUser':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleUpdateUser_(params); });
    case 'deleteUser':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleDeleteUser_(session, params); });
    case 'updateCompanySettings':
      requireRole_(session, ['admin']);
      return withLock_(function () { return handleUpdateCompanySettings_(params); });
    case 'getAuditLogs':
      requireRole_(session, ['admin']);
      return handleGetAuditLogs_();
    case 'resetAllData':
      requireRole_(session, ['admin']);
      return resetAllData(params.token, params.konfirmasi, params.password);
    default:
      return jsonOut_(false, 'Action tidak dikenali: ' + action, null);
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const res = fn();
    invalidateCache_();
    return res;
  } finally {
    lock.releaseLock();
  }
}

function requireRole_(session, allowedRoles) {
  if (allowedRoles.indexOf(session.role) === -1) {
    throw new Error('Akses ditolak untuk peran ' + session.role);
  }
}

function invalidateCache_() {
  const cache = CacheService.getScriptCache();
  cache.removeAll(['orders_cache', 'users_cache', 'locations_cache', 'settings_cache']);
}

function sheetToObjects_(sheetName, cacheKey) {
  const cache = CacheService.getScriptCache();
  if (cacheKey) {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  }
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const rowObj = {};
    for (let j = 0; j < headers.length; j++) {
      rowObj[headers[j]] = values[i][j];
    }
    rowObj._rowIndex = i + 1;
    rows.push(rowObj);
  }
  if (cacheKey) {
    cache.put(cacheKey, JSON.stringify(rows), CONFIG.CACHE_TTL_SECONDS);
  }
  return rows;
}

function getSettingsMap_() {
  const rows = sheetToObjects_(SHEETS.PENGATURAN, 'settings_cache');
  const map = {};
  rows.forEach(function (r) {
    map[String(r.key)] = String(r.value || '');
  });
  return map;
}

function setSetting_(ss, key, value) {
  let sh = ss.getSheetByName(SHEETS.PENGATURAN);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.PENGATURAN);
    sh.appendRow(['key', 'value']);
    sh.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#E2E8F0');
    sh.setFrozenRows(1);
  }
  const rows = sheetToObjects_(SHEETS.PENGATURAN);
  const existing = rows.find(function (r) { return String(r.key) === key; });
  if (existing) {
    sh.getRange(existing._rowIndex, 2).setValue(String(value));
  } else {
    sh.appendRow([key, String(value)]);
  }
}

function createToken_(user) {
  const token = Utilities.getUuid();
  const payload = {
    id: user.id,
    nama: user.nama,
    username: user.username,
    role: user.role,
    no_hp: String(user.no_hp || ''),
    expiresAt: Date.now() + CONFIG.TOKEN_TTL_SECONDS * 1000,
  };
  CacheService.getScriptCache().put('tok_' + token, JSON.stringify(payload), CONFIG.TOKEN_TTL_SECONDS);
  PropertiesService.getScriptProperties().setProperty('tok_' + token, JSON.stringify(payload));
  return { token: token, expiresAt: new Date(payload.expiresAt).toISOString() };
}

function verifyToken_(token) {
  const cleanToken = sanitize_(token);
  if (!cleanToken) return null;
  const cache = CacheService.getScriptCache();
  let raw = cache.get('tok_' + cleanToken);
  if (!raw) {
    raw = PropertiesService.getScriptProperties().getProperty('tok_' + cleanToken);
  }
  if (!raw) return null;
  const data = JSON.parse(raw);
  if (Date.now() > data.expiresAt) {
    PropertiesService.getScriptProperties().deleteProperty('tok_' + cleanToken);
    return null;
  }
  return data;
}

function handleGetSetupStatus_() {
  const users = sheetToObjects_(SHEETS.USERS);
  const settings = getSettingsMap_();
  return jsonOut_(true, 'Status setup dimuat', {
    needsSetup: users.length === 0,
    namaPerusahaan: settings.nama_perusahaan || '',
    noHpPerusahaan: settings.no_hp_perusahaan || '',
  });
}

function handleSetupInitialAdmin_(params) {
  const users = sheetToObjects_(SHEETS.USERS);
  if (users.length > 0) {
    return jsonOut_(false, 'Setup awal sudah selesai sebelumnya. Endpoint ini terkunci permanen.', null);
  }

  const namaPerusahaan = sanitize_(params.nama_perusahaan);
  const noHpPerusahaan = sanitize_(params.no_hp_perusahaan);
  const nama = sanitize_(params.nama);
  const username = sanitize_(params.username).toLowerCase();
  const password = String(params.password || '');
  const konfirmasi = String(params.konfirmasi_password || '');

  if (!namaPerusahaan || !nama || !username) {
    return jsonOut_(false, 'Nama perusahaan, nama admin, dan username wajib diisi.', null);
  }
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return jsonOut_(false, 'Username harus 3-30 karakter (huruf kecil, angka, titik, atau garis bawah).', null);
  }
  const passErr = validatePasswordStrength_(password);
  if (passErr) return jsonOut_(false, passErr, null);
  if (password !== konfirmasi) {
    return jsonOut_(false, 'Konfirmasi kata sandi tidak cocok.', null);
  }

  const ss = getSpreadsheet_();
  const nowIso = new Date().toISOString();
  const adminUser = {
    id: 'ADM-001',
    nama: nama,
    username: username,
    password_hash: hashPassword_(password),
    role: 'admin',
    no_hp: noHpPerusahaan,
    status_aktif: true,
    wajib_ganti_password: false,
    is_primary_admin: true,
    dibuat_pada: nowIso,
  };

  ss.getSheetByName(SHEETS.USERS).appendRow([
    adminUser.id,
    adminUser.nama,
    adminUser.username,
    adminUser.password_hash,
    adminUser.role,
    adminUser.no_hp,
    true,
    false,
    true,
    nowIso,
  ]);

  setSetting_(ss, 'nama_perusahaan', namaPerusahaan);
  setSetting_(ss, 'no_hp_perusahaan', noHpPerusahaan);
  setSetting_(ss, 'setup_selesai', 'true');
  PropertiesService.getScriptProperties().setProperty('ORDER_COUNTER', '0');

  const tok = createToken_(adminUser);
  return jsonOut_(true, 'Setup awal selesai! Selamat datang, ' + nama, {
    token: tok.token,
    expiresAt: tok.expiresAt,
    namaPerusahaan: namaPerusahaan,
    user: {
      id: adminUser.id,
      nama: adminUser.nama,
      username: adminUser.username,
      role: 'admin',
      no_hp: adminUser.no_hp,
      status_aktif: true,
      wajib_ganti_password: false,
      is_primary_admin: true,
      dibuat_pada: nowIso,
    },
  });
}

function handleLogin_(params) {
  const username = sanitize_(params.username).toLowerCase();
  const password = String(params.password || '');
  if (!username || !password) {
    return jsonOut_(false, 'Username dan kata sandi wajib diisi.', null);
  }
  const users = sheetToObjects_(SHEETS.USERS, 'users_cache');
  const hash = hashPassword_(password);
  const found = users.find(function (u) {
    return String(u.username).toLowerCase() === username && u.password_hash === hash;
  });
  if (!found) {
    return jsonOut_(false, 'Username atau kata sandi salah.', null);
  }
  if (found.status_aktif === false || String(found.status_aktif).toLowerCase() === 'false') {
    return jsonOut_(false, 'Akun Anda sedang dinonaktifkan oleh Admin.', null);
  }

  const settings = getSettingsMap_();
  const tok = createToken_(found);
  const wajibGanti = found.wajib_ganti_password === true || String(found.wajib_ganti_password).toLowerCase() === 'true';
  const isPrimary = found.is_primary_admin === true || String(found.is_primary_admin).toLowerCase() === 'true';

  return jsonOut_(true, 'Login berhasil', {
    token: tok.token,
    expiresAt: tok.expiresAt,
    namaPerusahaan: settings.nama_perusahaan || 'SiKurir',
    user: {
      id: found.id,
      nama: found.nama,
      username: found.username,
      role: found.role,
      no_hp: String(found.no_hp || ''),
      status_aktif: true,
      wajib_ganti_password: wajibGanti,
      is_primary_admin: isPrimary,
      dibuat_pada: String(found.dibuat_pada),
    },
  });
}

function handleChangePassword_(session, params) {
  const oldPass = String(params.password_lama || '');
  const newPass = String(params.password_baru || '');
  const passErr = validatePasswordStrength_(newPass);
  if (passErr) return jsonOut_(false, passErr, null);

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.USERS);
  const users = sheetToObjects_(SHEETS.USERS);
  const target = users.find(function (u) { return u.id === session.id; });
  if (!target) return jsonOut_(false, 'Pengguna tidak ditemukan.', null);

  if (hashPassword_(oldPass) !== target.password_hash) {
    return jsonOut_(false, 'Kata sandi lama/sementara tidak cocok.', null);
  }
  if (oldPass === newPass) {
    return jsonOut_(false, 'Kata sandi baru harus berbeda dari kata sandi sebelumnya.', null);
  }

  sheet.getRange(target._rowIndex, 4).setValue(hashPassword_(newPass));
  sheet.getRange(target._rowIndex, 8).setValue(false);

  return jsonOut_(true, 'Kata sandi berhasil diperbarui.', {
    user: {
      id: target.id,
      nama: target.nama,
      username: target.username,
      role: target.role,
      no_hp: String(target.no_hp || ''),
      status_aktif: true,
      wajib_ganti_password: false,
      is_primary_admin: target.is_primary_admin === true || String(target.is_primary_admin).toLowerCase() === 'true',
      dibuat_pada: String(target.dibuat_pada),
    },
  });
}

function handleLogout_(token) {
  const cleanToken = sanitize_(token);
  if (cleanToken) {
    CacheService.getScriptCache().remove('tok_' + cleanToken);
    PropertiesService.getScriptProperties().deleteProperty('tok_' + cleanToken);
  }
  return jsonOut_(true, 'Berhasil keluar.', null);
}

function extractDriveFileId_(val) {
  const str = String(val || '').trim();
  if (!str || str.indexOf('data:image/') === 0) return '';
  const m1 = str.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1) return m1[1];
  const m2 = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m2) return m2[1];
  const m3 = str.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m3) return m3[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(str)) return str;
  return '';
}

function normalizeProofLink_(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (str.indexOf('data:image/') === 0) return str;
  const fileId = extractDriveFileId_(str);
  if (fileId) {
    return 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1000';
  }
  return str;
}

function readProofs_() {
  const sheet = getSpreadsheet_().getSheetByName(SHEETS.PROOFS);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (!r[0] && !r[1]) continue;
    let rawLink = String(r[2] || '');
    // Gabungkan potongan base64 bila tersimpan di kolom tambahan (>= kolom ke-7) agar tidak terpotong batas 50.000 karakter/sel
    for (let c = 6; c < r.length; c++) {
      if (r[c]) rawLink += String(r[c]);
    }
    const fileId = extractDriveFileId_(rawLink);
    rows.push({
      id_bukti: String(r[0] || ''),
      id_order: String(r[1] || ''),
      file_id: fileId,
      link_foto_drive: normalizeProofLink_(rawLink),
      nama_penerima: String(r[3] || ''),
      waktu: String(r[4] || ''),
      catatan_driver: String(r[5] || ''),
    });
  }
  return rows;
}

function enrichOrders_(ordersRaw) {
  const users = sheetToObjects_(SHEETS.USERS);
  const items = sheetToObjects_(SHEETS.ORDER_ITEMS);
  const logs = sheetToObjects_(SHEETS.STATUS_LOG);
  const proofs = readProofs_();
  const locs = sheetToObjects_(SHEETS.DRIVER_LOCATION);

  return ordersRaw.map(function (o) {
    const drv = users.find(function (u) { return u.id === o.id_driver; });
    const loc = locs.find(function (l) { return l.id_driver === o.id_driver; });
    const orderLogs = logs.filter(function (lg) { return lg.id_order === o.id_order; });
    const matchingProofs = proofs.filter(function (p) { return p.id_order === o.id_order; });
    const rawProof = matchingProofs.length > 0 ? matchingProofs[matchingProofs.length - 1] : null;
    let proof = rawProof;
    if (proof && !proof.catatan_driver) {
      const deliveredLog = orderLogs.filter(function (lg) { return lg.status === 'Terkirim'; }).pop();
      if (deliveredLog && deliveredLog.catatan) {
        const marker = 'Catatan driver:';
        const idx = String(deliveredLog.catatan).indexOf(marker);
        if (idx !== -1) {
          proof = Object.assign({}, proof, {
            catatan_driver: String(deliveredLog.catatan).slice(idx + marker.length).trim(),
          });
        }
      }
    }
    return {
      id_order: o.id_order,
      tanggal: String(o.tanggal),
      nama_customer: o.nama_customer,
      no_hp_customer: String(o.no_hp_customer || ''),
      token_lacak: String(o.token_lacak || ''),
      alamat_tujuan: o.alamat_tujuan,
      lat: Number(o.lat),
      lng: Number(o.lng),
      daftar_barang: o.daftar_barang,
      catatan: o.catatan,
      id_driver: o.id_driver || '',
      nama_driver: drv ? drv.nama : '',
      hp_driver: drv ? String(drv.no_hp || '') : '',
      status: o.status,
      dibuat_oleh: o.dibuat_oleh,
      diperbarui_pada: String(o.diperbarui_pada),
      items: items.filter(function (it) { return it.id_order === o.id_order; }),
      logs: orderLogs,
      proof: proof || null,
      driver_location: loc || null,
    };
  });
}

function handleGetOrders_(session) {
  const all = sheetToObjects_(SHEETS.ORDERS, 'orders_cache');
  const filtered = session.role === 'driver'
    ? all.filter(function (o) { return o.id_driver === session.id; })
    : all;
  return jsonOut_(true, 'Data pesanan dimuat', enrichOrders_(filtered).reverse());
}

function handleGetCustomerSuggestions_(params) {
  const q = sanitize_(params.q).replace(/\D/g, '');
  if (q.length < 3) return jsonOut_(true, 'Saran pelanggan', []);
  const orders = sheetToObjects_(SHEETS.ORDERS, 'orders_cache');
  const seen = {};
  const suggestions = [];
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i];
    const hp = String(o.no_hp_customer || '').replace(/\D/g, '');
    if (hp.indexOf(q) !== -1 && !seen[hp]) {
      seen[hp] = true;
      suggestions.push({
        nama_customer: o.nama_customer,
        no_hp_customer: String(o.no_hp_customer),
        alamat_tujuan: o.alamat_tujuan,
        lat: Number(o.lat || -6.2088),
        lng: Number(o.lng || 106.8456),
      });
      if (suggestions.length >= 5) break;
    }
  }
  return jsonOut_(true, 'Saran pelanggan dimuat', suggestions);
}

function handleGetDashboard_() {
  const orders = sheetToObjects_(SHEETS.ORDERS);
  const locs = sheetToObjects_(SHEETS.DRIVER_LOCATION);
  const users = sheetToObjects_(SHEETS.USERS);
  const settings = getSettingsMap_();
  const tz = Session.getScriptTimeZone();
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const perStatus = { Menunggu: 0, Diambil: 0, 'Dalam Perjalanan': 0, Terkirim: 0, Gagal: 0 };
  let totalHariIni = 0;

  orders.forEach(function (o) {
    if (String(o.tanggal).slice(0, 10) === today) totalHariIni++;
    if (perStatus[o.status] !== undefined) perStatus[o.status]++;
  });

  const drivers = users.filter(function (u) {
    return u.role === 'driver' && (u.status_aktif === true || String(u.status_aktif).toLowerCase() !== 'false');
  });
  const driverAktif = locs.filter(function (l) {
    return l.status_online === true || String(l.status_online).toLowerCase() === 'true';
  }).length;

  const grafikHarian = [];
  for (let offset = 4; offset >= 0; offset--) {
    const d = new Date(Date.now() - offset * 86400000);
    const key = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
    const label = Utilities.formatDate(d, tz, 'dd/MM');
    const dayOrders = orders.filter(function (o) {
      return String(o.tanggal).slice(0, 10) === key;
    });
    grafikHarian.push({
      tanggal: key,
      label: label,
      total: dayOrders.length,
      terkirim: dayOrders.filter(function (o) { return o.status === 'Terkirim'; }).length,
    });
  }

  return jsonOut_(true, 'Dashboard dimuat', {
    totalHariIni: totalHariIni,
    totalSemua: orders.length,
    perStatus: perStatus,
    driverAktif: driverAktif,
    totalDriver: drivers.length,
    namaPerusahaan: settings.nama_perusahaan || 'SiKurir',
    perusahaanHp: settings.no_hp_perusahaan || '',
    grafikHarian: grafikHarian,
  });
}

function handleCreateOrder_(session, params) {
  const ss = getSpreadsheet_();
  const ordersSheet = ss.getSheetByName(SHEETS.ORDERS);
  const itemsSheet = ss.getSheetByName(SHEETS.ORDER_ITEMS);
  const logSheet = ss.getSheetByName(SHEETS.STATUS_LOG);

  const namaCustomer = sanitize_(params.nama_customer);
  const noHpCustomer = sanitize_(params.no_hp_customer);
  const alamat = sanitize_(params.alamat_tujuan);
  if (!namaCustomer || !noHpCustomer || !alamat) {
    return jsonOut_(false, 'Nama customer, no. HP/WhatsApp, dan alamat tujuan wajib diisi.', null);
  }

  const now = new Date();
  const todayStr = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const props = PropertiesService.getScriptProperties();
  const currentCounter = Number(props.getProperty('ORDER_COUNTER') || '0') + 1;
  props.setProperty('ORDER_COUNTER', String(currentCounter));
  const seq = String(currentCounter).padStart(4, '0');
  const idOrder = 'ORD-' + now.getFullYear() + '-' + seq;
  const tokenLacak = generateRandomToken_(12);

  const items = Array.isArray(params.items) ? params.items : [];
  const summary = items.length > 0
    ? items.map(function (it) { return sanitize_(it.nama_barang) + ' (' + Number(it.qty || 1) + ' ' + sanitize_(it.satuan || 'pcs') + ')'; }).join(', ')
    : sanitize_(params.daftar_barang || 'Paket Barang');

  const idDriver = sanitize_(params.id_driver || '');
  const nowIso = now.toISOString();

  ordersSheet.appendRow([
    idOrder,
    todayStr,
    namaCustomer,
    noHpCustomer,
    tokenLacak,
    alamat,
    Number(params.lat || -6.2088),
    Number(params.lng || 106.8456),
    summary,
    sanitize_(params.catatan),
    idDriver,
    'Menunggu',
    session.nama,
    nowIso,
  ]);

  items.forEach(function (it, idx) {
    itemsSheet.appendRow([
      'ITM-' + idOrder + '-' + (idx + 1),
      idOrder,
      sanitize_(it.nama_barang),
      Number(it.qty || 1),
      sanitize_(it.satuan || 'pcs'),
    ]);
  });

  logSheet.appendRow([
    'LOG-' + Date.now(),
    idOrder,
    'Menunggu',
    nowIso,
    session.nama,
    idDriver ? 'Pesanan dibuat dan ditugaskan ke driver.' : 'Pesanan dibuat.',
  ]);

  SpreadsheetApp.flush();
  const createdRow = sheetToObjects_(SHEETS.ORDERS).find(function (o) {
    return String(o.id_order) === idOrder;
  });
  const enriched = createdRow
    ? enrichOrders_([createdRow])[0]
    : {
        id_order: idOrder,
        tanggal: todayStr,
        nama_customer: namaCustomer,
        no_hp_customer: noHpCustomer,
        token_lacak: tokenLacak,
        alamat_tujuan: alamat,
        lat: Number(params.lat || -6.2088),
        lng: Number(params.lng || 106.8456),
        daftar_barang: summary,
        catatan: sanitize_(params.catatan),
        id_driver: idDriver,
        status: 'Menunggu',
        dibuat_oleh: session.nama,
        diperbarui_pada: nowIso,
        items: [],
        logs: [],
      };

  return jsonOut_(true, 'Pesanan ' + idOrder + ' berhasil dibuat.', enriched);
}

function handleUpdateOrder_(session, params) {
  const idOrder = sanitize_(params.id_order);
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.ORDERS);
  const rows = sheetToObjects_(SHEETS.ORDERS);
  const target = rows.find(function (r) { return r.id_order === idOrder; });
  if (!target) return jsonOut_(false, 'Pesanan tidak ditemukan.', null);

  const rowIdx = target._rowIndex;
  if (params.nama_customer !== undefined) sheet.getRange(rowIdx, 3).setValue(sanitize_(params.nama_customer));
  if (params.no_hp_customer !== undefined) sheet.getRange(rowIdx, 4).setValue(sanitize_(params.no_hp_customer));
  if (params.alamat_tujuan !== undefined) sheet.getRange(rowIdx, 6).setValue(sanitize_(params.alamat_tujuan));
  if (params.lat !== undefined) sheet.getRange(rowIdx, 7).setValue(Number(params.lat));
  if (params.lng !== undefined) sheet.getRange(rowIdx, 8).setValue(Number(params.lng));
  if (params.catatan !== undefined) sheet.getRange(rowIdx, 10).setValue(sanitize_(params.catatan));

  if (Array.isArray(params.items)) {
    const itemsSheet = ss.getSheetByName(SHEETS.ORDER_ITEMS);
    const allItems = sheetToObjects_(SHEETS.ORDER_ITEMS);
    for (let i = allItems.length - 1; i >= 0; i--) {
      if (allItems[i].id_order === idOrder) {
        itemsSheet.deleteRow(allItems[i]._rowIndex);
      }
    }
    const cleanItems = params.items.filter(function (it) { return sanitize_(it.nama_barang).length > 0; });
    cleanItems.forEach(function (it, idx) {
      itemsSheet.appendRow([
        'ITM-' + idOrder + '-' + (idx + 1),
        idOrder,
        sanitize_(it.nama_barang),
        Math.max(1, Number(it.qty || 1)),
        sanitize_(it.satuan || 'pcs'),
      ]);
    });
    if (cleanItems.length > 0) {
      const summary = cleanItems
        .map(function (it) { return sanitize_(it.nama_barang) + ' (' + Math.max(1, Number(it.qty || 1)) + ' ' + sanitize_(it.satuan || 'pcs') + ')'; })
        .join(', ');
      sheet.getRange(rowIdx, 9).setValue(summary);
    }
  } else if (params.daftar_barang !== undefined) {
    sheet.getRange(rowIdx, 9).setValue(sanitize_(params.daftar_barang));
  }

  sheet.getRange(rowIdx, 14).setValue(new Date().toISOString());
  SpreadsheetApp.flush();

  const updatedRow = sheetToObjects_(SHEETS.ORDERS).find(function (r) { return r.id_order === idOrder; });
  return jsonOut_(true, 'Pesanan berhasil diperbarui.', updatedRow ? enrichOrders_([updatedRow])[0] : null);
}

function handleAssignDriver_(session, params) {
  const idOrder = sanitize_(params.id_order);
  const idDriver = sanitize_(params.id_driver);
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.ORDERS);
  const rows = sheetToObjects_(SHEETS.ORDERS);
  const target = rows.find(function (r) { return r.id_order === idOrder; });
  if (!target) return jsonOut_(false, 'Pesanan tidak ditemukan.', null);

  const nowIso = new Date().toISOString();
  sheet.getRange(target._rowIndex, 11).setValue(idDriver);
  sheet.getRange(target._rowIndex, 14).setValue(nowIso);

  const users = sheetToObjects_(SHEETS.USERS);
  const drv = users.find(function (u) { return u.id === idDriver; });
  ss.getSheetByName(SHEETS.STATUS_LOG).appendRow([
    'LOG-' + Date.now(),
    idOrder,
    target.status,
    nowIso,
    session.nama,
    drv ? 'Driver ditugaskan: ' + drv.nama : 'Penugasan driver dilepas.',
  ]);

  return jsonOut_(true, 'Driver berhasil ditugaskan.', null);
}

function handleUpdateStatus_(session, params) {
  const idOrder = sanitize_(params.id_order);
  const status = sanitize_(params.status);
  const catatan = sanitize_(params.catatan);

  if (VALID_STATUSES.indexOf(status) === -1) {
    return jsonOut_(false, 'Status tidak valid.', null);
  }
  if (status === 'Gagal' && !catatan) {
    return jsonOut_(false, 'Alasan kegagalan wajib diisi saat status Gagal.', null);
  }

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.ORDERS);
  const rows = sheetToObjects_(SHEETS.ORDERS);
  const target = rows.find(function (r) { return r.id_order === idOrder; });
  if (!target) return jsonOut_(false, 'Pesanan tidak ditemukan.', null);

  if (session.role === 'driver' && target.id_driver !== session.id) {
    return jsonOut_(false, 'Anda tidak ditugaskan untuk pesanan ini.', null);
  }

  const nowIso = new Date().toISOString();
  sheet.getRange(target._rowIndex, 12).setValue(status);
  sheet.getRange(target._rowIndex, 14).setValue(nowIso);

  ss.getSheetByName(SHEETS.STATUS_LOG).appendRow([
    'LOG-' + Date.now(),
    idOrder,
    status,
    nowIso,
    session.nama,
    catatan || 'Status diperbarui menjadi ' + status,
  ]);

  return jsonOut_(true, 'Status diperbarui ke ' + status, null);
}

function handleUpdateLocation_(session, params) {
  const idDriver = session.role === 'admin' && params.id_driver ? sanitize_(params.id_driver) : session.id;
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  if (isNaN(lat) || isNaN(lng)) return jsonOut_(false, 'Koordinat GPS tidak valid.', null);

  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.DRIVER_LOCATION);
  const rows = sheetToObjects_(SHEETS.DRIVER_LOCATION);
  const existing = rows.find(function (r) { return r.id_driver === idDriver; });
  const nowIso = new Date().toISOString();
  const online = params.status_online !== undefined ? Boolean(params.status_online) : true;

  if (existing) {
    sheet.getRange(existing._rowIndex, 2).setValue(lat);
    sheet.getRange(existing._rowIndex, 3).setValue(lng);
    sheet.getRange(existing._rowIndex, 4).setValue(nowIso);
    sheet.getRange(existing._rowIndex, 5).setValue(online);
  } else {
    sheet.appendRow([idDriver, lat, lng, nowIso, online]);
  }
  return jsonOut_(true, 'Lokasi GPS diperbarui.', { lat: lat, lng: lng, waktu_update: nowIso });
}

function handleToggleDriverOnline_(session, params) {
  const idDriver = session.role === 'admin' && params.id_driver ? sanitize_(params.id_driver) : session.id;
  const statusOnline = Boolean(params.status_online);
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.DRIVER_LOCATION);
  const rows = sheetToObjects_(SHEETS.DRIVER_LOCATION);
  const existing = rows.find(function (r) { return r.id_driver === idDriver; });
  const nowIso = new Date().toISOString();

  if (existing) {
    sheet.getRange(existing._rowIndex, 4).setValue(nowIso);
    sheet.getRange(existing._rowIndex, 5).setValue(statusOnline);
  } else {
    sheet.appendRow([idDriver, -6.2088, 106.8456, nowIso, statusOnline]);
  }
  return jsonOut_(true, statusOnline ? 'Driver sekarang Online' : 'Driver sekarang Offline', { status_online: statusOnline });
}

function handleGetDriverLocations_(session) {
  const locs = sheetToObjects_(SHEETS.DRIVER_LOCATION, 'locations_cache');
  const users = sheetToObjects_(SHEETS.USERS, 'users_cache');
  let result = locs.map(function (l) {
    const drv = users.find(function (u) { return u.id === l.id_driver; });
    return {
      id_driver: l.id_driver,
      nama_driver: drv ? drv.nama : l.id_driver,
      no_hp: drv ? String(drv.no_hp || '') : '',
      lat: Number(l.lat),
      lng: Number(l.lng),
      waktu_update: String(l.waktu_update),
      status_online: l.status_online === true || String(l.status_online).toLowerCase() === 'true',
    };
  });
  if (session.role === 'driver') {
    result = result.filter(function (l) { return l.id_driver === session.id; });
  }
  return jsonOut_(true, 'Lokasi driver dimuat', result);
}

function handleTrackOrder_(params) {
  const tokenLacak = sanitize_(params.token_lacak).trim();
  const idOrder = sanitize_(params.id_order).toUpperCase();
  const last4 = sanitize_(params.last4_hp).replace(/\D/g, '');
  // Selalu baca langsung dari sheet Orders (tanpa cache/memori) agar data terbaru selalu terbaca
  const orders = sheetToObjects_(SHEETS.ORDERS);
  const settings = getSettingsMap_();

  let order = null;
  if (tokenLacak) {
    order = orders.find(function (o) {
      return String(o.token_lacak || '').trim().toUpperCase() === tokenLacak.toUpperCase();
    });
    if (!order) {
      return jsonOut_(false, 'Link pelacakan tidak valid atau pesanan tidak ditemukan.', null);
    }
  } else {
    if (!idOrder || last4.length !== 4) {
      return jsonOut_(false, 'Masukkan Nomor Pesanan dan 4 digit terakhir No. HP.', null);
    }
    const cache = CacheService.getScriptCache();
    const rateKey = 'trk_fail_' + idOrder;
    const failCount = Number(cache.get(rateKey) || '0');
    if (failCount >= CONFIG.TRACK_MAX_FAILS) {
      return jsonOut_(false, 'Terlalu banyak percobaan gagal. Silakan coba lagi setelah 10 menit.', null);
    }

    const candidate = orders.find(function (o) { return String(o.id_order).toUpperCase() === idOrder; });
    const candLast4 = candidate ? String(candidate.no_hp_customer || '').replace(/\D/g, '').slice(-4) : '';
    if (!candidate || candLast4 !== last4) {
      cache.put(rateKey, String(failCount + 1), CONFIG.TRACK_LOCK_SECONDS);
      return jsonOut_(false, 'Nomor pesanan atau 4 digit terakhir No. HP tidak cocok.', null);
    }
    cache.remove(rateKey);
    order = candidate;
  }

  const enriched = enrichOrders_([order])[0];
  const publicOrder = {
    id_order: enriched.id_order,
    tanggal: enriched.tanggal,
    nama_customer: enriched.nama_customer,
    no_hp_tersamar: maskPhone_(enriched.no_hp_customer),
    alamat_tujuan: enriched.alamat_tujuan,
    lat: enriched.lat,
    lng: enriched.lng,
    daftar_barang: enriched.daftar_barang,
    catatan: enriched.catatan,
    nama_driver: enriched.nama_driver || '',
    hp_driver: enriched.hp_driver || '',
    status: enriched.status,
    diperbarui_pada: enriched.diperbarui_pada,
    items: enriched.items,
    logs: enriched.logs,
    proof: enriched.status === 'Terkirim' ? enriched.proof : null,
    driver_location: enriched.status === 'Dalam Perjalanan' ? enriched.driver_location : null,
  };

  return jsonOut_(true, 'Pesanan ditemukan', {
    order: publicOrder,
    nama_perusahaan: settings.nama_perusahaan || 'SiKurir',
    perusahaan_hp: settings.no_hp_perusahaan || '',
  });
}

function handleUploadProof_(session, params) {
  const idOrder = sanitize_(params.id_order);
  const namaPenerima = sanitize_(params.nama_penerima);
  const catatanDriver = sanitize_(params.catatan_driver || '');
  const base64Data = String(params.foto_base64 || '').trim();
  if (!idOrder || !namaPenerima) {
    return jsonOut_(false, 'ID pesanan dan nama penerima wajib diisi.', null);
  }

  const orders = sheetToObjects_(SHEETS.ORDERS);
  const target = orders.find(function (o) { return o.id_order === idOrder; });
  if (!target) return jsonOut_(false, 'Pesanan tidak ditemukan.', null);
  if (session.role === 'driver' && target.id_driver !== session.id) {
    return jsonOut_(false, 'Anda tidak berhak mengunggah bukti untuk pesanan ini.', null);
  }

  let fileId = '';
  let storedProofValue = '';
  let extraBase64Chunks = [];

  if (base64Data) {
    let savedToDrive = false;
    try {
      const folderIter = DriveApp.getFoldersByName(CONFIG.DRIVE_FOLDER_NAME);
      const folder = folderIter.hasNext() ? folderIter.next() : DriveApp.createFolder(CONFIG.DRIVE_FOLDER_NAME);
      const parts = base64Data.split(',');
      const contentType = parts[0].indexOf('png') !== -1 ? 'image/png' : 'image/jpeg';
      const ext = contentType === 'image/png' ? '.png' : '.jpg';
      const decoded = Utilities.base64Decode(parts.length > 1 ? parts[1] : parts[0]);
      const blob = Utilities.newBlob(decoded, contentType, 'Bukti_' + idOrder + '_' + Date.now() + ext);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      fileId = file.getId();
      storedProofValue = fileId;
      savedToDrive = true;
    } catch (driveErr) {
      savedToDrive = false;
    }

    // Fallback jika Google Drive belum tersedia/gagal izin: simpan base64 dengan pemecahan chunk <= 45.000 karakter per sel
    if (!savedToDrive) {
      const chunkSize = 45000;
      storedProofValue = base64Data.slice(0, chunkSize);
      for (let pos = chunkSize; pos < base64Data.length; pos += chunkSize) {
        extraBase64Chunks.push(base64Data.slice(pos, pos + chunkSize));
      }
    }
  }

  const ss = getSpreadsheet_();
  const nowIso = new Date().toISOString();
  const proofRow = [
    'PRF-' + Date.now(),
    idOrder,
    storedProofValue,
    namaPenerima,
    nowIso,
    catatanDriver,
  ].concat(extraBase64Chunks);
  ss.getSheetByName(SHEETS.PROOFS).appendRow(proofRow);

  const orderSheet = ss.getSheetByName(SHEETS.ORDERS);
  orderSheet.getRange(target._rowIndex, 12).setValue('Terkirim');
  orderSheet.getRange(target._rowIndex, 14).setValue(nowIso);
  const logNote = catatanDriver
    ? 'Diterima oleh ' + namaPenerima + ' — Catatan driver: ' + catatanDriver
    : 'Diterima oleh ' + namaPenerima;
  ss.getSheetByName(SHEETS.STATUS_LOG).appendRow([
    'LOG-' + Date.now(),
    idOrder,
    'Terkirim',
    nowIso,
    session.nama,
    logNote,
  ]);

  return jsonOut_(true, 'Bukti pengiriman tersimpan dan pesanan ditandai Terkirim.', {
    file_id: fileId,
    link_foto_drive: normalizeProofLink_(fileId || base64Data),
    catatan_driver: catatanDriver,
  });
}

function handleGetReport_(params) {
  const startDate = sanitize_(params.start_date);
  const endDate = sanitize_(params.end_date);
  const idDriver = sanitize_(params.id_driver);
  const status = sanitize_(params.status);

  let orders = enrichOrders_(sheetToObjects_(SHEETS.ORDERS, 'orders_cache'));
  if (startDate) {
    orders = orders.filter(function (o) { return String(o.tanggal).slice(0, 10) >= startDate; });
  }
  if (endDate) {
    orders = orders.filter(function (o) { return String(o.tanggal).slice(0, 10) <= endDate; });
  }
  if (idDriver) {
    orders = orders.filter(function (o) { return o.id_driver === idDriver; });
  }
  if (status) {
    orders = orders.filter(function (o) { return o.status === status; });
  }
  return jsonOut_(true, 'Laporan berhasil dimuat', orders);
}

function handleGetUsers_(params) {
  const roleFilter = sanitize_(params.role);
  const users = sheetToObjects_(SHEETS.USERS, 'users_cache')
    .filter(function (u) { return !roleFilter || u.role === roleFilter; })
    .map(function (u) {
      return {
        id: u.id,
        nama: u.nama,
        username: u.username,
        role: u.role,
        no_hp: String(u.no_hp || ''),
        status_aktif: u.status_aktif === true || String(u.status_aktif).toLowerCase() !== 'false',
        wajib_ganti_password: u.wajib_ganti_password === true || String(u.wajib_ganti_password).toLowerCase() === 'true',
        is_primary_admin: u.is_primary_admin === true || String(u.is_primary_admin).toLowerCase() === 'true',
        dibuat_pada: String(u.dibuat_pada),
      };
    });
  return jsonOut_(true, 'Data pengguna dimuat', users);
}

function handleCreateUser_(params) {
  const nama = sanitize_(params.nama);
  const username = sanitize_(params.username).toLowerCase();
  const role = sanitize_(params.role);
  const noHp = sanitize_(params.no_hp);
  const password = String(params.password || '');

  if (!nama || !username || ['admin', 'driver'].indexOf(role) === -1) {
    return jsonOut_(false, 'Nama, username, dan role (admin/driver) wajib diisi.', null);
  }
  const passErr = validatePasswordStrength_(password);
  if (passErr) return jsonOut_(false, passErr, null);

  const users = sheetToObjects_(SHEETS.USERS);
  if (users.some(function (u) { return String(u.username).toLowerCase() === username; })) {
    return jsonOut_(false, 'Username sudah terdaftar.', null);
  }

  const prefix = role === 'driver' ? 'DRV' : 'ADM';
  const id = prefix + '-' + String(Date.now()).slice(-6);
  const nowIso = new Date().toISOString();

  getSpreadsheet_().getSheetByName(SHEETS.USERS).appendRow([
    id,
    nama,
    username,
    hashPassword_(password),
    role,
    noHp,
    true,
    true, // wajib ganti password sementara saat login pertama
    false,
    nowIso,
  ]);
  SpreadsheetApp.flush();
  return jsonOut_(true, 'Pengguna ' + nama + ' berhasil ditambahkan.', {
    id: id,
    nama: nama,
    username: username,
    role: role,
    no_hp: noHp,
    status_aktif: true,
    wajib_ganti_password: true,
    is_primary_admin: false,
    dibuat_pada: nowIso,
  });
}

function handleUpdateUser_(params) {
  const id = sanitize_(params.id);
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.USERS);
  const users = sheetToObjects_(SHEETS.USERS);
  const target = users.find(function (u) { return u.id === id; });
  if (!target) return jsonOut_(false, 'Pengguna tidak ditemukan.', null);

  const isPrimary = target.is_primary_admin === true || String(target.is_primary_admin).toLowerCase() === 'true';
  const activeAdmins = users.filter(function (u) {
    return u.role === 'admin' && (u.status_aktif === true || String(u.status_aktif).toLowerCase() !== 'false');
  });

  if (isPrimary && params.status_aktif === false) {
    return jsonOut_(false, 'Admin Utama tidak boleh dinonaktifkan.', null);
  }
  if (isPrimary && params.role && params.role !== 'admin') {
    return jsonOut_(false, 'Role Admin Utama tidak boleh diubah.', null);
  }
  if (target.role === 'admin' && params.status_aktif === false && activeAdmins.length <= 1) {
    return jsonOut_(false, 'Harus selalu ada minimal 1 Admin Perusahaan aktif.', null);
  }

  if (params.nama !== undefined) sheet.getRange(target._rowIndex, 2).setValue(sanitize_(params.nama));
  if (params.role !== undefined && ['admin', 'driver'].indexOf(params.role) !== -1) {
    sheet.getRange(target._rowIndex, 5).setValue(params.role);
  }
  if (params.no_hp !== undefined) sheet.getRange(target._rowIndex, 6).setValue(sanitize_(params.no_hp));
  if (params.status_aktif !== undefined) sheet.getRange(target._rowIndex, 7).setValue(Boolean(params.status_aktif));
  if (params.reset_password) {
    const passErr = validatePasswordStrength_(params.reset_password);
    if (passErr) return jsonOut_(false, passErr, null);
    sheet.getRange(target._rowIndex, 4).setValue(hashPassword_(params.reset_password));
    sheet.getRange(target._rowIndex, 8).setValue(true);
  }

  return jsonOut_(true, 'Data pengguna berhasil diperbarui.', null);
}

function handleDeleteUser_(session, params) {
  const id = sanitize_(params.id);
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEETS.USERS);
  const users = sheetToObjects_(SHEETS.USERS);
  const target = users.find(function (u) { return u.id === id; });
  if (!target) return jsonOut_(false, 'Pengguna tidak ditemukan.', null);

  const isPrimary = target.is_primary_admin === true || String(target.is_primary_admin).toLowerCase() === 'true';
  if (isPrimary) {
    return jsonOut_(false, 'Admin Utama tidak boleh dihapus.', null);
  }
  if (target.id === session.id) {
    return jsonOut_(false, 'Anda tidak dapat menghapus akun sendiri yang sedang login.', null);
  }
  const activeAdmins = users.filter(function (u) {
    return u.role === 'admin' && (u.status_aktif === true || String(u.status_aktif).toLowerCase() !== 'false');
  });
  if (target.role === 'admin' && activeAdmins.length <= 1) {
    return jsonOut_(false, 'Harus selalu ada minimal 1 Admin aktif.', null);
  }

  sheet.deleteRow(target._rowIndex);
  return jsonOut_(true, 'Pengguna ' + target.nama + ' berhasil dihapus.', null);
}

function handleUpdateCompanySettings_(params) {
  const ss = getSpreadsheet_();
  if (params.nama_perusahaan !== undefined) setSetting_(ss, 'nama_perusahaan', sanitize_(params.nama_perusahaan));
  if (params.no_hp_perusahaan !== undefined) setSetting_(ss, 'no_hp_perusahaan', sanitize_(params.no_hp_perusahaan));
  return jsonOut_(true, 'Pengaturan perusahaan disimpan.', null);
}

function ensureAuditLogSheet_(ss) {
  let auditSheet = ss.getSheetByName(SHEETS.AUDIT_LOG);
  if (!auditSheet) {
    auditSheet = ss.insertSheet(SHEETS.AUDIT_LOG);
    const headers = ['id_audit', 'waktu', 'aksi', 'oleh_admin', 'detail', 'link_backup'];
    auditSheet.appendRow(headers);
    auditSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#E2E8F0');
    auditSheet.setFrozenRows(1);
  }
  return auditSheet;
}

function handleGetAuditLogs_() {
  const ss = getSpreadsheet_();
  ensureAuditLogSheet_(ss);
  const logs = sheetToObjects_(SHEETS.AUDIT_LOG).reverse();
  return jsonOut_(true, 'Audit log dimuat.', logs);
}

/**
 * Mengosongkan SEMUA data transaksi, Pengaturan, dan SEMUA Users (termasuk Admin pelaksana)
 * sehingga aplikasi kembali ke kondisi awal (halaman Setup Awal).
 */
function resetAllData(token, konfirmasi, password) {
  const session = verifyToken_(token);
  if (!session || session.role !== 'admin') {
    return jsonOut_(false, 'Akses ditolak. Hanya Admin dengan sesi valid yang dapat mereset data.', null);
  }
  if (sanitize_(konfirmasi) !== 'RESET') {
    return jsonOut_(false, 'Konfirmasi tidak valid. Ketik tepat kata "RESET".', null);
  }

  return withLock_(function () {
    const ss = getSpreadsheet_();
    const users = sheetToObjects_(SHEETS.USERS);
    const currentAdmin = users.find(function (u) { return u.id === session.id; });
    if (!currentAdmin) {
      return jsonOut_(false, 'Akun admin aktif tidak ditemukan.', null);
    }
    if (!password || hashPassword_(password) !== currentAdmin.password_hash) {
      return jsonOut_(false, 'Kata sandi admin salah. Reset dibatalkan.', null);
    }

    // 1. Backup Otomatis Spreadsheet ke Google Drive sebelum menghapus
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    const backupName = 'Backup_SiKurir_' + stamp;
    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    const backupFile = parents.hasNext()
      ? ssFile.makeCopy(backupName, parents.next())
      : ssFile.makeCopy(backupName);
    const linkBackup = backupFile.getUrl();

    // 2. Kosongkan SEMUA baris data (baris >= 2) termasuk Users dan Pengaturan
    const sheetsToClear = [
      SHEETS.ORDERS,
      SHEETS.ORDER_ITEMS,
      SHEETS.STATUS_LOG,
      SHEETS.DRIVER_LOCATION,
      SHEETS.PROOFS,
      SHEETS.USERS,
      SHEETS.PENGATURAN,
    ];
    let jumlahBarisDihapus = 0;

    sheetsToClear.forEach(function (name) {
      const sh = ss.getSheetByName(name);
      if (!sh) return;
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      if (lastRow > 1 && lastCol > 0) {
        sh.getRange(2, 1, lastRow - 1, lastCol).clearContent();
        jumlahBarisDihapus += (lastRow - 1);
      }
    });

    // 3. Pindahkan foto bukti di folder Drive ke Trash
    let fileDriveDihapus = 0;
    [CONFIG.DRIVE_FOLDER_NAME, CONFIG.LEGACY_DRIVE_FOLDER_NAME].forEach(function (folderName) {
      const folderIter = DriveApp.getFoldersByName(folderName);
      while (folderIter.hasNext()) {
        const folder = folderIter.next();
        const files = folder.getFiles();
        while (files.hasNext()) {
          files.next().setTrashed(true);
          fileDriveDihapus++;
        }
      }
    });

    // 4. Reset counter & hapus seluruh sesi + cache
    const props = PropertiesService.getScriptProperties();
    props.setProperty('ORDER_COUNTER', '0');
    const allProps = props.getProperties();
    Object.keys(allProps).forEach(function (k) {
      if (k.indexOf('tok_') === 0) {
        CacheService.getScriptCache().remove(k);
        props.deleteProperty(k);
      }
    });
    invalidateCache_();

    // 5. Catat ke AuditLog (tidak ikut dihapus)
    const auditSheet = ensureAuditLogSheet_(ss);
    auditSheet.appendRow([
      'AUD-' + Date.now(),
      new Date().toISOString(),
      'RESET_ALL_DATA',
      currentAdmin.nama + ' (' + currentAdmin.username + ')',
      'Reset penuh: dihapus ' + jumlahBarisDihapus + ' baris (termasuk semua user) & ' + fileDriveDihapus + ' file bukti Drive ke Trash. Aplikasi kembali ke Setup Awal.',
      linkBackup,
    ]);

    return jsonOut_(true, 'Seluruh data dan akun berhasil dikosongkan. Aplikasi kembali ke Setup Awal.', {
      linkBackup: linkBackup,
      jumlahBarisDihapus: jumlahBarisDihapus,
      fileDriveDihapus: fileDriveDihapus,
    });
  });
}

/**
 * FUNGSI DARURAT: Jalankan manual dari Editor Apps Script (tanpa UI Web).
 */
function resetManualDariEditor() {
  const ui = SpreadsheetApp.getUi();
  const confirm = Browser.msgBox(
    'KONFIRMASI RESET PENUH SIKURIR',
    'SEMUA data transaksi, foto bukti Drive, Pengaturan, dan SEMUA user (termasuk admin) akan dikosongkan sehingga aplikasi kembali ke Setup Awal. Backup otomatis dibuat lebih dulu. Lanjutkan?',
    Browser.Buttons.YES_NO
  );
  if (confirm !== 'yes') return;

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getSpreadsheet_();
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    const backupFile = parents.hasNext()
      ? ssFile.makeCopy('Backup_SiKurir_Manual_' + stamp, parents.next())
      : ssFile.makeCopy('Backup_SiKurir_Manual_' + stamp);
    const linkBackup = backupFile.getUrl();

    let jumlahBarisDihapus = 0;
    [
      SHEETS.ORDERS,
      SHEETS.ORDER_ITEMS,
      SHEETS.STATUS_LOG,
      SHEETS.DRIVER_LOCATION,
      SHEETS.PROOFS,
      SHEETS.USERS,
      SHEETS.PENGATURAN,
    ].forEach(function (name) {
      const sh = ss.getSheetByName(name);
      if (!sh) return;
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      if (lastRow > 1 && lastCol > 0) {
        sh.getRange(2, 1, lastRow - 1, lastCol).clearContent();
        jumlahBarisDihapus += (lastRow - 1);
      }
    });

    [CONFIG.DRIVE_FOLDER_NAME, CONFIG.LEGACY_DRIVE_FOLDER_NAME].forEach(function (folderName) {
      const folderIter = DriveApp.getFoldersByName(folderName);
      while (folderIter.hasNext()) {
        const files = folderIter.next().getFiles();
        while (files.hasNext()) files.next().setTrashed(true);
      }
    });

    const props = PropertiesService.getScriptProperties();
    props.setProperty('ORDER_COUNTER', '0');
    const allProps = props.getProperties();
    Object.keys(allProps).forEach(function (k) {
      if (k.indexOf('tok_') === 0) {
        CacheService.getScriptCache().remove(k);
        props.deleteProperty(k);
      }
    });
    invalidateCache_();

    const auditSheet = ensureAuditLogSheet_(ss);
    auditSheet.appendRow([
      'AUD-' + Date.now(),
      new Date().toISOString(),
      'RESET_MANUAL_EDITOR',
      'Editor Apps Script',
      'Reset manual penuh dari editor. Baris dihapus: ' + jumlahBarisDihapus,
      linkBackup,
    ]);

    ui.alert('Reset Penuh Selesai. Dihapus ' + jumlahBarisDihapus + ' baris. Aplikasi siap untuk Setup Awal. Backup: ' + linkBackup);
  } finally {
    lock.releaseLock();
  }
}

/**
 * JALANKAN SEKALI SAJA SAAT PEMASANGAN PERTAMA:
 * Membuat 8 sheet dengan baris header saja (baris ke-1), TANPA data contoh.
 */
function setupSheets() {
  const ss = getSpreadsheet_();
  const schema = {};
  schema[SHEETS.USERS] = ['id', 'nama', 'username', 'password_hash', 'role', 'no_hp', 'status_aktif', 'wajib_ganti_password', 'is_primary_admin', 'dibuat_pada'];
  schema[SHEETS.ORDERS] = ['id_order', 'tanggal', 'nama_customer', 'no_hp_customer', 'token_lacak', 'alamat_tujuan', 'lat', 'lng', 'daftar_barang', 'catatan', 'id_driver', 'status', 'dibuat_oleh', 'diperbarui_pada'];
  schema[SHEETS.ORDER_ITEMS] = ['id_item', 'id_order', 'nama_barang', 'qty', 'satuan'];
  schema[SHEETS.STATUS_LOG] = ['id_log', 'id_order', 'status', 'waktu', 'oleh_user', 'catatan'];
  schema[SHEETS.DRIVER_LOCATION] = ['id_driver', 'lat', 'lng', 'waktu_update', 'status_online'];
  schema[SHEETS.PROOFS] = ['id_bukti', 'id_order', 'link_foto_drive', 'nama_penerima', 'waktu', 'catatan_driver'];
  schema[SHEETS.PENGATURAN] = ['key', 'value'];
  schema[SHEETS.AUDIT_LOG] = ['id_audit', 'waktu', 'aksi', 'oleh_admin', 'detail', 'link_backup'];

  Object.keys(schema).forEach(function (name) {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    } else {
      sheet.clear();
    }
    sheet.appendRow(schema[name]);
    sheet.getRange(1, 1, 1, schema[name].length).setFontWeight('bold').setBackground('#E2E8F0');
    sheet.setFrozenRows(1);
    // Pastikan kolom no. HP dan token_lacak berformat teks agar angka 0 di depan tidak hilang
    if (name === SHEETS.USERS) {
      sheet.getRange('F:F').setNumberFormat('@');
    }
    if (name === SHEETS.ORDERS) {
      sheet.getRange('D:E').setNumberFormat('@');
    }
  });

  PropertiesService.getScriptProperties().setProperty('ORDER_COUNTER', '0');
  invalidateCache_();
  Logger.log('Semua 8 sheet SiKurir berhasil dibuat dengan header saja (tanpa data contoh).');
}
