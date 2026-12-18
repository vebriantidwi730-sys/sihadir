import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  KeyRound,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatTanggalIndo } from '../lib/api';
import type {
  AttendanceFormulaConfig,
  AttendanceHistoryRow,
  AttendanceRecapRow,
  AttendanceSessionRecord,
  CourseRecord,
  LecturerRecord,
  StudentRecord,
  UserAccountRecord,
  UserRole,
} from '../types';
import { HistoryTableSection, RecapSection } from './RecapAndHistoryShared';
import { Modal, roleLabel, useToast } from './UiPrimitives';

interface AdminDashboardData {
  counts: {
    studentCount: number;
    lecturerCount: number;
    courseCount: number;
    totalSessions: number;
    openSessionCount: number;
  };
  openSessions: AttendanceSessionRecord[];
  schedules: CourseRecord[];
  attendanceSummary: {
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
  };
}

export function AdminWorkspace({
  activeTab,
  onNavigate,
}: {
  activeTab: string;
  onNavigate: (tab: string) => void;
}) {
  const { notifySuccess, notifyError } = useToast();

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [lecturers, setLecturers] = useState<LecturerRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [users, setUsers] = useState<UserAccountRecord[]>([]);
  const [history, setHistory] = useState<AttendanceHistoryRow[]>([]);
  const [recap, setRecap] = useState<AttendanceRecapRow[]>([]);
  const [formula, setFormula] = useState<AttendanceFormulaConfig>({
    izinWeight: 0.5,
    sakitWeight: 1,
  });
  const [loading, setLoading] = useState(true);

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, studRes, lectRes, courseRes, userRes, formulaRes] = await Promise.all([
        apiRequest<AdminDashboardData>('/api/admin/dashboard'),
        apiRequest<{ students: StudentRecord[] }>('/api/admin/students'),
        apiRequest<{ lecturers: LecturerRecord[] }>('/api/admin/lecturers'),
        apiRequest<{ courses: CourseRecord[] }>('/api/admin/courses'),
        apiRequest<{ users: UserAccountRecord[] }>('/api/admin/users'),
        apiRequest<AttendanceFormulaConfig>('/api/config/attendance-formula'),
      ]);
      setDashboard(dashRes);
      setStudents(studRes.students);
      setLecturers(lectRes.lecturers);
      setCourses(courseRes.courses);
      setUsers(userRes.users);
      setFormula(formulaRes);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  }, [notifyError]);

  const loadHistoryAndRecap = useCallback(
    async (activeFormula: AttendanceFormulaConfig) => {
      try {
        const [histRes, recapRes] = await Promise.all([
          apiRequest<{ history: AttendanceHistoryRow[] }>('/api/admin/attendance/history'),
          apiRequest<{ recap: AttendanceRecapRow[] }>(
            `/api/admin/attendance/recap?izinWeight=${activeFormula.izinWeight}&sakitWeight=${activeFormula.sakitWeight}`
          ),
        ]);
        setHistory(histRes.history);
        setRecap(recapRes.recap);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Gagal memuat riwayat atau rekap.');
      }
    },
    [notifyError]
  );

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    if (activeTab === 'history' || activeTab === 'recap') {
      void loadHistoryAndRecap(formula);
    }
  }, [activeTab, formula, loadHistoryAndRecap]);

  // Student CRUD state
  const [studentSearch, setStudentSearch] = useState('');
  const [studentModal, setStudentModal] = useState<{
    open: boolean;
    editing: StudentRecord | null;
  }>({ open: false, editing: null });
  const [studentForm, setStudentForm] = useState({
    nim: '',
    name: '',
    createAccount: true,
    username: '',
    email: '',
    password: '',
  });

  // Lecturer CRUD state
  const [lecturerModal, setLecturerModal] = useState<{
    open: boolean;
    editing: LecturerRecord | null;
  }>({ open: false, editing: null });
  const [lecturerForm, setLecturerForm] = useState({
    nidn: '',
    name: '',
    createAccount: true,
    username: '',
    email: '',
    password: '',
  });

  // Course CRUD state
  const [courseModal, setCourseModal] = useState<{
    open: boolean;
    editing: CourseRecord | null;
  }>({ open: false, editing: null });
  const [courseForm, setCourseForm] = useState({
    code: '',
    name: '',
    lecturerId: '',
    dayOfWeek: 'Senin',
    startTime: '08:00',
    endTime: '09:40',
    room: 'Ruang R.201',
  });

  // User CRUD state
  const [userModal, setUserModal] = useState<{
    open: boolean;
    editing: UserAccountRecord | null;
  }>({ open: false, editing: null });
  const [userForm, setUserForm] = useState({
    username: '',
    email: '',
    fullName: '',
    role: 'mahasiswa' as UserRole,
    password: '',
    isActive: true,
    linkStudentId: '',
    linkLecturerId: '',
  });

  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean;
    label: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [quickAccountModal, setQuickAccountModal] = useState<{
    open: boolean;
    targetType: 'dosen' | 'mahasiswa';
    entityId: number;
    entityName: string;
  } | null>(null);
  const [quickAccountForm, setQuickAccountForm] = useState({
    username: '',
    email: '',
    password: '',
  });

  const [bulkPasswordOpen, setBulkPasswordOpen] = useState(false);
  const [bulkPasswordForm, setBulkPasswordForm] = useState({
    role: 'dosen' as UserRole,
    password: '',
    confirmPassword: '',
  });
  const [savingBulkPassword, setSavingBulkPassword] = useState(false);

  const openQuickAccount = (
    targetType: 'dosen' | 'mahasiswa',
    entityId: number,
    entityName: string,
    suggestedCode: string
  ) => {
    const cleanSlug = suggestedCode.toLowerCase().replace(/[^a-z0-9]/g, '');
    const defaultUsername = targetType === 'dosen' ? `dosen.${cleanSlug.slice(-4)}` : `mhs.${cleanSlug.slice(-4)}`;
    setQuickAccountForm({
      username: defaultUsername,
      email: `${defaultUsername}@mpi3a.sihadir.demo`,
      password: '',
    });
    setQuickAccountModal({ open: true, targetType, entityId, entityName });
  };

  const saveQuickAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAccountModal) return;
    try {
      const endpoint =
        quickAccountModal.targetType === 'dosen'
          ? `/api/admin/lecturers/${quickAccountModal.entityId}/account`
          : `/api/admin/students/${quickAccountModal.entityId}/account`;
      await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(quickAccountForm),
      });
      notifySuccess(`Akun akses untuk ${quickAccountModal.entityName} berhasil dibuat.`);
      setQuickAccountModal(null);
      await loadCoreData();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal membuat akun akses.');
    }
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.nim.toLowerCase().includes(q) ||
        (s.username && s.username.toLowerCase().includes(q))
    );
  }, [students, studentSearch]);

  const openAddStudent = () => {
    setStudentForm({
      nim: '',
      name: '',
      createAccount: true,
      username: '',
      email: '',
      password: '',
    });
    setStudentModal({ open: true, editing: null });
  };

  const openEditStudent = (st: StudentRecord) => {
    setStudentForm({
      nim: st.nim,
      name: st.name,
      createAccount: false,
      username: st.username ?? '',
      email: st.email ?? '',
      password: '',
    });
    setStudentModal({ open: true, editing: st });
  };

  const saveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (studentModal.editing) {
        await apiRequest(`/api/admin/students/${studentModal.editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nim: studentForm.nim, name: studentForm.name }),
        });
        notifySuccess('Data mahasiswa berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/students', {
          method: 'POST',
          body: JSON.stringify(studentForm),
        });
        notifySuccess('Mahasiswa baru berhasil ditambahkan ke kelas MPI 3-A.');
      }
      setStudentModal({ open: false, editing: null });
      await loadCoreData();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal menyimpan data mahasiswa.');
    }
  };

  const deleteStudent = (st: StudentRecord) => {
    setConfirmDelete({
      open: true,
      label: `data mahasiswa "${st.name}" (${st.nim})`,
      onConfirm: async () => {
        try {
          await apiRequest(`/api/admin/students/${st.id}`, { method: 'DELETE' });
          notifySuccess(`Data ${st.name} berhasil dihapus.`);
          await loadCoreData();
        } catch (err) {
          notifyError(err instanceof Error ? err.message : 'Gagal menghapus mahasiswa.');
        }
      },
    });
  };

  const openAddLecturer = () => {
    setLecturerForm({
      nidn: '',
      name: '',
      createAccount: true,
      username: '',
      email: '',
      password: '',
    });
    setLecturerModal({ open: true, editing: null });
  };

  const openEditLecturer = (l: LecturerRecord) => {
    setLecturerForm({
      nidn: l.nidn,
      name: l.name,
      createAccount: false,
      username: l.username ?? '',
      email: l.email ?? '',
      password: '',
    });
    setLecturerModal({ open: true, editing: l });
  };

  const saveLecturer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (lecturerModal.editing) {
        await apiRequest(`/api/admin/lecturers/${lecturerModal.editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nidn: lecturerForm.nidn, name: lecturerForm.name }),
        });
        notifySuccess('Data dosen berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/lecturers', {
          method: 'POST',
          body: JSON.stringify(lecturerForm),
        });
        notifySuccess('Data dosen baru berhasil ditambahkan.');
      }
      setLecturerModal({ open: false, editing: null });
      await loadCoreData();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal menyimpan data dosen.');
    }
  };

  const deleteLecturer = (l: LecturerRecord) => {
    setConfirmDelete({
      open: true,
      label: `data dosen "${l.name}" (${l.nidn})`,
      onConfirm: async () => {
        try {
          await apiRequest(`/api/admin/lecturers/${l.id}`, { method: 'DELETE' });
          notifySuccess(`Data ${l.name} berhasil dihapus.`);
          await loadCoreData();
        } catch (err) {
          notifyError(err instanceof Error ? err.message : 'Gagal menghapus dosen.');
        }
      },
    });
  };

  const openAddCourse = () => {
    setCourseForm({
      code: '',
      name: '',
      lecturerId: lecturers[0] ? String(lecturers[0].id) : '',
      dayOfWeek: 'Senin',
      startTime: '08:00',
      endTime: '09:40',
      room: 'Ruang R.201',
    });
    setCourseModal({ open: true, editing: null });
  };

  const openEditCourse = (c: CourseRecord) => {
    setCourseForm({
      code: c.code,
      name: c.name,
      lecturerId: c.lecturerId ? String(c.lecturerId) : '',
      dayOfWeek: c.dayOfWeek,
      startTime: c.startTime,
      endTime: c.endTime,
      room: c.room,
    });
    setCourseModal({ open: true, editing: c });
  };

  const saveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...courseForm,
        lecturerId: courseForm.lecturerId ? Number(courseForm.lecturerId) : null,
      };
      if (courseModal.editing) {
        await apiRequest(`/api/admin/courses/${courseModal.editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notifySuccess('Mata kuliah dan jadwal berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/courses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notifySuccess('Mata kuliah baru berhasil ditambahkan.');
      }
      setCourseModal({ open: false, editing: null });
      await loadCoreData();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal menyimpan mata kuliah.');
    }
  };

  const deleteCourse = (c: CourseRecord) => {
    setConfirmDelete({
      open: true,
      label: `mata kuliah "${c.name}" (${c.code})`,
      onConfirm: async () => {
        try {
          await apiRequest(`/api/admin/courses/${c.id}`, { method: 'DELETE' });
          notifySuccess(`Mata kuliah ${c.name} berhasil dihapus.`);
          await loadCoreData();
        } catch (err) {
          notifyError(err instanceof Error ? err.message : 'Gagal menghapus mata kuliah.');
        }
      },
    });
  };

  const openAddUser = () => {
    setUserForm({
      username: '',
      email: '',
      fullName: '',
      role: 'mahasiswa',
      password: '',
      isActive: true,
      linkStudentId: '',
      linkLecturerId: '',
    });
    setUserModal({ open: true, editing: null });
  };

  const openEditUser = (u: UserAccountRecord) => {
    setUserForm({
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      password: '',
      isActive: u.isActive,
      linkStudentId: u.linkedStudentId ? String(u.linkedStudentId) : '',
      linkLecturerId: u.linkedLecturerId ? String(u.linkedLecturerId) : '',
    });
    setUserModal({ open: true, editing: u });
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (userModal.editing) {
        await apiRequest(`/api/admin/users/${userModal.editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: userForm.fullName,
            email: userForm.email,
            role: userForm.role,
            isActive: userForm.isActive,
            newPassword: userForm.password,
          }),
        });
        notifySuccess('Akun pengguna berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userForm.username,
            email: userForm.email,
            fullName: userForm.fullName,
            role: userForm.role,
            password: userForm.password,
            linkStudentId: userForm.linkStudentId ? Number(userForm.linkStudentId) : null,
            linkLecturerId: userForm.linkLecturerId ? Number(userForm.linkLecturerId) : null,
          }),
        });
        notifySuccess('Akun pengguna baru berhasil dibuat.');
      }
      setUserModal({ open: false, editing: null });
      await loadCoreData();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal menyimpan akun pengguna.');
    }
  };

  const deleteUser = (u: UserAccountRecord) => {
    setConfirmDelete({
      open: true,
      label: `akun pengguna "${u.username}"`,
      onConfirm: async () => {
        try {
          await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE' });
          notifySuccess(`Akun ${u.username} berhasil dihapus.`);
          await loadCoreData();
        } catch (err) {
          notifyError(err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.');
        }
      },
    });
  };

  const saveBulkPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkPasswordForm.password.length < 6) {
      notifyError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (bulkPasswordForm.password !== bulkPasswordForm.confirmPassword) {
      notifyError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setSavingBulkPassword(true);
    try {
      const res = await apiRequest<{ ok: boolean; updatedCount: number }>(
        '/api/admin/users/bulk-password',
        {
          method: 'POST',
          body: JSON.stringify({
            role: bulkPasswordForm.role,
            password: bulkPasswordForm.password,
          }),
        }
      );
      notifySuccess(
        `Kata sandi untuk ${res.updatedCount} akun ${roleLabel(bulkPasswordForm.role)} berhasil diperbarui sekaligus.`
      );
      setBulkPasswordOpen(false);
      setBulkPasswordForm({ role: 'dosen', password: '', confirmPassword: '' });
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi massal.');
    } finally {
      setSavingBulkPassword(false);
    }
  };

  const handleSaveClassFormula = async (nextFormula: AttendanceFormulaConfig) => {
    await apiRequest('/api/admin/config/attendance-formula', {
      method: 'PUT',
      body: JSON.stringify(nextFormula),
    });
    setFormula(nextFormula);
    notifySuccess('Aturan perhitungan persentase kelas MPI 3-A berhasil disimpan.');
  };

  const renderContent = () => {
    if (loading && !dashboard) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat ruang kerja Admin Kelas...
        </div>
      );
    }

    // TAB: DASHBOARD
    if (activeTab === 'dashboard' && dashboard) {
      return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Ringkasan Kelas MPI 3-A</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Kelola mahasiswa, dosen pengampu, jadwal perkuliahan, dan pantau kehadiran kelas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('recap')}
            className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            Lihat Rekapitulasi Kehadiran
          </button>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Jumlah Mahasiswa</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.counts.studentCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Kelas MPI 3-A</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Dosen Pengampu</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.counts.lecturerCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Terdaftar di sistem</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Mata Kuliah</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.counts.courseCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {dashboard.counts.totalSessions} total sesi pertemuan
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Sesi Absensi Aktif</p>
            <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {dashboard.counts.openSessionCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Sedang berlangsung</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sesi Absensi Aktif */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <h3 className="text-base font-semibold text-slate-900">
              Sesi Absensi Sedang Berlangsung
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Pemantauan sesi absensi yang sedang dibuka oleh dosen pengampu.
            </p>
            <div className="mt-4">
              {dashboard.openSessions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Saat ini belum ada sesi absensi yang sedang dibuka oleh dosen.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {dashboard.openSessions.map((ses) => (
                    <div key={ses.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{ses.courseName}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {ses.lecturerName ?? 'Belum ada pengampu'} · Pertemuan ke-
                            {ses.meetingNumber} · {formatTanggalIndo(ses.sessionDate)}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold text-blue-700 tabular-nums">
                          {ses.submittedCount}/{ses.totalStudents} mengisi
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Ringkasan Status Kehadiran */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
            <h3 className="text-base font-semibold text-slate-900">
              Ringkasan Catatan Kehadiran Kelas
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Akumulasi seluruh status kehadiran yang tercatat di kelas MPI 3-A.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-emerald-700">Hadir</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {dashboard.attendanceSummary.hadir}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-amber-700">Izin</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {dashboard.attendanceSummary.izin}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-blue-700">Sakit</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {dashboard.attendanceSummary.sakit}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-rose-700">Alpa</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {dashboard.attendanceSummary.alpa}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Jadwal Perkuliahan MPI 3-A */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Jadwal Perkuliahan Kelas MPI 3-A
              </h3>
              <p className="text-xs text-slate-500">
                Daftar mata kuliah, dosen pengampu, waktu, dan ruang perkuliahan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Kelola Jadwal
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Kode</th>
                  <th className="px-5 py-3">Mata Kuliah</th>
                  <th className="px-5 py-3">Dosen Pengampu</th>
                  <th className="px-5 py-3">Hari &amp; Waktu</th>
                  <th className="px-5 py-3">Ruang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.schedules.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-700">
                      {c.code}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {c.lecturerName || <span className="text-slate-400">Belum ditetapkan</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-700">
                      {c.dayOfWeek} ·{' '}
                      <span className="font-mono tabular-nums">
                        {c.startTime}–{c.endTime}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{c.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // TAB: MANAJEMEN DATA MAHASISWA
  if (activeTab === 'students') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Data Mahasiswa Kelas MPI 3-A</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Terdaftar {students.length} mahasiswa resmi kelas MPI 3-A (Semester 3 · 2026). Admin dapat menambah, mengubah, atau menghapus data.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddStudent}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Mahasiswa
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Cari nama, NIM, atau username mahasiswa..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">NIM</th>
                  <th className="px-4 py-3">Nama Mahasiswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Akun Login</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {st.nim}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{st.name}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {st.className}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {st.username ? (
                        <div>
                          <span className="font-mono font-semibold text-slate-800">
                            {st.username}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className={st.accountActive ? 'text-emerald-700' : 'text-rose-700'}>
                            {st.accountActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openQuickAccount('mahasiswa', st.id, st.name, st.nim)}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <KeyRound className="h-3 w-3" />
                          Buat Akun
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditStudent(st)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteStudent(st)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      Tidak ada mahasiswa yang cocok dengan pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <Modal
          open={studentModal.open}
          title={studentModal.editing ? 'Edit Data Mahasiswa' : 'Tambah Mahasiswa MPI 3-A'}
          onClose={() => setStudentModal({ open: false, editing: null })}
        >
          <form onSubmit={saveStudent} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">NIM</label>
              <input
                type="text"
                required
                value={studentForm.nim}
                onChange={(e) => setStudentForm({ ...studentForm, nim: e.target.value })}
                placeholder="Contoh: 230101019"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Mahasiswa</label>
              <input
                type="text"
                required
                value={studentForm.name}
                onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                placeholder="Nama lengkap mahasiswa"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Kelas</label>
              <input
                type="text"
                disabled
                value="MPI 3-A"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
              />
            </div>

            {!studentModal.editing && (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={studentForm.createAccount}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, createAccount: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Sekaligus buatkan akun login mahasiswa
                </label>

                {studentForm.createAccount && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Username</label>
                      <input
                        type="text"
                        required
                        value={studentForm.username}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, username: e.target.value })
                        }
                        placeholder="mhs19"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Email</label>
                      <input
                        type="email"
                        required
                        value={studentForm.email}
                        onChange={(e) => setStudentForm({ ...studentForm, email: e.target.value })}
                        placeholder="mhs19@mpi3a.sihadir.demo"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Kata Sandi Awal (min. 6 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={studentForm.password}
                        onChange={(e) =>
                          setStudentForm({ ...studentForm, password: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStudentModal({ open: false, editing: null })}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Simpan
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // TAB: MANAJEMEN DATA DOSEN
  if (activeTab === 'lecturers') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Data Dosen Pengampu</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Kelola identitas dosen dan hubungkan setiap dosen dengan mata kuliah pada menu Mata Kuliah &amp; Jadwal.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddLecturer}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Dosen
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">NIDN</th>
                  <th className="px-4 py-3">Nama Dosen</th>
                  <th className="px-4 py-3">Mata Kuliah Diampu</th>
                  <th className="px-4 py-3">Akun Login</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lecturers.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {l.nidn}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{l.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {l.courses.length > 0 ? (
                        l.courses.map((c) => `${c.code} · ${c.name}`).join(', ')
                      ) : (
                        <span className="text-slate-400">Belum ada mata kuliah ditugaskan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.username ? (
                        <div>
                          <p className="font-mono font-semibold text-slate-800">
                            {l.username}{' '}
                            <span className="font-sans font-normal text-slate-400">·</span>{' '}
                            <span
                              className={`font-sans font-medium ${
                                l.accountActive ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {l.accountActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </p>
                          <p className="text-slate-500">{l.email}</p>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openQuickAccount('dosen', l.id, l.name, l.nidn)}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <KeyRound className="h-3 w-3" />
                          Buat Akun Dosen
                        </button>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditLecturer(l)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteLecturer(l)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <Modal
          open={lecturerModal.open}
          title={lecturerModal.editing ? 'Edit Data Dosen' : 'Tambah Dosen Pengampu'}
          onClose={() => setLecturerModal({ open: false, editing: null })}
        >
          <form onSubmit={saveLecturer} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">NIDN</label>
              <input
                type="text"
                required
                value={lecturerForm.nidn}
                onChange={(e) => setLecturerForm({ ...lecturerForm, nidn: e.target.value })}
                placeholder="Contoh: 0425049104"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Nama Dosen</label>
              <input
                type="text"
                required
                value={lecturerForm.name}
                onChange={(e) => setLecturerForm({ ...lecturerForm, name: e.target.value })}
                placeholder="Nama lengkap dan gelar"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>

            {!lecturerModal.editing && (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={lecturerForm.createAccount}
                    onChange={(e) =>
                      setLecturerForm({ ...lecturerForm, createAccount: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Sekaligus buatkan akun login dosen
                </label>

                {lecturerForm.createAccount && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Username</label>
                      <input
                        type="text"
                        required
                        value={lecturerForm.username}
                        onChange={(e) =>
                          setLecturerForm({ ...lecturerForm, username: e.target.value })
                        }
                        placeholder="dosen.d"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Email</label>
                      <input
                        type="email"
                        required
                        value={lecturerForm.email}
                        onChange={(e) =>
                          setLecturerForm({ ...lecturerForm, email: e.target.value })
                        }
                        placeholder="dosen.d@mpi3a.sihadir.demo"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Kata Sandi Awal (min. 6 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={lecturerForm.password}
                        onChange={(e) =>
                          setLecturerForm({ ...lecturerForm, password: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLecturerModal({ open: false, editing: null })}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Simpan
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // TAB: MATA KULIAH & JADWAL
  if (activeTab === 'courses') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Mata Kuliah &amp; Jadwal Perkuliahan MPI 3-A
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Atur mata kuliah, hubungkan dengan dosen pengampu, serta tetapkan hari, waktu, dan ruang.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddCourse}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Mata Kuliah
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Mata Kuliah</th>
                  <th className="px-4 py-3">Dosen Pengampu</th>
                  <th className="px-4 py-3">Hari &amp; Waktu</th>
                  <th className="px-4 py-3">Ruang</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {courses.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {c.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {c.lecturerName ? (
                        <div>
                          <p className="font-medium text-slate-900">{c.lecturerName}</p>
                          <p className="text-slate-500">
                            {c.lecturerUsername ? (
                              <span>
                                Akses: <span className="font-mono font-semibold text-blue-700">{c.lecturerUsername}</span>
                              </span>
                            ) : (
                              <span className="text-amber-700">Dosen belum memiliki akun login</span>
                            )}
                          </p>
                        </div>
                      ) : (
                        <span className="text-rose-600">Belum ada pengampu</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      {c.dayOfWeek} ·{' '}
                      <span className="font-mono tabular-nums">
                        {c.startTime}–{c.endTime}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{c.room}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditCourse(c)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteCourse(c)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <Modal
          open={courseModal.open}
          title={courseModal.editing ? 'Edit Mata Kuliah & Jadwal' : 'Tambah Mata Kuliah & Jadwal'}
          onClose={() => setCourseModal({ open: false, editing: null })}
        >
          <form onSubmit={saveCourse} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Kode MK</label>
                <input
                  type="text"
                  required
                  value={courseForm.code}
                  onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                  placeholder="MPI304"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Nama Mata Kuliah</label>
                <input
                  type="text"
                  required
                  value={courseForm.name}
                  onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
                  placeholder="Contoh: Manajemen Mutu Pendidikan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Dosen Pengampu</label>
              <select
                value={courseForm.lecturerId}
                onChange={(e) => setCourseForm({ ...courseForm, lecturerId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="">-- Belum ditetapkan --</option>
                {lecturers.map((l) => (
                  <option key={l.id} value={String(l.id)}>
                    {l.name} ({l.nidn})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Hari</label>
                <select
                  value={courseForm.dayOfWeek}
                  onChange={(e) => setCourseForm({ ...courseForm, dayOfWeek: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                >
                  {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Waktu Mulai</label>
                <input
                  type="time"
                  required
                  value={courseForm.startTime}
                  onChange={(e) => setCourseForm({ ...courseForm, startTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Waktu Selesai</label>
                <input
                  type="time"
                  required
                  value={courseForm.endTime}
                  onChange={(e) => setCourseForm({ ...courseForm, endTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Ruang Perkuliahan</label>
              <input
                type="text"
                required
                value={courseForm.room}
                onChange={(e) => setCourseForm({ ...courseForm, room: e.target.value })}
                placeholder="Ruang Kuliah R.205"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCourseModal({ open: false, editing: null })}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Simpan
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // TAB: RIWAYAT KEHADIRAN
  if (activeTab === 'history') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Riwayat Kehadiran Kelas MPI 3-A</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Seluruh catatan kehadiran mahasiswa dari semua mata kuliah di kelas MPI 3-A.
          </p>
        </div>
        <HistoryTableSection history={history} courses={courses} loading={loading} />
      </div>
    );
  }

  // TAB: REKAPITULASI KEHADIRAN
  if (activeTab === 'recap') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Rekapitulasi Kehadiran Mahasiswa</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Rekapitulasi jumlah hadir, izin, sakit, alpa, dan persentase per mahasiswa dan mata kuliah.
          </p>
        </div>
        <RecapSection
          recap={recap}
          courses={courses}
          formula={formula}
          loading={loading}
          canSaveClassFormula
          onFormulaChange={(next) => setFormula(next)}
          onSaveClassFormula={handleSaveClassFormula}
          exportFilePrefix="rekap_sihadir_mpi3a"
        />
      </div>
    );
  }

  // TAB: MANAJEMEN AKUN & HAK AKSES
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Manajemen Akun &amp; Hak Akses</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Buat akun baru, atur ulang kata sandi, ubah status aktif, atau kelola hak akses peran pengguna.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBulkPasswordForm({ role: 'dosen', password: '', confirmPassword: '' });
              setBulkPasswordOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4" />
            Atur Sandi per Peran
          </button>
          <button
            type="button"
            onClick={openAddUser}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Buat Akun Pengguna
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Peran</th>
                <th className="px-4 py-3">Keterkaitan / MK Diampu</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                    {u.username}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{u.fullName}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-blue-700">
                    {roleLabel(u.role)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {u.role === 'admin' ? (
                      <span>Sekretaris Kelas · Akses Penuh MPI 3-A</span>
                    ) : u.role === 'dosen' ? (
                      u.assignedCourses && u.assignedCourses.length > 0 ? (
                        <span>
                          {u.assignedCourses.map((c) => `${c.code} (${c.name})`).join(', ')}
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum ada MK ditugaskan</span>
                      )
                    ) : u.linkedStudentNim ? (
                      <span className="font-mono tabular-nums">NIM {u.linkedStudentNim}</span>
                    ) : (
                      <span className="text-slate-400">Belum terhubung</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">
                    {u.isActive ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Aktif
                      </span>
                    ) : (
                      <span className="font-medium text-rose-700">Nonaktif</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Edit2 className="h-3 w-3" />
                        Kelola
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteUser(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={userModal.open}
        title={userModal.editing ? `Kelola Akun (${userModal.editing.username})` : 'Buat Akun Pengguna'}
        onClose={() => setUserModal({ open: false, editing: null })}
      >
        <form onSubmit={saveUser} className="space-y-4">
          {!userModal.editing && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Username</label>
              <input
                type="text"
                required
                value={userForm.username}
                onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700">Nama Lengkap</label>
            <input
              type="text"
              required
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Peran Hak Akses</label>
              <select
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="admin">Admin Kelas</option>
                <option value="dosen">Dosen Pengampu</option>
                <option value="mahasiswa">Mahasiswa</option>
              </select>
            </div>
            {userModal.editing && (
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={userForm.isActive}
                    onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  Akun Aktif
                </label>
              </div>
            )}
          </div>

          {!userModal.editing && userForm.role === 'mahasiswa' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Hubungkan ke Data Mahasiswa (opsional)
              </label>
              <select
                value={userForm.linkStudentId}
                onChange={(e) => setUserForm({ ...userForm, linkStudentId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="">-- Tidak dihubungkan --</option>
                {students
                  .filter((s) => !s.userId)
                  .map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.nim} · {s.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {!userModal.editing && userForm.role === 'dosen' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Hubungkan ke Data Dosen (opsional)
              </label>
              <select
                value={userForm.linkLecturerId}
                onChange={(e) => setUserForm({ ...userForm, linkLecturerId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="">-- Tidak dihubungkan --</option>
                {lecturers
                  .filter((l) => !l.userId)
                  .map((l) => (
                    <option key={l.id} value={String(l.id)}>
                      {l.nidn} · {l.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {userModal.editing
                ? 'Kata Sandi Baru (kosongkan jika tidak diubah)'
                : 'Kata Sandi (min. 6 karakter)'}
            </label>
            <input
              type="password"
              required={!userModal.editing}
              minLength={userModal.editing && !userForm.password ? undefined : 6}
              value={userForm.password}
              onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModal({ open: false, editing: null })}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Simpan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
  };

  return (
    <>
      {renderContent()}
      <Modal
        open={Boolean(confirmDelete?.open)}
        title="Konfirmasi Penghapusan"
        onClose={() => setConfirmDelete(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Apakah Anda yakin ingin menghapus {confirmDelete?.label}? Tindakan ini tidak dapat
            dibatalkan.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirmDelete) return;
                const action = confirmDelete.onConfirm;
                setConfirmDelete(null);
                await action();
              }}
              className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Ya, Hapus
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(quickAccountModal?.open)}
        title={
          quickAccountModal
            ? `Buat Akun ${quickAccountModal.targetType === 'dosen' ? 'Dosen' : 'Mahasiswa'} · ${quickAccountModal.entityName}`
            : 'Buat Akun Akses'
        }
        onClose={() => setQuickAccountModal(null)}
      >
        <form onSubmit={saveQuickAccount} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Username Login</label>
            <input
              type="text"
              required
              value={quickAccountForm.username}
              onChange={(e) =>
                setQuickAccountForm({ ...quickAccountForm, username: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={quickAccountForm.email}
              onChange={(e) =>
                setQuickAccountForm({ ...quickAccountForm, email: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Kata Sandi (min. 6 karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={quickAccountForm.password}
              onChange={(e) =>
                setQuickAccountForm({ ...quickAccountForm, password: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickAccountModal(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Buat Akun Akses
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={bulkPasswordOpen}
        title="Atur Kata Sandi Massal per Peran"
        onClose={() => setBulkPasswordOpen(false)}
      >
        <form onSubmit={saveBulkPassword} className="space-y-4">
          <p className="text-xs leading-relaxed text-slate-600">
            Ubah kata sandi seluruh akun pada satu peran sekaligus tanpa perlu mengedit satu per
            satu.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700">Pilih Kelompok Akun</label>
            <select
              value={bulkPasswordForm.role}
              onChange={(e) =>
                setBulkPasswordForm({ ...bulkPasswordForm, role: e.target.value as UserRole })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            >
              <option value="dosen">
                Seluruh Dosen ({users.filter((u) => u.role === 'dosen').length} akun)
              </option>
              <option value="mahasiswa">
                Seluruh Mahasiswa ({users.filter((u) => u.role === 'mahasiswa').length} akun)
              </option>
              <option value="admin">
                Sekretaris Kelas / Admin ({users.filter((u) => u.role === 'admin').length} akun)
              </option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Kata Sandi Baru (min. 6 karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              maxLength={72}
              value={bulkPasswordForm.password}
              onChange={(e) =>
                setBulkPasswordForm({ ...bulkPasswordForm, password: e.target.value })
              }
              placeholder="Contoh: dosenmpi3a"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              type="password"
              required
              minLength={6}
              maxLength={72}
              value={bulkPasswordForm.confirmPassword}
              onChange={(e) =>
                setBulkPasswordForm({ ...bulkPasswordForm, confirmPassword: e.target.value })
              }
              placeholder="Ulangi kata sandi baru"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBulkPasswordOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingBulkPassword}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {savingBulkPassword ? 'Menyimpan...' : 'Terapkan ke Semua Akun Peran Ini'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
