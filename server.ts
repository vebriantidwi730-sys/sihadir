import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireRoles,
  signAuthToken,
  verifyPassword,
  verifyTimingSafeString,
} from './src/server/auth.ts';
import {
  claimBootstrapPassword,
  db,
  getAttendanceFormulaConfig,
  initDatabase,
  isBootstrapped,
  resolveAuthUserById,
  setConfigValue,
} from './src/server/db.ts';
import type {
  AttendanceHistoryRow,
  AttendanceRecapRow,
  AttendanceSessionRecord,
  AttendanceStatus,
  UserRole,
  VerificationStatus,
} from './src/types.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = 3000;
const VALID_DAYS = new Set(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']);
const VALID_ROLES = new Set<UserRole>(['admin', 'dosen', 'mahasiswa']);
const VALID_STATUSES = new Set<AttendanceStatus>(['hadir', 'izin', 'sakit', 'alpa']);
const VALID_VERIFICATIONS = new Set<VerificationStatus>(['pending', 'approved', 'rejected']);

function parsePositiveInt(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parseWeight(raw: unknown, fallback: number): number {
  const num = Number(raw);
  return num === 0 || num === 0.5 || num === 1 ? num : fallback;
}

function buildRecapRows(options: {
  courseId?: number | null;
  lecturerId?: number | null;
  studentId?: number | null;
  izinWeight: number;
  sakitWeight: number;
}): AttendanceRecapRow[] {
  const students = options.studentId
    ? (db
        .prepare('SELECT id, nim, name FROM students WHERE id = ? ORDER BY nim ASC')
        .all(options.studentId) as Array<{ id: number; nim: string; name: string }>)
    : (db.prepare('SELECT id, nim, name FROM students ORDER BY nim ASC').all() as Array<{
        id: number;
        nim: string;
        name: string;
      }>);

  let courseSql = 'SELECT id, code, name FROM courses WHERE 1=1';
  const courseParams: Array<number> = [];
  if (options.courseId) {
    courseSql += ' AND id = ?';
    courseParams.push(options.courseId);
  }
  if (options.lecturerId) {
    courseSql += ' AND lecturer_id = ?';
    courseParams.push(options.lecturerId);
  }
  courseSql += ' ORDER BY code ASC';

  const courses = db.prepare(courseSql).all(...courseParams) as Array<{
    id: number;
    code: string;
    name: string;
  }>;

  const sessionCountStmt = db.prepare(
    'SELECT COUNT(*) as total FROM attendance_sessions WHERE course_id = ?'
  );

  const aggStmt = db.prepare(`
    SELECT
      ar.student_id AS studentId,
      s.course_id AS courseId,
      SUM(CASE WHEN ar.status = 'hadir' THEN 1 ELSE 0 END) AS hadirCount,
      SUM(CASE WHEN ar.status = 'izin' AND ar.verification_status != 'rejected' THEN 1 ELSE 0 END) AS izinCount,
      SUM(CASE WHEN ar.status = 'sakit' AND ar.verification_status != 'rejected' THEN 1 ELSE 0 END) AS sakitCount,
      SUM(CASE WHEN ar.status = 'alpa' OR ar.verification_status = 'rejected' THEN 1 ELSE 0 END) AS alpaCount,
      SUM(CASE WHEN ar.verification_status = 'pending' THEN 1 ELSE 0 END) AS pendingCount
    FROM attendance_records ar
    JOIN attendance_sessions s ON s.id = ar.session_id
    WHERE s.course_id = ?
    GROUP BY ar.student_id, s.course_id
  `);

  const sessionCountsByCourse = new Map<number, number>();
  const aggMap = new Map<
    string,
    {
      hadirCount: number;
      izinCount: number;
      sakitCount: number;
      alpaCount: number;
      pendingCount: number;
    }
  >();

  for (const c of courses) {
    const sc = sessionCountStmt.get(c.id) as { total: number };
    sessionCountsByCourse.set(c.id, sc.total);

    const rows = aggStmt.all(c.id) as Array<{
      studentId: number;
      courseId: number;
      hadirCount: number;
      izinCount: number;
      sakitCount: number;
      alpaCount: number;
      pendingCount: number;
    }>;
    for (const r of rows) {
      aggMap.set(`${r.studentId}:${r.courseId}`, {
        hadirCount: Number(r.hadirCount ?? 0),
        izinCount: Number(r.izinCount ?? 0),
        sakitCount: Number(r.sakitCount ?? 0),
        alpaCount: Number(r.alpaCount ?? 0),
        pendingCount: Number(r.pendingCount ?? 0),
      });
    }
  }

  const result: AttendanceRecapRow[] = [];
  for (const student of students) {
    for (const course of courses) {
      const totalSessions = sessionCountsByCourse.get(course.id) ?? 0;
      const stats = aggMap.get(`${student.id}:${course.id}`) ?? {
        hadirCount: 0,
        izinCount: 0,
        sakitCount: 0,
        alpaCount: 0,
        pendingCount: 0,
      };
      const effectivePresent =
        stats.hadirCount +
        stats.izinCount * options.izinWeight +
        stats.sakitCount * options.sakitWeight;
      const pct = totalSessions > 0 ? Math.min(100, (effectivePresent / totalSessions) * 100) : 0;

      result.push({
        studentId: student.id,
        nim: student.nim,
        studentName: student.name,
        courseId: course.id,
        courseCode: course.code,
        courseName: course.name,
        totalSessions,
        hadirCount: stats.hadirCount,
        izinCount: stats.izinCount,
        sakitCount: stats.sakitCount,
        alpaCount: stats.alpaCount,
        pendingCount: stats.pendingCount,
        effectivePresent: Number(effectivePresent.toFixed(1)),
        attendancePercentage: Number(pct.toFixed(1)),
      });
    }
  }

  return result;
}

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

app.get('/api/auth/status', (_req, res) => {
  const demoUsers = db
    .prepare(
      `
      SELECT
        u.id, u.username, u.email, u.role, u.full_name,
        st.nim AS student_nim,
        l.id AS lecturer_id, l.nidn AS lecturer_nidn
      FROM users u
      LEFT JOIN students st ON st.user_id = u.id
      LEFT JOIN lecturers l ON l.user_id = u.id
      WHERE u.is_active = 1
      ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'dosen' THEN 2 ELSE 3 END, u.username ASC
      `
    )
    .all() as Array<{
    id: number;
    username: string;
    email: string;
    role: UserRole;
    full_name: string;
    student_nim: string | null;
    lecturer_id: number | null;
    lecturer_nidn: string | null;
  }>;

  const courses = db
    .prepare('SELECT code, name, lecturer_id FROM courses WHERE lecturer_id IS NOT NULL ORDER BY code ASC')
    .all() as Array<{ code: string; name: string; lecturer_id: number }>;

  res.json({
    bootstrapped: isBootstrapped(),
    adminPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    demoAccounts: demoUsers.map((u) => ({
      username: u.username,
      email: u.email,
      role: u.role,
      label: u.full_name,
      nim: u.student_nim,
      nidn: u.lecturer_nidn,
      courses:
        u.role === 'dosen' && u.lecturer_id
          ? courses
              .filter((c) => c.lecturer_id === u.lecturer_id)
              .map((c) => ({ code: c.code, name: c.name }))
          : [],
    })),
  });
});

app.post('/api/auth/bootstrap', (req, res) => {
  if (isBootstrapped()) {
    res.status(403).json({
      error: 'Aktivasi awal sudah selesai dilakukan dan telah dikunci.',
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6 || password.length > 72) {
    res.status(400).json({
      error: 'Kata sandi awal harus terdiri dari 6 hingga 72 karakter.',
    });
    return;
  }

  const claimed = claimBootstrapPassword(password);
  if (!claimed) {
    res.status(403).json({ error: 'Aktivasi awal sudah dikunci.' });
    return;
  }

  res.json({ ok: true, message: 'Kata sandi akun demonstrasi SIHADIR berhasil diaktifkan.' });
});

app.post('/api/auth/login', (req, res) => {
  const identifier =
    typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identifier || !password) {
    res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
    return;
  }

  const userRow = db
    .prepare(
      `
      SELECT id, username, email, password_hash, role, is_active
      FROM users
      WHERE LOWER(username) = ? OR LOWER(email) = ?
      `
    )
    .get(identifier, identifier) as
    | {
        id: number;
        username: string;
        email: string;
        password_hash: string;
        role: UserRole;
        is_active: number;
      }
    | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
    return;
  }

  if (userRow.is_active !== 1) {
    res.status(403).json({
      error: 'Akun Anda sedang dinonaktifkan. Hubungi Admin Kelas MPI 3-A.',
    });
    return;
  }

  const configuredAdminPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  const matchesEnvAdmin =
    userRow.role === 'admin' &&
    configuredAdminPasscode.length > 0 &&
    verifyTimingSafeString(password, configuredAdminPasscode);

  if (!matchesEnvAdmin && userRow.password_hash === 'UNCLAIMED') {
    res.status(400).json({
      error: 'Akun SIHADIR belum diaktifkan. Silakan muat ulang halaman dan atur kata sandi awal terlebih dahulu.',
    });
    return;
  }

  if (!matchesEnvAdmin && !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
    return;
  }

  const authUser = resolveAuthUserById(userRow.id);
  if (!authUser) {
    res.status(403).json({ error: 'Akun tidak valid.' });
    return;
  }

  const token = signAuthToken(authUser.id, authUser.role);
  res.json({ token, user: authUser });
});

app.get('/api/auth/me', requireRoles(resolveAuthUserById), (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

app.get(
  '/api/config/attendance-formula',
  requireRoles(resolveAuthUserById),
  (_req: AuthenticatedRequest, res) => {
    res.json(getAttendanceFormulaConfig());
  }
);

// ============================================================================
// ADMIN ROUTES (Hanya Admin Kelas MPI 3-A)
// ============================================================================

const requireAdmin = requireRoles(resolveAuthUserById, ['admin']);

app.put('/api/admin/config/attendance-formula', requireAdmin, (req, res) => {
  const izinWeight = parseWeight(req.body?.izinWeight, -1);
  const sakitWeight = parseWeight(req.body?.sakitWeight, -1);
  if (izinWeight === -1 || sakitWeight === -1) {
    res.status(400).json({ error: 'Bobot persentase harus bernilai 0, 0.5, atau 1.' });
    return;
  }
  setConfigValue('izin_weight', String(izinWeight));
  setConfigValue('sakit_weight', String(sakitWeight));
  res.json({ izinWeight, sakitWeight });
});

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const studentCount = (
    db.prepare('SELECT COUNT(*) as total FROM students').get() as { total: number }
  ).total;
  const lecturerCount = (
    db.prepare('SELECT COUNT(*) as total FROM lecturers').get() as { total: number }
  ).total;
  const courseCount = (
    db.prepare('SELECT COUNT(*) as total FROM courses').get() as { total: number }
  ).total;
  const totalSessions = (
    db.prepare('SELECT COUNT(*) as total FROM attendance_sessions').get() as { total: number }
  ).total;
  const openSessions = db
    .prepare(
      `
      SELECT
        s.id, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room, s.meeting_number AS meetingNumber,
        s.session_date AS sessionDate, s.topic, s.status, s.opened_at AS openedAt,
        s.closed_at AS closedAt,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id) AS submittedCount,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id AND ar.verification_status = 'pending') AS pendingVerificationCount
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = s.opened_by_lecturer_id
      WHERE s.status = 'open'
      ORDER BY s.opened_at DESC
      `
    )
    .all() as Array<Omit<AttendanceSessionRecord, 'totalStudents'>>;

  const schedules = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, l.nidn AS lecturerNidn,
        c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessionCount,
        (SELECT s.id FROM attendance_sessions s WHERE s.course_id = c.id AND s.status = 'open' LIMIT 1) AS openSessionId
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      ORDER BY CASE c.day_of_week
        WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
        WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 ELSE 6 END, c.start_time ASC
      `
    )
    .all();

  const summary = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN status = 'hadir' THEN 1 ELSE 0 END) AS hadir,
        SUM(CASE WHEN status = 'izin' THEN 1 ELSE 0 END) AS izin,
        SUM(CASE WHEN status = 'sakit' THEN 1 ELSE 0 END) AS sakit,
        SUM(CASE WHEN status = 'alpa' THEN 1 ELSE 0 END) AS alpa
      FROM attendance_records
      `
    )
    .get() as {
    hadir: number | null;
    izin: number | null;
    sakit: number | null;
    alpa: number | null;
  };

  res.json({
    counts: {
      studentCount,
      lecturerCount,
      courseCount,
      totalSessions,
      openSessionCount: openSessions.length,
    },
    openSessions: openSessions.map((s) => ({ ...s, totalStudents: studentCount })),
    schedules,
    attendanceSummary: {
      hadir: Number(summary.hadir ?? 0),
      izin: Number(summary.izin ?? 0),
      sakit: Number(summary.sakit ?? 0),
      alpa: Number(summary.alpa ?? 0),
    },
  });
});

// Admin: Mahasiswa CRUD (terbatas pada kelas MPI 3-A)
app.get('/api/admin/students', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `
      SELECT
        st.id, st.user_id AS userId, st.nim, st.name, st.class_name AS className,
        st.is_demo AS isDemo, u.username, u.email, u.is_active AS accountActive
      FROM students st
      LEFT JOIN users u ON u.id = st.user_id
      ORDER BY st.nim ASC
      `
    )
    .all() as Array<{
    id: number;
    userId: number | null;
    nim: string;
    name: string;
    className: string;
    isDemo: number;
    username: string | null;
    email: string | null;
    accountActive: number | null;
  }>;

  res.json({
    students: rows.map((r) => ({
      ...r,
      isDemo: r.isDemo === 1,
      accountActive: r.accountActive === null ? null : r.accountActive === 1,
    })),
  });
});

