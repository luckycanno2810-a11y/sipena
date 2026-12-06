import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { DEFAULT_PREDIKAT_RANGES } from '../src/types/sipena';
import { hashPassword, generateSecureTempPassword } from './auth';
import {
  SEED_CLASSES,
  SEED_STUDENTS,
  SEED_SUBJECTS,
  SEED_TEACHERS,
  buildSeedAssignments,
} from './seedData';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sipena_amahai.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'WALI_KELAS', 'GURU')),
      is_active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 1,
      notes TEXT DEFAULT '',
      password_reset_requested INTEGER NOT NULL DEFAULT 0,
      has_seen_quick_start INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      grade_level INTEGER NOT NULL,
      track TEXT NOT NULL CHECK(track IN ('UMUM', 'IPA', 'IPS')),
      wali_kelas_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('WAJIB', 'PEMINATAN', 'KHUSUS')),
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS subject_assignments (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      teacher_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(subject_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      nis TEXT NOT NULL,
      name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK(gender IN ('L', 'P')),
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_periods (
      id TEXT PRIMARY KEY,
      tahun_pelajaran TEXT NOT NULL,
      semester TEXT NOT NULL CHECK(semester IN ('Ganjil', 'Genap')),
      status_penginputan TEXT NOT NULL CHECK(status_penginputan IN ('DIBUKA', 'DITUTUP')) DEFAULT 'DIBUKA',
      kktp_locked INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 0,
      kepala_sekolah TEXT NOT NULL DEFAULT 'Kepala SMAS Kristen Amahai',
      nip_kepala_sekolah TEXT NOT NULL DEFAULT '-',
      UNIQUE(tahun_pelajaran, semester)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      period_id TEXT NOT NULL REFERENCES academic_periods(id) ON DELETE CASCADE,
      f1 REAL, f2 REAL, f3 REAL, f4 REAL, f5 REAL, f6 REAL, f7 REAL, f8 REAL,
      s1 REAL, s2 REAL, s3 REAL, s4 REAL, s5 REAL, s6 REAL,
      sas REAL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, subject_id, period_id)
    );

    CREATE TABLE IF NOT EXISTS kktp_settings (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      batas_tuntas REAL NOT NULL DEFAULT 70,
      ranges_json TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(subject_id, class_id)
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      user_name TEXT NOT NULL,
      activity TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grade_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      period_id TEXT NOT NULL,
      class_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      field_key TEXT NOT NULL,
      old_value REAL,
      new_value REAL,
      changed_by_id TEXT,
      changed_by_name TEXT NOT NULL,
      action_type TEXT NOT NULL DEFAULT 'UPDATE' CHECK(action_type IN ('UPDATE', 'RESTORE')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_grades_lookup ON grades(period_id, class_id, subject_id);
    CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(period_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
    CREATE INDEX IF NOT EXISTS idx_grade_audit_scope ON grade_audit_logs(period_id, class_id, subject_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_grade_audit_student ON grade_audit_logs(period_id, student_id, id DESC);
  `);

  // Safe migration for existing SQLite databases missing has_seen_quick_start
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'has_seen_quick_start')) {
    db.exec(`ALTER TABLE users ADD COLUMN has_seen_quick_start INTEGER NOT NULL DEFAULT 0`);
  }

  const hasAdmin = db.prepare(`SELECT id FROM users WHERE id = 'USR-ADMIN'`).get();
  if (!hasAdmin) {
    seedInitialSchoolData();
  }
}

function seedInitialSchoolData(): void {
  const tx = db.transaction(() => {
    // 1. Seed Administrator account (password_hash stays NULL until claimed via First-Run Setup or overridden by ADMIN_PASSCODE)
    db.prepare(`
      INSERT INTO users (id, name, username, password_hash, role, is_active, must_change_password, notes)
      VALUES ('USR-ADMIN', 'Administrator SIPENA', 'admin', NULL, 'ADMIN', 1, 0, 'Administrator Utama SMAS Kristen Amahai')
    `).run();

    // 2. Seed all 21 teachers with cryptographically random hashed initial passwords (never plaintext!)
    const insertTeacher = db.prepare(`
      INSERT INTO users (id, name, username, password_hash, role, is_active, must_change_password, notes)
      VALUES (?, ?, ?, ?, ?, 1, 1, ?)
    `);

    const waliSet = new Set(SEED_CLASSES.map((c) => c.waliKelasTeacherId).filter(Boolean));
    for (const t of SEED_TEACHERS) {
      const role = waliSet.has(t.id) ? 'WALI_KELAS' : 'GURU';
      const initialRandomHash = hashPassword(generateSecureTempPassword(4));
      insertTeacher.run(t.id, t.name, t.username, initialRandomHash, role, t.notes ?? '');
    }

    // 3. Seed 6 classes with initial Wali Kelas
    const insertClass = db.prepare(`
      INSERT INTO classes (id, name, grade_level, track, wali_kelas_user_id)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const cls of SEED_CLASSES) {
      insertClass.run(cls.id, cls.name, cls.gradeLevel, cls.track, cls.waliKelasTeacherId);
    }

    // 4. Seed 19 subjects
    const insertSubject = db.prepare(`
      INSERT INTO subjects (id, code, name, category, display_order)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const subj of SEED_SUBJECTS) {
      insertSubject.run(subj.id, subj.code, subj.name, subj.category, subj.displayOrder);
    }

    // 5. Seed subject-class assignments (MULOK remains teacher_id = NULL => BELUM DITETAPKAN)
    const insertAssign = db.prepare(`
      INSERT INTO subject_assignments (id, subject_id, class_id, teacher_id)
      VALUES (?, ?, ?, ?)
    `);
    const insertKktp = db.prepare(`
      INSERT INTO kktp_settings (id, subject_id, class_id, batas_tuntas, ranges_json, is_locked)
      VALUES (?, ?, ?, 70, ?, 0)
    `);
    const defaultRangesJson = JSON.stringify(DEFAULT_PREDIKAT_RANGES);

    for (const a of buildSeedAssignments()) {
      const assignId = `ASG-${a.subjectId}-${a.classId}`;
      insertAssign.run(assignId, a.subjectId, a.classId, a.teacherId);
      insertKktp.run(`KKTP-${a.subjectId}-${a.classId}`, a.subjectId, a.classId, defaultRangesJson);
    }

    // 6. Seed all 81 students
    const insertStudent = db.prepare(`
      INSERT INTO students (id, nis, name, gender, class_id, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    for (const s of SEED_STUDENTS) {
      insertStudent.run(s.id, s.nis, s.name, s.gender, s.classId);
    }

    // 7. Seed default academic periods
    db.prepare(`
      INSERT INTO academic_periods (id, tahun_pelajaran, semester, status_penginputan, kktp_locked, is_active, kepala_sekolah, nip_kepala_sekolah)
      VALUES
        ('PER-2025-2026-GANJIL', '2025/2026', 'Ganjil', 'DIBUKA', 0, 1, 'Kepala SMAS Kristen Amahai', '-'),
        ('PER-2025-2026-GENAP', '2025/2026', 'Genap', 'DIBUKA', 0, 0, 'Kepala SMAS Kristen Amahai', '-')
    `).run();

    // 8. Initial Google Sheet config placeholder
    db.prepare(`
      INSERT INTO app_config (key, value)
      VALUES ('sheet_config', ?)
    `).run(
      JSON.stringify({
        spreadsheetId: '',
        spreadsheetTitle: '',
        spreadsheetUrl: '',
        autoSync: true,
        lastSyncedAt: null,
      })
    );

    // 9. Log initialization
    db.prepare(`
      INSERT INTO activity_logs (user_id, user_name, activity, details)
      VALUES ('SYSTEM', 'Sistem SIPENA', 'INISIALISASI_DATA', 'Data awal SMAS Kristen Amahai (21 guru, 6 kelas, 19 mapel, 81 siswa) berhasil dimuat.')
    `).run();
  });

  tx();
}

export function logActivity(userId: string | null, userName: string, activity: string, details: string): void {
  db.prepare(`
    INSERT INTO activity_logs (user_id, user_name, activity, details)
    VALUES (?, ?, ?, ?)
  `).run(userId, userName, activity, details);
}

export function getAppConfig<T>(key: string, fallback: T): T {
  const row = db.prepare(`SELECT value FROM app_config WHERE key = ?`).get(key) as { value: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setAppConfig<T>(key: string, value: T): void {
  db.prepare(`
    INSERT INTO app_config (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, JSON.stringify(value));
}
