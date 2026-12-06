export type UserRole = 'ADMIN' | 'WALI_KELAS' | 'GURU';

export type Gender = 'L' | 'P';

export type Semester = 'Ganjil' | 'Genap';

export type InputStatus = 'DIBUKA' | 'DITUTUP';

export interface PredikatRange {
  label: string;
  min: number;
  max: number;
  deskripsi: string;
}

export interface KktpConfig {
  id: string;
  subjectId: string;
  classId: string;
  batasTuntas: number;
  ranges: PredikatRange[];
  isLocked: boolean;
  updatedAt: string;
}

export interface AcademicPeriod {
  id: string;
  tahunPelajaran: string;
  semester: Semester;
  statusPenginputan: InputStatus;
  kktpLocked: boolean;
  isActive: boolean;
  kepalaSekolah: string;
  nipKepalaSekolah: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: number;
  track: 'UMUM' | 'IPA' | 'IPS';
  waliKelasUserId: string | null;
  waliKelasName?: string | null;
}

export interface TeacherUser {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  notes?: string;
  passwordResetRequested?: boolean;
  hasSeenQuickStart?: boolean;
  waliKelasIds: string[];
  waliKelasNames: string[];
  assignments?: SubjectAssignment[];
  createdAt?: string;
  lastLoginAt?: string | null;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  category: 'WAJIB' | 'PEMINATAN' | 'KHUSUS';
  displayOrder: number;
}

export interface SubjectAssignment {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectCategory: 'WAJIB' | 'PEMINATAN' | 'KHUSUS';
  classId: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null; // null => BELUM DITETAPKAN
}

export interface Student {
  id: string;
  nis: string;
  name: string;
  gender: Gender;
  classId: string;
  className?: string;
  isActive: boolean;
}

export interface GradeRecord {
  id?: string;
  studentId: string;
  subjectId: string;
  classId: string;
  periodId: string;
  formatif: (number | null)[]; // length 8
  sumatif: (number | null)[];  // length 6
  sas: number | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface ComputedGrade {
  rataFormatif: number | null;
  filledFormatifCount: number;
  rataSumatif: number | null;
  filledSumatifCount: number;
  sas: number | null;
  missingCategories: string[];
  isComplete: boolean;
  nilaiAkhir: number | null;
  nilaiAkhirBulat: number | null;
  predikat: string;
  deskripsiPredikat: string;
  ketuntasan: 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP';
}

export interface ActivityLog {
  id: number;
  userId: string | null;
  userName: string;
  activity: string;
  details: string;
  createdAt: string;
}

export interface GradeAuditEntry {
  id: number;
  periodId: string;
  classId: string;
  subjectId: string;
  studentId: string;
  studentName: string;
  fieldKey: string;
  oldValue: number | null;
  newValue: number | null;
  changedById: string | null;
  changedByName: string;
  actionType: 'UPDATE' | 'RESTORE';
  createdAt: string;
}

export type RealtimeEvent =
  | {
      type: 'grade:updated';
      periodId: string;
      classId: string;
      subjectId: string;
      updatedById: string;
      updatedByName: string;
      updatedAt: string;
      changedCount: number;
      actionType: 'UPDATE' | 'RESTORE';
    }
  | {
      type: 'kktp:updated';
      subjectId: string;
      classIds: string[];
      updatedById: string;
      updatedByName: string;
      updatedAt: string;
    }
  | {
      type: 'period:updated';
      periodId: string;
      statusPenginputan: InputStatus;
      kktpLocked: boolean;
      updatedByName: string;
    };

export interface SheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

export interface AuthSession {
  token: string;
  user: TeacherUser;
  expiresAt: number;
}

export const DEFAULT_PREDIKAT_RANGES: PredikatRange[] = [
  {
    label: 'Belum Tuntas',
    min: 0,
    max: 69,
    deskripsi: 'Memerlukan pendampingan dan penguatan konsep dasar pada materi esensial.',
  },
  {
    label: 'Cukup',
    min: 70,
    max: 79,
    deskripsi: 'Menunjukkan penguasaan kompetensi dasar yang cukup dan perlu latihan lanjutan.',
  },
  {
    label: 'Baik',
    min: 80,
    max: 89,
    deskripsi: 'Menunjukkan penguasaan kompetensi materi secara baik dan konsisten.',
  },
  {
    label: 'Sangat Baik',
    min: 90,
    max: 100,
    deskripsi: 'Menunjukkan penguasaan materi sangat baik, mendalam, dan melampaui target.',
  },
];