app.post('/api/admin/students', requireAdmin, (req, res) => {
  const nim = typeof req.body?.nim === 'string' ? req.body.nim.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const createAccount = Boolean(req.body?.createAccount);
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!nim || !name) {
    res.status(400).json({ error: 'NIM dan nama mahasiswa wajib diisi.' });
    return;
  }

  if (createAccount && (!username || !email || password.length < 6)) {
    res.status(400).json({
      error: 'Untuk membuat akun login, username, email, dan kata sandi (min. 6 karakter) wajib diisi.',
    });
    return;
  }

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN');
    let userId: number | null = null;
    if (createAccount) {
      const uRes = db
        .prepare(
          'INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
        )
        .run(username, email, hashPassword(password), 'mahasiswa', name, now);
      userId = Number(uRes.lastInsertRowid);
    }

    const sRes = db
      .prepare(
        "INSERT INTO students (user_id, nim, name, class_name, is_demo, created_at) VALUES (?, ?, ?, 'MPI 3-A', 0, ?)"
      )
      .run(userId, nim, name, now);
    db.exec('COMMIT');

    res.status(201).json({ id: Number(sRes.lastInsertRowid) });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'NIM, username, atau email sudah terdaftar.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menambahkan data mahasiswa.' });
  }
});

app.put('/api/admin/students/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  const nim = typeof req.body?.nim === 'string' ? req.body.nim.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

  if (!id || !nim || !name) {
    res.status(400).json({ error: 'ID, NIM, dan nama mahasiswa wajib diisi.' });
    return;
  }

  try {
    const existing = db.prepare('SELECT user_id FROM students WHERE id = ?').get(id) as
      | { user_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
      return;
    }
    db.exec('BEGIN');
    db.prepare("UPDATE students SET nim = ?, name = ?, class_name = 'MPI 3-A' WHERE id = ?").run(
      nim,
      name,
      id
    );
    if (existing.user_id) {
      db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(name, existing.user_id);
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'NIM sudah digunakan mahasiswa lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui data mahasiswa.' });
  }
});

