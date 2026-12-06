import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import { computeGrade, isValidScore, normalizeClassCode, parseScore, SCHOOL_IDENTITY } from '../src/lib/gradeCalc';
import {
  AcademicPeriod,
  DEFAULT_PREDIKAT_RANGES,
  GradeAuditEntry,
  KktpConfig,
  PredikatRange,
  SheetConfig,
  SubjectAssignment,
  TeacherUser,
  UserRole,
} from '../src/types/sipena';
import {
  createSessionToken,
  generateSecureTempPassword,
  generateUsernameFromName,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from './auth';
import { db, getAppConfig, logActivity, setAppConfig } from './db';
import { broadcastRealtime } from './realtime';

const AUDIT_FIELD_TO_COL: Record<string, string> = {
  F1: 'f1',
  F2: 'f2',
  F3: 'f3',
  F4: 'f4',
  F5: 'f5',
  F6: 'f6',
  F7: 'f7',
  F8: 'f8',
  S1: 's1',
  S2: 's2',
  S3: 's3',
  S4: 's4',
  S5: 's5',
  S6: 's6',
  SAS: 'sas',
};

const AUDIT_FIELD_KEYS = [
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8',
  'S1', 'S2', 'S3', 'S4', 'S5', 'S6',
  'SAS',
] as const;

interface AuthenticatedRequest extends Request {
  user?: TeacherUser;
}

function hydrateUser(userId: string): TeacherUser | null {
  const row = db
    .prepare(
      `SELECT id, name, username, role, is_active, must_change_password, has_seen_quick_start, notes, password_reset_requested, created_at, last_login_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        username: string;
        role: UserRole;
        is_active: number;
        must_change_password: number;
        has_seen_quick_start: number;
        notes: string;
        password_reset_requested: number;
        created_at: string;
        last_login_at: string | null;
      }
    | undefined;

  if (!row) return null;

  const waliRows = db
    .prepare(`SELECT id, name FROM classes WHERE wali_kelas_user_id = ? ORDER BY grade_level, name`)
    .all(row.id) as Array<{ id: string; name: string }>;

  const effectiveRole: UserRole =
    row.role === 'ADMIN' ? 'ADMIN' : waliRows.length > 0 ? 'WALI_KELAS' : 'GURU';

  const assignmentRows = db
    .prepare(
      `SELECT sa.id, sa.subject_id, s.name AS subject_name, s.category AS subject_category,
              sa.class_id, c.name AS class_name, sa.teacher_id, u.name AS teacher_name
       FROM subject_assignments sa
       JOIN subjects s ON s.id = sa.subject_id
       JOIN classes c ON c.id = sa.class_id
       LEFT JOIN users u ON u.id = sa.teacher_id
       WHERE sa.teacher_id = ?
       ORDER BY s.display_order, c.grade_level, c.name`
    )
    .all(row.id) as Array<{
    id: string;
    subject_id: string;
    subject_name: string;
    subject_category: 'WAJIB' | 'PEMINATAN' | 'KHUSUS';
    class_id: string;
    class_name: string;
    teacher_id: string | null;
    teacher_name: string | null;
  }>;

  const assignments: SubjectAssignment[] = assignmentRows.map((a) => ({
    id: a.id,
    subjectId: a.subject_id,
    subjectName: a.subject_name,
    subjectCategory: a.subject_category,
    classId: a.class_id,
    className: a.class_name,
    teacherId: a.teacher_id,
    teacherName: a.teacher_name,
  }));

  return {
    id: row.id,
    name: row.name,
    username: row.username,
    role: effectiveRole,
    isActive: row.is_active === 1,
    mustChangePassword: row.must_change_password === 1,
    hasSeenQuickStart: row.has_seen_quick_start === 1,
    notes: row.notes || '',
    passwordResetRequested: row.password_reset_requested === 1,
    waliKelasIds: waliRows.map((w) => w.id),
    waliKelasNames: waliRows.map((w) => w.name),
    assignments,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

function getAllAssignments(): SubjectAssignment[] {
  const rows = db
    .prepare(
      `SELECT sa.id, sa.subject_id, s.name AS subject_name, s.category AS subject_category,
              sa.class_id, c.name AS class_name, sa.teacher_id, u.name AS teacher_name
       FROM subject_assignments sa
       JOIN subjects s ON s.id = sa.subject_id
       JOIN classes c ON c.id = sa.class_id
       LEFT JOIN users u ON u.id = sa.teacher_id
       ORDER BY s.display_order, c.grade_level, c.name`
    )
    .all() as Array<{
    id: string;
    subject_id: string;
    subject_name: string;
    subject_category: 'WAJIB' | 'PEMINATAN' | 'KHUSUS';
    class_id: string;
    class_name: string;
    teacher_id: string | null;
    teacher_name: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    subjectId: r.subject_id,
    subjectName: r.subject_name,
    subjectCategory: r.subject_category,
    classId: r.class_id,
    className: r.class_name,
    teacherId: r.teacher_id,
    teacherName: r.teacher_name,
  }));
}

function getKktpMap(): Map<string, KktpConfig> {
  const rows = db.prepare(`SELECT * FROM kktp_settings`).all() as Array<{
    id: string;
    subject_id: string;
    class_id: string;
    batas_tuntas: number;
    ranges_json: string;
    is_locked: number;
    updated_at: string;
  }>;
  const map = new Map<string, KktpConfig>();
  for (const r of rows) {
    let ranges: PredikatRange[] = DEFAULT_PREDIKAT_RANGES;
    try {
      ranges = JSON.parse(r.ranges_json) as PredikatRange[];
    } catch {
      ranges = DEFAULT_PREDIKAT_RANGES;
    }
    map.set(`${r.subject_id}|${r.class_id}`, {
      id: r.id,
      subjectId: r.subject_id,
      classId: r.class_id,
      batasTuntas: r.batas_tuntas,
      ranges,
      isLocked: r.is_locked === 1,
      updatedAt: r.updated_at,
    });
  }
  return map;
}

function getActivePeriod(): AcademicPeriod {
  const row =
    (db.prepare(`SELECT * FROM academic_periods WHERE is_active = 1 LIMIT 1`).get() as any) ||
    (db.prepare(`SELECT * FROM academic_periods ORDER BY id DESC LIMIT 1`).get() as any);
  return {
    id: row.id,
    tahunPelajaran: row.tahun_pelajaran,
    semester: row.semester,
    statusPenginputan: row.status_penginputan,
    kktpLocked: row.kktp_locked === 1,
    isActive: row.is_active === 1,
    kepalaSekolah: row.kepala_sekolah,
    nipKepalaSekolah: row.nip_kepala_sekolah,
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak valid atau belum masuk. Silakan login kembali.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan login kembali.' });
    return;
  }
  const user = hydrateUser(payload.userId);
  if (!user || !user.isActive) {
    res.status(403).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya tersedia untuk Administrator.' });
    return;
  }
  next();
}

function syncUserRoleFromClasses(userId: string): void {
  const u = db.prepare(`SELECT role FROM users WHERE id = ?`).get(userId) as { role: UserRole } | undefined;
  if (!u || u.role === 'ADMIN') return;
  const waliCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM classes WHERE wali_kelas_user_id = ?`).get(userId) as { cnt: number }
  ).cnt;
  const newRole: UserRole = waliCount > 0 ? 'WALI_KELAS' : 'GURU';
  db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(newRole, userId);
}

// In-memory brute-force protection for login (max 5 failed attempts per 5 minutes)
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCK_MS = 5 * 60 * 1000;
const loginAttempts = new Map<string, { count: number; lockUntil: number }>();

function getLoginAttemptKey(req: Request, username: string): string {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
    .split(',')[0]
    .trim();
  return `${username}|${ip}`;
}

