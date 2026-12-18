import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AttendanceFormulaConfig, AuthUser, UserRole } from '../types.ts';
import { hashPassword } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sihadir.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

const OFFICIAL_DATA_VERSION = 'mpi3a_sem3_2026_v2';

interface LecturerCourseSeed {
  username: string;
  email: string;
  nidn: string;
  lecturerName: string;
  courseCode: string;
  courseName: string;
  day: string;
  start: string;
  end: string;
  room: string;
}

const LECTURER_COURSE_SEEDS: LecturerCourseSeed[] = [
  {
    username: 'mukhlisoh',
    email: 'mukhlisoh@mpi3a.sihadir.id',
    nidn: '2001030101',
    lecturerName: 'Dra. Hj. Mukhlisoh, M.M.Pd',
    courseCode: 'MPI301',
    courseName: 'Manajemen Peserta Didik',
    day: 'Senin',
    start: '09:10',
    end: '10:50',
    room: 'G 103',
  },
  {
    username: 'wahyono',
    email: 'wahyono@mpi3a.sihadir.id',
    nidn: '2001030102',
    lecturerName: 'Wahyono, M.Pd.I',
    courseCode: 'MPI302',
    courseName: 'Public Relation Management',
    day: 'Senin',
    start: '10:50',
    end: '12:30',
    room: 'G 102',
  },
  {
    username: 'aguslani',
    email: 'aguslani@mpi3a.sihadir.id',
    nidn: '2001030103',
    lecturerName: 'Dr. H. Aguslani, M.Ag',
    courseCode: 'MPI303',
    courseName: 'Kapita Selekta Manajemen Pendidikan Islam',
    day: 'Senin',
    start: '13:00',
    end: '15:30',
    room: 'G 104',
  },
  {
    username: 'farihin',
    email: 'farihin@mpi3a.sihadir.id',
    nidn: '2001030201',
    lecturerName: 'Prof. Dr. H. Farihin, M.Pd',
    courseCode: 'MPI304',
    courseName: 'Perbandingan Pendidikan',
    day: 'Selasa',
    start: '07:30',
    end: '09:10',
    room: 'G 102',
  },
  {
    username: 'kukuh',
    email: 'kukuh@mpi3a.sihadir.id',
    nidn: '2001030202',
    lecturerName: 'Kukuh Rokhman Hidayat, M.Pd.',
    courseCode: 'MPI305',
    courseName: 'Aplikasi Komputer Manajemen',
    day: 'Selasa',
    start: '10:50',
    end: '12:30',
    room: 'N 302',
  },
  {
    username: 'ahmad.amin',
    email: 'ahmad.amin@mpi3a.sihadir.id',
    nidn: '2001030203',
    lecturerName: 'Ahmad Amin Mubarok, M.Pd.I',
    courseCode: 'MPI306',
    courseName: 'Cirebon Studies',
    day: 'Selasa',
    start: '13:00',
    end: '14:40',
    room: 'G 104',
  },
  {
    username: 'nida',
    email: 'nida@mpi3a.sihadir.id',
    nidn: '2001030204',
    lecturerName: 'Dr. Nida Nurjunaedah, M.A',
    courseCode: 'MPI307',
    courseName: 'Psikologi Manajemen',
    day: 'Selasa',
    start: '14:40',
    end: '16:20',
    room: 'G 103',
  },
  {
    username: 'muhsin',
    email: 'muhsin@mpi3a.sihadir.id',
    nidn: '2001030301',
    lecturerName: 'Dr. Muhsin Riadi, M.A',
    courseCode: 'MPI308',
    courseName: 'Praktik Ibadah 1',
    day: 'Rabu',
    start: '10:50',
    end: '12:30',
    room: "Ma'had Jadid",
  },
  {
    username: 'ida.nurqosim',
    email: 'ida.nurqosim@mpi3a.sihadir.id',
    nidn: '2001030302',
    lecturerName: 'Dra. Hj. Ida Nurqosim, M.Pd',
    courseCode: 'MPI309',
    courseName: 'Manajemen SDM dalam Organisasi Pendidikan',
    day: 'Rabu',
    start: '13:00',
    end: '14:40',
    room: 'N 201',
  },
  {
    username: 'nursalim',
    email: 'nursalim@mpi3a.sihadir.id',
    nidn: '2001030401',
    lecturerName: 'Nursalim, M.Pd.I',
    courseCode: 'MPI310',
    courseName: 'Tafsir Ayat 2 Manajemen',
    day: 'Kamis',
    start: '07:30',
    end: '09:10',
    room: 'N 303',
  },
  {
    username: 'saifuddin',
    email: 'saifuddin@mpi3a.sihadir.id',
    nidn: '2001030402',
    lecturerName: 'Dr. H. Saifuddin, M.Ag',
    courseCode: 'MPI311',
    courseName: 'Kepemimpinan Dalam Pendidikan',
    day: 'Kamis',
    start: '10:50',
    end: '12:30',
    room: 'G 102',
  },
];