app.delete('/api/admin/students/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID mahasiswa tidak valid.' });
    return;
  }

  const row = db.prepare('SELECT user_id FROM students WHERE id = ?').get(id) as
    | { user_id: number | null }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    if (row.user_id) {
      db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(row.user_id);
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Gagal menghapus data mahasiswa.' });
  }
});

// Admin: Dosen CRUD
app.get('/api/admin/lecturers', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `
      SELECT
        l.id, l.user_id AS userId, l.nidn, l.name, l.is_demo AS isDemo,
        u.username, u.email, u.is_active AS accountActive
      FROM lecturers l
      LEFT JOIN users u ON u.id = l.user_id
      ORDER BY l.name ASC
      `
    )
    .all() as Array<{
    id: number;
    userId: number | null;
    nidn: string;
    name: string;
    isDemo: number;
    username: string | null;
    email: string | null;
    accountActive: number | null;
  }>;

  const courses = db
    .prepare('SELECT id, code, name, lecturer_id FROM courses ORDER BY code ASC')
    .all() as Array<{ id: number; code: string; name: string; lecturer_id: number | null }>;

  res.json({
    lecturers: rows.map((r) => ({
      ...r,
      isDemo: r.isDemo === 1,
      accountActive: r.accountActive === null ? null : r.accountActive === 1,
      courses: courses
        .filter((c) => c.lecturer_id === r.id)
        .map((c) => ({ id: c.id, code: c.code, name: c.name })),
    })),
  });
});

app.post('/api/admin/lecturers', requireAdmin, (req, res) => {
  const nidn = typeof req.body?.nidn === 'string' ? req.body.nidn.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const createAccount = Boolean(req.body?.createAccount);
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!nidn || !name) {
    res.status(400).json({ error: 'NIDN dan nama dosen wajib diisi.' });
    return;
  }
  if (createAccount && (!username || !email || password.length < 6)) {
    res.status(400).json({
      error: 'Username, email, dan kata sandi (min. 6 karakter) wajib diisi untuk membuat akun dosen.',
    });
    return;
  }

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN');
    let userId: number | null = null;
    if (createAccount) {
      const uRes = db
        .prepare(
          'INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
        )
        .run(username, email, hashPassword(password), 'dosen', name, now);
      userId = Number(uRes.lastInsertRowid);
    }

    const lRes = db
      .prepare('INSERT INTO lecturers (user_id, nidn, name, is_demo, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(userId, nidn, name, now);
    db.exec('COMMIT');
    res.status(201).json({ id: Number(lRes.lastInsertRowid) });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'NIDN, username, atau email sudah terdaftar.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menambahkan data dosen.' });
  }
});

app.put('/api/admin/lecturers/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  const nidn = typeof req.body?.nidn === 'string' ? req.body.nidn.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

  if (!id || !nidn || !name) {
    res.status(400).json({ error: 'ID, NIDN, dan nama dosen wajib diisi.' });
    return;
  }

  try {
    const existing = db.prepare('SELECT user_id FROM lecturers WHERE id = ?').get(id) as
      | { user_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Data dosen tidak ditemukan.' });
      return;
    }
    db.exec('BEGIN');
    db.prepare('UPDATE lecturers SET nidn = ?, name = ? WHERE id = ?').run(nidn, name, id);
    if (existing.user_id) {
      db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(name, existing.user_id);
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'NIDN sudah digunakan dosen lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui data dosen.' });
  }
});

app.delete('/api/admin/lecturers/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID dosen tidak valid.' });
    return;
  }
  const hasSessions = db
    .prepare('SELECT COUNT(*) as total FROM attendance_sessions WHERE opened_by_lecturer_id = ?')
    .get(id) as { total: number };
  if (hasSessions.total > 0) {
    res.status(409).json({
      error: 'Dosen ini sudah memiliki riwayat sesi absensi sehingga tidak dapat dihapus permanen.',
    });
    return;
  }
  const existing = db.prepare('SELECT user_id FROM lecturers WHERE id = ?').get(id) as
    | { user_id: number | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Data dosen tidak ditemukan.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM lecturers WHERE id = ?').run(id);
    if (existing.user_id) {
      db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(existing.user_id);
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Gagal menghapus data dosen.' });
  }
});