function buildTeacherCredentialMeta(userId: string): {
  subjectsLabel: string;
  classesLabel: string;
  waliKelasLabel: string;
} {
  const hydrated = hydrateUser(userId);
  const subjects = Array.from(new Set((hydrated?.assignments || []).map((a) => a.subjectName)));
  const classes = Array.from(new Set((hydrated?.assignments || []).map((a) => a.className)));
  const wali = hydrated?.waliKelasNames || [];
  return {
    subjectsLabel: subjects.length > 0 ? subjects.join(', ') : 'Belum ditetapkan',
    classesLabel: classes.length > 0 ? classes.join(', ') : '-',
    waliKelasLabel: wali.length > 0 ? wali.join(', ') : '',
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // =========================================================================
  // 1. AUTHENTICATION & FIRST-RUN ADMIN SETUP
  // =========================================================================

  router.get('/auth/setup-status', (_req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const adminRow = db
      .prepare(`SELECT password_hash FROM users WHERE id = 'USR-ADMIN'`)
      .get() as { password_hash: string | null } | undefined;
    const needsAdminSetup = !envPasscode && (!adminRow || !adminRow.password_hash);
    res.json({
      needsAdminSetup,
      envPasscodeActive: Boolean(envPasscode),
    });
  });

  router.post('/auth/setup-admin', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({ error: 'Password administrator sudah dikonfigurasi melalui pengaturan server.' });
      return;
    }
    const adminRow = db
      .prepare(`SELECT id, password_hash FROM users WHERE id = 'USR-ADMIN'`)
      .get() as { id: string; password_hash: string | null } | undefined;
    if (adminRow?.password_hash) {
      res.status(409).json({ error: 'Akun Administrator sudah diaktifkan sebelumnya. Silakan login.' });
      return;
    }

    const password = String(req.body?.password ?? '');
    const adminName = String(req.body?.name ?? 'Administrator SIPENA').trim();
    if (password.length < 6) {
      res.status(400).json({ error: 'Password Administrator minimal harus 6 karakter.' });
      return;
    }

    const hashed = hashPassword(password);
    const result = db
      .prepare(
        `UPDATE users SET password_hash = ?, name = ?, must_change_password = 0, last_login_at = datetime('now')
         WHERE id = 'USR-ADMIN' AND password_hash IS NULL`
      )
      .run(hashed, adminName || 'Administrator SIPENA');

    if (result.changes === 0) {
      res.status(409).json({ error: 'Akun Administrator sudah diaktifkan.' });
      return;
    }

    logActivity('USR-ADMIN', adminName || 'Administrator SIPENA', 'AKTIVASI_ADMIN', 'Password awal Administrator berhasil ditetapkan.');
    const user = hydrateUser('USR-ADMIN')!;
    const session = createSessionToken(user);
    res.json({ token: session.token, expiresAt: session.expiresAt, user });
  });

  router.post('/auth/login', (req, res) => {
    const username = String(req.body?.username ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const attemptKey = getLoginAttemptKey(req, username);
    const now = Date.now();
    const prevAttempt = loginAttempts.get(attemptKey);
    if (prevAttempt && prevAttempt.lockUntil > now) {
      const waitMins = Math.max(1, Math.ceil((prevAttempt.lockUntil - now) / 60000));
      res.status(429).json({
        error: `Terlalu banyak percobaan login gagal. Coba kembali dalam ${waitMins} menit.`,
      });
      return;
    }

    const recordFailure = () => {
      const curr = loginAttempts.get(attemptKey);
      const nextCount = curr && curr.lockUntil <= now ? 1 : (curr?.count || 0) + 1;
      loginAttempts.set(attemptKey, {
        count: nextCount,
        lockUntil: nextCount >= LOGIN_MAX_ATTEMPTS ? now + LOGIN_LOCK_MS : 0,
      });
    };

    const userRow = db
      .prepare(`SELECT id, username, password_hash, role, is_active FROM users WHERE LOWER(username) = ?`)
      .get(username) as
      | { id: string; username: string; password_hash: string | null; role: UserRole; is_active: number }
      | undefined;

    if (!userRow) {
      recordFailure();
      res.status(401).json({ error: 'Username atau password tidak sesuai.' });
      return;
    }

    if (userRow.is_active !== 1) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Administrator sekolah.' });
      return;
    }

    let valid = false;
    const envAdminPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (userRow.id === 'USR-ADMIN' && envAdminPasscode) {
      const a = Buffer.from(password);
      const b = Buffer.from(envAdminPasscode);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      valid = verifyPassword(password, userRow.password_hash);
    }

    if (!valid) {
      recordFailure();
      res.status(401).json({ error: 'Username atau password tidak sesuai.' });
      return;
    }

    loginAttempts.delete(attemptKey);
    db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(userRow.id);
    const user = hydrateUser(userRow.id)!;
    logActivity(user.id, user.name, 'LOGIN', `Berhasil masuk sebagai ${user.role}.`);
    const session = createSessionToken(user);
    res.json({ token: session.token, expiresAt: session.expiresAt, user });
  });

  router.post('/auth/request-reset', (req, res) => {
    const username = String(req.body?.username ?? '').trim().toLowerCase();
    if (!username) {
      res.status(400).json({ error: 'Masukkan username Anda terlebih dahulu.' });
      return;
    }
    const row = db
      .prepare(`SELECT id, name, role FROM users WHERE LOWER(username) = ?`)
      .get(username) as { id: string; name: string; role: UserRole } | undefined;

    if (row && row.role !== 'ADMIN') {
      db.prepare(`UPDATE users SET password_reset_requested = 1 WHERE id = ?`).run(row.id);
      logActivity(row.id, row.name, 'PERMINTAAN_RESET_PASSWORD', `Pengguna (${username}) mengajukan reset password kepada Administrator.`);
    }

    res.json({
      message:
        'Permintaan reset password telah dicatat. Silakan hubungi Administrator SMAS Kristen Amahai untuk memperoleh password sementara baru.',
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'Password baru minimal harus 6 karakter.' });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'Password baru harus berbeda dari password saat ini.' });
      return;
    }

    const row = db
      .prepare(`SELECT password_hash FROM users WHERE id = ?`)
      .get(user.id) as { password_hash: string | null };

    const envAdminPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (user.id === 'USR-ADMIN' && envAdminPasscode) {
      res.status(400).json({ error: 'Password Administrator dikelola melalui variabel lingkungan ADMIN_PASSCODE.' });
      return;
    }

    if (!verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }

    const nextHash = hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, must_change_password = 0, password_reset_requested = 0 WHERE id = ?`).run(
      nextHash,
      user.id
    );
    logActivity(user.id, user.name, 'UBAH_PASSWORD', 'Pengguna memperbarui password akun.');
    const refreshed = hydrateUser(user.id)!;
    res.json({ user: refreshed, message: 'Password berhasil diperbarui.' });
  });

  router.post('/auth/quick-start-seen', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    db.prepare(`UPDATE users SET has_seen_quick_start = 1 WHERE id = ?`).run(user.id);
    const refreshed = hydrateUser(user.id)!;
    res.json({ user: refreshed });
  });

  // =========================================================================
  // 2. BOOTSTRAP DATA (SCOPED BY ROLE)
  // =========================================================================

  router.get('/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periods = (
      db.prepare(`SELECT * FROM academic_periods ORDER BY tahun_pelajaran DESC, semester ASC`).all() as any[]
    ).map((p) => ({
      id: p.id,
      tahunPelajaran: p.tahun_pelajaran,
      semester: p.semester,
      statusPenginputan: p.status_penginputan,
      kktpLocked: p.kktp_locked === 1,
      isActive: p.is_active === 1,
      kepalaSekolah: p.kepala_sekolah,
      nipKepalaSekolah: p.nip_kepala_sekolah,
    }));

    const activePeriod = periods.find((p) => p.isActive) || periods[0];

    const classes = (
      db
        .prepare(
          `SELECT c.id, c.name, c.grade_level, c.track, c.wali_kelas_user_id, u.name AS wali_kelas_name
           FROM classes c
           LEFT JOIN users u ON u.id = c.wali_kelas_user_id
           ORDER BY c.grade_level, c.name`
        )
        .all() as any[]
    ).map((c) => ({
      id: c.id,
      name: c.name,
      gradeLevel: c.grade_level,
      track: c.track,
      waliKelasUserId: c.wali_kelas_user_id,
      waliKelasName: c.wali_kelas_name,
    }));

    const subjects = (
      db.prepare(`SELECT * FROM subjects ORDER BY display_order, name`).all() as any[]
    ).map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      category: s.category,
      displayOrder: s.display_order,
    }));

    const allAssignments = getAllAssignments();
    const visibleAssignments =
      user.role === 'ADMIN'
        ? allAssignments
        : allAssignments.filter(
            (a) => a.teacherId === user.id || user.waliKelasIds.includes(a.classId)
          );

    const sheetConfig = getAppConfig<SheetConfig>('sheet_config', {
      spreadsheetId: '',
      spreadsheetTitle: '',
      spreadsheetUrl: '',
      autoSync: true,
      lastSyncedAt: null,
    });

    res.json({
      user,
      periods,
      activePeriod,
      classes,
      subjects,
      assignments: visibleAssignments,
      sheetConfig,
    });
  });

  // =========================================================================
  // 3. TEACHER DASHBOARD & GRADEBOOK (STRICT RBAC)
  // =========================================================================

  router.get('/dashboard/teacher', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periodId = String(req.query.periodId || getActivePeriod().id);
    const period = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(periodId) as any;
    if (!period) {
      res.status(404).json({ error: 'Periode tahun pelajaran tidak ditemukan.' });
      return;
    }

    const kktpMap = getKktpMap();
    const myAssignments =
      user.role === 'ADMIN'
        ? getAllAssignments()
        : getAllAssignments().filter((a) => a.teacherId === user.id);

    const studentsByClass = new Map<string, number>();
    const studentCounts = db
      .prepare(`SELECT class_id, COUNT(*) AS cnt FROM students WHERE is_active = 1 GROUP BY class_id`)
      .all() as Array<{ class_id: string; cnt: number }>;
    for (const sc of studentCounts) {
      studentsByClass.set(sc.class_id, sc.cnt);
    }

    const gradesStmt = db.prepare(
      `SELECT g.* FROM grades g
       JOIN students s ON s.id = g.student_id
       WHERE g.period_id = ? AND g.subject_id = ? AND s.class_id = ? AND s.is_active = 1`
    );

    let totalTargetEntries = 0;
    let totalComplete = 0;
    let totalIncomplete = 0;
    const uniqueStudents = new Set<string>();
    const uniqueClasses = new Set<string>();
    const uniqueSubjects = new Set<string>();

    const assignmentSummaries = myAssignments.map((a) => {
      const studentCount = studentsByClass.get(a.classId) || 0;
      uniqueClasses.add(a.classId);
      uniqueSubjects.add(a.subjectId);

      const classStudents = db
        .prepare(`SELECT id FROM students WHERE class_id = ? AND is_active = 1`)
        .all(a.classId) as Array<{ id: string }>;
      for (const cs of classStudents) uniqueStudents.add(cs.id);

      const rows = gradesStmt.all(periodId, a.subjectId, a.classId) as any[];
      const kktp = kktpMap.get(`${a.subjectId}|${a.classId}`);
      let completedCount = 0;
      let tuntasCount = 0;
      let sumAkhir = 0;

      for (const r of rows) {
        const computed = computeGrade(
          {
            formatif: [r.f1, r.f2, r.f3, r.f4, r.f5, r.f6, r.f7, r.f8],
            sumatif: [r.s1, r.s2, r.s3, r.s4, r.s5, r.s6],
            sas: r.sas,
          },
          kktp
        );
        if (computed.isComplete && computed.nilaiAkhir !== null) {
          completedCount++;
          sumAkhir += computed.nilaiAkhir;
          if (computed.ketuntasan === 'TUNTAS') tuntasCount++;
        }
      }

      const incompleteCount = Math.max(0, studentCount - completedCount);
      totalTargetEntries += studentCount;
      totalComplete += completedCount;
      totalIncomplete += incompleteCount;

      return {
        ...a,
        studentCount,
        completedCount,
        incompleteCount,
        tuntasCount,
        averageScore: completedCount > 0 ? Number((sumAkhir / completedCount).toFixed(2)) : null,
        completionPercent: studentCount > 0 ? Math.round((completedCount / studentCount) * 100) : 0,
        kktpBatas: kktp?.batasTuntas ?? 70,
      };
    });

    const overallCompletion =
      totalTargetEntries > 0 ? Math.round((totalComplete / totalTargetEntries) * 100) : 0;

    res.json({
      period: {
        id: period.id,
        tahunPelajaran: period.tahun_pelajaran,
        semester: period.semester,
        statusPenginputan: period.status_penginputan,
        kktpLocked: period.kktp_locked === 1,
      },
      summary: {
        totalSubjects: uniqueSubjects.size,
        totalClasses: uniqueClasses.size,
        totalUniqueStudents: uniqueStudents.size,
        totalTargetEntries,
        totalComplete,
        totalIncomplete,
        overallCompletion,
      },
      assignments: assignmentSummaries,
    });
  });

  // Get spreadsheet grade rows for a specific (periodId, classId, subjectId)
  router.get('/grades', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periodId = String(req.query.periodId || getActivePeriod().id);
    const classId = String(req.query.classId || '');
    const subjectId = String(req.query.subjectId || '');

    if (!classId || !subjectId) {
      res.status(400).json({ error: 'Parameter classId dan subjectId wajib diisi.' });
      return;
    }

    const assignment = db
      .prepare(
        `SELECT sa.id, sa.subject_id, s.name AS subject_name, sa.class_id, c.name AS class_name,
                sa.teacher_id, u.name AS teacher_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         LEFT JOIN users u ON u.id = sa.teacher_id
         WHERE sa.subject_id = ? AND sa.class_id = ?`
      )
      .get(subjectId, classId) as any;

    if (!assignment) {
      res.status(404).json({ error: 'Mata pelajaran tidak terdaftar pada kelas yang dipilih.' });
      return;
    }

    const isAssignedTeacher = assignment.teacher_id === user.id;
    const isHomeroomForClass = user.waliKelasIds.includes(classId);
    if (user.role !== 'ADMIN' && !isAssignedTeacher && !isHomeroomForClass) {
      res.status(403).json({
        error: 'Akses ditolak. Anda tidak memiliki izin untuk melihat nilai mata pelajaran guru lain.',
      });
      return;
    }

    const period = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(periodId) as any;
    if (!period) {
      res.status(404).json({ error: 'Periode tahun pelajaran tidak ditemukan.' });
      return;
    }

    const canEdit =
      (user.role === 'ADMIN' || isAssignedTeacher) &&
      (period.status_penginputan === 'DIBUKA' || user.role === 'ADMIN');

    const students = db
      .prepare(`SELECT id, nis, name, gender, class_id FROM students WHERE class_id = ? AND is_active = 1 ORDER BY name ASC`)
      .all(classId) as Array<{ id: string; nis: string; name: string; gender: 'L' | 'P'; class_id: string }>;

    const gradeRows = db
      .prepare(`SELECT * FROM grades WHERE period_id = ? AND subject_id = ?`)
      .all(periodId, subjectId) as any[];
    const gradeByStudent = new Map<string, any>();
    for (const g of gradeRows) {
      gradeByStudent.set(g.student_id, g);
    }

    const kktp = getKktpMap().get(`${subjectId}|${classId}`) || {
      id: `KKTP-${subjectId}-${classId}`,
      subjectId,
      classId,
      batasTuntas: 70,
      ranges: DEFAULT_PREDIKAT_RANGES,
      isLocked: false,
      updatedAt: '',
    };

    const records = students.map((st) => {
      const g = gradeByStudent.get(st.id);
      const formatif = g ? [g.f1, g.f2, g.f3, g.f4, g.f5, g.f6, g.f7, g.f8] : Array(8).fill(null);
      const sumatif = g ? [g.s1, g.s2, g.s3, g.s4, g.s5, g.s6] : Array(6).fill(null);
      const sas = g ? g.sas : null;
      return {
        student: st,
        grade: {
          id: g?.id,
          studentId: st.id,
          subjectId,
          classId,
          periodId,
          formatif,
          sumatif,
          sas,
          updatedBy: g?.updated_by ?? null,
          updatedAt: g?.updated_at ?? null,
        },
      };
    });

    res.json({
      assignment: {
        subjectId: assignment.subject_id,
        subjectName: assignment.subject_name,
        classId: assignment.class_id,
        className: assignment.class_name,
        teacherId: assignment.teacher_id,
        teacherName: assignment.teacher_name,
      },
      period: {
        id: period.id,
        tahunPelajaran: period.tahun_pelajaran,
        semester: period.semester,
        statusPenginputan: period.status_penginputan,
        kktpLocked: period.kktp_locked === 1,
        kepalaSekolah: period.kepala_sekolah,
      },
      kktp,
      canEdit,
      records,
    });
  });

  // Bulk save grades (auto-save or explicit SIMPAN PERUBAHAN)
  router.put('/grades/bulk', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { periodId, classId, subjectId, items } = req.body as {
      periodId?: string;
      classId?: string;
      subjectId?: string;
      items?: Array<{
        studentId: string;
        formatif: (number | null)[];
        sumatif: (number | null)[];
        sas: number | null;
      }>;
    };

    if (!periodId || !classId || !subjectId || !Array.isArray(items)) {
      res.status(400).json({ error: 'Payload penyimpanan nilai tidak lengkap.' });
      return;
    }

    const assignment = db
      .prepare(
        `SELECT sa.teacher_id, s.name AS subject_name, c.name AS class_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         WHERE sa.subject_id = ? AND sa.class_id = ?`
      )
      .get(subjectId, classId) as { teacher_id: string | null; subject_name: string; class_name: string } | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Penugasan mata pelajaran dan kelas tidak ditemukan.' });
      return;
    }

    // Strict RBAC: ONLY Admin or assigned subject teacher can mutate grades!
    if (user.role !== 'ADMIN' && assignment.teacher_id !== user.id) {
      res.status(403).json({
        error: 'Akses ditolak. Anda tidak diperkenankan mengubah nilai mata pelajaran guru lain.',
      });
      return;
    }

    const period = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(periodId) as any;
    if (!period) {
      res.status(404).json({ error: 'Periode tahun pelajaran tidak ditemukan.' });
      return;
    }

    if (period.status_penginputan === 'DITUTUP' && user.role !== 'ADMIN') {
      res.status(423).json({
        error: 'Penginputan nilai pada periode ini telah ditutup oleh Administrator.',
      });
      return;
    }

    // Validate all score bounds 0..100 before writing anything
    const studentRows = db
      .prepare(`SELECT id, name FROM students WHERE class_id = ? AND is_active = 1`)
      .all(classId) as Array<{ id: string; name: string }>;
    const studentNameMap = new Map(studentRows.map((s) => [s.id, s.name]));

    const validatedItems: Array<{
      studentId: string;
      f: (number | null)[];
      s: (number | null)[];
      sas: number | null;
    }> = [];
    for (const item of items) {
      if (!studentNameMap.has(item.studentId)) {
        res.status(400).json({ error: `Siswa ${item.studentId} tidak terdaftar pada kelas ini.` });
        return;
      }
      const f = Array.from({ length: 8 }, (_, idx) => parseScore(item.formatif?.[idx]));
      const s = Array.from({ length: 6 }, (_, idx) => parseScore(item.sumatif?.[idx]));
      const sas = parseScore(item.sas);

      for (const v of [...f, ...s, sas]) {
        if (!isValidScore(v)) {
          res.status(400).json({ error: 'Nilai harus berada dalam rentang 0 sampai 100.' });
          return;
        }
      }
      validatedItems.push({ studentId: item.studentId, f, s, sas });
    }

    // Load existing values for cell-level audit diffing
    const existingRows = db
      .prepare(
        `SELECT student_id, f1, f2, f3, f4, f5, f6, f7, f8, s1, s2, s3, s4, s5, s6, sas
         FROM grades
         WHERE period_id = ? AND subject_id = ? AND class_id = ?`
      )
      .all(periodId, subjectId, classId) as Array<Record<string, any>>;
    const existingMap = new Map(existingRows.map((r) => [String(r.student_id), r]));

    const nowIso = new Date().toISOString();
    const upsert = db.prepare(`
      INSERT INTO grades (
        id, student_id, subject_id, class_id, period_id,
        f1, f2, f3, f4, f5, f6, f7, f8,
        s1, s2, s3, s4, s5, s6, sas,
        updated_by, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?
      )
      ON CONFLICT(student_id, subject_id, period_id) DO UPDATE SET
        class_id = excluded.class_id,
        f1 = excluded.f1, f2 = excluded.f2, f3 = excluded.f3, f4 = excluded.f4,
        f5 = excluded.f5, f6 = excluded.f6, f7 = excluded.f7, f8 = excluded.f8,
        s1 = excluded.s1, s2 = excluded.s2, s3 = excluded.s3, s4 = excluded.s4,
        s5 = excluded.s5, s6 = excluded.s6, sas = excluded.sas,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `);

    const insertAudit = db.prepare(`
      INSERT INTO grade_audit_logs (
        period_id, class_id, subject_id, student_id, student_name,
        field_key, old_value, new_value, changed_by_id, changed_by_name,
        action_type, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPDATE', ?)
    `);

    let changedCellsCount = 0;

    const tx = db.transaction(() => {
      for (const it of validatedItems) {
        const prev = existingMap.get(it.studentId);
        const studentName = studentNameMap.get(it.studentId) || it.studentId;
        const nextValues: (number | null)[] = [...it.f, ...it.s, it.sas];

        for (let idx = 0; idx < AUDIT_FIELD_KEYS.length; idx++) {
          const fieldKey = AUDIT_FIELD_KEYS[idx];
          const colName = AUDIT_FIELD_TO_COL[fieldKey];
          const rawPrev = prev ? prev[colName] : null;
          const prevVal: number | null =
            rawPrev === null || rawPrev === undefined ? null : Number(rawPrev);
          const nextVal: number | null = nextValues[idx];

          if (prevVal !== nextVal) {
            insertAudit.run(
              periodId,
              classId,
              subjectId,
              it.studentId,
              studentName,
              fieldKey,
              prevVal,
              nextVal,
              user.id,
              user.name,
              nowIso
            );
            changedCellsCount++;
          }
        }

        const gradeId = `GRD-${periodId}-${subjectId}-${it.studentId}`;
        upsert.run(
          gradeId,
          it.studentId,
          subjectId,
          classId,
          periodId,
          it.f[0], it.f[1], it.f[2], it.f[3], it.f[4], it.f[5], it.f[6], it.f[7],
          it.s[0], it.s[1], it.s[2], it.s[3], it.s[4], it.s[5],
          it.sas,
          user.name,
          nowIso
        );
      }
      logActivity(
        user.id,
        user.name,
        'SIMPAN_NILAI',
        `Menyimpan ${validatedItems.length} baris nilai (${changedCellsCount} sel berubah) ${assignment.subject_name} (${assignment.class_name}) periode ${period.tahun_pelajaran} ${period.semester}.`
      );
    });

    tx();

    if (changedCellsCount > 0) {
      broadcastRealtime({
        type: 'grade:updated',
        periodId,
        classId,
        subjectId,
        updatedById: user.id,
        updatedByName: user.name,
        updatedAt: nowIso,
        changedCount: changedCellsCount,
        actionType: 'UPDATE',
      });
    }

    res.json({
      savedCount: validatedItems.length,
      changedCellsCount,
      updatedAt: nowIso,
      message: `Berhasil menyimpan ${validatedItems.length} data nilai siswa.`,
    });
  });

  // Cell-level grade change audit log (strict RBAC matching GET /grades)
  router.get('/grades/audit', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periodId = String(req.query.periodId || getActivePeriod().id);
    const classId = String(req.query.classId || '');
    const subjectId = String(req.query.subjectId || '');
    const studentId = String(req.query.studentId || '').trim();
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 120)));

    if (!classId || !subjectId) {
      res.status(400).json({ error: 'Parameter classId dan subjectId wajib diisi.' });
      return;
    }

    const assignment = db
      .prepare(`SELECT teacher_id FROM subject_assignments WHERE subject_id = ? AND class_id = ?`)
      .get(subjectId, classId) as { teacher_id: string | null } | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Kombinasi mata pelajaran dan kelas tidak ditemukan.' });
      return;
    }

    const isOwnerTeacher = assignment.teacher_id === user.id;
    const isWaliOfClass = user.waliKelasIds.includes(classId);
    if (user.role !== 'ADMIN' && !isOwnerTeacher && !isWaliOfClass) {
      res.status(403).json({
        error: 'Akses ditolak. Anda hanya dapat melihat riwayat nilai pada mata pelajaran atau kelas yang Anda ampu.',
      });
      return;
    }

    const rows = (
      studentId
        ? db
            .prepare(
              `SELECT id, period_id, class_id, subject_id, student_id, student_name,
                      field_key, old_value, new_value, changed_by_id, changed_by_name,
                      action_type, created_at
               FROM grade_audit_logs
               WHERE period_id = ? AND class_id = ? AND subject_id = ? AND student_id = ?
               ORDER BY id DESC
               LIMIT ?`
            )
            .all(periodId, classId, subjectId, studentId, limit)
        : db
            .prepare(
              `SELECT id, period_id, class_id, subject_id, student_id, student_name,
                      field_key, old_value, new_value, changed_by_id, changed_by_name,
                      action_type, created_at
               FROM grade_audit_logs
               WHERE period_id = ? AND class_id = ? AND subject_id = ?
               ORDER BY id DESC
               LIMIT ?`
            )
            .all(periodId, classId, subjectId, limit)
    ) as any[];

    const entries: GradeAuditEntry[] = rows.map((r) => ({
      id: r.id,
      periodId: r.period_id,
      classId: r.class_id,
      subjectId: r.subject_id,
      studentId: r.student_id,
      studentName: r.student_name,
      fieldKey: r.field_key,
      oldValue: r.old_value === null || r.old_value === undefined ? null : Number(r.old_value),
      newValue: r.new_value === null || r.new_value === undefined ? null : Number(r.new_value),
      changedById: r.changed_by_id,
      changedByName: r.changed_by_name,
      actionType: r.action_type === 'RESTORE' ? 'RESTORE' : 'UPDATE',
      createdAt: r.created_at,
    }));

    res.json({ entries });
  });

  // 1-click restore of a specific previous score from grade_audit_logs
  router.post('/grades/audit/:auditId/restore', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const auditId = Number(req.params.auditId);
    if (!Number.isInteger(auditId) || auditId <= 0) {
      res.status(400).json({ error: 'ID riwayat audit tidak valid.' });
      return;
    }

    const entry = db
      .prepare(
        `SELECT id, period_id, class_id, subject_id, student_id, student_name, field_key, old_value, new_value
         FROM grade_audit_logs WHERE id = ?`
      )
      .get(auditId) as
      | {
          id: number;
          period_id: string;
          class_id: string;
          subject_id: string;
          student_id: string;
          student_name: string;
          field_key: string;
          old_value: number | null;
          new_value: number | null;
        }
      | undefined;

    if (!entry) {
      res.status(404).json({ error: 'Catatan riwayat perubahan nilai tidak ditemukan.' });
      return;
    }

    const colName = AUDIT_FIELD_TO_COL[entry.field_key];
    if (!colName) {
      res.status(400).json({ error: 'Komponen nilai pada riwayat audit tidak dikenali.' });
      return;
    }

    const assignment = db
      .prepare(
        `SELECT sa.teacher_id, s.name AS subject_name, c.name AS class_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         WHERE sa.subject_id = ? AND sa.class_id = ?`
      )
      .get(entry.subject_id, entry.class_id) as
      | { teacher_id: string | null; subject_name: string; class_name: string }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Penugasan mata pelajaran tidak ditemukan.' });
      return;
    }

    // Strict RBAC: ONLY Admin or assigned subject teacher can restore grades
    if (user.role !== 'ADMIN' && assignment.teacher_id !== user.id) {
      res.status(403).json({
        error: 'Akses ditolak. Anda tidak diperkenankan memulihkan nilai mata pelajaran guru lain.',
      });
      return;
    }

    const period = db
      .prepare(`SELECT id, tahun_pelajaran, semester, status_penginputan FROM academic_periods WHERE id = ?`)
      .get(entry.period_id) as
      | { id: string; tahun_pelajaran: string; semester: string; status_penginputan: string }
      | undefined;
    if (!period) {
      res.status(404).json({ error: 'Periode tahun pelajaran tidak ditemukan.' });
      return;
    }
    if (period.status_penginputan === 'DITUTUP' && user.role !== 'ADMIN') {
      res.status(423).json({
        error: 'Penginputan nilai pada periode ini telah ditutup oleh Administrator.',
      });
      return;
    }

    const restoreValue: number | null =
      entry.old_value === null || entry.old_value === undefined ? null : Number(entry.old_value);
    const nowIso = new Date().toISOString();

    const tx = db.transaction(() => {
      const existingGrade = db
        .prepare(
          `SELECT id, ${colName} AS current_val FROM grades WHERE student_id = ? AND subject_id = ? AND period_id = ?`
        )
        .get(entry.student_id, entry.subject_id, entry.period_id) as
        | { id: string; current_val: number | null }
        | undefined;

      const currentVal: number | null =
        existingGrade && existingGrade.current_val !== null && existingGrade.current_val !== undefined
          ? Number(existingGrade.current_val)
          : null;

      if (!existingGrade) {
        const gradeId = `GRD-${entry.period_id}-${entry.subject_id}-${entry.student_id}`;
        db.prepare(
          `INSERT INTO grades (id, student_id, subject_id, class_id, period_id, ${colName}, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          gradeId,
          entry.student_id,
          entry.subject_id,
          entry.class_id,
          entry.period_id,
          restoreValue,
          user.name,
          nowIso
        );
      } else {
        db.prepare(
          `UPDATE grades SET ${colName} = ?, updated_by = ?, updated_at = ? WHERE id = ?`
        ).run(restoreValue, user.name, nowIso, existingGrade.id);
      }

      db.prepare(
        `INSERT INTO grade_audit_logs (
          period_id, class_id, subject_id, student_id, student_name,
          field_key, old_value, new_value, changed_by_id, changed_by_name,
          action_type, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RESTORE', ?)`
      ).run(
        entry.period_id,
        entry.class_id,
        entry.subject_id,
        entry.student_id,
        entry.student_name,
        entry.field_key,
        currentVal,
        restoreValue,
        user.id,
        user.name,
        nowIso
      );

      logActivity(
        user.id,
        user.name,
        'PULIHKAN_NILAI',
        `Memulihkan nilai ${entry.field_key} milik ${entry.student_name} (${assignment.subject_name} ${assignment.class_name}) dari ${currentVal ?? 'Kosong'} kembali ke ${restoreValue ?? 'Kosong'}.`
      );
    });

    tx();

    broadcastRealtime({
      type: 'grade:updated',
      periodId: entry.period_id,
      classId: entry.class_id,
      subjectId: entry.subject_id,
      updatedById: user.id,
      updatedByName: user.name,
      updatedAt: nowIso,
      changedCount: 1,
      actionType: 'RESTORE',
    });

    res.json({
      message: `Nilai ${entry.field_key} milik ${entry.student_name} berhasil dipulihkan ke ${restoreValue === null ? 'Kosong' : restoreValue}.`,
      restoredField: entry.field_key,
      restoredValue: restoreValue,
      studentName: entry.student_name,
      updatedAt: nowIso,
    });
  });

  // =========================================================================
  // 4. KKTP CONFIGURATION
  // =========================================================================

  router.get('/kktp', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const allAssignments = getAllAssignments();
    const visible =
      user.role === 'ADMIN'
        ? allAssignments
        : allAssignments.filter((a) => a.teacherId === user.id || user.waliKelasIds.includes(a.classId));

    const kktpMap = getKktpMap();
    const activePeriod = getActivePeriod();

    const list = visible.map((a) => {
      const cfg = kktpMap.get(`${a.subjectId}|${a.classId}`) || {
        id: `KKTP-${a.subjectId}-${a.classId}`,
        subjectId: a.subjectId,
        classId: a.classId,
        batasTuntas: 70,
        ranges: DEFAULT_PREDIKAT_RANGES,
        isLocked: false,
        updatedAt: '',
      };
      return {
        ...cfg,
        subjectName: a.subjectName,
        className: a.className,
        teacherId: a.teacherId,
        teacherName: a.teacherName,
        canEdit:
          user.role === 'ADMIN' ||
          (a.teacherId === user.id && !activePeriod.kktpLocked && !cfg.isLocked),
      };
    });

    res.json({ kktpLockedGlobally: activePeriod.kktpLocked, items: list });
  });

  router.put('/kktp/:subjectId/:classId', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { subjectId, classId } = req.params;
    const { batasTuntas, ranges, isLocked, applyToAllMyClassesForSubject } = req.body as {
      batasTuntas?: number;
      ranges?: PredikatRange[];
      isLocked?: boolean;
      applyToAllMyClassesForSubject?: boolean;
    };

    const assignment = db
      .prepare(
        `SELECT sa.teacher_id, s.name AS subject_name, c.name AS class_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         WHERE sa.subject_id = ? AND sa.class_id = ?`
      )
      .get(subjectId, classId) as { teacher_id: string | null; subject_name: string; class_name: string } | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Mata pelajaran dan kelas tidak ditemukan.' });
      return;
    }

    if (user.role !== 'ADMIN' && assignment.teacher_id !== user.id) {
      res.status(403).json({ error: 'Anda tidak memiliki izin mengubah KKTP mata pelajaran ini.' });
      return;
    }

    const activePeriod = getActivePeriod();
    const existing = db
      .prepare(`SELECT is_locked FROM kktp_settings WHERE subject_id = ? AND class_id = ?`)
      .get(subjectId, classId) as { is_locked: number } | undefined;

    if (user.role !== 'ADMIN' && (activePeriod.kktpLocked || existing?.is_locked === 1)) {
      res.status(423).json({ error: 'Pengaturan KKTP sedang dikunci oleh Administrator.' });
      return;
    }

    const batas = Number(batasTuntas);
    if (!Number.isFinite(batas) || batas < 0 || batas > 100) {
      res.status(400).json({ error: 'Nilai batas ketuntasan harus berada di rentang 0–100.' });
      return;
    }

    if (!Array.isArray(ranges) || ranges.length < 2) {
      res.status(400).json({ error: 'Rentang predikat minimal harus memiliki 2 tingkatan.' });
      return;
    }

    const sanitizedRanges: PredikatRange[] = ranges.map((r) => ({
      label: String(r.label || '').trim() || 'Predikat',
      min: Number(r.min),
      max: Number(r.max),
      deskripsi: String(r.deskripsi || '').trim(),
    }));

    for (const r of sanitizedRanges) {
      if (!Number.isFinite(r.min) || !Number.isFinite(r.max) || r.min < 0 || r.max > 100 || r.min > r.max) {
        res.status(400).json({ error: `Rentang predikat "${r.label}" tidak valid (harus 0–100 dan min ≤ max).` });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const targetClassIds: string[] = [classId];

    if (applyToAllMyClassesForSubject) {
      const siblingRows =
        user.role === 'ADMIN'
          ? (db.prepare(`SELECT class_id FROM subject_assignments WHERE subject_id = ?`).all(subjectId) as Array<{ class_id: string }>)
          : (db
              .prepare(`SELECT class_id FROM subject_assignments WHERE subject_id = ? AND teacher_id = ?`)
              .all(subjectId, user.id) as Array<{ class_id: string }>);
      for (const sr of siblingRows) {
        if (!targetClassIds.includes(sr.class_id)) targetClassIds.push(sr.class_id);
      }
    }

    const upsert = db.prepare(`
      INSERT INTO kktp_settings (id, subject_id, class_id, batas_tuntas, ranges_json, is_locked, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(subject_id, class_id) DO UPDATE SET
        batas_tuntas = excluded.batas_tuntas,
        ranges_json = excluded.ranges_json,
        is_locked = CASE WHEN ? = 1 THEN excluded.is_locked ELSE kktp_settings.is_locked END,
        updated_at = excluded.updated_at
    `);

    const isAdminFlag = user.role === 'ADMIN' ? 1 : 0;
    const lockVal = isLocked ? 1 : 0;

    const tx = db.transaction(() => {
      for (const cid of targetClassIds) {
        upsert.run(
          `KKTP-${subjectId}-${cid}`,
          subjectId,
          cid,
          batas,
          JSON.stringify(sanitizedRanges),
          lockVal,
          nowIso,
          isAdminFlag
        );
      }
      logActivity(
        user.id,
        user.name,
        'UBAH_KKTP',
        `Memperbarui KKTP ${assignment.subject_name} (batas ${batas}) untuk ${targetClassIds.length} kelas.`
      );
    });
    tx();

    broadcastRealtime({
      type: 'kktp:updated',
      subjectId,
      classIds: targetClassIds,
      updatedById: user.id,
      updatedByName: user.name,
      updatedAt: nowIso,
    });

    res.json({
      message: `KKTP berhasil diperbarui untuk ${targetClassIds.length} kelas tanpa mengubah nilai asli siswa.`,
      updatedClasses: targetClassIds.length,
    });
  });

  // =========================================================================
  // 5. HOMEROOM DASHBOARD & LEGER NILAI (STRICT RBAC)
  // =========================================================================

  router.get('/leger', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periodId = String(req.query.periodId || getActivePeriod().id);
    const classId = String(req.query.classId || user.waliKelasIds[0] || '');

    if (!classId) {
      res.status(400).json({ error: 'Pilih kelas terlebih dahulu.' });
      return;
    }

    // Strict RBAC: Admin OR Wali Kelas of that specific class!
    if (user.role !== 'ADMIN' && !user.waliKelasIds.includes(classId)) {
      res.status(403).json({
        error: 'Akses ditolak. Wali kelas hanya dapat mengakses kelas perwaliannya.',
      });
      return;
    }

    const cls = db
      .prepare(
        `SELECT c.id, c.name, c.grade_level, c.track, c.wali_kelas_user_id, u.name AS wali_kelas_name
         FROM classes c
         LEFT JOIN users u ON u.id = c.wali_kelas_user_id
         WHERE c.id = ?`
      )
      .get(classId) as any;

    if (!cls) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }

    const period = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(periodId) as any;
    if (!period) {
      res.status(404).json({ error: 'Periode tahun pelajaran tidak ditemukan.' });
      return;
    }

    const students = db
      .prepare(`SELECT id, nis, name, gender, class_id FROM students WHERE class_id = ? AND is_active = 1 ORDER BY name ASC`)
      .all(classId) as Array<{ id: string; nis: string; name: string; gender: 'L' | 'P'; class_id: string }>;

    const classSubjects = db
      .prepare(
        `SELECT sa.subject_id, s.code, s.name AS subject_name, s.category, s.display_order,
                sa.teacher_id, u.name AS teacher_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         LEFT JOIN users u ON u.id = sa.teacher_id
         WHERE sa.class_id = ?
         ORDER BY s.display_order, s.name`
      )
      .all(classId) as Array<{
      subject_id: string;
      code: string;
      subject_name: string;
      category: string;
      display_order: number;
      teacher_id: string | null;
      teacher_name: string | null;
    }>;

    const kktpMap = getKktpMap();
    const gradeRows = db
      .prepare(
        `SELECT g.* FROM grades g
         JOIN students s ON s.id = g.student_id
         WHERE g.period_id = ? AND s.class_id = ? AND s.is_active = 1`
      )
      .all(periodId, classId) as any[];

    const gradeLookup = new Map<string, any>();
    for (const g of gradeRows) {
      gradeLookup.set(`${g.student_id}|${g.subject_id}`, g);
    }

    const subjectStats = classSubjects.map((subj) => {
      const kktp = kktpMap.get(`${subj.subject_id}|${classId}`);
      let filledCount = 0;
      let tuntasCount = 0;
      let belumTuntasCount = 0;
      let highest: number | null = null;
      let lowest: number | null = null;
      let sum = 0;

      for (const st of students) {
        const g = gradeLookup.get(`${st.id}|${subj.subject_id}`);
        const comp = computeGrade(
          g
            ? {
                formatif: [g.f1, g.f2, g.f3, g.f4, g.f5, g.f6, g.f7, g.f8],
                sumatif: [g.s1, g.s2, g.s3, g.s4, g.s5, g.s6],
                sas: g.sas,
              }
            : null,
          kktp
        );
        if (comp.isComplete && comp.nilaiAkhir !== null) {
          filledCount++;
          sum += comp.nilaiAkhir;
          if (highest === null || comp.nilaiAkhir > highest) highest = comp.nilaiAkhir;
          if (lowest === null || comp.nilaiAkhir < lowest) lowest = comp.nilaiAkhir;
          if (comp.ketuntasan === 'TUNTAS') tuntasCount++;
          else belumTuntasCount++;
        }
      }

      return {
        subjectId: subj.subject_id,
        code: subj.code,
        subjectName: subj.subject_name,
        category: subj.category,
        teacherId: subj.teacher_id,
        teacherName: subj.teacher_name,
        kktpBatas: kktp?.batasTuntas ?? 70,
        studentCount: students.length,
        filledCount,
        missingCount: Math.max(0, students.length - filledCount),
        tuntasCount,
        belumTuntasCount,
        average: filledCount > 0 ? Number((sum / filledCount).toFixed(2)) : null,
        highest,
        lowest,
      };
    });

    const studentRows = students.map((st) => {
      const gradesBySubject: Record<
        string,
        {
          rataFormatif: number | null;
          rataSumatif: number | null;
          sas: number | null;
          nilaiAkhir: number | null;
          nilaiAkhirBulat: number | null;
          predikat: string;
          deskripsiPredikat: string;
          ketuntasan: 'TUNTAS' | 'BELUM TUNTAS' | 'BELUM LENGKAP';
          missingCategories: string[];
          kktpBatas: number;
          updatedAt: string | null;
        }
      > = {};

      let sumNilai = 0;
      let countComplete = 0;
      let countTuntas = 0;
      let countBelumTuntas = 0;

      for (const subj of classSubjects) {
        const g = gradeLookup.get(`${st.id}|${subj.subject_id}`);
        const kktp = kktpMap.get(`${subj.subject_id}|${classId}`);
        const comp = computeGrade(
          g
            ? {
                formatif: [g.f1, g.f2, g.f3, g.f4, g.f5, g.f6, g.f7, g.f8],
                sumatif: [g.s1, g.s2, g.s3, g.s4, g.s5, g.s6],
                sas: g.sas,
              }
            : null,
          kktp
        );

        gradesBySubject[subj.subject_id] = {
          rataFormatif: comp.rataFormatif,
          rataSumatif: comp.rataSumatif,
          sas: comp.sas,
          nilaiAkhir: comp.nilaiAkhir,
          nilaiAkhirBulat: comp.nilaiAkhirBulat,
          predikat: comp.predikat,
          deskripsiPredikat: comp.deskripsiPredikat,
          ketuntasan: comp.ketuntasan,
          missingCategories: comp.missingCategories,
          kktpBatas: kktp?.batasTuntas ?? 70,
          updatedAt: g?.updated_at ?? null,
        };

        if (comp.isComplete && comp.nilaiAkhir !== null) {
          countComplete++;
          sumNilai += comp.nilaiAkhir;
          if (comp.ketuntasan === 'TUNTAS') countTuntas++;
          else countBelumTuntas++;
        }
      }

      const rataRataAkhir = countComplete > 0 ? Number((sumNilai / countComplete).toFixed(2)) : null;
      const statusAkhir =
        countComplete < classSubjects.length
          ? 'BELUM LENGKAP'
          : countBelumTuntas > 0
            ? 'BELUM TUNTAS'
            : 'TUNTAS';

      return {
        student: st,
        gradesBySubject,
        jumlahNilai: countComplete > 0 ? Number(sumNilai.toFixed(2)) : null,
        rataRataAkhir,
        completedSubjects: countComplete,
        totalSubjects: classSubjects.length,
        tuntasSubjects: countTuntas,
        belumTuntasSubjects: countBelumTuntas,
        statusAkhir,
        rank: null as number | null,
      };
    });

    // Strict optional class ranking: ONLY students with 100% complete required subjects are ranked
    const eligibleForRank = studentRows
      .filter((r) => r.totalSubjects > 0 && r.completedSubjects === r.totalSubjects && r.rataRataAkhir !== null)
      .sort((a, b) => (b.rataRataAkhir! - a.rataRataAkhir!) || a.student.name.localeCompare(b.student.name));

    let lastScore: number | null = null;
    let currentRank = 0;
    eligibleForRank.forEach((row, idx) => {
      if (lastScore === null || row.rataRataAkhir !== lastScore) {
        currentRank = idx + 1;
        lastScore = row.rataRataAkhir;
      }
      row.rank = currentRank;
    });

    const completedStudentAvgs = studentRows
      .map((r) => r.rataRataAkhir)
      .filter((v): v is number => v !== null);
    const classAverage =
      completedStudentAvgs.length > 0
        ? Number((completedStudentAvgs.reduce((a, b) => a + b, 0) / completedStudentAvgs.length).toFixed(2))
        : null;

    res.json({
      schoolClass: {
        id: cls.id,
        name: cls.name,
        gradeLevel: cls.grade_level,
        track: cls.track,
        waliKelasUserId: cls.wali_kelas_user_id,
        waliKelasName: cls.wali_kelas_name || 'Belum Ditetapkan',
      },
      period: {
        id: period.id,
        tahunPelajaran: period.tahun_pelajaran,
        semester: period.semester,
        statusPenginputan: period.status_penginputan,
        kepalaSekolah: period.kepala_sekolah,
        nipKepalaSekolah: period.nip_kepala_sekolah,
      },
      demographics: {
        total: students.length,
        male: students.filter((s) => s.gender === 'L').length,
        female: students.filter((s) => s.gender === 'P').length,
        classAverage,
      },
      subjects: subjectStats,
      rows: studentRows,
    });
  });

  // =========================================================================
  // 6. ADMIN MANAGEMENT ROUTES
  // =========================================================================

  // 6A. Teachers & Accounts
  router.get('/admin/teachers', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, name, username, role, is_active, must_change_password, notes, password_reset_requested, created_at, last_login_at
         FROM users ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, name ASC`
      )
      .all() as any[];

    const teachers = rows.map((r) => hydrateUser(r.id)!);
    res.json({ teachers });
  });

  router.post('/admin/teachers', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const requestedUsername = String(req.body?.username ?? '').trim().toLowerCase();
    const notes = String(req.body?.notes ?? '').trim();
    const customPassword = String(req.body?.password ?? '').trim();

    if (!name) {
      res.status(400).json({ error: 'Nama guru wajib diisi.' });
      return;
    }

    let username = requestedUsername || generateUsernameFromName(name);
    const existing = db.prepare(`SELECT id FROM users WHERE LOWER(username) = ?`).get(username);
    if (existing) {
      let suffix = 2;
      while (db.prepare(`SELECT id FROM users WHERE LOWER(username) = ?`).get(`${username}${suffix}`)) {
        suffix++;
      }
      username = `${username}${suffix}`;
    }

    if (customPassword && !/^\d{4}$/.test(customPassword)) {
      res.status(400).json({ error: 'Password awal guru harus terdiri dari tepat 4 digit angka.' });
      return;
    }
    const tempPassword = customPassword || generateSecureTempPassword(4);
    const id = `GRU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    db.prepare(
      `INSERT INTO users (id, name, username, password_hash, role, is_active, must_change_password, notes)
       VALUES (?, ?, ?, ?, 'GURU', 1, 1, ?)`
    ).run(id, name, username, hashPassword(tempPassword), notes);

    logActivity(req.user!.id, req.user!.name, 'TAMBAH_GURU', `Membuat akun guru ${name} (${username}).`);

    res.status(201).json({
      teacher: hydrateUser(id),
      temporaryPassword: tempPassword,
      credentialMeta: buildTeacherCredentialMeta(id),
      message: `Akun guru ${name} berhasil dibuat.`,
    });
  });

  router.put('/admin/teachers/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Akun guru tidak ditemukan.' });
      return;
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const username =
      req.body?.username !== undefined
        ? String(req.body.username).trim().toLowerCase()
        : existing.username;
    const isActive =
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;
    const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

    if (id === 'USR-ADMIN' && isActive === 0) {
      res.status(400).json({ error: 'Akun Administrator utama tidak dapat dinonaktifkan.' });
      return;
    }

    if (!name || !username) {
      res.status(400).json({ error: 'Nama dan username tidak boleh kosong.' });
      return;
    }

    const dup = db
      .prepare(`SELECT id FROM users WHERE LOWER(username) = ? AND id != ?`)
      .get(username, id);
    if (dup) {
      res.status(409).json({ error: `Username "${username}" sudah digunakan oleh akun lain.` });
      return;
    }

    db.prepare(`UPDATE users SET name = ?, username = ?, is_active = ?, notes = ? WHERE id = ?`).run(
      name,
      username,
      isActive,
      notes,
      id
    );

    logActivity(
      req.user!.id,
      req.user!.name,
      'UBAH_AKUN_GURU',
      `Memperbarui akun ${name} (${username}), status: ${isActive ? 'Aktif' : 'Nonaktif'}.`
    );

    res.json({ teacher: hydrateUser(id), message: 'Data akun berhasil diperbarui.' });
  });

  router.post('/admin/teachers/:id/reset-password', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT id, name, username FROM users WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Akun guru tidak ditemukan.' });
      return;
    }

    const customPassword = String(req.body?.newPassword ?? '').trim();
    if (customPassword && !/^\d{4}$/.test(customPassword)) {
      res.status(400).json({ error: 'Password awal guru harus terdiri dari tepat 4 digit angka.' });
      return;
    }
    const tempPassword = customPassword || generateSecureTempPassword(4);

    db.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 1, password_reset_requested = 0 WHERE id = ?`
    ).run(hashPassword(tempPassword), id);

    logActivity(
      req.user!.id,
      req.user!.name,
      'RESET_PASSWORD',
      `Mereset password untuk ${existing.name} (${existing.username}).`
    );

    res.json({
      teacher: hydrateUser(id),
      temporaryPassword: tempPassword,
      credentialMeta: buildTeacherCredentialMeta(id),
      message: `Password sementara baru berhasil dibuat untuk ${existing.name}.`,
    });
  });

  router.post('/admin/teachers/bulk-generate-passwords', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const onlyUnactivated = req.body?.onlyUnactivated !== false;
    const targetRows = (
      onlyUnactivated
        ? db.prepare(`SELECT id, name, username FROM users WHERE role != 'ADMIN' AND last_login_at IS NULL ORDER BY name ASC`).all()
        : db.prepare(`SELECT id, name, username FROM users WHERE role != 'ADMIN' ORDER BY name ASC`).all()
    ) as Array<{ id: string; name: string; username: string }>;

    const credentials: Array<{
      id: string;
      name: string;
      username: string;
      temporaryPassword: string;
      subjectsLabel: string;
      classesLabel: string;
      waliKelasLabel: string;
    }> = [];
    const updateStmt = db.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 1, password_reset_requested = 0 WHERE id = ?`
    );

    const usedPasswords = new Set<string>();
    const tx = db.transaction(() => {
      for (const row of targetRows) {
        let tempPassword = generateSecureTempPassword(4);
        while (usedPasswords.has(tempPassword)) {
          tempPassword = generateSecureTempPassword(4);
        }
        usedPasswords.add(tempPassword);
        updateStmt.run(hashPassword(tempPassword), row.id);
        const meta = buildTeacherCredentialMeta(row.id);
        credentials.push({
          id: row.id,
          name: row.name,
          username: row.username,
          temporaryPassword: tempPassword,
          subjectsLabel: meta.subjectsLabel,
          classesLabel: meta.classesLabel,
          waliKelasLabel: meta.waliKelasLabel,
        });
      }
      logActivity(
        req.user!.id,
        req.user!.name,
        'GENERATE_PASSWORD_MASSAL',
        `Membuat password awal sementara untuk ${credentials.length} akun guru.`
      );
    });
    tx();

    res.json({
      credentials,
      message: `Berhasil membuat ${credentials.length} password sementara. Unduh PDF atau simpan daftar ini sekarang karena password tidak disimpan dalam bentuk teks biasa.`,
    });
  });

  router.delete('/admin/teachers/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (id === 'USR-ADMIN') {
      res.status(400).json({ error: 'Akun Administrator utama tidak dapat dihapus.' });
      return;
    }
    const existing = db.prepare(`SELECT name, username FROM users WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Akun guru tidak ditemukan.' });
      return;
    }

    db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
    logActivity(req.user!.id, req.user!.name, 'HAPUS_GURU', `Menghapus akun guru ${existing.name} (${existing.username}).`);
    res.json({ message: `Akun guru ${existing.name} berhasil dihapus.` });
  });

  // 6B. Students (CRUD + Move Class)
  router.get('/admin/students', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const classId = req.query.classId ? String(req.query.classId) : null;

    let rows: any[];
    if (classId) {
      rows = db
        .prepare(
          `SELECT s.id, s.nis, s.name, s.gender, s.class_id, c.name AS class_name, s.is_active
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.class_id = ? AND s.is_active = 1
           ORDER BY s.name ASC`
        )
        .all(classId);
    } else {
      rows = db
        .prepare(
          `SELECT s.id, s.nis, s.name, s.gender, s.class_id, c.name AS class_name, s.is_active
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.is_active = 1
           ORDER BY c.grade_level, c.name, s.name ASC`
        )
        .all();
    }

    // Scope for non-admin
    if (user.role !== 'ADMIN') {
      const allowedClasses = new Set<string>([
        ...user.waliKelasIds,
        ...(user.assignments || []).map((a) => a.classId),
      ]);
      rows = rows.filter((r) => allowedClasses.has(r.class_id));
    }

    res.json({
      students: rows.map((r) => ({
        id: r.id,
        nis: r.nis,
        name: r.name,
        gender: r.gender,
        classId: r.class_id,
        className: r.class_name,
        isActive: r.is_active === 1,
      })),
    });
  });

  router.post('/admin/students', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = String(req.body?.name ?? '').trim().toUpperCase();
    const gender = String(req.body?.gender ?? '').toUpperCase();
    const classId = String(req.body?.classId ?? '').trim();
    const nis = String(req.body?.nis ?? '').trim() || `2425${Math.floor(1000 + Math.random() * 8999)}`;

    if (!name || (gender !== 'L' && gender !== 'P') || !classId) {
      res.status(400).json({ error: 'Nama siswa, jenis kelamin (L/P), dan kelas wajib diisi.' });
      return;
    }

    const dup = db
      .prepare(`SELECT id FROM students WHERE UPPER(name) = ? AND class_id = ? AND is_active = 1`)
      .get(name, classId);
    if (dup) {
      res.status(409).json({ error: `Siswa "${name}" sudah terdaftar di kelas tersebut.` });
      return;
    }

    const id = `SIS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    db.prepare(`INSERT INTO students (id, nis, name, gender, class_id, is_active) VALUES (?, ?, ?, ?, ?, 1)`).run(
      id,
      nis,
      name,
      gender,
      classId
    );

    const cls = db.prepare(`SELECT name FROM classes WHERE id = ?`).get(classId) as { name: string } | undefined;
    logActivity(req.user!.id, req.user!.name, 'TAMBAH_SISWA', `Menambahkan siswa ${name} (${gender}) ke kelas ${cls?.name || classId}.`);

    res.status(201).json({
      student: { id, nis, name, gender, classId, className: cls?.name, isActive: true },
      message: `Siswa ${name} berhasil ditambahkan.`,
    });
  });

  router.put('/admin/students/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM students WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim().toUpperCase() : existing.name;
    const gender = req.body?.gender !== undefined ? String(req.body.gender).toUpperCase() : existing.gender;
    const classId = req.body?.classId !== undefined ? String(req.body.classId).trim() : existing.class_id;
    const nis = req.body?.nis !== undefined ? String(req.body.nis).trim() : existing.nis;

    if (!name || (gender !== 'L' && gender !== 'P') || !classId) {
      res.status(400).json({ error: 'Data siswa tidak valid.' });
      return;
    }

    db.prepare(`UPDATE students SET nis = ?, name = ?, gender = ?, class_id = ? WHERE id = ?`).run(
      nis,
      name,
      gender,
      classId,
      id
    );

    // If moved to another class, keep active-period grade class_id synchronized
    if (classId !== existing.class_id) {
      const activePeriod = getActivePeriod();
      db.prepare(`UPDATE grades SET class_id = ? WHERE student_id = ? AND period_id = ?`).run(
        classId,
        id,
        activePeriod.id
      );
    }

    const cls = db.prepare(`SELECT name FROM classes WHERE id = ?`).get(classId) as { name: string } | undefined;
    logActivity(
      req.user!.id,
      req.user!.name,
      classId !== existing.class_id ? 'PINDAH_KELAS_SISWA' : 'UBAH_SISWA',
      `Memperbarui siswa ${name} (kelas: ${cls?.name || classId}).`
    );

    res.json({
      student: { id, nis, name, gender, classId, className: cls?.name, isActive: true },
      message: `Data siswa ${name} berhasil diperbarui.`,
    });
  });

  router.delete('/admin/students/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT name FROM students WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    db.prepare(`DELETE FROM students WHERE id = ?`).run(id);
    logActivity(req.user!.id, req.user!.name, 'HAPUS_SISWA', `Menghapus data siswa ${existing.name}.`);
    res.json({ message: `Siswa ${existing.name} berhasil dihapus.` });
  });

  router.post('/admin/students/import', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const rawItems = Array.isArray(req.body?.students) ? req.body.students : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Daftar siswa yang akan diimpor tidak boleh kosong.' });
      return;
    }

    const classRows = db.prepare(`SELECT id, name FROM classes`).all() as Array<{ id: string; name: string }>;
    const classByNorm = new Map<string, { id: string; name: string }>();
    for (const c of classRows) {
      classByNorm.set(normalizeClassCode(c.name), c);
    }

    let insertedCount = 0;
    let skippedDuplicate = 0;
    const errors: string[] = [];

    const checkDup = db.prepare(
      `SELECT id FROM students WHERE UPPER(name) = ? AND class_id = ? AND is_active = 1`
    );
    const insertStmt = db.prepare(
      `INSERT INTO students (id, nis, name, gender, class_id, is_active) VALUES (?, ?, ?, ?, ?, 1)`
    );

    const tx = db.transaction(() => {
      rawItems.forEach((raw: any, idx: number) => {
        const name = String(raw?.name ?? '').trim().toUpperCase();
        const rawGender = String(raw?.gender ?? '').trim().toUpperCase();
        const gender = rawGender.startsWith('L') ? 'L' : rawGender.startsWith('P') ? 'P' : '';
        const normClass = normalizeClassCode(String(raw?.className ?? ''));
        const matchedClass = classByNorm.get(normClass);
        const nis = String(raw?.nis ?? '').trim() || `2425${Math.floor(1000 + Math.random() * 8999)}`;

        if (!name || !gender || !matchedClass) {
          errors.push(`Baris ${idx + 1}: Data tidak valid (${name || '-'} / ${rawGender || '-'} / ${raw?.className || '-'}).`);
          return;
        }

        if (checkDup.get(name, matchedClass.id)) {
          skippedDuplicate++;
          return;
        }

        const id = `SIS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        insertStmt.run(id, nis, name, gender, matchedClass.id);
        insertedCount++;
      });

      if (insertedCount > 0) {
        logActivity(
          req.user!.id,
          req.user!.name,
          'IMPORT_SISWA',
          `Mengimpor ${insertedCount} siswa baru (${skippedDuplicate} duplikat dilewati, ${errors.length} baris ditolak).`
        );
      }
    });
    tx();

    res.json({
      insertedCount,
      skippedDuplicate,
      errorCount: errors.length,
      errors: errors.slice(0, 15),
      message: `Impor selesai: ${insertedCount} siswa ditambahkan, ${skippedDuplicate} duplikat dilewati${errors.length > 0 ? `, ${errors.length} baris gagal` : ''}.`,
    });
  });

  // 6C. Classes & Wali Kelas
  router.post('/admin/classes', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = normalizeClassCode(String(req.body?.name ?? ''));
    const gradeLevel = Number(req.body?.gradeLevel || 10);
    const track = String(req.body?.track || 'UMUM').toUpperCase();
    const waliKelasUserId = req.body?.waliKelasUserId ? String(req.body.waliKelasUserId) : null;

    if (!name || !['UMUM', 'IPA', 'IPS'].includes(track)) {
      res.status(400).json({ error: 'Nama kelas dan jurusan tidak valid.' });
      return;
    }

    const dup = db.prepare(`SELECT id FROM classes WHERE UPPER(name) = ?`).get(name);
    if (dup) {
      res.status(409).json({ error: `Kelas ${name} sudah ada.` });
      return;
    }

    const id = `CLS-${name.replace(/[^A-Z0-9]/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    db.prepare(`INSERT INTO classes (id, name, grade_level, track, wali_kelas_user_id) VALUES (?, ?, ?, ?, ?)`).run(
      id,
      name,
      gradeLevel,
      track,
      waliKelasUserId
    );
    if (waliKelasUserId) syncUserRoleFromClasses(waliKelasUserId);
    logActivity(req.user!.id, req.user!.name, 'TAMBAH_KELAS', `Menambahkan kelas baru ${name}.`);
    res.status(201).json({ id, message: `Kelas ${name} berhasil dibuat.` });
  });

  router.put('/admin/classes/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM classes WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }

    const name = req.body?.name !== undefined ? normalizeClassCode(String(req.body.name)) : existing.name;
    const gradeLevel = req.body?.gradeLevel !== undefined ? Number(req.body.gradeLevel) : existing.grade_level;
    const track = req.body?.track !== undefined ? String(req.body.track).toUpperCase() : existing.track;
    const waliKelasUserId =
      req.body?.waliKelasUserId !== undefined ? (req.body.waliKelasUserId || null) : existing.wali_kelas_user_id;

    const oldWali = existing.wali_kelas_user_id;

    db.prepare(`UPDATE classes SET name = ?, grade_level = ?, track = ?, wali_kelas_user_id = ? WHERE id = ?`).run(
      name,
      gradeLevel,
      track,
      waliKelasUserId,
      id
    );

    if (oldWali && oldWali !== waliKelasUserId) syncUserRoleFromClasses(oldWali);
    if (waliKelasUserId) syncUserRoleFromClasses(waliKelasUserId);

    logActivity(req.user!.id, req.user!.name, 'UBAH_KELAS_WALI', `Memperbarui kelas ${name} dan penugasan wali kelas.`);
    res.json({ message: `Kelas ${name} berhasil diperbarui.` });
  });

  router.delete('/admin/classes/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM classes WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    const cnt = (db.prepare(`SELECT COUNT(*) AS cnt FROM students WHERE class_id = ?`).get(id) as { cnt: number }).cnt;
    if (cnt > 0) {
      res.status(400).json({ error: `Kelas ${existing.name} masih memiliki ${cnt} siswa. Pindahkan siswa terlebih dahulu.` });
      return;
    }
    const oldWali = existing.wali_kelas_user_id;
    db.prepare(`DELETE FROM classes WHERE id = ?`).run(id);
    if (oldWali) syncUserRoleFromClasses(oldWali);
    logActivity(req.user!.id, req.user!.name, 'HAPUS_KELAS', `Menghapus kelas ${existing.name}.`);
    res.json({ message: `Kelas ${existing.name} berhasil dihapus.` });
  });

  // 6D. Subjects & Teaching Assignments
  router.post('/admin/subjects', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = String(req.body?.name ?? '').trim().toUpperCase();
    const code = String(req.body?.code ?? '').trim().toUpperCase() || name.slice(0, 6).replace(/\s+/g, '');
    const category = String(req.body?.category ?? 'PEMINATAN').toUpperCase();
    const classIds: string[] = Array.isArray(req.body?.classIds) ? req.body.classIds : [];

    if (!name || !['WAJIB', 'PEMINATAN', 'KHUSUS'].includes(category)) {
      res.status(400).json({ error: 'Nama mata pelajaran dan kategori wajib diisi.' });
      return;
    }

    const maxOrder = (db.prepare(`SELECT COALESCE(MAX(display_order), 0) AS m FROM subjects`).get() as { m: number }).m;
    const id = `MP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const tx = db.transaction(() => {
      db.prepare(`INSERT INTO subjects (id, code, name, category, display_order) VALUES (?, ?, ?, ?, ?)`).run(
        id,
        `${code}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`,
        name,
        category,
        maxOrder + 1
      );
      const insertAssign = db.prepare(
        `INSERT OR IGNORE INTO subject_assignments (id, subject_id, class_id, teacher_id) VALUES (?, ?, ?, NULL)`
      );
      const insertKktp = db.prepare(
        `INSERT OR IGNORE INTO kktp_settings (id, subject_id, class_id, batas_tuntas, ranges_json, is_locked) VALUES (?, ?, ?, 70, ?, 0)`
      );
      const defaultJson = JSON.stringify(DEFAULT_PREDIKAT_RANGES);
      for (const cid of classIds) {
        insertAssign.run(`ASG-${id}-${cid}`, id, cid);
        insertKktp.run(`KKTP-${id}-${cid}`, id, cid, defaultJson);
      }
      logActivity(req.user!.id, req.user!.name, 'TAMBAH_MAPEL', `Menambahkan mata pelajaran ${name} untuk ${classIds.length} kelas.`);
    });
    tx();

    res.status(201).json({ id, message: `Mata pelajaran ${name} berhasil ditambahkan.` });
  });

  router.put('/admin/subjects/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim().toUpperCase() : existing.name;
    const category = req.body?.category !== undefined ? String(req.body.category).toUpperCase() : existing.category;
    const classIds: string[] | undefined = Array.isArray(req.body?.classIds) ? req.body.classIds : undefined;

    const tx = db.transaction(() => {
      db.prepare(`UPDATE subjects SET name = ?, category = ? WHERE id = ?`).run(name, category, id);
      if (classIds) {
        const current = (
          db.prepare(`SELECT class_id FROM subject_assignments WHERE subject_id = ?`).all(id) as Array<{ class_id: string }>
        ).map((r) => r.class_id);

        for (const oldCid of current) {
          if (!classIds.includes(oldCid)) {
            db.prepare(`DELETE FROM subject_assignments WHERE subject_id = ? AND class_id = ?`).run(id, oldCid);
          }
        }
        const defaultJson = JSON.stringify(DEFAULT_PREDIKAT_RANGES);
        for (const newCid of classIds) {
          if (!current.includes(newCid)) {
            db.prepare(
              `INSERT OR IGNORE INTO subject_assignments (id, subject_id, class_id, teacher_id) VALUES (?, ?, ?, NULL)`
            ).run(`ASG-${id}-${newCid}`, id, newCid);
            db.prepare(
              `INSERT OR IGNORE INTO kktp_settings (id, subject_id, class_id, batas_tuntas, ranges_json, is_locked) VALUES (?, ?, ?, 70, ?, 0)`
            ).run(`KKTP-${id}-${newCid}`, id, newCid, defaultJson);
          }
        }
      }
      logActivity(req.user!.id, req.user!.name, 'UBAH_MAPEL', `Memperbarui mata pelajaran ${name}.`);
    });
    tx();

    res.json({ message: `Mata pelajaran ${name} berhasil diperbarui.` });
  });

  router.delete('/admin/subjects/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT name FROM subjects WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }
    db.prepare(`DELETE FROM subjects WHERE id = ?`).run(id);
    logActivity(req.user!.id, req.user!.name, 'HAPUS_MAPEL', `Menghapus mata pelajaran ${existing.name}.`);
    res.json({ message: `Mata pelajaran ${existing.name} berhasil dihapus.` });
  });

  router.put('/admin/assignments', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const subjectId = String(req.body?.subjectId ?? '').trim();
    const classId = String(req.body?.classId ?? '').trim();
    const teacherId = req.body?.teacherId ? String(req.body.teacherId).trim() : null;

    if (!subjectId || !classId) {
      res.status(400).json({ error: 'Mata pelajaran dan kelas wajib dipilih.' });
      return;
    }

    db.prepare(
      `INSERT INTO subject_assignments (id, subject_id, class_id, teacher_id)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(subject_id, class_id) DO UPDATE SET teacher_id = excluded.teacher_id`
    ).run(`ASG-${subjectId}-${classId}`, subjectId, classId, teacherId);

    db.prepare(
      `INSERT OR IGNORE INTO kktp_settings (id, subject_id, class_id, batas_tuntas, ranges_json, is_locked)
       VALUES (?, ?, ?, 70, ?, 0)`
    ).run(`KKTP-${subjectId}-${classId}`, subjectId, classId, JSON.stringify(DEFAULT_PREDIKAT_RANGES));

    const subj = db.prepare(`SELECT name FROM subjects WHERE id = ?`).get(subjectId) as { name: string } | undefined;
    const cls = db.prepare(`SELECT name FROM classes WHERE id = ?`).get(classId) as { name: string } | undefined;
    const tch = teacherId
      ? (db.prepare(`SELECT name FROM users WHERE id = ?`).get(teacherId) as { name: string } | undefined)
      : null;

    logActivity(
      req.user!.id,
      req.user!.name,
      'UBAH_PEMBAGIAN_GURU',
      `${subj?.name || subjectId} (${cls?.name || classId}) -> ${tch?.name || 'BELUM DITETAPKAN'}.`
    );

    res.json({ message: 'Pembagian guru mata pelajaran berhasil diperbarui.' });
  });

  // 6E. Academic Periods
  router.post('/admin/periods', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const tahunPelajaran = String(req.body?.tahunPelajaran ?? '').trim();
    const semester = String(req.body?.semester ?? '').trim();
    const kepalaSekolah = String(req.body?.kepalaSekolah ?? 'Kepala SMAS Kristen Amahai').trim();
    const nipKepalaSekolah = String(req.body?.nipKepalaSekolah ?? '-').trim();

    if (!tahunPelajaran || (semester !== 'Ganjil' && semester !== 'Genap')) {
      res.status(400).json({ error: 'Tahun pelajaran dan semester (Ganjil/Genap) wajib diisi.' });
      return;
    }

    const dup = db
      .prepare(`SELECT id FROM academic_periods WHERE tahun_pelajaran = ? AND semester = ?`)
      .get(tahunPelajaran, semester);
    if (dup) {
      res.status(409).json({ error: `Periode ${tahunPelajaran} Semester ${semester} sudah tersedia.` });
      return;
    }

    const id = `PER-${tahunPelajaran.replace(/[^0-9]/g, '-')}-${semester.toUpperCase()}`;
    db.prepare(
      `INSERT INTO academic_periods (id, tahun_pelajaran, semester, status_penginputan, kktp_locked, is_active, kepala_sekolah, nip_kepala_sekolah)
       VALUES (?, ?, ?, 'DIBUKA', 0, 0, ?, ?)`
    ).run(id, tahunPelajaran, semester, kepalaSekolah, nipKepalaSekolah);

    logActivity(req.user!.id, req.user!.name, 'TAMBAH_PERIODE', `Menambahkan Tahun Pelajaran ${tahunPelajaran} Semester ${semester}.`);
    res.status(201).json({ id, message: `Periode ${tahunPelajaran} Semester ${semester} berhasil ditambahkan.` });
  });

  router.put('/admin/periods/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(id) as any;
    if (!existing) {
      res.status(404).json({ error: 'Periode tidak ditemukan.' });
      return;
    }

    const statusPenginputan =
      req.body?.statusPenginputan === 'DITUTUP' || req.body?.statusPenginputan === 'DIBUKA'
        ? req.body.statusPenginputan
        : existing.status_penginputan;
    const kktpLocked =
      req.body?.kktpLocked !== undefined ? (req.body.kktpLocked ? 1 : 0) : existing.kktp_locked;
    const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;
    const kepalaSekolah =
      req.body?.kepalaSekolah !== undefined ? String(req.body.kepalaSekolah).trim() : existing.kepala_sekolah;
    const nipKepalaSekolah =
      req.body?.nipKepalaSekolah !== undefined ? String(req.body.nipKepalaSekolah).trim() : existing.nip_kepala_sekolah;

    const tx = db.transaction(() => {
      if (isActive === 1) {
        db.prepare(`UPDATE academic_periods SET is_active = 0`).run();
      }
      db.prepare(
        `UPDATE academic_periods
         SET status_penginputan = ?, kktp_locked = ?, is_active = ?, kepala_sekolah = ?, nip_kepala_sekolah = ?
         WHERE id = ?`
      ).run(statusPenginputan, kktpLocked, isActive, kepalaSekolah, nipKepalaSekolah, id);

      logActivity(
        req.user!.id,
        req.user!.name,
        'UBAH_PERIODE',
        `Periode ${existing.tahun_pelajaran} ${existing.semester}: Penginputan ${statusPenginputan}, KKTP ${kktpLocked ? 'Dikunci' : 'Terbuka'}${isActive ? ', Aktif' : ''}.`
      );
    });
    tx();

    broadcastRealtime({
      type: 'period:updated',
      periodId: id,
      statusPenginputan,
      kktpLocked: kktpLocked === 1,
      updatedByName: req.user!.name,
    });

    res.json({ message: 'Pengaturan tahun pelajaran & semester berhasil diperbarui.' });
  });

  // 6F. Activity Logs & Backup
  router.get('/admin/logs', requireAuth, requireAdmin, (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 80)));
    const rows = db
      .prepare(`SELECT id, user_id, user_name, activity, details, created_at FROM activity_logs ORDER BY id DESC LIMIT ?`)
      .all(limit) as any[];
    res.json({
      logs: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        userName: r.user_name,
        activity: r.activity,
        details: r.details,
        createdAt: r.created_at,
      })),
    });
  });

  router.get('/admin/backup', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const users = db
      .prepare(`SELECT id, name, username, role, is_active, notes, created_at, last_login_at FROM users`)
      .all();
    const classes = db.prepare(`SELECT * FROM classes`).all();
    const subjects = db.prepare(`SELECT * FROM subjects`).all();
    const assignments = db.prepare(`SELECT * FROM subject_assignments`).all();
    const students = db.prepare(`SELECT * FROM students`).all();
    const periods = db.prepare(`SELECT * FROM academic_periods`).all();
    const grades = db.prepare(`SELECT * FROM grades`).all();
    const kktp = db.prepare(`SELECT * FROM kktp_settings`).all();
    const logs = db.prepare(`SELECT * FROM activity_logs ORDER BY id DESC LIMIT 500`).all();

    logActivity(req.user!.id, req.user!.name, 'BACKUP_DATABASE', 'Mengunduh salinan cadangan database SIPENA.');
    res.json({
      exportedAt: new Date().toISOString(),
      school: 'SMAS KRISTEN AMAHAI',
      system: 'SIPENA',
      tables: { users, classes, subjects, assignments, students, periods, grades, kktp, logs },
    });
  });

  // =========================================================================
  // 7. GOOGLE SPREADSHEET CONFIG & 17-SHEET STRUCTURED SNAPSHOT
  // =========================================================================

  router.put('/admin/sheet-config', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const current = getAppConfig<SheetConfig>('sheet_config', {
      spreadsheetId: '',
      spreadsheetTitle: '',
      spreadsheetUrl: '',
      autoSync: true,
      lastSyncedAt: null,
    });

    const next: SheetConfig = {
      spreadsheetId:
        req.body?.spreadsheetId !== undefined ? String(req.body.spreadsheetId).trim() : current.spreadsheetId,
      spreadsheetTitle:
        req.body?.spreadsheetTitle !== undefined ? String(req.body.spreadsheetTitle).trim() : current.spreadsheetTitle,
      spreadsheetUrl:
        req.body?.spreadsheetUrl !== undefined ? String(req.body.spreadsheetUrl).trim() : current.spreadsheetUrl,
      autoSync: req.body?.autoSync !== undefined ? Boolean(req.body.autoSync) : current.autoSync,
      lastSyncedAt: req.body?.lastSyncedAt !== undefined ? req.body.lastSyncedAt : current.lastSyncedAt,
    };

    setAppConfig('sheet_config', next);
    logActivity(
      req.user!.id,
      req.user!.name,
      'KONFIGURASI_SPREADSHEET',
      `Spreadsheet: ${next.spreadsheetId || 'Dilepaskan'} (${next.spreadsheetTitle || '-'})`
    );
    res.json({ sheetConfig: next, message: 'Konfigurasi Google Spreadsheet berhasil disimpan.' });
  });

  // Produces exact 17-sheet payload matching Master Prompt Section 6 (no plaintext passwords!)
  router.get('/sheets/snapshot', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const periodId = String(req.query.periodId || getActivePeriod().id);
    const period = db.prepare(`SELECT * FROM academic_periods WHERE id = ?`).get(periodId) as any;
    const kktpMap = getKktpMap();

    // 1. USERS (strictly NO plaintext password — only safe auth reference)
    const userRows = db
      .prepare(
        `SELECT id, name, username, role, is_active, must_change_password, last_login_at,
                CASE WHEN password_hash IS NOT NULL THEN 'AUTH_SCRYPT_TERPROTEKSI' ELSE 'BELUM_AKTIVASI' END AS auth_ref
         FROM users ORDER BY id`
      )
      .all() as any[];

    // 2. GURU
    const guruUsers = db
      .prepare(`SELECT id, name, username, notes, is_active FROM users WHERE role != 'ADMIN' ORDER BY name`)
      .all() as any[];
    const guruRows = guruUsers.map((g) => {
      const meta = buildTeacherCredentialMeta(g.id);
      return [g.id, g.name, g.username, meta.subjectsLabel, meta.classesLabel, meta.waliKelasLabel || '-', g.is_active ? 'AKTIF' : 'NONAKTIF'];
    });

    // 3. SISWA
    const siswaRows = db
      .prepare(
        `SELECT s.id, s.nis, s.name, s.gender, c.name AS class_name, s.is_active
         FROM students s JOIN classes c ON c.id = s.class_id
         WHERE s.is_active = 1
         ORDER BY c.grade_level, c.name, s.name`
      )
      .all() as any[];

    // 4. KELAS
    const kelasRows = db
      .prepare(
        `SELECT c.id, c.name, c.grade_level, c.track, COALESCE(u.name, 'Belum Ditetapkan') AS wali_name,
                (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id AND s.is_active = 1) AS student_count
         FROM classes c LEFT JOIN users u ON u.id = c.wali_kelas_user_id
         ORDER BY c.grade_level, c.name`
      )
      .all() as any[];

    // 5. MAPEL
    const mapelMasterRows = db
      .prepare(`SELECT id, code, name, category, display_order FROM subjects ORDER BY display_order, name`)
      .all() as any[];

    // 6. PENUGASAN_GURU
    const penugasanRows = db
      .prepare(
        `SELECT sa.id, sa.subject_id, s.name AS subject_name, sa.class_id, c.name AS class_name,
                COALESCE(sa.teacher_id, 'BELUM DITETAPKAN') AS teacher_id,
                COALESCE(u.name, 'BELUM DITETAPKAN') AS teacher_name
         FROM subject_assignments sa
         JOIN subjects s ON s.id = sa.subject_id
         JOIN classes c ON c.id = sa.class_id
         LEFT JOIN users u ON u.id = sa.teacher_id
         ORDER BY s.display_order, c.grade_level, c.name`
      )
      .all() as any[];

    // 7. WALI_KELAS
    const waliKelasRows = kelasRows.map((c) => [c.id, c.name, c.wali_name, c.student_count]);

    // 8-9. TAHUN_PELAJARAN & SEMESTER
    const periodRows = db
      .prepare(
        `SELECT id, tahun_pelajaran, semester, status_penginputan, kktp_locked, is_active, kepala_sekolah, nip_kepala_sekolah
         FROM academic_periods ORDER BY tahun_pelajaran DESC, semester ASC`
      )
      .all() as any[];
    const uniqueYears = Array.from(new Set(periodRows.map((p) => p.tahun_pelajaran)));

    // 10-13. NILAI_FORMATIF, NILAI_SUMATIF, NILAI_SAS, NILAI_AKHIR (scoped by role if teacher syncs)
    const rawGrades = db
      .prepare(
        `SELECT g.*, st.name AS student_name, s.name AS subject_name, c.name AS class_name,
                ap.tahun_pelajaran, ap.semester, sa.teacher_id
         FROM grades g
         JOIN students st ON st.id = g.student_id
         JOIN subjects s ON s.id = g.subject_id
         JOIN classes c ON c.id = g.class_id
         JOIN academic_periods ap ON ap.id = g.period_id
         LEFT JOIN subject_assignments sa ON sa.subject_id = g.subject_id AND sa.class_id = g.class_id
         WHERE g.period_id = ?
         ORDER BY c.grade_level, c.name, s.display_order, st.name`
      )
      .all(periodId) as any[];

    const scopedGrades =
      user.role === 'ADMIN'
        ? rawGrades
        : rawGrades.filter((g) => g.teacher_id === user.id || user.waliKelasIds.includes(g.class_id));

    const formatifSheet: any[][] = [
      ['ID Siswa', 'Nama Siswa', 'ID Mapel', 'Mata Pelajaran', 'Kelas', 'Tahun Pelajaran', 'Semester', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'Rata-rata Formatif', 'Terakhir Diubah'],
    ];
    const sumatifSheet: any[][] = [
      ['ID Siswa', 'Nama Siswa', 'ID Mapel', 'Mata Pelajaran', 'Kelas', 'Tahun Pelajaran', 'Semester', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'Rata-rata Sumatif', 'Terakhir Diubah'],
    ];
    const sasSheet: any[][] = [
      ['ID Siswa', 'Nama Siswa', 'ID Mapel', 'Mata Pelajaran', 'Kelas', 'Tahun Pelajaran', 'Semester', 'Nilai SAS', 'Terakhir Diubah'],
    ];
    const nilaiAkhirSheet: any[][] = [
      ['ID Siswa', 'Nama Siswa', 'ID Mapel', 'Mata Pelajaran', 'Kelas', 'Tahun Pelajaran', 'Semester', 'Rata-rata Formatif', 'Rata-rata Sumatif', 'SAS', 'Nilai Akhir', 'Nilai Bulat', 'KKTP', 'Predikat', 'Ketuntasan', 'Terakhir Diubah'],
    ];

    // Index for LEGER sheet aggregation
    const studentAgg = new Map<string, { name: string; className: string; nis: string; sum: number; count: number; tuntas: number; belumTuntas: number }>();

    for (const g of scopedGrades) {
      const kktp = kktpMap.get(`${g.subject_id}|${g.class_id}`);
      const comp = computeGrade(
        {
          formatif: [g.f1, g.f2, g.f3, g.f4, g.f5, g.f6, g.f7, g.f8],
          sumatif: [g.s1, g.s2, g.s3, g.s4, g.s5, g.s6],
          sas: g.sas,
        },
        kktp
      );

      formatifSheet.push([
        g.student_id, g.student_name, g.subject_id, g.subject_name, g.class_name,
        g.tahun_pelajaran, g.semester,
        g.f1 ?? '', g.f2 ?? '', g.f3 ?? '', g.f4 ?? '', g.f5 ?? '', g.f6 ?? '', g.f7 ?? '', g.f8 ?? '',
        comp.rataFormatif ?? '', g.updated_at || '',
      ]);
      sumatifSheet.push([
        g.student_id, g.student_name, g.subject_id, g.subject_name, g.class_name,
        g.tahun_pelajaran, g.semester,
        g.s1 ?? '', g.s2 ?? '', g.s3 ?? '', g.s4 ?? '', g.s5 ?? '', g.s6 ?? '',
        comp.rataSumatif ?? '', g.updated_at || '',
      ]);
      sasSheet.push([
        g.student_id, g.student_name, g.subject_id, g.subject_name, g.class_name,
        g.tahun_pelajaran, g.semester,
        g.sas ?? '', g.updated_at || '',
      ]);
      nilaiAkhirSheet.push([
        g.student_id, g.student_name, g.subject_id, g.subject_name, g.class_name,
        g.tahun_pelajaran, g.semester,
        comp.rataFormatif ?? '', comp.rataSumatif ?? '', comp.sas ?? '',
        comp.nilaiAkhir ?? '', comp.nilaiAkhirBulat ?? '',
        kktp?.batasTuntas ?? 70, comp.predikat, comp.ketuntasan, g.updated_at || '',
      ]);

      if (comp.isComplete && comp.nilaiAkhir !== null) {
        const cur = studentAgg.get(g.student_id) || {
          name: g.student_name,
          className: g.class_name,
          nis: '',
          sum: 0,
          count: 0,
          tuntas: 0,
          belumTuntas: 0,
        };
        cur.sum += comp.nilaiAkhir;
        cur.count += 1;
        if (comp.ketuntasan === 'TUNTAS') cur.tuntas += 1;
        else cur.belumTuntas += 1;
        studentAgg.set(g.student_id, cur);
      }
    }

    // 14. KKTP
    const kktpRows = db
      .prepare(
        `SELECT k.subject_id, s.name AS subject_name, c.name AS class_name, k.batas_tuntas, k.ranges_json, k.is_locked
         FROM kktp_settings k
         JOIN subjects s ON s.id = k.subject_id
         JOIN classes c ON c.id = k.class_id
         ORDER BY s.display_order, c.grade_level, c.name`
      )
      .all() as any[];

    // 15. LEGER (Summary per student for the selected period)
    const legerSheet: any[][] = [
      ['ID Siswa', 'NIS', 'Nama Siswa', 'Kelas', 'Tahun Pelajaran', 'Semester', 'Mapel Lengkap', 'Mapel Tuntas', 'Mapel Belum Tuntas', 'Rata-rata Nilai Akhir'],
    ];
    for (const s of siswaRows) {
      const agg = studentAgg.get(s.id);
      const avg = agg && agg.count > 0 ? Number((agg.sum / agg.count).toFixed(2)) : '-';
      legerSheet.push([
        s.id,
        s.nis,
        s.name,
        s.class_name,
        period?.tahun_pelajaran || '',
        period?.semester || '',
        agg?.count ?? 0,
        agg?.tuntas ?? 0,
        agg?.belumTuntas ?? 0,
        avg,
      ]);
    }

    // 16. LOG_AKTIVITAS
    const logRows = db
      .prepare(`SELECT user_name, activity, created_at, details FROM activity_logs ORDER BY id DESC LIMIT 250`)
      .all() as any[];

    // 17. PENGATURAN
    const pengaturanSheet: any[][] = [
      ['Kunci Pengaturan', 'Nilai'],
      ['NAMA_SEKOLAH', SCHOOL_IDENTITY.name],
      ['NPSN', SCHOOL_IDENTITY.npsn],
      ['ALAMAT', SCHOOL_IDENTITY.address],
      ['LOKASI', SCHOOL_IDENTITY.location],
      ['ZONA_WAKTU', `${SCHOOL_IDENTITY.timezone} (${SCHOOL_IDENTITY.timezoneLabel})`],
      ['BOBOT_FORMATIF', '40%'],
      ['BOBOT_SUMATIF', '40%'],
      ['BOBOT_SAS', '20%'],
      ['KEPALA_SEKOLAH', period?.kepala_sekolah || 'Kepala SMAS Kristen Amahai'],
      ['NIP_KEPALA_SEKOLAH', period?.nip_kepala_sekolah || '-'],
      ['PERIODE_AKTIF', period ? `${period.tahun_pelajaran} (${period.semester})` : periodId],
      ['TERAKHIR_SINKRON', new Date().toISOString()],
    ];

    res.json({
      periodLabel: period ? `${period.tahun_pelajaran} - Semester ${period.semester}` : periodId,
      sheets: {
        USERS: [
          ['ID', 'Nama', 'Username', 'Referensi Autentikasi', 'Role', 'Status Akun', 'Wajib Ganti Password', 'Login Terakhir'],
          ...userRows.map((u) => [
            u.id, u.name, u.username, u.auth_ref, u.role,
            u.is_active ? 'AKTIF' : 'NONAKTIF',
            u.must_change_password ? 'YA' : 'TIDAK',
            u.last_login_at || '-',
          ]),
        ],
        GURU: [
          ['ID Guru', 'Nama Guru', 'Username', 'Mata Pelajaran', 'Kelas Diajar', 'Wali Kelas', 'Status'],
          ...guruRows,
        ],
        SISWA: [
          ['ID Siswa', 'NIS', 'Nama Siswa', 'Jenis Kelamin', 'Kelas', 'Status'],
          ...siswaRows.map((s) => [s.id, s.nis, s.name, s.gender, s.class_name, s.is_active ? 'AKTIF' : 'NONAKTIF']),
        ],
        KELAS: [
          ['ID Kelas', 'Nama Kelas', 'Tingkat', 'Jurusan', 'Wali Kelas', 'Jumlah Siswa'],
          ...kelasRows.map((c) => [c.id, c.name, c.grade_level, c.track, c.wali_name, c.student_count]),
        ],
        MAPEL: [
          ['ID Mapel', 'Kode', 'Nama Mata Pelajaran', 'Kategori', 'Urutan'],
          ...mapelMasterRows.map((m) => [m.id, m.code, m.name, m.category, m.display_order]),
        ],
        PENUGASAN_GURU: [
          ['ID Penugasan', 'ID Mapel', 'Mata Pelajaran', 'ID Kelas', 'Kelas', 'ID Guru', 'Nama Guru'],
          ...penugasanRows.map((p) => [p.id, p.subject_id, p.subject_name, p.class_id, p.class_name, p.teacher_id, p.teacher_name]),
        ],
        WALI_KELAS: [
          ['ID Kelas', 'Nama Kelas', 'Nama Wali Kelas', 'Jumlah Siswa'],
          ...waliKelasRows,
        ],
        TAHUN_PELAJARAN: [
          ['Tahun Pelajaran', 'Status'],
          ...uniqueYears.map((y) => [y, period?.tahun_pelajaran === y ? 'AKTIF' : 'ARSIP']),
        ],
        SEMESTER: [
          ['ID Periode', 'Tahun Pelajaran', 'Semester', 'Status Penginputan', 'KKTP Dikunci', 'Status Periode'],
          ...periodRows.map((p) => [
            p.id, p.tahun_pelajaran, p.semester, p.status_penginputan,
            p.kktp_locked ? 'YA' : 'TIDAK', p.is_active ? 'AKTIF' : 'ARSIP',
          ]),
        ],
        NILAI_FORMATIF: formatifSheet,
        NILAI_SUMATIF: sumatifSheet,
        NILAI_SAS: sasSheet,
        KKTP: [
          ['ID Mapel', 'Nama Mapel', 'Kelas', 'Nilai Batas', 'Dikunci', 'Rentang Predikat'],
          ...kktpRows.map((k) => [k.subject_id, k.subject_name, k.class_name, k.batas_tuntas, k.is_locked ? 'YA' : 'TIDAK', k.ranges_json]),
        ],
        NILAI_AKHIR: nilaiAkhirSheet,
        LEGER: legerSheet,
        LOG_AKTIVITAS: [
          ['User', 'Aktivitas', 'Waktu', 'Data yang Diubah'],
          ...logRows.map((l) => [l.user_name, l.activity, l.created_at, l.details]),
        ],
        PENGATURAN: pengaturanSheet,
      },
    });
  });

  // Record sync timestamp and activity log
  router.post('/sheets/mark-synced', requireAuth, (req: AuthenticatedRequest, res) => {
    const nowIso = new Date().toISOString();
    const current = getAppConfig<SheetConfig>('sheet_config', {
      spreadsheetId: '',
      spreadsheetTitle: '',
      spreadsheetUrl: '',
      autoSync: true,
      lastSyncedAt: null,
    });
    const next: SheetConfig = {
      ...current,
      spreadsheetId: req.body?.spreadsheetId || current.spreadsheetId,
      spreadsheetTitle: req.body?.spreadsheetTitle || current.spreadsheetTitle,
      spreadsheetUrl: req.body?.spreadsheetUrl || current.spreadsheetUrl,
      lastSyncedAt: nowIso,
    };
    setAppConfig('sheet_config', next);
    logActivity(
      req.user!.id,
      req.user!.name,
      'SINKRON_SPREADSHEET',
      `Sinkronisasi 17 sheet database SIPENA ke Google Spreadsheet (${next.spreadsheetId}).`
    );
    res.json({ sheetConfig: next });
  });

  return router;
}