const STUDENT_SEEDS: Array<{ nim: string; name: string }> = [
  { nim: '2530109002', name: 'Aulia Aqilatunnida' },
  { nim: '2530109003', name: 'Fitra Nurida' },
  { nim: '2530109004', name: 'Anisa Nurhadmiyah' },
  { nim: '2530109005', name: 'Sri Sulastri' },
  { nim: '2530109007', name: 'Siti Nurfaizah' },
  { nim: '2530109008', name: 'Acep Hilman' },
  { nim: '2530109009', name: 'Afifah' },
  { nim: '2530109010', name: 'Alvita Yulistin' },
  { nim: '2530109011', name: 'Dwi Vebrianti' },
  { nim: '2530109012', name: 'Nur Putri Yeni' },
  { nim: '2530109013', name: 'Awwalludin Annafi' },
  { nim: '2530109014', name: 'Mukamad Apid' },
  { nim: '2530109015', name: 'Rifqotul Vida' },
  { nim: '2530109016', name: 'Septi Anggraeni' },
  { nim: '2530109017', name: 'Seli Ramdani' },
  { nim: '2530109018', name: 'Sauqi Lutfi Mustofa' },
  { nim: '2530109019', name: 'Eidelweis Habiba' },
  { nim: '2530109020', name: 'Ade Sari Rahmayanti' },
];

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'dosen', 'mahasiswa')),
      full_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      nim TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT 'MPI 3-A',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lecturers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      nidn TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      lecturer_id INTEGER REFERENCES lecturers(id) ON DELETE SET NULL,
      day_of_week TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      opened_by_lecturer_id INTEGER NOT NULL REFERENCES lecturers(id),
      meeting_number INTEGER NOT NULL,
      session_date TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('open', 'closed')) DEFAULT 'open',
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('hadir', 'izin', 'sakit', 'alpa')),
      notes TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL CHECK(verification_status IN ('pending', 'approved', 'rejected')) DEFAULT 'approved',
      verified_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      submitted_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(session_id, student_id)
    );
  `);

  syncOfficialMpi3AData();
}

function syncOfficialMpi3AData(): void {
  const currentVersion = getConfigValue('data_version');
  if (currentVersion === OFFICIAL_DATA_VERSION) {
    return;
  }

  // Migrasi aman dari v1 ke v2: hapus 2 mahasiswa yang sudah keluar tanpa mereset sesi/absensi lain
  if (currentVersion === 'mpi3a_sem3_2026_v1') {
    const withdrawnNims = ['2530109001', '2530109006'];
    db.exec('BEGIN');
    try {
      const findStudent = db.prepare('SELECT id, user_id FROM students WHERE nim = ?');
      const deleteStudent = db.prepare('DELETE FROM students WHERE id = ?');
      const deleteUser = db.prepare('DELETE FROM users WHERE id = ?');
      for (const nim of withdrawnNims) {
        const st = findStudent.get(nim) as { id: number; user_id: number | null } | undefined;
        if (st) {
          deleteStudent.run(st.id);
          if (st.user_id) {
            deleteUser.run(st.user_id);
          }
        }
        const orphanUser = db
          .prepare("SELECT id FROM users WHERE username = ? AND role = 'mahasiswa'")
          .get(nim) as { id: number } | undefined;
        if (orphanUser) {
          deleteUser.run(orphanUser.id);
        }
      }
      db.prepare(
        'INSERT INTO system_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      ).run('data_version', OFFICIAL_DATA_VERSION);
      db.exec('COMMIT');
      return;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Pertahankan hash kata sandi admin apabila aktivasi awal sudah pernah dilakukan
  const existingAdmin = db
    .prepare("SELECT password_hash FROM users WHERE username = 'admin'")
    .get() as { password_hash: string } | undefined;

  const inheritedPasswordHash =
    existingAdmin && existingAdmin.password_hash !== 'UNCLAIMED'
      ? existingAdmin.password_hash
      : 'UNCLAIMED';

  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.exec(`
      DELETE FROM attendance_records;
      DELETE FROM attendance_sessions;
      DELETE FROM courses;
      DELETE FROM lecturers;
      DELETE FROM students;
      DELETE FROM users;
    `);

    const upsertConfig = db.prepare(
      'INSERT INTO system_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    upsertConfig.run(
      'bootstrap_claimed',
      inheritedPasswordHash !== 'UNCLAIMED' ? '1' : '0'
    );
    if (!getConfigValue('izin_weight')) {
      upsertConfig.run('izin_weight', '0.5');
    }
    if (!getConfigValue('sakit_weight')) {
      upsertConfig.run('sakit_weight', '1');
    }

    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, full_name, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);

    const insertLecturer = db.prepare(`
      INSERT INTO lecturers (user_id, nidn, name, is_demo, created_at)
      VALUES (?, ?, ?, 0, ?)
    `);

    const insertCourse = db.prepare(`
      INSERT INTO courses (code, name, lecturer_id, day_of_week, start_time, end_time, room, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertStudent = db.prepare(`
      INSERT INTO students (user_id, nim, name, class_name, is_demo, created_at)
      VALUES (?, ?, ?, 'MPI 3-A', 0, ?)
    `);

    // 1. Akun Admin (Sekretaris Kelas MPI 3-A)
    insertUser.run(
      'admin',
      'admin@mpi3a.sihadir.id',
      inheritedPasswordHash,
      'admin',
      'Sekretaris Kelas MPI 3-A (Admin)',
      now
    );

    // 2. 11 Dosen Pengampu & 11 Mata Kuliah Jadwal Resmi Semester 3 (2026)
    for (const item of LECTURER_COURSE_SEEDS) {
      const uRes = insertUser.run(
        item.username,
        item.email,
        inheritedPasswordHash,
        'dosen',
        item.lecturerName,
        now
      );
      const uId = Number(uRes.lastInsertRowid);
      const lRes = insertLecturer.run(uId, item.nidn, item.lecturerName, now);
      const lId = Number(lRes.lastInsertRowid);
      insertCourse.run(
        item.courseCode,
        item.courseName,
        lId,
        item.day,
        item.start,
        item.end,
        item.room,
        now
      );
    }

    // 3. Mahasiswa Aktif Resmi Kelas MPI 3-A (18 mahasiswa)
    for (const st of STUDENT_SEEDS) {
      const uRes = insertUser.run(
        st.nim,
        `${st.nim}@mpi3a.sihadir.id`,
        inheritedPasswordHash,
        'mahasiswa',
        st.name,
        now
      );
      const uId = Number(uRes.lastInsertRowid);
      insertStudent.run(uId, st.nim, st.name, now);
    }

    upsertConfig.run('data_version', OFFICIAL_DATA_VERSION);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getConfigValue(key: string): string | null {
  const row = db.prepare('SELECT value FROM system_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setConfigValue(key: string, value: string): void {
  db.prepare(
    'INSERT INTO system_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function isBootstrapped(): boolean {
  return getConfigValue('bootstrap_claimed') === '1';
}

export function claimBootstrapPassword(password: string): boolean {
  if (isBootstrapped()) {
    return false;
  }
  const users = db.prepare('SELECT id FROM users').all() as Array<{ id: number }>;
  const updateStmt = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');

  db.exec('BEGIN');
  try {
    for (const user of users) {
      updateStmt.run(hashPassword(password), user.id);
    }
    setConfigValue('bootstrap_claimed', '1');
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getAttendanceFormulaConfig(): AttendanceFormulaConfig {
  const izinRaw = Number(getConfigValue('izin_weight') ?? '0.5');
  const sakitRaw = Number(getConfigValue('sakit_weight') ?? '1');
  const validWeight = (val: number, fallback: number) =>
    val === 0 || val === 0.5 || val === 1 ? val : fallback;
  return {
    izinWeight: validWeight(izinRaw, 0.5),
    sakitWeight: validWeight(sakitRaw, 1),
  };
}

export function resolveAuthUserById(userId: number): AuthUser | null {
  const row = db
    .prepare(
      `
      SELECT
        u.id, u.username, u.email, u.role, u.full_name, u.is_active,
        l.id AS lecturer_id, l.nidn AS lecturer_nidn,
        s.id AS student_id, s.nim AS student_nim
      FROM users u
      LEFT JOIN lecturers l ON l.user_id = u.id
      LEFT JOIN students s ON s.user_id = u.id
      WHERE u.id = ?
      `
    )
    .get(userId) as
    | {
        id: number;
        username: string;
        email: string;
        role: UserRole;
        full_name: string;
        is_active: number;
        lecturer_id: number | null;
        lecturer_nidn: string | null;
        student_id: number | null;
        student_nim: string | null;
      }
    | undefined;

  if (!row || row.is_active !== 1) {
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role,
    fullName: row.full_name,
    lecturerId: row.lecturer_id ?? null,
    lecturerNidn: row.lecturer_nidn ?? null,
    studentId: row.student_id ?? null,
    studentNim: row.student_nim ?? null,
  };
}