// Admin: Mata Kuliah & Jadwal CRUD
app.get('/api/admin/courses', requireAdmin, (_req, res) => {
  const courses = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, l.nidn AS lecturerNidn,
        u.username AS lecturerUsername, u.email AS lecturerEmail,
        c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessionCount,
        (SELECT s.id FROM attendance_sessions s WHERE s.course_id = c.id AND s.status = 'open' LIMIT 1) AS openSessionId
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      LEFT JOIN users u ON u.id = l.user_id
      ORDER BY CASE c.day_of_week
        WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
        WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 ELSE 6 END, c.start_time ASC
      `
    )
    .all();

  res.json({ courses });
});

app.post('/api/admin/lecturers/:id/account', requireAdmin, (req, res) => {
  const lecturerId = parsePositiveInt(req.params.id);
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!lecturerId || !username || !email || password.length < 6) {
    res.status(400).json({
      error: 'ID dosen, username, email, dan kata sandi (min. 6 karakter) wajib diisi.',
    });
    return;
  }

  const lecturer = db
    .prepare('SELECT id, user_id, name FROM lecturers WHERE id = ?')
    .get(lecturerId) as { id: number; user_id: number | null; name: string } | undefined;

  if (!lecturer) {
    res.status(404).json({ error: 'Data dosen tidak ditemukan.' });
    return;
  }
  if (lecturer.user_id) {
    res.status(409).json({ error: 'Dosen ini sudah memiliki akun login.' });
    return;
  }

  try {
    db.exec('BEGIN');
    const uRes = db
      .prepare(
        'INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
      )
      .run(username, email, hashPassword(password), 'dosen', lecturer.name, new Date().toISOString());
    db.prepare('UPDATE lecturers SET user_id = ? WHERE id = ?').run(
      Number(uRes.lastInsertRowid),
      lecturerId
    );
    db.exec('COMMIT');
    res.status(201).json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username atau email sudah digunakan akun lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat akun dosen.' });
  }
});

app.post('/api/admin/students/:id/account', requireAdmin, (req, res) => {
  const studentId = parsePositiveInt(req.params.id);
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!studentId || !username || !email || password.length < 6) {
    res.status(400).json({
      error: 'ID mahasiswa, username, email, dan kata sandi (min. 6 karakter) wajib diisi.',
    });
    return;
  }

  const student = db
    .prepare('SELECT id, user_id, name FROM students WHERE id = ?')
    .get(studentId) as { id: number; user_id: number | null; name: string } | undefined;

  if (!student) {
    res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
    return;
  }
  if (student.user_id) {
    res.status(409).json({ error: 'Mahasiswa ini sudah memiliki akun login.' });
    return;
  }

  try {
    db.exec('BEGIN');
    const uRes = db
      .prepare(
        'INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
      )
      .run(
        username,
        email,
        hashPassword(password),
        'mahasiswa',
        student.name,
        new Date().toISOString()
      );
    db.prepare('UPDATE students SET user_id = ? WHERE id = ?').run(
      Number(uRes.lastInsertRowid),
      studentId
    );
    db.exec('COMMIT');
    res.status(201).json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username atau email sudah digunakan akun lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat akun mahasiswa.' });
  }
});

app.post('/api/admin/courses', requireAdmin, (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const lecturerId = req.body?.lecturerId ? parsePositiveInt(req.body.lecturerId) : null;
  const dayOfWeek = typeof req.body?.dayOfWeek === 'string' ? req.body.dayOfWeek.trim() : '';
  const startTime = typeof req.body?.startTime === 'string' ? req.body.startTime.trim() : '';
  const endTime = typeof req.body?.endTime === 'string' ? req.body.endTime.trim() : '';
  const room = typeof req.body?.room === 'string' ? req.body.room.trim() : '';

  if (!code || !name || !VALID_DAYS.has(dayOfWeek) || !startTime || !endTime || !room) {
    res.status(400).json({
      error: 'Kode, nama mata kuliah, hari, waktu mulai, waktu selesai, dan ruang wajib diisi.',
    });
    return;
  }

  try {
    const cRes = db
      .prepare(
        'INSERT INTO courses (code, name, lecturer_id, day_of_week, start_time, end_time, room, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(code, name, lecturerId, dayOfWeek, startTime, endTime, room, new Date().toISOString());
    res.status(201).json({ id: Number(cRes.lastInsertRowid) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Kode mata kuliah sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menambahkan mata kuliah.' });
  }
});

app.put('/api/admin/courses/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const lecturerId = req.body?.lecturerId ? parsePositiveInt(req.body.lecturerId) : null;
  const dayOfWeek = typeof req.body?.dayOfWeek === 'string' ? req.body.dayOfWeek.trim() : '';
  const startTime = typeof req.body?.startTime === 'string' ? req.body.startTime.trim() : '';
  const endTime = typeof req.body?.endTime === 'string' ? req.body.endTime.trim() : '';
  const room = typeof req.body?.room === 'string' ? req.body.room.trim() : '';

  if (!id || !code || !name || !VALID_DAYS.has(dayOfWeek) || !startTime || !endTime || !room) {
    res.status(400).json({ error: 'Seluruh data mata kuliah dan jadwal wajib valid.' });
    return;
  }

  try {
    const info = db
      .prepare(
        'UPDATE courses SET code = ?, name = ?, lecturer_id = ?, day_of_week = ?, start_time = ?, end_time = ?, room = ? WHERE id = ?'
      )
      .run(code, name, lecturerId, dayOfWeek, startTime, endTime, room, id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Kode mata kuliah sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui mata kuliah.' });
  }
});

app.delete('/api/admin/courses/:id', requireAdmin, (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID mata kuliah tidak valid.' });
    return;
  }
  const info = db.prepare('DELETE FROM courses WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Admin: Manajemen Akun & Hak Akses Pengguna
app.get('/api/admin/users', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `
      SELECT
        u.id, u.username, u.email, u.role, u.full_name AS fullName,
        u.is_active AS isActive, u.created_at AS createdAt,
        st.id AS linkedStudentId, st.nim AS linkedStudentNim,
        l.id AS linkedLecturerId, l.nidn AS linkedLecturerNidn
      FROM users u
      LEFT JOIN students st ON st.user_id = u.id
      LEFT JOIN lecturers l ON l.user_id = u.id
      ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'dosen' THEN 2 ELSE 3 END, u.username ASC
      `
    )
    .all() as Array<{
    id: number;
    username: string;
    email: string;
    role: UserRole;
    fullName: string;
    isActive: number;
    createdAt: string;
    linkedStudentId: number | null;
    linkedStudentNim: string | null;
    linkedLecturerId: number | null;
    linkedLecturerNidn: string | null;
  }>;

  const courses = db
    .prepare('SELECT code, name, lecturer_id FROM courses WHERE lecturer_id IS NOT NULL ORDER BY code ASC')
    .all() as Array<{ code: string; name: string; lecturer_id: number }>;

  res.json({
    users: rows.map((r) => ({
      ...r,
      isActive: r.isActive === 1,
      assignedCourses:
        r.role === 'dosen' && r.linkedLecturerId
          ? courses
              .filter((c) => c.lecturer_id === r.linkedLecturerId)
              .map((c) => ({ code: c.code, name: c.name }))
          : [],
    })),
  });
});

app.post('/api/admin/users', requireAdmin, (req, res) => {
  const username =
    typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const role = req.body?.role as UserRole;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const linkStudentId = req.body?.linkStudentId ? parsePositiveInt(req.body.linkStudentId) : null;
  const linkLecturerId = req.body?.linkLecturerId ? parsePositiveInt(req.body.linkLecturerId) : null;

  if (!username || !email || !fullName || !VALID_ROLES.has(role) || password.length < 6) {
    res.status(400).json({
      error: 'Username, email, nama lengkap, peran, dan kata sandi (min. 6 karakter) wajib diisi.',
    });
    return;
  }

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN');
    const uRes = db
      .prepare(
        'INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
      )
      .run(username, email, hashPassword(password), role, fullName, now);
    const userId = Number(uRes.lastInsertRowid);

    if (role === 'mahasiswa' && linkStudentId) {
      db.prepare('UPDATE students SET user_id = ? WHERE id = ?').run(userId, linkStudentId);
    } else if (role === 'dosen' && linkLecturerId) {
      db.prepare('UPDATE lecturers SET user_id = ? WHERE id = ?').run(userId, linkLecturerId);
    }
    db.exec('COMMIT');
    res.status(201).json({ id: userId });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Username, email, atau tautan entitas sudah digunakan.' });
      return;
    }
    res.status(500).json({ error: 'Gagal membuat akun pengguna.' });
  }
});

app.put('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const role = req.body?.role as UserRole;
  const isActive = Boolean(req.body?.isActive);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!id || !fullName || !email || !VALID_ROLES.has(role)) {
    res.status(400).json({ error: 'Data akun pengguna tidak lengkap.' });
    return;
  }
  if (req.authUser?.id === id && (!isActive || role !== 'admin')) {
    res.status(400).json({
      error: 'Anda tidak dapat menonaktifkan atau menurunkan peran akun admin yang sedang digunakan.',
    });
    return;
  }
  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
    return;
  }

  try {
    db.exec('BEGIN');
    if (newPassword) {
      db.prepare(
        'UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?'
      ).run(fullName, email, role, isActive ? 1 : 0, hashPassword(newPassword), id);
    } else {
      db.prepare(
        'UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ? WHERE id = ?'
      ).run(fullName, email, role, isActive ? 1 : 0, id);
    }
    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Email sudah digunakan oleh akun lain.' });
      return;
    }
    res.status(500).json({ error: 'Gagal memperbarui akun pengguna.' });
  }
});

app.post('/api/admin/users/bulk-password', requireAdmin, (req, res) => {
  const role = req.body?.role as UserRole;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!VALID_ROLES.has(role)) {
    res.status(400).json({ error: 'Peran pengguna tidak valid.' });
    return;
  }
  if (password.length < 6 || password.length > 72) {
    res.status(400).json({ error: 'Kata sandi harus terdiri dari 6 hingga 72 karakter.' });
    return;
  }

  const targetUsers = db
    .prepare('SELECT id FROM users WHERE role = ?')
    .all(role) as Array<{ id: number }>;

  if (targetUsers.length === 0) {
    res.status(404).json({ error: 'Tidak ada akun pada peran yang dipilih.' });
    return;
  }

  const updateStmt = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    for (const u of targetUsers) {
      updateStmt.run(hashPassword(password), u.id);
    }
    db.exec('COMMIT');
    res.json({ ok: true, updatedCount: targetUsers.length });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Gagal memperbarui kata sandi massal.' });
  }
});

app.delete('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'ID pengguna tidak valid.' });
    return;
  }
  if (req.authUser?.id === id) {
    res.status(400).json({ error: 'Akun admin yang sedang aktif tidak dapat dihapus.' });
    return;
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

// Admin: Seluruh Sesi, Riwayat & Rekapitulasi Kehadiran
app.get('/api/admin/sessions', requireAdmin, (_req, res) => {
  const totalStudents = (
    db.prepare('SELECT COUNT(*) as total FROM students').get() as { total: number }
  ).total;
  const rows = db
    .prepare(
      `
      SELECT
        s.id, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room, s.meeting_number AS meetingNumber,
        s.session_date AS sessionDate, s.topic, s.status, s.opened_at AS openedAt,
        s.closed_at AS closedAt,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id) AS submittedCount,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id AND ar.verification_status = 'pending') AS pendingVerificationCount
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = s.opened_by_lecturer_id
      ORDER BY s.session_date DESC, s.id DESC
      `
    )
    .all() as Array<Omit<AttendanceSessionRecord, 'totalStudents'>>;

  res.json({ sessions: rows.map((r) => ({ ...r, totalStudents })) });
});

app.get('/api/admin/attendance/history', requireAdmin, (req, res) => {
  const courseId = parsePositiveInt(req.query.courseId);
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const date = typeof req.query.date === 'string' ? req.query.date : '';

  let sql = `
    SELECT
      ar.id, ar.session_id AS sessionId, s.course_id AS courseId,
      c.code AS courseCode, c.name AS courseName, s.meeting_number AS meetingNumber,
      s.session_date AS sessionDate, s.topic, s.status AS sessionStatus,
      ar.student_id AS studentId, st.nim AS studentNim, st.name AS studentName,
      ar.status, ar.notes, ar.verification_status AS verificationStatus,
      ar.submitted_at AS submittedAt
    FROM attendance_records ar
    JOIN attendance_sessions s ON s.id = ar.session_id
    JOIN courses c ON c.id = s.course_id
    JOIN students st ON st.id = ar.student_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];

  if (courseId) {
    sql += ' AND s.course_id = ?';
    params.push(courseId);
  }
  if (status && VALID_STATUSES.has(status as AttendanceStatus)) {
    sql += ' AND ar.status = ?';
    params.push(status);
  }
  if (date) {
    sql += ' AND s.session_date = ?';
    params.push(date);
  }
  sql += ' ORDER BY s.session_date DESC, s.id DESC, st.nim ASC';

  const history = db.prepare(sql).all(...params) as unknown as AttendanceHistoryRow[];
  res.json({ history });
});

