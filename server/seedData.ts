import type { Gender } from '../src/types/sipena';

export interface SeedClass {
  id: string;
  name: string;
  gradeLevel: number;
  track: 'UMUM' | 'IPA' | 'IPS';
  waliKelasTeacherId: string | null;
}

export interface SeedSubject {
  id: string;
  code: string;
  name: string;
  category: 'WAJIB' | 'PEMINATAN' | 'KHUSUS';
  displayOrder: number;
  classes: string[];
}

export interface SeedTeacher {
  id: string;
  name: string;
  username: string;
  notes?: string;
}

export interface SeedAssignment {
  subjectId: string;
  classId: string;
  teacherId: string | null;
}

export interface SeedStudent {
  id: string;
  nis: string;
  name: string;
  gender: Gender;
  classId: string;
}

const ALL_CLASSES = ['CLS-X1', 'CLS-X2', 'CLS-XIPA', 'CLS-XIPS', 'CLS-XIIPA', 'CLS-XIIPS'];

export const SEED_CLASSES: SeedClass[] = [
  { id: 'CLS-X1', name: 'X-1', gradeLevel: 10, track: 'UMUM', waliKelasTeacherId: 'GRU-19' }, // V. Leunufna, S.Pd
  { id: 'CLS-X2', name: 'X-2', gradeLevel: 10, track: 'UMUM', waliKelasTeacherId: 'GRU-15' }, // H. M. Mainassy, S.Pd
  { id: 'CLS-XIPA', name: 'XI-IPA', gradeLevel: 11, track: 'IPA', waliKelasTeacherId: 'GRU-07' }, // M. Sahetapy, S.Pd
  { id: 'CLS-XIPS', name: 'XI-IPS', gradeLevel: 11, track: 'IPS', waliKelasTeacherId: 'GRU-10' }, // D. Waelaruno, S.Pd
  { id: 'CLS-XIIPA', name: 'XII-IPA', gradeLevel: 12, track: 'IPA', waliKelasTeacherId: 'GRU-09' }, // L. Elly, S.Pd (dapat diubah terpisah)
  { id: 'CLS-XIIPS', name: 'XII-IPS', gradeLevel: 12, track: 'IPS', waliKelasTeacherId: 'GRU-09' }, // L. Elly, S.Pd (dapat diubah terpisah)
];

