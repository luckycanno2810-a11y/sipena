import { SCHOOL_IDENTITY } from './gradeCalc';

function triggerTextDownload(content: string, fileName: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateGasCodeGs(): string {
  return `/**
 * ============================================================================
 * SISTEM INFORMASI NILAI DAN LEGER DIGITAL (SIPENA)
 * ${SCHOOL_IDENTITY.name} (NPSN: ${SCHOOL_IDENTITY.npsn})
 * ${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}
 * Zona Waktu: ${SCHOOL_IDENTITY.timezone} (${SCHOOL_IDENTITY.timezoneLabel})
 * ============================================================================
 * Backend Google Apps Script (Code.gs) dengan 17 Sheet Database,
 * Hash Password SHA-256 + Salt, LockService Anti-Konflik, dan RBAC Ketat.
 */

var SCHOOL_CONFIG = {
  NAME: '${SCHOOL_IDENTITY.name}',
  NPSN: '${SCHOOL_IDENTITY.npsn}',
  ADDRESS: '${SCHOOL_IDENTITY.address}',
  LOCATION: '${SCHOOL_IDENTITY.location}',
  TIMEZONE: '${SCHOOL_IDENTITY.timezone}'
};

var SHEET_DEFINITIONS = {
  USERS: ['ID', 'Nama', 'Username', 'Salt', 'PasswordHash', 'Role', 'Status', 'WajibGantiPassword', 'LoginTerakhir'],
  GURU: ['ID_Guru', 'Nama_Guru', 'Username', 'Mata_Pelajaran', 'Kelas_Diajar', 'Wali_Kelas', 'Status'],
  SISWA: ['ID_Siswa', 'NIS', 'Nama_Siswa', 'Jenis_Kelamin', 'Kelas', 'Status'],
  KELAS: ['ID_Kelas', 'Nama_Kelas', 'Tingkat', 'Jurusan', 'Wali_Kelas', 'Jumlah_Siswa'],
  MAPEL: ['ID_Mapel', 'Kode', 'Nama_Mapel', 'Kategori', 'Urutan'],
  PENUGASAN_GURU: ['ID_Penugasan', 'ID_Mapel', 'Nama_Mapel', 'ID_Kelas', 'Nama_Kelas', 'ID_Guru', 'Nama_Guru'],
  WALI_KELAS: ['ID_Kelas', 'Nama_Kelas', 'Nama_Wali_Kelas', 'Jumlah_Siswa'],
  TAHUN_PELAJARAN: ['Tahun_Pelajaran', 'Status'],
  SEMESTER: ['ID_Periode', 'Tahun_Pelajaran', 'Semester', 'Status_Penginputan', 'KKTP_Dikunci', 'Status_Periode'],
  NILAI_FORMATIF: ['ID_Siswa', 'Nama_Siswa', 'ID_Mapel', 'Nama_Mapel', 'Kelas', 'Tahun_Pelajaran', 'Semester', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'Rata_Formatif', 'Diubah_Pada'],
  NILAI_SUMATIF: ['ID_Siswa', 'Nama_Siswa', 'ID_Mapel', 'Nama_Mapel', 'Kelas', 'Tahun_Pelajaran', 'Semester', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Rata_Sumatif', 'Diubah_Pada'],
  NILAI_SAS: ['ID_Siswa', 'Nama_Siswa', 'ID_Mapel', 'Nama_Mapel', 'Kelas', 'Tahun_Pelajaran', 'Semester', 'Nilai_SAS', 'Diubah_Pada'],
  KKTP: ['ID_Mapel', 'Nama_Mapel', 'Kelas', 'Batas_Tuntas', 'Dikunci', 'Rentang_Predikat_JSON'],
  NILAI_AKHIR: ['ID_Siswa', 'Nama_Siswa', 'ID_Mapel', 'Nama_Mapel', 'Kelas', 'Tahun_Pelajaran', 'Semester', 'Rata_Formatif', 'Rata_Sumatif', 'SAS', 'Nilai_Akhir', 'Nilai_Bulat', 'KKTP', 'Predikat', 'Ketuntasan', 'Diubah_Pada'],
  LEGER: ['ID_Siswa', 'NIS', 'Nama_Siswa', 'Kelas', 'Tahun_Pelajaran', 'Semester', 'Mapel_Lengkap', 'Mapel_Tuntas', 'Mapel_Belum_Tuntas', 'Rata_Akhir'],
  LOG_AKTIVITAS: ['User', 'Aktivitas', 'Waktu_WIT', 'Detail'],
  PENGATURAN: ['Kunci', 'Nilai']
};

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('SIPENA — ' + SCHOOL_CONFIG.NAME)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Jalankan fungsi ini SATU KALI dari editor Apps Script untuk membuat seluruh
 * 17 sheet database beserta header dan pengaturan awal sekolah.
 */
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(SCHOOL_CONFIG.TIMEZONE);

  Object.keys(SHEET_DEFINITIONS).forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      var headers = SHEET_DEFINITIONS[name];
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length)
        .setBackground('#0F2547')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  });

  var cfgSheet = ss.getSheetByName('PENGATURAN');
  if (cfgSheet.getLastRow() <= 1) {
    var defaults = [
      ['NAMA_SEKOLAH', SCHOOL_CONFIG.NAME],
      ['NPSN', SCHOOL_CONFIG.NPSN],
      ['ALAMAT', SCHOOL_CONFIG.ADDRESS],
      ['LOKASI', SCHOOL_CONFIG.LOCATION],
      ['ZONA_WAKTU', SCHOOL_CONFIG.TIMEZONE],
      ['BOBOT_FORMATIF', '40'],
      ['BOBOT_SUMATIF', '40'],
      ['BOBOT_SAS', '20']
    ];
    cfgSheet.getRange(2, 1, defaults.length, 2).setValues(defaults);
  }

  writeLog('SYSTEM', 'SETUP_DATABASE', 'Inisialisasi 17 sheet database SIPENA selesai.');
  return { ok: true, sheets: Object.keys(SHEET_DEFINITIONS).length };
}

/**
 * Tetapkan password awal Administrator secara aman tanpa menuliskan password
 * plaintext di kode sumber. Panggil sekali saat aktivasi pertama.
 */
function initializeAdminAccount(adminPassword) {
  if (!adminPassword || String(adminPassword).length < 6) {
    throw new Error('Password Administrator minimal 6 karakter.');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('USERS');
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][2]).toLowerCase() === 'admin') {
        throw new Error('Akun Administrator sudah diaktifkan sebelumnya.');
      }
    }
    var salt = Utilities.getUuid();
    var hash = computePasswordHash(String(adminPassword), salt);
    sheet.appendRow(['USR-ADMIN', 'Administrator SIPENA', 'admin', salt, hash, 'ADMIN', 'AKTIF', 'TIDAK', nowWitIso()]);
    writeLog('Administrator SIPENA', 'AKTIVASI_ADMIN', 'Akun Administrator diaktifkan.');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function computePasswordHash(password, salt) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + password, Utilities.Charset.UTF_8);
  return raw.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function nowWitIso() {
  return Utilities.formatDate(new Date(), SCHOOL_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss') + ' WIT';
}

function normalizeClassCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\\./g, '-').replace(/\\s+/g, '-').replace(/-+/g, '-');
}

/**
 * Perhitungan Nilai Akhir 40/40/20:
 * Rata-rata komponen tidak dibulatkan sebelum dikalikan bobot.
 * Nilai kosong tidak dihitung sebagai 0.
 */
function computeWeightedGrade(formatifArr, sumatifArr, sasVal, kktpBatas) {
  var validF = (formatifArr || []).filter(function (v) { return v !== '' && v !== null && !isNaN(Number(v)); }).map(Number);
  var validS = (sumatifArr || []).filter(function (v) { return v !== '' && v !== null && !isNaN(Number(v)); }).map(Number);
  var hasSas = sasVal !== '' && sasVal !== null && !isNaN(Number(sasVal));

  var rawF = validF.length > 0 ? validF.reduce(function (a, b) { return a + b; }, 0) / validF.length : null;
  var rawS = validS.length > 0 ? validS.reduce(function (a, b) { return a + b; }, 0) / validS.length : null;
  var sasNum = hasSas ? Number(sasVal) : null;

  var isComplete = rawF !== null && rawS !== null && sasNum !== null;
  var nilaiAkhir = isComplete ? Math.round((rawF * 0.4 + rawS * 0.4 + sasNum * 0.2) * 100) / 100 : null;
  var kktp = Number(kktpBatas || 70);
  var ketuntasan = !isComplete ? 'BELUM LENGKAP' : (nilaiAkhir >= kktp ? 'TUNTAS' : 'BELUM TUNTAS');

  var predikat = '-';
  if (isComplete) {
    if (nilaiAkhir >= 90) predikat = 'Sangat Baik';
    else if (nilaiAkhir >= 80) predikat = 'Baik';
    else if (nilaiAkhir >= kktp) predikat = 'Cukup';
    else predikat = 'Belum Tuntas';
  }

  return {
    rataFormatif: rawF !== null ? Math.round(rawF * 100) / 100 : '',
    rataSumatif: rawS !== null ? Math.round(rawS * 100) / 100 : '',
    sas: sasNum !== null ? sasNum : '',
    nilaiAkhir: nilaiAkhir !== null ? nilaiAkhir : '',
    nilaiBulat: nilaiAkhir !== null ? Math.round(nilaiAkhir) : '',
    predikat: predikat,
    ketuntasan: ketuntasan
  };
}

function loginUser(username, password) {
  var uname = String(username || '').trim().toLowerCase();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('USERS');
  if (!sheet) throw new Error('Database belum diinisialisasi. Jalankan setupDatabase() terlebih dahulu.');
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).toLowerCase() === uname) {
      if (String(rows[i][6]).toUpperCase() !== 'AKTIF') {
        throw new Error('Akun Anda sedang dinonaktifkan oleh Administrator.');
      }
      var expected = computePasswordHash(String(password || ''), String(rows[i][3]));
      if (expected !== String(rows[i][4])) {
        throw new Error('Username atau password tidak sesuai.');
      }
      var token = Utilities.getUuid();
      CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify({
        id: rows[i][0],
        name: rows[i][1],
        username: rows[i][2],
        role: rows[i][5]
      }), 1800);
      sheet.getRange(i + 1, 9).setValue(nowWitIso());
      writeLog(rows[i][1], 'LOGIN', 'Masuk melalui GAS Web App (' + rows[i][5] + ').');
      return { token: token, user: { id: rows[i][0], name: rows[i][1], username: rows[i][2], role: rows[i][5] } };
    }
  }
  throw new Error('Username atau password tidak sesuai.');
}

function requireSession(token) {
  var raw = CacheService.getScriptCache().get('SESSION_' + String(token || ''));
  if (!raw) throw new Error('Sesi tidak valid atau telah berakhir. Silakan masuk kembali.');
  return JSON.parse(raw);
}

function writeLog(userName, activity, detail) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var logSheet = ss.getSheetByName('LOG_AKTIVITAS');
  if (logSheet) {
    logSheet.appendRow([userName, activity, nowWitIso(), detail]);
  }
}
`;
}

export function generateGasIndexHtml(): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SIPENA — ${SCHOOL_IDENTITY.name}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen font-sans">
  <div id="app" class="max-w-5xl mx-auto p-6">
    <header class="bg-[#0F2547] text-white rounded-xl p-6 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <p class="text-xs font-semibold tracking-wider text-[#E7C873]">NPSN ${SCHOOL_IDENTITY.npsn} · ${SCHOOL_IDENTITY.timezoneLabel}</p>
        <h1 class="text-xl font-bold mt-0.5">SIPENA — ${SCHOOL_IDENTITY.name}</h1>
        <p class="text-xs text-slate-300 mt-0.5">${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}</p>
      </div>
      <div id="sessionInfo" class="text-xs text-slate-200"></div>
    </header>

    <section id="loginCard" class="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
      <h2 class="text-lg font-bold text-slate-900">Masuk ke SIPENA</h2>
      <p class="text-xs text-slate-500 mt-1">Gunakan username dan password pribadi Guru, Wali Kelas, atau Administrator.</p>
      <div id="loginError" class="hidden mt-3 rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700"></div>
      <form id="loginForm" class="mt-4 space-y-3">
        <div>
          <label class="block text-xs font-medium text-slate-700 mb-1">Username</label>
          <input id="username" type="text" required class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-700 mb-1">Password</label>
          <input id="password" type="password" required class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" class="w-full rounded-lg bg-[#0F2547] text-white text-sm font-semibold py-2.5 hover:bg-[#183663]">
          Masuk ke Sistem
        </button>
      </form>
    </section>

    <section id="dashboardCard" class="hidden bg-white border border-slate-200 rounded-xl p-6">
      <h2 class="text-base font-bold text-slate-900">Koneksi Google Apps Script Aktif</h2>
      <p class="text-xs text-slate-600 mt-1">
        Terhubung ke Google Spreadsheet 17 sheet SMAS Kristen Amahai. Untuk antarmuka pengolahan nilai penuh, Leger, Ekspor PDF Akun Guru, dan sinkronisasi langsung, gunakan portal utama SIPENA yang tersinkron ke Spreadsheet ini.
      </p>
    </section>
  </div>

  <script>
    var currentToken = null;
    document.getElementById('loginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var u = document.getElementById('username').value;
      var p = document.getElementById('password').value;
      var errEl = document.getElementById('loginError');
      errEl.classList.add('hidden');
      google.script.run
        .withSuccessHandler(function (res) {
          currentToken = res.token;
          document.getElementById('loginCard').classList.add('hidden');
          document.getElementById('dashboardCard').classList.remove('hidden');
          document.getElementById('sessionInfo').textContent = res.user.name + ' (' + res.user.role + ')';
        })
        .withFailureHandler(function (err) {
          errEl.textContent = err.message || 'Gagal login.';
          errEl.classList.remove('hidden');
        })
        .loginUser(u, p);
    });
  </script>
</body>
</html>
`;
}

export function generateGasDeploymentGuideMd(): string {
  return `# PANDUAN DEPLOYMENT GOOGLE APPS SCRIPT — SIPENA
## ${SCHOOL_IDENTITY.name} (NPSN ${SCHOOL_IDENTITY.npsn})
**Alamat:** ${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}  
**Zona Waktu:** ${SCHOOL_IDENTITY.timezone} (${SCHOOL_IDENTITY.timezoneLabel})

---

## Langkah 1 — Siapkan Google Spreadsheet 17 Sheet
1. Dari portal web **SIPENA** → menu **Google Spreadsheet**, masuk dengan akun Google sekolah lalu klik **Buat Spreadsheet SIPENA Baru**.
2. Seluruh **17 sheet database** (\`USERS\`, \`GURU\`, \`SISWA\`, \`KELAS\`, \`MAPEL\`, \`PENUGASAN_GURU\`, \`WALI_KELAS\`, \`TAHUN_PELAJARAN\`, \`SEMESTER\`, \`NILAI_FORMATIF\`, \`NILAI_SUMATIF\`, \`NILAI_SAS\`, \`KKTP\`, \`NILAI_AKHIR\`, \`LEGER\`, \`LOG_AKTIVITAS\`, \`PENGATURAN\`) akan terisi otomatis lengkap dengan data 21 guru, 6 kelas, 19 mata pelajaran, dan 81 siswa.

## Langkah 2 — Pasang Google Apps Script (\`Code.gs\` & \`Index.html\`)
1. Buka Google Spreadsheet hasil sinkronisasi tersebut.
2. Pilih menu **Ekstensi → Apps Script**.
3. Hapus kode bawaan pada file \`Code.gs\`, lalu tempelkan isi file \`Code.gs\` yang telah Anda unduh dari SIPENA.
4. Klik tombol **+** di sebelah *Files* → pilih **HTML** → beri nama \`Index\` (menjadi \`Index.html\`), lalu tempelkan isi file \`Index.html\`.
5. Klik **Simpan (Ctrl+S)**.

## Langkah 3 — Inisialisasi & Aktivasi Admin
1. Pada dropdown fungsi di toolbar Apps Script, pilih \`setupDatabase\` lalu klik **Run** dan berikan izin akses Spreadsheet.
2. Untuk mengaktifkan akun Administrator di versi GAS Web App tanpa menyimpan password mentah di kode, jalankan fungsi \`initializeAdminAccount('PasswordAmanAnda')\` satu kali.

## Langkah 4 — Deploy sebagai Web App
1. Klik tombol **Deploy → New deployment**.
2. Pilih jenis **Web app**.
3. Atur:
   - **Execute as:** Me (akun Google sekolah)
   - **Who has access:** Anyone (atau Anyone within your organization)
4. Klik **Deploy** dan salin URL Web App untuk dibagikan kepada guru dan wali kelas.
`;
}

export function downloadGasCodeGs(): void {
  triggerTextDownload(generateGasCodeGs(), 'Code.gs', 'application/javascript;charset=utf-8');
}

export function downloadGasIndexHtml(): void {
  triggerTextDownload(generateGasIndexHtml(), 'Index.html', 'text/html;charset=utf-8');
}

export function downloadGasDeploymentGuideMd(): void {
  triggerTextDownload(generateGasDeploymentGuideMd(), 'PANDUAN_DEPLOY_GAS_SIPENA.md', 'text/markdown;charset=utf-8');
}