app.get('/api/admin/attendance/recap', requireAdmin, (req, res) => {
  const courseId = parsePositiveInt(req.query.courseId);
  const stored = getAttendanceFormulaConfig();
  const izinWeight = parseWeight(req.query.izinWeight, stored.izinWeight);
  const sakitWeight = parseWeight(req.query.sakitWeight, stored.sakitWeight);

  const recap = buildRecapRows({
    courseId,
    izinWeight,
    sakitWeight,
  });

  res.json({ recap, formula: { izinWeight, sakitWeight } });
});

// ============================================================================
// DOSEN ROUTES (Pembatasan Ketat: Hanya Mata Kuliah yang Diampu)
// ============================================================================

const requireDosen = requireRoles(resolveAuthUserById, ['dosen']);

function getDosenLecturerId(req: AuthenticatedRequest, res: express.Response): number | null {
  const lecturerId = req.authUser?.lecturerId ?? null;
  if (!lecturerId) {
    res.status(403).json({
      error: 'Akun dosen Anda belum terhubung dengan data pengampu mata kuliah. Hubungi Admin Kelas.',
    });
    return null;
  }
  return lecturerId;
}

function assertDosenOwnsSession(sessionId: number, lecturerId: number): {
  ok: boolean;
  courseId?: number;
  sessionStatus?: 'open' | 'closed';
} {
  const row = db
    .prepare(
      `
      SELECT s.id, s.course_id AS courseId, s.status AS sessionStatus, c.lecturer_id AS courseLecturerId
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      WHERE s.id = ?
      `
    )
    .get(sessionId) as
    | {
        id: number;
        courseId: number;
        sessionStatus: 'open' | 'closed';
        courseLecturerId: number | null;
      }
    | undefined;

  if (!row || row.courseLecturerId !== lecturerId) {
    return { ok: false };
  }
  return { ok: true, courseId: row.courseId, sessionStatus: row.sessionStatus };
}

app.get('/api/dosen/dashboard', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const courses = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, l.nidn AS lecturerNidn,
        c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessionCount,
        (SELECT s.id FROM attendance_sessions s WHERE s.course_id = c.id AND s.status = 'open' LIMIT 1) AS openSessionId
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      WHERE c.lecturer_id = ?
      ORDER BY c.code ASC
      `
    )
    .all(lecturerId);

  const totalStudents = (
    db.prepare('SELECT COUNT(*) as total FROM students').get() as { total: number }
  ).total;

  const openSessions = db
    .prepare(
      `
      SELECT
        s.id, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room, s.meeting_number AS meetingNumber,
        s.session_date AS sessionDate, s.topic, s.status, s.opened_at AS openedAt,
        s.closed_at AS closedAt,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id) AS submittedCount,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id AND ar.verification_status = 'pending') AS pendingVerificationCount
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      WHERE c.lecturer_id = ? AND s.status = 'open'
      ORDER BY s.opened_at DESC
      `
    )
    .all(lecturerId) as Array<Omit<AttendanceSessionRecord, 'totalStudents'>>;

  const summary = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN ar.status = 'hadir' THEN 1 ELSE 0 END) AS hadir,
        SUM(CASE WHEN ar.status = 'izin' THEN 1 ELSE 0 END) AS izin,
        SUM(CASE WHEN ar.status = 'sakit' THEN 1 ELSE 0 END) AS sakit,
        SUM(CASE WHEN ar.status = 'alpa' THEN 1 ELSE 0 END) AS alpa,
        SUM(CASE WHEN ar.verification_status = 'pending' THEN 1 ELSE 0 END) AS pending
      FROM attendance_records ar
      JOIN attendance_sessions s ON s.id = ar.session_id
      JOIN courses c ON c.id = s.course_id
      WHERE c.lecturer_id = ?
      `
    )
    .get(lecturerId) as {
    hadir: number | null;
    izin: number | null;
    sakit: number | null;
    alpa: number | null;
    pending: number | null;
  };

  res.json({
    courses,
    openSessions: openSessions.map((s) => ({ ...s, totalStudents })),
    attendanceSummary: {
      hadir: Number(summary.hadir ?? 0),
      izin: Number(summary.izin ?? 0),
      sakit: Number(summary.sakit ?? 0),
      alpa: Number(summary.alpa ?? 0),
      pending: Number(summary.pending ?? 0),
    },
  });
});