export const SEED_SUBJECTS: SeedSubject[] = [
  // Mata Pelajaran Semua Kelas
  { id: 'MP-PAK', code: 'PAK', name: 'PAK', category: 'WAJIB', displayOrder: 1, classes: ALL_CLASSES },
  { id: 'MP-PKN', code: 'PKN', name: 'PKN', category: 'WAJIB', displayOrder: 2, classes: ALL_CLASSES },
  { id: 'MP-BIND', code: 'BIND', name: 'BAHASA INDONESIA', category: 'WAJIB', displayOrder: 3, classes: ALL_CLASSES },
  { id: 'MP-BING', code: 'BING', name: 'BAHASA INGGRIS', category: 'WAJIB', displayOrder: 4, classes: ALL_CLASSES },
  { id: 'MP-MTK', code: 'MTK', name: 'MATEMATIKA', category: 'WAJIB', displayOrder: 5, classes: ALL_CLASSES },
  { id: 'MP-SEJ', code: 'SEJ', name: 'SEJARAH INDONESIA', category: 'WAJIB', displayOrder: 6, classes: ALL_CLASSES },
  { id: 'MP-PJOK', code: 'PJOK', name: 'PJOK', category: 'WAJIB', displayOrder: 7, classes: ALL_CLASSES },
  { id: 'MP-INF', code: 'INF', name: 'INFORMATIKA', category: 'WAJIB', displayOrder: 8, classes: ALL_CLASSES },
  { id: 'MP-MULOK', code: 'MULOK', name: 'MULOK', category: 'WAJIB', displayOrder: 9, classes: ALL_CLASSES },
  // Mata Pelajaran Peminatan & Seni
  { id: 'MP-BIO', code: 'BIO', name: 'BIOLOGI', category: 'PEMINATAN', displayOrder: 10, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPA', 'CLS-XIIPA'] },
  { id: 'MP-FIS', code: 'FIS', name: 'FISIKA', category: 'PEMINATAN', displayOrder: 11, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPA', 'CLS-XIIPA'] },
  { id: 'MP-KIM', code: 'KIM', name: 'KIMIA', category: 'PEMINATAN', displayOrder: 12, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPA', 'CLS-XIIPA'] },
  { id: 'MP-MTKTL', code: 'MTK-TL', name: 'MATEMATIKA TL', category: 'PEMINATAN', displayOrder: 13, classes: ['CLS-XIPA', 'CLS-XIIPA'] },
  { id: 'MP-EKO', code: 'EKO', name: 'EKONOMI', category: 'PEMINATAN', displayOrder: 14, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPS', 'CLS-XIIPS'] },
  { id: 'MP-SOS', code: 'SOS', name: 'SOSIOLOGI', category: 'PEMINATAN', displayOrder: 15, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPS', 'CLS-XIIPS'] },
  { id: 'MP-GEO', code: 'GEO', name: 'GEOGRAFI', category: 'PEMINATAN', displayOrder: 16, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIPS', 'CLS-XIIPS'] },
  { id: 'MP-SEJTL', code: 'SEJ-TL', name: 'SEJARAH TL', category: 'PEMINATAN', displayOrder: 17, classes: ['CLS-XIPS', 'CLS-XIIPS'] },
  { id: 'MP-SMUS', code: 'SMUS', name: 'SENI MUSIK', category: 'PEMINATAN', displayOrder: 18, classes: ['CLS-X1', 'CLS-X2', 'CLS-XIIPA', 'CLS-XIIPS'] },
  { id: 'MP-STAR', code: 'STAR', name: 'SENI TARI', category: 'PEMINATAN', displayOrder: 19, classes: ['CLS-XIPA', 'CLS-XIPS'] },
];

export const SEED_TEACHERS: SeedTeacher[] = [
  { id: 'GRU-01', name: 'L. Frans, S.Pd', username: 'l.frans' },
  { id: 'GRU-02', name: 'J. Hitijahubessy, S.Pd', username: 'j.hitijahubessy' },
  { id: 'GRU-03', name: 'I. Tomasoa, S.Pd', username: 'i.tomasoa' },
  { id: 'GRU-04', name: 'T. Telussa, S.Si', username: 't.telussa' },
  { id: 'GRU-05', name: 'M. Kapitan, S.Pd.,Gr', username: 'm.kapitan' },
  { id: 'GRU-06', name: 'M. Polnaya, S.Pd.,Gr', username: 'm.polnaya' },
  { id: 'GRU-07', name: 'M. Sahetapy, S.Pd', username: 'm.sahetapy' },
  { id: 'GRU-08', name: 'M. Sopacuaperu, S.Pd', username: 'm.sopacuaperu', notes: 'Pengembangan Diri & Seni Musik' },
  { id: 'GRU-09', name: 'L. Elly, S.Pd', username: 'l.elly', notes: 'Wali Kelas XII' },
  { id: 'GRU-10', name: 'D. Waelaruno, S.Pd', username: 'd.waelaruno' },
  { id: 'GRU-11', name: 'J. Rumlus, S.Pd', username: 'j.rumlus' },
  { id: 'GRU-12', name: 'L. M. Wacanno, S.Pd.Gr', username: 'l.m.wacanno' },
  { id: 'GRU-13', name: 'H. Werinussa, S.Pd.Gr', username: 'h.werinussa' },
  { id: 'GRU-14', name: 'H. Mainassy, SE', username: 'h.mainassy' },
  { id: 'GRU-15', name: 'H. M. Mainassy, S.Pd', username: 'h.m.mainassy' },
  { id: 'GRU-16', name: 'Paula P. Sohilait, S.P.W.K', username: 'paula.sohilait' },
  { id: 'GRU-17', name: 'K. Batlajery, S.Si.Teol', username: 'k.batlajery' },
  { id: 'GRU-18', name: 'F. Amarduan, S.Pd', username: 'f.amarduan' },
  { id: 'GRU-19', name: 'V. Leunufna, S.Pd', username: 'v.leunufna' },
  { id: 'GRU-20', name: 'Pdt. F. Hallatu, M.M.', username: 'f.hallatu' },
  { id: 'GRU-21', name: 'Maria Adelaida Wattimena, S.S', username: 'maria.wattimena' },
];

// Explicit teacher mapping for each (subjectId, classId). Any missing pair stays null (BELUM DITETAPKAN).
const ASSIGNMENT_MAP: Record<string, string> = {
  // 1. L. Frans, S.Pd: Geografi X-1, X-2, XI-IPS
  'MP-GEO|CLS-X1': 'GRU-01',
  'MP-GEO|CLS-X2': 'GRU-01',
  'MP-GEO|CLS-XIPS': 'GRU-01',

  // 2. J. Hitijahubessy, S.Pd: Biologi X-1, X-2
  'MP-BIO|CLS-X1': 'GRU-02',
  'MP-BIO|CLS-X2': 'GRU-02',

  // 3. I. Tomasoa, S.Pd: Biologi XI-IPA
  'MP-BIO|CLS-XIPA': 'GRU-03',

  // 4. T. Telussa, S.Si: Biologi XII-IPA
  'MP-BIO|CLS-XIIPA': 'GRU-04',

  // 5. M. Kapitan, S.Pd.,Gr: Bahasa Indonesia semua kelas
  'MP-BIND|CLS-X1': 'GRU-05',
  'MP-BIND|CLS-X2': 'GRU-05',
  'MP-BIND|CLS-XIPA': 'GRU-05',
  'MP-BIND|CLS-XIPS': 'GRU-05',
  'MP-BIND|CLS-XIIPA': 'GRU-05',
  'MP-BIND|CLS-XIIPS': 'GRU-05',

  // 6. M. Polnaya, S.Pd.,Gr: Matematika semua kelas + Matematika TL XI-IPA, XII-IPA
  'MP-MTK|CLS-X1': 'GRU-06',
  'MP-MTK|CLS-X2': 'GRU-06',
  'MP-MTK|CLS-XIPA': 'GRU-06',
  'MP-MTK|CLS-XIPS': 'GRU-06',
  'MP-MTK|CLS-XIIPA': 'GRU-06',
  'MP-MTK|CLS-XIIPS': 'GRU-06',
  'MP-MTKTL|CLS-XIPA': 'GRU-06',
  'MP-MTKTL|CLS-XIIPA': 'GRU-06',

  // 7. M. Sahetapy, S.Pd: Informatika X-1, X-2; Fisika XI-IPA
  'MP-INF|CLS-X1': 'GRU-07',
  'MP-INF|CLS-X2': 'GRU-07',
  'MP-FIS|CLS-XIPA': 'GRU-07',

  // 8. M. Sopacuaperu, S.Pd: Seni Musik X-1, X-2, XII-IPA, XII-IPS
  'MP-SMUS|CLS-X1': 'GRU-08',
  'MP-SMUS|CLS-X2': 'GRU-08',
  'MP-SMUS|CLS-XIIPA': 'GRU-08',
  'MP-SMUS|CLS-XIIPS': 'GRU-08',

  // 9. L. Elly, S.Pd: Sejarah Indonesia X-1, X-2
  'MP-SEJ|CLS-X1': 'GRU-09',
  'MP-SEJ|CLS-X2': 'GRU-09',

  // 10. D. Waelaruno, S.Pd: Sejarah Indonesia XI; Sejarah TL XI-IPS
  'MP-SEJ|CLS-XIPA': 'GRU-10',
  'MP-SEJ|CLS-XIPS': 'GRU-10',
  'MP-SEJTL|CLS-XIPS': 'GRU-10',

  // 11. J. Rumlus, S.Pd: Fisika X-1, X-2
  'MP-FIS|CLS-X1': 'GRU-11',
  'MP-FIS|CLS-X2': 'GRU-11',

  // 12. L. M. Wacanno, S.Pd.Gr: Informatika XI, XII; Fisika XII-IPA
  'MP-INF|CLS-XIPA': 'GRU-12',
  'MP-INF|CLS-XIPS': 'GRU-12',
  'MP-INF|CLS-XIIPA': 'GRU-12',
  'MP-INF|CLS-XIIPS': 'GRU-12',
  'MP-FIS|CLS-XIIPA': 'GRU-12',

  // 13. H. Werinussa, S.Pd.Gr: Kimia X-1, X-2, XI-IPA, XII-IPA
  'MP-KIM|CLS-X1': 'GRU-13',
  'MP-KIM|CLS-X2': 'GRU-13',
  'MP-KIM|CLS-XIPA': 'GRU-13',
  'MP-KIM|CLS-XIIPA': 'GRU-13',

  // 14. H. Mainassy, SE: Ekonomi X-1, X-2, XI-IPS, XII-IPS
  'MP-EKO|CLS-X1': 'GRU-14',
  'MP-EKO|CLS-X2': 'GRU-14',
  'MP-EKO|CLS-XIPS': 'GRU-14',
  'MP-EKO|CLS-XIIPS': 'GRU-14',

  // 15. H. M. Mainassy, S.Pd: PJOK semua kelas
  'MP-PJOK|CLS-X1': 'GRU-15',
  'MP-PJOK|CLS-X2': 'GRU-15',
  'MP-PJOK|CLS-XIPA': 'GRU-15',
  'MP-PJOK|CLS-XIPS': 'GRU-15',
  'MP-PJOK|CLS-XIIPA': 'GRU-15',
  'MP-PJOK|CLS-XIIPS': 'GRU-15',

  // 16. Paula P. Sohilait, S.P.W.K: Geografi XII-IPS
  'MP-GEO|CLS-XIIPS': 'GRU-16',

  // 17. K. Batlajery, S.Si.Teol: Seni Tari XI-IPA, XI-IPS; PAK semua kelas
  'MP-STAR|CLS-XIPA': 'GRU-17',
  'MP-STAR|CLS-XIPS': 'GRU-17',
  'MP-PAK|CLS-X1': 'GRU-17',
  'MP-PAK|CLS-X2': 'GRU-17',
  'MP-PAK|CLS-XIPA': 'GRU-17',
  'MP-PAK|CLS-XIPS': 'GRU-17',
  'MP-PAK|CLS-XIIPA': 'GRU-17',
  'MP-PAK|CLS-XIIPS': 'GRU-17',

  // 18. F. Amarduan, S.Pd: Sosiologi semua kelas (X-1, X-2, XI-IPS, XII-IPS)
  'MP-SOS|CLS-X1': 'GRU-18',
  'MP-SOS|CLS-X2': 'GRU-18',
  'MP-SOS|CLS-XIPS': 'GRU-18',
  'MP-SOS|CLS-XIIPS': 'GRU-18',

  // 19. V. Leunufna, S.Pd: PKN X-1, X-2; Sejarah Indonesia XII; Sejarah TL XII-IPS
  'MP-PKN|CLS-X1': 'GRU-19',
  'MP-PKN|CLS-X2': 'GRU-19',
  'MP-SEJ|CLS-XIIPA': 'GRU-19',
  'MP-SEJ|CLS-XIIPS': 'GRU-19',
  'MP-SEJTL|CLS-XIIPS': 'GRU-19',

  // 20. Pdt. F. Hallatu, M.M.: PKN XI dan XII
  'MP-PKN|CLS-XIPA': 'GRU-20',
  'MP-PKN|CLS-XIPS': 'GRU-20',
  'MP-PKN|CLS-XIIPA': 'GRU-20',
  'MP-PKN|CLS-XIIPS': 'GRU-20',

  // 21. Maria Adelaida Wattimena, S.S: Bahasa Inggris semua kelas
  'MP-BING|CLS-X1': 'GRU-21',
  'MP-BING|CLS-X2': 'GRU-21',
  'MP-BING|CLS-XIPA': 'GRU-21',
  'MP-BING|CLS-XIPS': 'GRU-21',
  'MP-BING|CLS-XIIPA': 'GRU-21',
  'MP-BING|CLS-XIIPS': 'GRU-21',
};

export function buildSeedAssignments(): SeedAssignment[] {
  const list: SeedAssignment[] = [];
  for (const subj of SEED_SUBJECTS) {
    for (const classId of subj.classes) {
      const key = `${subj.id}|${classId}`;
      list.push({
        subjectId: subj.id,
        classId,
        teacherId: ASSIGNMENT_MAP[key] ?? null, // MULOK stays null -> BELUM DITETAPKAN
      });
    }
  }
  return list;
}

const RAW_STUDENTS: Array<[string, Gender, string]> = [
  // KELAS X-1 (12)
  ['ALIA LATULEKAL', 'P', 'CLS-X1'],
  ['ARMITA MAREWANE', 'P', 'CLS-X1'],
  ['CALVIN LESSA', 'L', 'CLS-X1'],
  ['GIZELA AHWALAM', 'P', 'CLS-X1'],
  ['GRACIA HAKAPAA', 'P', 'CLS-X1'],
  ['HELENA REMONNA', 'P', 'CLS-X1'],
  ['JOHAN LESIELA', 'L', 'CLS-X1'],
  ['JOLVA BERASA', 'P', 'CLS-X1'],
  ['MARCHEL KAPITAN', 'L', 'CLS-X1'],
  ['REYNALDI HEHANUSSA', 'L', 'CLS-X1'],
  ['STILEN WATTIMURY', 'P', 'CLS-X1'],
  ['TASYA AMARMOLLO', 'P', 'CLS-X1'],

  // KELAS X-2 (12)
  ['AMELIA KABRAHANUBUN', 'P', 'CLS-X2'],
  ['GERALDINE SIAUTA', 'P', 'CLS-X2'],
  ['GIOVHANY KUBELA', 'L', 'CLS-X2'],
  ['HENI LATUL', 'P', 'CLS-X2'],
  ['JOHAN SARKOL', 'L', 'CLS-X2'],
  ['KEZIA TELAPARY', 'P', 'CLS-X2'],
  ['KRELVI MAITIMU', 'L', 'CLS-X2'],
  ['LAURA HEHANUSSA', 'P', 'CLS-X2'],
  ['MELIANOY STEPY SOUISA', 'P', 'CLS-X2'],
  ['NOVEARGOLA RUMAINAL', 'P', 'CLS-X2'],
  ['REGITA SALAKAY', 'P', 'CLS-X2'],
  ['YOMIMA URIMALE', 'P', 'CLS-X2'],

  // KELAS XI-IPA (16)
  ['ANGGUN SAMALELAWAY', 'P', 'CLS-XIPA'],
  ['ARON HEHAKAYA', 'L', 'CLS-XIPA'],
  ['CLARA WAELARUNO', 'P', 'CLS-XIPA'],
  ['DALTON MAOLLO', 'L', 'CLS-XIPA'],
  ['EDOWARD BEHUKU', 'L', 'CLS-XIPA'],
  ['FERNANDA NANLOHY', 'P', 'CLS-XIPA'],
  ['GEORGE MALUTA', 'L', 'CLS-XIPA'],
  ['MARSYE HAKAPAA', 'P', 'CLS-XIPA'],
  ['POILAMA WALEURU', 'P', 'CLS-XIPA'],
  ['PRIZHIELLYA SIAHYA', 'P', 'CLS-XIPA'],
  ['SAMUEL G SOPAHELUWAKAN', 'L', 'CLS-XIPA'],
  ['SICILIA LATUILE', 'P', 'CLS-XIPA'],
  ['SINDY REHENA', 'P', 'CLS-XIPA'],
  ['STIEN LEKIPIOUW', 'P', 'CLS-XIPA'],
  ['YAKOB MATAYANE', 'L', 'CLS-XIPA'],
  ['YOSEFIN WONMALY', 'P', 'CLS-XIPA'],

  // KELAS XI-IPS (16)
  ['ALMENDO INGRATUBUN', 'L', 'CLS-XIPS'],
  ['ANTANASIUS ELLY SANAKY', 'L', 'CLS-XIPS'],
  ['CHELSEA PATTYPELOHY', 'P', 'CLS-XIPS'],
  ['FILIA HAKAPAA', 'P', 'CLS-XIPS'],
  ['FRINALDO SAHULAU', 'L', 'CLS-XIPS'],
  ['GABRIELA MARAHINA', 'P', 'CLS-XIPS'],
  ['GIOVANY LEUNUFNA', 'L', 'CLS-XIPS'],
  ['GLORY SILAYA', 'P', 'CLS-XIPS'],
  ['GUSTY LOUPATTY', 'L', 'CLS-XIPS'],
  ['IRVIN TITASAM', 'L', 'CLS-XIPS'],
  ['IVON SOUMOKIL', 'P', 'CLS-XIPS'],
  ['JENNY KOLOHUWEY', 'P', 'CLS-XIPS'],
  ['JOEL MADA', 'L', 'CLS-XIPS'],
  ['MARVEL APITULA', 'L', 'CLS-XIPS'],
  ['MORES ILERY', 'L', 'CLS-XIPS'],
  ['YULIANA WATHURU', 'P', 'CLS-XIPS'],

  // KELAS XII-IPA (6)
  ['ALVIEDA S. D. HUKOM', 'L', 'CLS-XIIPA'],
  ['ANELITA JALMAF', 'P', 'CLS-XIIPA'],
  ['ANGEL SIAHAYA', 'P', 'CLS-XIIPA'],
  ['DORKAS MALOKY', 'P', 'CLS-XIIPA'],
  ['JHON M. ELAKE', 'L', 'CLS-XIIPA'],
  ['OKTAVIA DAMA', 'P', 'CLS-XIIPA'],

  // KELAS XII-IPS (19)
  ['ARIEL WONKUHY', 'L', 'CLS-XIIPS'],
  ['CHRISTIAN SIRAH', 'L', 'CLS-XIIPS'],
  ['CORNELES HOROHURA', 'L', 'CLS-XIIPS'],
  ['DOVANDRI SOPALATU', 'L', 'CLS-XIIPS'],
  ['FISTY RUTUMALESSY', 'L', 'CLS-XIIPS'],
  ['GLEN J. HOROKUBUN', 'L', 'CLS-XIIPS'],
  ['HELENA WAELARUNO', 'P', 'CLS-XIIPS'],
  ['JEKRIS SILFATA', 'L', 'CLS-XIIPS'],
  ['JUAN KOHUNUSSA', 'L', 'CLS-XIIPS'],
  ['KELVIN KOHUNUSSA', 'L', 'CLS-XIIPS'],
  ['MARSYA YAMLEAAN', 'P', 'CLS-XIIPS'],
  ['MELANI LAWETODA', 'P', 'CLS-XIIPS'],
  ['PASCA DE FRETES', 'L', 'CLS-XIIPS'],
  ['PATRICIO KAPITAN', 'L', 'CLS-XIIPS'],
  ['PETRA TOISUTA', 'L', 'CLS-XIIPS'],
  ['RANI RATUEMBUN', 'P', 'CLS-XIIPS'],
  ['REVAN MAATOKE', 'L', 'CLS-XIIPS'],
  ['RIVALDI SIAHAYA', 'L', 'CLS-XIIPS'],
  ['SAUHAU MARAYATE', 'L', 'CLS-XIIPS'],
];

export const SEED_STUDENTS: SeedStudent[] = RAW_STUDENTS.map(([name, gender, classId], idx) => ({
  id: `SIS-${String(idx + 1).padStart(3, '0')}`,
  nis: `2425${String(idx + 1).padStart(4, '0')}`,
  name,
  gender,
  classId,
}));
