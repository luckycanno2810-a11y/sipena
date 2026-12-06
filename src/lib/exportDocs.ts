import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { computeGrade, formatScoreDisplay, formatWitDate, SCHOOL_IDENTITY } from './gradeCalc';
import { KktpConfig } from '../types/sipena';

export type GradeExportCategory = 'FORMATIF' | 'SUMATIF' | 'SAS' | 'RAPOR';

export interface GradeExportMeta {
  tahunPelajaran: string;
  semester: string;
  className: string;
  subjectName: string;
  teacherName: string;
  kepalaSekolah?: string;
  roundFinal?: boolean;
}

export interface GradeExportRow {
  student: { id: string; nis: string; name: string; gender: 'L' | 'P' };
  grade: {
    formatif: (number | null)[];
    sumatif: (number | null)[];
    sas: number | null;
  };
}

export interface TeacherAccountPdfEntry {
  name: string;
  username: string;
  temporaryPassword: string;
  subjectsLabel: string;
  classesLabel: string;
  waliKelasLabel?: string;
}

// =========================================================================
// Native Zero-Dependency Genuine OOXML (.xlsx) Generator
// =========================================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(colIdx: number): string {
  let letter = '';
  let n = colIdx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipStore(files: Array<{ name: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    localParts.push(new Uint8Array(localHeader), dataBytes);

    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, new Uint8Array(eocd)];
  const totalLen = allParts.reduce((s, p) => s + p.length, 0);
  const outBuf = new ArrayBuffer(totalLen);
  const outView = new Uint8Array(outBuf);
  let writePos = 0;
  for (const part of allParts) {
    outView.set(part, writePos);
    writePos += part.length;
  }

  return new Blob([outBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function downloadRowsAsXlsx(rows: (string | number)[][], sheetName: string, fileName: string): void {
  const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet1';

  const rowXml = rows
    .map((r, rIdx) => {
      const cellsXml = r
        .map((cell, cIdx) => {
          if (cell === '' || cell === null || cell === undefined) return '';
          const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"><v>${cell}</v></c>`;
          }
          let str = String(cell);
          if (/^[=+\-@]/.test(str)) {
            str = `'${str}`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const wbRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `</Types>`;

  const blob = buildZipStore([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRelsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ]);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function drawSchoolLetterhead(doc: jsPDF, documentTitle: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 37, 71);
  doc.rect(14, 10, pageWidth - 28, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 37, 71);
  doc.text(SCHOOL_IDENTITY.name, 14, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `NPSN: ${SCHOOL_IDENTITY.npsn}  ·  ${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}`,
    14,
    21.5
  );

  doc.setDrawColor(197, 155, 39);
  doc.setLineWidth(0.5);
  doc.line(14, 24, pageWidth - 14, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(documentTitle, 14, 30);
  doc.setTextColor(15, 23, 42);
  return 35;
}

function getCategoryTitle(cat: GradeExportCategory): string {
  switch (cat) {
    case 'FORMATIF':
      return 'DAFTAR NILAI FORMATIF';
    case 'SUMATIF':
      return 'DAFTAR NILAI SUMATIF';
    case 'SAS':
      return 'DAFTAR NILAI SUMATIF AKHIR SEMESTER (SAS)';
    case 'RAPOR':
      return 'DAFTAR NILAI AKHIR RAPOR MATA PELAJARAN';
  }
}

// =========================================================================
// Section 17: Confidential Teacher Account Credentials PDF (All & Single)
// =========================================================================

export function exportTeacherAccountsPdf(
  accounts: TeacherAccountPdfEntry[],
  options: {
    mode: 'ALL' | 'SINGLE';
    includeCredentials?: boolean;
    kepalaSekolah?: string;
    nipKepalaSekolah?: string;
  }
): void {
  const includeCreds = options.includeCredentials !== false;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const title =
    options.mode === 'SINGLE' && accounts[0]
      ? `KARTU AKUN GURU — ${accounts[0].name.toUpperCase()}`
      : 'DAFTAR AKUN GURU SMAS KRISTEN AMAHAI';

  let y = drawSchoolLetterhead(doc, title);
  const dateStr = formatWitDate();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Tanggal Pembuatan : ${dateStr} (${SCHOOL_IDENTITY.timezoneLabel})`, 14, y);
  doc.text(
    includeCreds
      ? 'Klasifikasi Dokumen : RAHASIA — Khusus Administrator Sekolah'
      : 'Klasifikasi Dokumen : INTERNAL — Daftar Seluruh Akun Guru Aktif & Nonaktif',
    14,
    y + 4.5
  );
  doc.text(
    includeCreds
      ? 'Catatan Keamanan : Guru wajib mengganti password awal 4 digit ini pada saat login pertama di SIPENA.'
      : 'Catatan Keamanan : Password guru tersimpan terenkripsi. Gunakan fitur Reset & Unduh PDF untuk mencetak password awal 4 digit.',
    14,
    y + 9
  );

  const head = [
    [
      'No',
      'Nama Lengkap Guru',
      'Username',
      includeCreds ? 'Password Awal (4 Digit)' : 'Status Akun',
      'Mata Pelajaran',
      'Kelas',
    ],
  ];
  const body = accounts.map((acc, idx) => [
    idx + 1,
    acc.waliKelasLabel ? `${acc.name}\n(Wali Kelas: ${acc.waliKelasLabel})` : acc.name,
    acc.username,
    acc.temporaryPassword,
    acc.subjectsLabel || 'Belum ditetapkan',
    acc.classesLabel || '-',
  ]);

  autoTable(doc, {
    startY: y + 14,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 2.3, valign: 'middle' },
    headStyles: { fillColor: [15, 37, 71], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 42 },
      2: { font: 'courier', cellWidth: 28 },
      3: includeCreds
        ? { font: 'courier', fontStyle: 'bold', halign: 'center', cellWidth: 26 }
        : { halign: 'center', cellWidth: 26 },
      4: { cellWidth: 45 },
      5: { cellWidth: 32 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  let signY = ((doc as any).lastAutoTable?.finalY || 140) + 14;
  if (signY > 248) {
    doc.addPage();
    signY = 24;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Mengetahui,', 18, signY);
  doc.text('Kepala Sekolah,', 18, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(options.kepalaSekolah || 'Kepala SMAS Kristen Amahai', 18, signY + 24);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${options.nipKepalaSekolah || '-'}`, 18, signY + 29);

  doc.text(`Haruru, ${dateStr}`, 126, signY);
  doc.text('Administrator SIPENA,', 126, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text('Administrator SMAS Kristen Amahai', 126, signY + 24);

  const fileName =
    options.mode === 'SINGLE' && accounts[0]
      ? `AKUN_GURU_${accounts[0].username}_SMAS_KRISTEN_AMAHAI.pdf`
      : includeCreds
        ? `DAFTAR_AKUN_DAN_PASSWORD_GURU_SMAS_KRISTEN_AMAHAI_${new Date().toISOString().slice(0, 10)}.pdf`
        : `DAFTAR_AKUN_GURU_SMAS_KRISTEN_AMAHAI_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName.replace(/\s+/g, '_'));
}

// =========================================================================
// Gradebook Exports (Formatif, Sumatif, SAS, Rapor)
// =========================================================================

export function exportGradebookToExcel(
  category: GradeExportCategory,
  meta: GradeExportMeta,
  rows: GradeExportRow[],
  kktp: KktpConfig
): void {
  const title = getCategoryTitle(category);
  const headerBlock: (string | number)[][] = [
    [`${SCHOOL_IDENTITY.name} (NPSN: ${SCHOOL_IDENTITY.npsn})`],
    [`${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}`],
    [title],
    [`Tahun Pelajaran: ${meta.tahunPelajaran}`, '', `Semester: ${meta.semester}`],
    [`Kelas: ${meta.className}`, '', `Mata Pelajaran: ${meta.subjectName}`],
    [`Guru Pengampu: ${meta.teacherName}`, '', `KKTP: ${kktp.batasTuntas}`],
    [],
  ];

  let columns: string[] = [];
  let body: (string | number)[][] = [];

  if (category === 'FORMATIF') {
    columns = ['No', 'NIS', 'Nama Siswa', 'L/P', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'Rata-rata Formatif'];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.nis,
        r.student.name,
        r.student.gender,
        ...r.grade.formatif.map((v) => (v === null ? '' : v)),
        comp.rataFormatif ?? '',
      ];
    });
  } else if (category === 'SUMATIF') {
    columns = ['No', 'NIS', 'Nama Siswa', 'L/P', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Rata-rata Sumatif'];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.nis,
        r.student.name,
        r.student.gender,
        ...r.grade.sumatif.map((v) => (v === null ? '' : v)),
        comp.rataSumatif ?? '',
      ];
    });
  } else if (category === 'SAS') {
    columns = ['No', 'NIS', 'Nama Siswa', 'L/P', 'Nilai SAS'];
    body = rows.map((r, i) => [i + 1, r.student.nis, r.student.name, r.student.gender, r.grade.sas ?? '']);
  } else {
    columns = [
      'No',
      'NIS',
      'Nama Siswa',
      'L/P',
      'Rata-rata Formatif (40%)',
      'Rata-rata Sumatif (40%)',
      'SAS (20%)',
      'Nilai Akhir',
      'Predikat',
      'Status Ketuntasan',
    ];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.nis,
        r.student.name,
        r.student.gender,
        comp.rataFormatif ?? '',
        comp.rataSumatif ?? '',
        comp.sas ?? '',
        comp.nilaiAkhir === null ? '' : meta.roundFinal ? comp.nilaiAkhirBulat! : comp.nilaiAkhir,
        comp.predikat,
        comp.ketuntasan,
      ];
    });
  }

  const safeFile = `SIPENA_${category}_${meta.className}_${meta.subjectName}_${meta.tahunPelajaran.replace('/', '-')}_${meta.semester}.xlsx`;
  downloadRowsAsXlsx([...headerBlock, columns, ...body], category, safeFile.replace(/\s+/g, '_'));
}

export function exportGradebookToPdf(
  category: GradeExportCategory,
  meta: GradeExportMeta,
  rows: GradeExportRow[],
  kktp: KktpConfig
): void {
  const doc = new jsPDF({ orientation: category === 'SAS' ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' });
  const title = getCategoryTitle(category);
  const startY = drawSchoolLetterhead(doc, title);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Tahun Pelajaran : ${meta.tahunPelajaran}   |   Semester : ${meta.semester}`, 14, startY);
  doc.text(`Kelas : ${meta.className}   |   Mata Pelajaran : ${meta.subjectName}   |   KKTP : ${kktp.batasTuntas}`, 14, startY + 4.8);
  doc.text(`Guru Pengampu : ${meta.teacherName}`, 14, startY + 9.6);

  let head: string[][] = [];
  let body: (string | number)[][] = [];

  if (category === 'FORMATIF') {
    head = [['No', 'Nama Siswa', 'L/P', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'Rata-rata']];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.name,
        r.student.gender,
        ...r.grade.formatif.map((v) => (v === null ? '-' : v)),
        formatScoreDisplay(comp.rataFormatif),
      ];
    });
  } else if (category === 'SUMATIF') {
    head = [['No', 'Nama Siswa', 'L/P', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Rata-rata']];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.name,
        r.student.gender,
        ...r.grade.sumatif.map((v) => (v === null ? '-' : v)),
        formatScoreDisplay(comp.rataSumatif),
      ];
    });
  } else if (category === 'SAS') {
    head = [['No', 'NIS', 'Nama Siswa', 'L/P', 'Nilai SAS']];
    body = rows.map((r, i) => [i + 1, r.student.nis, r.student.name, r.student.gender, r.grade.sas === null ? '-' : r.grade.sas]);
  } else {
    head = [['No', 'Nama Siswa', 'L/P', 'Rata Formatif', 'Rata Sumatif', 'SAS', 'Nilai Akhir', 'Predikat', 'Ketuntasan']];
    body = rows.map((r, i) => {
      const comp = computeGrade(r.grade, kktp);
      return [
        i + 1,
        r.student.name,
        r.student.gender,
        formatScoreDisplay(comp.rataFormatif),
        formatScoreDisplay(comp.rataSumatif),
        formatScoreDisplay(comp.sas),
        formatScoreDisplay(comp.nilaiAkhir, meta.roundFinal),
        comp.predikat,
        comp.ketuntasan,
      ];
    });
  }

  autoTable(doc, {
    startY: startY + 14,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 37, 71], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || 120) + 12;
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFontSize(9);
  doc.text(`Haruru, ${formatWitDate()}`, pageWidth - 78, finalY);
  doc.text('Guru Mata Pelajaran,', pageWidth - 78, finalY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(meta.teacherName, pageWidth - 78, finalY + 23);

  const safeFile = `SIPENA_${category}_${meta.className}_${meta.subjectName}_${meta.tahunPelajaran.replace('/', '-')}_${meta.semester}.pdf`;
  doc.save(safeFile.replace(/\s+/g, '_'));
}

// =========================================================================
// Leger Kelas & Leger Individual Exports
// =========================================================================

export interface LegerExportData {
  className: string;
  waliKelasName: string;
  tahunPelajaran: string;
  semester: string;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
  roundFinal: boolean;
  includeRank?: boolean;
  subjects: Array<{
    subjectId: string;
    code: string;
    subjectName: string;
    highest?: number | null;
    lowest?: number | null;
    average?: number | null;
  }>;
  rows: Array<{
    student: { id: string; nis: string; name: string; gender: 'L' | 'P' };
    gradesBySubject: Record<
      string,
      {
        rataFormatif: number | null;
        rataSumatif: number | null;
        sas: number | null;
        nilaiAkhir: number | null;
        nilaiAkhirBulat: number | null;
        predikat: string;
        ketuntasan: string;
      }
    >;
    rataRataAkhir: number | null;
    statusAkhir: string;
    rank?: number | null;
  }>;
}

export function exportLegerClassToExcel(data: LegerExportData): void {
  const headerBlock: (string | number)[][] = [
    [`${SCHOOL_IDENTITY.name} (NPSN: ${SCHOOL_IDENTITY.npsn})`],
    [`${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}`],
    [`LEGER NILAI RAPOR KELAS ${data.className}`],
    [`Tahun Pelajaran: ${data.tahunPelajaran}`, '', `Semester: ${data.semester}`],
    [`Wali Kelas: ${data.waliKelasName}`],
    [],
  ];

  const cols = [
    'No',
    'NIS',
    'Nama Siswa',
    'L/P',
    ...data.subjects.map((s) => s.subjectName),
    'Rata-rata Akhir',
    ...(data.includeRank ? ['Peringkat'] : []),
    'Status',
  ];

  const body = data.rows.map((r, i) => [
    i + 1,
    r.student.nis,
    r.student.name,
    r.student.gender,
    ...data.subjects.map((s) => {
      const cell = r.gradesBySubject[s.subjectId];
      if (!cell || cell.nilaiAkhir === null) return '-';
      return data.roundFinal ? cell.nilaiAkhirBulat! : cell.nilaiAkhir;
    }),
    r.rataRataAkhir === null ? '-' : data.roundFinal ? Math.round(r.rataRataAkhir) : r.rataRataAkhir,
    ...(data.includeRank ? [r.rank ?? '-'] : []),
    r.statusAkhir,
  ]);

  const highRow: (string | number)[] = [
    '', '', 'NILAI TERTINGGI', '',
    ...data.subjects.map((s) => (s.highest !== null && s.highest !== undefined ? s.highest : '-')),
    '', ...(data.includeRank ? [''] : []), '',
  ];
  const lowRow: (string | number)[] = [
    '', '', 'NILAI TERENDAH', '',
    ...data.subjects.map((s) => (s.lowest !== null && s.lowest !== undefined ? s.lowest : '-')),
    '', ...(data.includeRank ? [''] : []), '',
  ];

  const safeFile = `SIPENA_LEGER_${data.className}_${data.tahunPelajaran.replace('/', '-')}_${data.semester}.xlsx`;
  downloadRowsAsXlsx([...headerBlock, cols, ...body, highRow, lowRow], `Leger_${data.className}`, safeFile.replace(/\s+/g, '_'));
}

export function exportLegerClassToPdf(data: LegerExportData): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawSchoolLetterhead(doc, `LEGER NILAI DIGITAL KELAS ${data.className}`);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Tahun Pelajaran: ${data.tahunPelajaran}   |   Semester: ${data.semester}   |   Wali Kelas: ${data.waliKelasName}`,
    14,
    startY
  );

  const head = [
    [
      'No',
      'Nama Siswa',
      'L/P',
      ...data.subjects.map((s) => s.code),
      'Rata2',
      ...(data.includeRank ? ['Rank'] : []),
      'Status',
    ],
  ];
  const body: (string | number)[][] = data.rows.map((r, i) => [
    i + 1,
    r.student.name,
    r.student.gender,
    ...data.subjects.map((s) => {
      const cell = r.gradesBySubject[s.subjectId];
      if (!cell || cell.nilaiAkhir === null) return '-';
      return data.roundFinal ? String(cell.nilaiAkhirBulat) : cell.nilaiAkhir.toFixed(2);
    }),
    r.rataRataAkhir === null ? '-' : data.roundFinal ? String(Math.round(r.rataRataAkhir)) : r.rataRataAkhir.toFixed(2),
    ...(data.includeRank ? [r.rank ?? '-'] : []),
    r.statusAkhir === 'TUNTAS' ? 'Tuntas' : r.statusAkhir === 'BELUM TUNTAS' ? 'Belum Tuntas' : 'Belum Lengkap',
  ]);

  body.push([
    '', 'Nilai Tertinggi', '',
    ...data.subjects.map((s) => (s.highest !== null && s.highest !== undefined ? s.highest.toFixed(2) : '-')),
    '-', ...(data.includeRank ? ['-'] : []), '',
  ]);
  body.push([
    '', 'Nilai Terendah', '',
    ...data.subjects.map((s) => (s.lowest !== null && s.lowest !== undefined ? s.lowest.toFixed(2) : '-')),
    '-', ...(data.includeRank ? ['-'] : []), '',
  ]);

  autoTable(doc, {
    startY: startY + 4,
    head,
    body,
    styles: { fontSize: 6.6, cellPadding: 1.4 },
    headStyles: { fillColor: [15, 37, 71], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  let signY = ((doc as any).lastAutoTable?.finalY || 140) + 12;
  if (signY > 175) {
    doc.addPage();
    signY = 25;
  }
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFontSize(8.5);
  doc.text('Mengetahui,', 20, signY);
  doc.text('Kepala Sekolah,', 20, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(data.kepalaSekolah || 'Kepala SMAS Kristen Amahai', 20, signY + 23);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${data.nipKepalaSekolah || '-'}`, 20, signY + 28);

  doc.text(`Haruru, ${formatWitDate()}`, pageW - 85, signY);
  doc.text(`Wali Kelas ${data.className},`, pageW - 85, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(data.waliKelasName, pageW - 85, signY + 23);

  const safeFile = `SIPENA_LEGER_${data.className}_${data.tahunPelajaran.replace('/', '-')}_${data.semester}.pdf`;
  doc.save(safeFile.replace(/\s+/g, '_'));
}

export function exportIndividualLegerToPdf(
  studentRow: LegerExportData['rows'][number],
  data: LegerExportData
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const startY = drawSchoolLetterhead(doc, 'RAPOR / REKAP NILAI AKADEMIK INDIVIDUAL SISWA');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(`Nama Siswa      : ${studentRow.student.name}`, 14, startY);
  doc.text(`NIS / L-P       : ${studentRow.student.nis} (${studentRow.student.gender === 'L' ? 'Laki-laki' : 'Perempuan'})`, 14, startY + 5);
  doc.text(`Kelas           : ${data.className}`, 14, startY + 10);
  doc.text(`Tahun Pelajaran : ${data.tahunPelajaran} — Semester ${data.semester}`, 14, startY + 15);
  doc.text(`Wali Kelas      : ${data.waliKelasName}`, 14, startY + 20);

  const head = [['No', 'Mata Pelajaran', 'Rata Formatif', 'Rata Sumatif', 'SAS', 'Nilai Akhir', 'Predikat', 'Ketuntasan']];
  const body = data.subjects.map((subj, idx) => {
    const c = studentRow.gradesBySubject[subj.subjectId];
    return [
      idx + 1,
      subj.subjectName,
      formatScoreDisplay(c?.rataFormatif ?? null),
      formatScoreDisplay(c?.rataSumatif ?? null),
      formatScoreDisplay(c?.sas ?? null),
      formatScoreDisplay(c?.nilaiAkhir ?? null, data.roundFinal),
      c?.predikat || '-',
      c?.ketuntasan || 'BELUM LENGKAP',
    ];
  });

  autoTable(doc, {
    startY: startY + 26,
    head,
    body,
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 37, 71], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  let signY = ((doc as any).lastAutoTable?.finalY || 180) + 14;
  if (signY > 248) {
    doc.addPage();
    signY = 25;
  }
  doc.setFontSize(9);
  doc.text('Mengetahui,', 18, signY);
  doc.text('Kepala Sekolah,', 18, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(data.kepalaSekolah || 'Kepala SMAS Kristen Amahai', 18, signY + 24);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${data.nipKepalaSekolah || '-'}`, 18, signY + 29);

  doc.text(`Haruru, ${formatWitDate()}`, 125, signY);
  doc.text(`Wali Kelas ${data.className},`, 125, signY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(data.waliKelasName, 125, signY + 24);

  const safeFile = `SIPENA_RAPOR_${studentRow.student.name}_${data.className}_${data.semester}.pdf`;
  doc.save(safeFile.replace(/\s+/g, '_'));
}

export function exportIndividualLegerToExcel(
  studentRow: LegerExportData['rows'][number],
  data: LegerExportData
): void {
  const headerBlock: (string | number)[][] = [
    [`${SCHOOL_IDENTITY.name} (NPSN: ${SCHOOL_IDENTITY.npsn})`],
    [`${SCHOOL_IDENTITY.address}, ${SCHOOL_IDENTITY.location}`],
    ['REKAP NILAI INDIVIDUAL SISWA'],
    [`Nama Siswa: ${studentRow.student.name}`, '', `Kelas: ${data.className}`],
    [`Tahun Pelajaran: ${data.tahunPelajaran}`, '', `Semester: ${data.semester}`],
    [`Wali Kelas: ${data.waliKelasName}`],
    [],
    ['No', 'Mata Pelajaran', 'Rata-rata Formatif', 'Rata-rata Sumatif', 'SAS', 'Nilai Akhir', 'Predikat', 'Ketuntasan'],
  ];

  const body = data.subjects.map((subj, idx) => {
    const c = studentRow.gradesBySubject[subj.subjectId];
    return [
      idx + 1,
      subj.subjectName,
      c?.rataFormatif ?? '-',
      c?.rataSumatif ?? '-',
      c?.sas ?? '-',
      c?.nilaiAkhir === null || c?.nilaiAkhir === undefined ? '-' : data.roundFinal ? c.nilaiAkhirBulat! : c.nilaiAkhir,
      c?.predikat || '-',
      c?.ketuntasan || 'BELUM LENGKAP',
    ];
  });

  const safeFile = `SIPENA_RAPOR_${studentRow.student.name}_${data.className}_${data.semester}.xlsx`;
  downloadRowsAsXlsx([...headerBlock, ...body], 'Rekap Siswa', safeFile.replace(/\s+/g, '_'));
}