app.get('/api/dosen/courses', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const courses = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, l.nidn AS lecturerNidn,
        c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessionCount,
        (SELECT s.id FROM attendance_sessions s WHERE s.course_id = c.id AND s.status = 'open' LIMIT 1) AS openSessionId
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      WHERE c.lecturer_id = ?
      ORDER BY c.code ASC
      `
    )
    .all(lecturerId);

  res.json({ courses });
});

app.get('/api/dosen/sessions', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const totalStudents = (
    db.prepare('SELECT COUNT(*) as total FROM students').get() as { total: number }
  ).total;

  const rows = db
    .prepare(
      `
      SELECT
        s.id, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room, s.meeting_number AS meetingNumber,
        s.session_date AS sessionDate, s.topic, s.status, s.opened_at AS openedAt,
        s.closed_at AS closedAt,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id) AS submittedCount,
        (SELECT COUNT(*) FROM attendance_records ar WHERE ar.session_id = s.id AND ar.verification_status = 'pending') AS pendingVerificationCount
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      WHERE c.lecturer_id = ?
      ORDER BY CASE s.status WHEN 'open' THEN 1 ELSE 2 END, s.session_date DESC, s.id DESC
      `
    )
    .all(lecturerId) as Array<Omit<AttendanceSessionRecord, 'totalStudents'>>;

  res.json({ sessions: rows.map((r) => ({ ...r, totalStudents })) });
});

app.post('/api/dosen/sessions', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const courseId = parsePositiveInt(req.body?.courseId);
  const meetingNumber = parsePositiveInt(req.body?.meetingNumber);
  const sessionDate =
    typeof req.body?.sessionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.sessionDate)
      ? req.body.sessionDate
      : new Date().toISOString().slice(0, 10);
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';

  if (!courseId || !meetingNumber) {
    res.status(400).json({ error: 'Mata kuliah dan nomor pertemuan wajib diisi.' });
    return;
  }

  const course = db
    .prepare('SELECT id, lecturer_id FROM courses WHERE id = ?')
    .get(courseId) as { id: number; lecturer_id: number | null } | undefined;

  if (!course || course.lecturer_id !== lecturerId) {
    res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat membuka sesi untuk mata kuliah yang Anda ampu.',
    });
    return;
  }

  const existingOpen = db
    .prepare("SELECT id FROM attendance_sessions WHERE course_id = ? AND status = 'open'")
    .get(courseId) as { id: number } | undefined;

  if (existingOpen) {
    res.status(409).json({
      error: 'Masih ada sesi absensi yang sedang dibuka pada mata kuliah ini. Tutup sesi tersebut terlebih dahulu.',
    });
    return;
  }

  const now = new Date().toISOString();
  const sRes = db
    .prepare(
      "INSERT INTO attendance_sessions (course_id, opened_by_lecturer_id, meeting_number, session_date, topic, status, opened_at) VALUES (?, ?, ?, ?, ?, 'open', ?)"
    )
    .run(courseId, lecturerId, meetingNumber, sessionDate, topic, now);

  res.status(201).json({ id: Number(sRes.lastInsertRowid) });
});

app.post('/api/dosen/sessions/:id/close', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const sessionId = parsePositiveInt(req.params.id);
  if (!sessionId) {
    res.status(400).json({ error: 'ID sesi tidak valid.' });
    return;
  }

  const check = assertDosenOwnsSession(sessionId, lecturerId);
  if (!check.ok) {
    res.status(403).json({
      error: 'Akses ditolak. Anda tidak memiliki kewenangan mengelola sesi mata kuliah ini.',
    });
    return;
  }

  if (check.sessionStatus === 'closed') {
    res.status(400).json({ error: 'Sesi absensi ini sudah ditutup.' });
    return;
  }

  const markAbsentForMissing = Boolean(req.body?.markAbsentForMissing);
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare("UPDATE attendance_sessions SET status = 'closed', closed_at = ? WHERE id = ?").run(
      now,
      sessionId
    );

    let markedAbsentCount = 0;
    if (markAbsentForMissing) {
      const missingStudents = db
        .prepare(
          `
          SELECT st.id
          FROM students st
          WHERE NOT EXISTS (
            SELECT 1 FROM attendance_records ar
            WHERE ar.session_id = ? AND ar.student_id = st.id
          )
          `
        )
        .all(sessionId) as Array<{ id: number }>;

      const insertAlpa = db.prepare(`
        INSERT OR IGNORE INTO attendance_records
        (session_id, student_id, status, notes, verification_status, verified_by_user_id, submitted_at, updated_at)
        VALUES (?, ?, 'alpa', 'Tidak melakukan absensi hingga sesi ditutup', 'approved', ?, ?, ?)
      `);

      for (const st of missingStudents) {
        const info = insertAlpa.run(sessionId, st.id, req.authUser?.id ?? null, now, now);
        markedAbsentCount += Number(info.changes);
      }
    }

    db.exec('COMMIT');
    res.json({ ok: true, markedAbsentCount });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Gagal menutup sesi absensi.' });
  }
});

app.get('/api/dosen/sessions/:id/roster', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const sessionId = parsePositiveInt(req.params.id);
  if (!sessionId) {
    res.status(400).json({ error: 'ID sesi tidak valid.' });
    return;
  }

  const check = assertDosenOwnsSession(sessionId, lecturerId);
  if (!check.ok) {
    res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat melihat peserta pada mata kuliah yang Anda ampu.',
    });
    return;
  }

  const session = db
    .prepare(
      `
      SELECT
        s.id, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room, s.meeting_number AS meetingNumber,
        s.session_date AS sessionDate, s.topic, s.status, s.opened_at AS openedAt,
        s.closed_at AS closedAt
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      WHERE s.id = ?
      `
    )
    .get(sessionId);

  const roster = db
    .prepare(
      `
      SELECT
        st.id AS studentId, st.nim, st.name AS studentName, st.class_name AS className,
        ar.id AS recordId, ar.status, COALESCE(ar.notes, '') AS notes,
        ar.verification_status AS verificationStatus,
        ar.submitted_at AS submittedAt, ar.updated_at AS updatedAt
      FROM students st
      LEFT JOIN attendance_records ar ON ar.student_id = st.id AND ar.session_id = ?
      ORDER BY st.nim ASC
      `
    )
    .all(sessionId);

  res.json({ session, roster });
});

app.put(
  '/api/dosen/sessions/:sessionId/students/:studentId',
  requireDosen,
  (req: AuthenticatedRequest, res) => {
    const lecturerId = getDosenLecturerId(req, res);
    if (!lecturerId) return;

    const sessionId = parsePositiveInt(req.params.sessionId);
    const studentId = parsePositiveInt(req.params.studentId);
    const status = req.body?.status as AttendanceStatus;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    const verificationStatus = (req.body?.verificationStatus ?? 'approved') as VerificationStatus;

    if (
      !sessionId ||
      !studentId ||
      !VALID_STATUSES.has(status) ||
      !VALID_VERIFICATIONS.has(verificationStatus)
    ) {
      res.status(400).json({ error: 'Data pembaruan kehadiran tidak valid.' });
      return;
    }

    const check = assertDosenOwnsSession(sessionId, lecturerId);
    if (!check.ok) {
      res.status(403).json({
        error: 'Akses ditolak. Anda tidak dapat mengubah kehadiran mata kuliah dosen lain.',
      });
      return;
    }

    const studentExists = db.prepare('SELECT id FROM students WHERE id = ?').get(studentId);
    if (!studentExists) {
      res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
      return;
    }

    const finalStatus: AttendanceStatus =
      verificationStatus === 'rejected' && (status === 'izin' || status === 'sakit')
        ? 'alpa'
        : status;

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ?')
      .get(sessionId, studentId) as { id: number } | undefined;

    if (existing) {
      db.prepare(
        'UPDATE attendance_records SET status = ?, notes = ?, verification_status = ?, verified_by_user_id = ?, updated_at = ? WHERE id = ?'
      ).run(finalStatus, notes, verificationStatus, req.authUser?.id ?? null, now, existing.id);
    } else {
      db.prepare(
        'INSERT INTO attendance_records (session_id, student_id, status, notes, verification_status, verified_by_user_id, submitted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        sessionId,
        studentId,
        finalStatus,
        notes,
        verificationStatus,
        req.authUser?.id ?? null,
        now,
        now
      );
    }

    res.json({ ok: true });
  }
);

app.get('/api/dosen/attendance/history', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const courseId = parsePositiveInt(req.query.courseId);
  const status = typeof req.query.status === 'string' ? req.query.status : '';

  let sql = `
    SELECT
      ar.id, ar.session_id AS sessionId, s.course_id AS courseId,
      c.code AS courseCode, c.name AS courseName, s.meeting_number AS meetingNumber,
      s.session_date AS sessionDate, s.topic, s.status AS sessionStatus,
      ar.student_id AS studentId, st.nim AS studentNim, st.name AS studentName,
      ar.status, ar.notes, ar.verification_status AS verificationStatus,
      ar.submitted_at AS submittedAt
    FROM attendance_records ar
    JOIN attendance_sessions s ON s.id = ar.session_id
    JOIN courses c ON c.id = s.course_id
    JOIN students st ON st.id = ar.student_id
    WHERE c.lecturer_id = ?
  `;
  const params: Array<string | number> = [lecturerId];

  if (courseId) {
    sql += ' AND s.course_id = ?';
    params.push(courseId);
  }
  if (status && VALID_STATUSES.has(status as AttendanceStatus)) {
    sql += ' AND ar.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY s.session_date DESC, s.id DESC, st.nim ASC';

  const history = db.prepare(sql).all(...params) as unknown as AttendanceHistoryRow[];
  res.json({ history });
});

app.get('/api/dosen/attendance/recap', requireDosen, (req: AuthenticatedRequest, res) => {
  const lecturerId = getDosenLecturerId(req, res);
  if (!lecturerId) return;

  const courseId = parsePositiveInt(req.query.courseId);
  if (courseId) {
    const owned = db
      .prepare('SELECT id FROM courses WHERE id = ? AND lecturer_id = ?')
      .get(courseId, lecturerId);
    if (!owned) {
      res.status(403).json({
        error: 'Akses ditolak. Mata kuliah tersebut bukan merupakan tanggung jawab Anda.',
      });
      return;
    }
  }

  const stored = getAttendanceFormulaConfig();
  const izinWeight = parseWeight(req.query.izinWeight, stored.izinWeight);
  const sakitWeight = parseWeight(req.query.sakitWeight, stored.sakitWeight);

  const recap = buildRecapRows({
    courseId,
    lecturerId,
    izinWeight,
    sakitWeight,
  });

  res.json({ recap, formula: { izinWeight, sakitWeight } });
});

// ============================================================================
// MAHASISWA ROUTES (Hanya Data Kehadiran Pribadi & Sesi Terbuka MPI 3-A)
// ============================================================================

const requireStudent = requireRoles(resolveAuthUserById, ['mahasiswa']);

function getStudentId(req: AuthenticatedRequest, res: express.Response): number | null {
  const studentId = req.authUser?.studentId ?? null;
  if (!studentId) {
    res.status(403).json({
      error: 'Akun mahasiswa Anda belum terhubung ke data mahasiswa MPI 3-A. Hubungi Admin Kelas.',
    });
    return null;
  }
  return studentId;
}

app.get('/api/student/dashboard', requireStudent, (req: AuthenticatedRequest, res) => {
  const studentId = getStudentId(req, res);
  if (!studentId) return;

  const schedules = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, c.day_of_week AS dayOfWeek,
        c.start_time AS startTime, c.end_time AS endTime, c.room
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      ORDER BY CASE c.day_of_week
        WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
        WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 ELSE 6 END, c.start_time ASC
      `
    )
    .all();

  const openSessionsRaw = db
    .prepare(
      `
      SELECT
        s.id AS sessionId, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.room, c.start_time AS startTime, c.end_time AS endTime,
        s.meeting_number AS meetingNumber, s.session_date AS sessionDate, s.topic,
        s.opened_at AS openedAt,
        ar.id AS recordId, ar.status AS recordStatus, ar.notes AS recordNotes,
        ar.verification_status AS recordVerificationStatus, ar.submitted_at AS recordSubmittedAt
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      LEFT JOIN attendance_records ar ON ar.session_id = s.id AND ar.student_id = ?
      WHERE s.status = 'open'
      ORDER BY s.opened_at DESC
      `
    )
    .all(studentId) as Array<{
    sessionId: number;
    courseId: number;
    courseCode: string;
    courseName: string;
    lecturerName: string | null;
    room: string;
    startTime: string;
    endTime: string;
    meetingNumber: number;
    sessionDate: string;
    topic: string;
    openedAt: string;
    recordId: number | null;
    recordStatus: AttendanceStatus | null;
    recordNotes: string | null;
    recordVerificationStatus: VerificationStatus | null;
    recordSubmittedAt: string | null;
  }>;

  const formula = getAttendanceFormulaConfig();
  const recap = buildRecapRows({
    studentId,
    izinWeight: formula.izinWeight,
    sakitWeight: formula.sakitWeight,
  });

  const totals = recap.reduce(
    (acc, r) => {
      acc.totalSessions += r.totalSessions;
      acc.hadir += r.hadirCount;
      acc.izin += r.izinCount;
      acc.sakit += r.sakitCount;
      acc.alpa += r.alpaCount;
      acc.effectivePresent += r.effectivePresent;
      return acc;
    },
    { totalSessions: 0, hadir: 0, izin: 0, sakit: 0, alpa: 0, effectivePresent: 0 }
  );

  const overallPercentage =
    totals.totalSessions > 0
      ? Number(Math.min(100, (totals.effectivePresent / totals.totalSessions) * 100).toFixed(1))
      : 0;

  res.json({
    schedules,
    openSessions: openSessionsRaw.map((row) => ({
      sessionId: row.sessionId,
      courseId: row.courseId,
      courseCode: row.courseCode,
      courseName: row.courseName,
      lecturerName: row.lecturerName,
      room: row.room,
      startTime: row.startTime,
      endTime: row.endTime,
      meetingNumber: row.meetingNumber,
      sessionDate: row.sessionDate,
      topic: row.topic,
      openedAt: row.openedAt,
      myRecord: row.recordId
        ? {
            id: row.recordId,
            status: row.recordStatus!,
            notes: row.recordNotes ?? '',
            verificationStatus: row.recordVerificationStatus!,
            submittedAt: row.recordSubmittedAt!,
          }
        : null,
    })),
    personalSummary: {
      ...totals,
      overallPercentage,
    },
    formula,
  });
});

app.get('/api/student/schedule', requireStudent, (_req, res) => {
  const schedules = db
    .prepare(
      `
      SELECT
        c.id, c.code, c.name, c.lecturer_id AS lecturerId,
        l.name AS lecturerName, l.nidn AS lecturerNidn,
        c.day_of_week AS dayOfWeek, c.start_time AS startTime,
        c.end_time AS endTime, c.room,
        (SELECT COUNT(*) FROM attendance_sessions s WHERE s.course_id = c.id) AS sessionCount,
        (SELECT s.id FROM attendance_sessions s WHERE s.course_id = c.id AND s.status = 'open' LIMIT 1) AS openSessionId
      FROM courses c
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      ORDER BY CASE c.day_of_week
        WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
        WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 ELSE 6 END, c.start_time ASC
      `
    )
    .all();
  res.json({ schedules });
});

app.get('/api/student/sessions/open', requireStudent, (req: AuthenticatedRequest, res) => {
  const studentId = getStudentId(req, res);
  if (!studentId) return;

  const openSessionsRaw = db
    .prepare(
      `
      SELECT
        s.id AS sessionId, s.course_id AS courseId, c.code AS courseCode, c.name AS courseName,
        l.name AS lecturerName, c.room, c.start_time AS startTime, c.end_time AS endTime,
        s.meeting_number AS meetingNumber, s.session_date AS sessionDate, s.topic,
        s.opened_at AS openedAt,
        ar.id AS recordId, ar.status AS recordStatus, ar.notes AS recordNotes,
        ar.verification_status AS recordVerificationStatus, ar.submitted_at AS recordSubmittedAt
      FROM attendance_sessions s
      JOIN courses c ON c.id = s.course_id
      LEFT JOIN lecturers l ON l.id = c.lecturer_id
      LEFT JOIN attendance_records ar ON ar.session_id = s.id AND ar.student_id = ?
      WHERE s.status = 'open'
      ORDER BY s.opened_at DESC
      `
    )
    .all(studentId) as Array<{
    sessionId: number;
    courseId: number;
    courseCode: string;
    courseName: string;
    lecturerName: string | null;
    room: string;
    startTime: string;
    endTime: string;
    meetingNumber: number;
    sessionDate: string;
    topic: string;
    openedAt: string;
    recordId: number | null;
    recordStatus: AttendanceStatus | null;
    recordNotes: string | null;
    recordVerificationStatus: VerificationStatus | null;
    recordSubmittedAt: string | null;
  }>;

  res.json({
    sessions: openSessionsRaw.map((row) => ({
      sessionId: row.sessionId,
      courseId: row.courseId,
      courseCode: row.courseCode,
      courseName: row.courseName,
      lecturerName: row.lecturerName,
      room: row.room,
      startTime: row.startTime,
      endTime: row.endTime,
      meetingNumber: row.meetingNumber,
      sessionDate: row.sessionDate,
      topic: row.topic,
      openedAt: row.openedAt,
      myRecord: row.recordId
        ? {
            id: row.recordId,
            status: row.recordStatus!,
            notes: row.recordNotes ?? '',
            verificationStatus: row.recordVerificationStatus!,
            submittedAt: row.recordSubmittedAt!,
          }
        : null,
    })),
  });
});

app.post('/api/student/sessions/:id/attend', requireStudent, (req: AuthenticatedRequest, res) => {
  const studentId = getStudentId(req, res);
  if (!studentId) return;

  const sessionId = parsePositiveInt(req.params.id);
  const status = req.body?.status as AttendanceStatus;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (!sessionId || !['hadir', 'izin', 'sakit'].includes(status)) {
    res.status(400).json({ error: 'Status absensi harus berupa Hadir, Izin, atau Sakit.' });
    return;
  }

  if ((status === 'izin' || status === 'sakit') && notes.length < 5) {
    res.status(400).json({
      error: 'Pengajuan Izin atau Sakit wajib menyertakan keterangan yang jelas (minimal 5 karakter).',
    });
    return;
  }

  const session = db
    .prepare('SELECT id, status FROM attendance_sessions WHERE id = ?')
    .get(sessionId) as { id: number; status: 'open' | 'closed' } | undefined;

  if (!session) {
    res.status(404).json({ error: 'Sesi absensi tidak ditemukan.' });
    return;
  }

  if (session.status !== 'open') {
    res.status(400).json({
      error: 'Sesi absensi sudah ditutup oleh dosen. Pengisian mandiri tidak lagi tersedia.',
    });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM attendance_records WHERE session_id = ? AND student_id = ?')
    .get(sessionId, studentId);

  if (existing) {
    res.status(409).json({
      error: 'Anda sudah mengirimkan absensi pada sesi perkuliahan ini. Data tidak dapat dikirim ulang atau diubah.',
    });
    return;
  }

  const verificationStatus: VerificationStatus = status === 'hadir' ? 'approved' : 'pending';
  const now = new Date().toISOString();

  try {
    db.prepare(
      'INSERT INTO attendance_records (session_id, student_id, status, notes, verification_status, submitted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(sessionId, studentId, status, notes, verificationStatus, now, now);

    res.status(201).json({
      ok: true,
      message:
        status === 'hadir'
          ? 'Kehadiran Anda berhasil dicatat.'
          : 'Pengajuan izin/sakit berhasil dikirim dan menunggu verifikasi dosen.',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Absensi ganda dicegah. Data Anda sudah tercatat pada sesi ini.' });
      return;
    }
    res.status(500).json({ error: 'Gagal menyimpan absensi.' });
  }
});

app.get('/api/student/attendance/history', requireStudent, (req: AuthenticatedRequest, res) => {
  const studentId = getStudentId(req, res);
  if (!studentId) return;

  const courseId = parsePositiveInt(req.query.courseId);
  let sql = `
    SELECT
      ar.id, ar.session_id AS sessionId, s.course_id AS courseId,
      c.code AS courseCode, c.name AS courseName, s.meeting_number AS meetingNumber,
      s.session_date AS sessionDate, s.topic, s.status AS sessionStatus,
      ar.student_id AS studentId, st.nim AS studentNim, st.name AS studentName,
      ar.status, ar.notes, ar.verification_status AS verificationStatus,
      ar.submitted_at AS submittedAt
    FROM attendance_records ar
    JOIN attendance_sessions s ON s.id = ar.session_id
    JOIN courses c ON c.id = s.course_id
    JOIN students st ON st.id = ar.student_id
    WHERE ar.student_id = ?
  `;
  const params: Array<number> = [studentId];
  if (courseId) {
    sql += ' AND s.course_id = ?';
    params.push(courseId);
  }
  sql += ' ORDER BY s.session_date DESC, s.id DESC';

  const history = db.prepare(sql).all(...params) as unknown as AttendanceHistoryRow[];
  res.json({ history });
});

app.get('/api/student/attendance/recap', requireStudent, (req: AuthenticatedRequest, res) => {
  const studentId = getStudentId(req, res);
  if (!studentId) return;

  const stored = getAttendanceFormulaConfig();
  const izinWeight = parseWeight(req.query.izinWeight, stored.izinWeight);
  const sakitWeight = parseWeight(req.query.sakitWeight, stored.sakitWeight);

  const recap = buildRecapRows({
    studentId,
    izinWeight,
    sakitWeight,
  });

  res.json({ recap, formula: { izinWeight, sakitWeight } });
});

// ============================================================================
// SERVER STARTUP (Vite dev middleware or static dist)
// ============================================================================

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIHADIR server berjalan pada http://0.0.0.0:${PORT}`);
  });
}

startServer();
