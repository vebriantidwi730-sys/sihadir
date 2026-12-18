import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Edit2,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest, formatTanggalIndo } from '../lib/api';
import type {
  AttendanceFormulaConfig,
  AttendanceHistoryRow,
  AttendanceRecapRow,
  AttendanceSessionRecord,
  AttendanceStatus,
  CourseRecord,
  SessionRosterRow,
  VerificationStatus,
} from '../types';
import { HistoryTableSection, RecapSection } from './RecapAndHistoryShared';
import { AttendanceStatusLabel, Modal, VerificationLabel, useToast } from './UiPrimitives';

interface DosenDashboardData {
  courses: CourseRecord[];
  openSessions: AttendanceSessionRecord[];
  attendanceSummary: {
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
    pending: number;
  };
}

export function DosenWorkspace({
  activeTab,
  onNavigate,
}: {
  activeTab: string;
  onNavigate: (tab: string) => void;
}) {
  const { notifySuccess, notifyError } = useToast();

  const [dashboard, setDashboard] = useState<DosenDashboardData | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [sessions, setSessions] = useState<AttendanceSessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [roster, setRoster] = useState<SessionRosterRow[]>([]);
  const [selectedSessionMeta, setSelectedSessionMeta] = useState<AttendanceSessionRecord | null>(
    null
  );
  const [rosterFilter, setRosterFilter] = useState<'all' | 'missing' | 'pending'>('all');

  const [history, setHistory] = useState<AttendanceHistoryRow[]>([]);
  const [recap, setRecap] = useState<AttendanceRecapRow[]>([]);
  const [formula, setFormula] = useState<AttendanceFormulaConfig>({
    izinWeight: 0.5,
    sakitWeight: 1,
  });
  const [loading, setLoading] = useState(true);

  // Modals
  const [openModal, setOpenModal] = useState(false);
  const [openForm, setOpenForm] = useState({
    courseId: '',
    meetingNumber: '1',
    sessionDate: new Date().toISOString().slice(0, 10),
    topic: '',
  });

  const [closeModal, setCloseModal] = useState(false);
  const [markAbsentForMissing, setMarkAbsentForMissing] = useState(true);

  const [editRowModal, setEditRowModal] = useState<{
    open: boolean;
    row: SessionRosterRow | null;
  }>({ open: false, row: null });
  const [editRowForm, setEditRowForm] = useState<{
    status: AttendanceStatus;
    notes: string;
    verificationStatus: VerificationStatus;
  }>({
    status: 'hadir',
    notes: '',
    verificationStatus: 'approved',
  });

  const loadCore = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, courseRes, sessRes, formulaRes] = await Promise.all([
        apiRequest<DosenDashboardData>('/api/dosen/dashboard'),
        apiRequest<{ courses: CourseRecord[] }>('/api/dosen/courses'),
        apiRequest<{ sessions: AttendanceSessionRecord[] }>('/api/dosen/sessions'),
        apiRequest<AttendanceFormulaConfig>('/api/config/attendance-formula'),
      ]);
      setDashboard(dashRes);
      setCourses(courseRes.courses);
      setSessions(sessRes.sessions);
      setFormula(formulaRes);

      if (sessRes.sessions.length > 0) {
        setSelectedSessionId((prev) => {
          if (prev && sessRes.sessions.some((s) => s.id === prev)) return prev;
          return sessRes.sessions[0].id;
        });
      } else {
        setSelectedSessionId(null);
      }
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memuat data dosen.');
    } finally {
      setLoading(false);
    }
  }, [notifyError]);

  const loadRoster = useCallback(
    async (sessionId: number) => {
      try {
        const res = await apiRequest<{
          session: AttendanceSessionRecord;
          roster: SessionRosterRow[];
        }>(`/api/dosen/sessions/${sessionId}/roster`);
        setSelectedSessionMeta(res.session);
        setRoster(res.roster);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Gagal memuat daftar mahasiswa sesi.');
      }
    },
    [notifyError]
  );

  const loadHistoryAndRecap = useCallback(
    async (activeFormula: AttendanceFormulaConfig) => {
      try {
        const [histRes, recapRes] = await Promise.all([
          apiRequest<{ history: AttendanceHistoryRow[] }>('/api/dosen/attendance/history'),
          apiRequest<{ recap: AttendanceRecapRow[] }>(
            `/api/dosen/attendance/recap?izinWeight=${activeFormula.izinWeight}&sakitWeight=${activeFormula.sakitWeight}`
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
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (selectedSessionId && activeTab === 'sessions') {
      void loadRoster(selectedSessionId);
    }
  }, [selectedSessionId, activeTab, loadRoster]);

  useEffect(() => {
    if (activeTab === 'history' || activeTab === 'recap') {
      void loadHistoryAndRecap(formula);
    }
  }, [activeTab, formula, loadHistoryAndRecap]);

  const handleOpenSessionModal = () => {
    const firstAvailable = courses.find((c) => !c.openSessionId) ?? courses[0];
    const nextMeeting = firstAvailable ? firstAvailable.sessionCount + 1 : 1;
    setOpenForm({
      courseId: firstAvailable ? String(firstAvailable.id) : '',
      meetingNumber: String(nextMeeting),
      sessionDate: new Date().toISOString().slice(0, 10),
      topic: '',
    });
    setOpenModal(true);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ id: number }>('/api/dosen/sessions', {
        method: 'POST',
        body: JSON.stringify({
          courseId: Number(openForm.courseId),
          meetingNumber: Number(openForm.meetingNumber),
          sessionDate: openForm.sessionDate,
          topic: openForm.topic,
        }),
      });
      notifySuccess('Sesi absensi berhasil dibuka. Mahasiswa MPI 3-A kini dapat mengisi absensi.');
      setOpenModal(false);
      setSelectedSessionId(res.id);
      await loadCore();
      await loadRoster(res.id);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal membuka sesi absensi.');
    }
  };

  const handleCloseSession = async () => {
    if (!selectedSessionId) return;
    try {
      const res = await apiRequest<{ ok: boolean; markedAbsentCount: number }>(
        `/api/dosen/sessions/${selectedSessionId}/close`,
        {
          method: 'POST',
          body: JSON.stringify({ markAbsentForMissing }),
        }
      );
      notifySuccess(
        markAbsentForMissing && res.markedAbsentCount > 0
          ? `Sesi absensi ditutup. ${res.markedAbsentCount} mahasiswa yang belum mengisi ditandai Alpa.`
          : 'Sesi absensi berhasil ditutup.'
      );
      setCloseModal(false);
      await loadCore();
      await loadRoster(selectedSessionId);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal menutup sesi absensi.');
    }
  };

  const handleQuickVerify = async (
    row: SessionRosterRow,
    verificationStatus: 'approved' | 'rejected'
  ) => {
    if (!selectedSessionId || !row.status) return;
    try {
      await apiRequest(`/api/dosen/sessions/${selectedSessionId}/students/${row.studentId}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: row.status,
          notes: row.notes,
          verificationStatus,
        }),
      });
      notifySuccess(
        verificationStatus === 'approved'
          ? `Pengajuan ${row.studentName} disetujui.`
          : `Pengajuan ${row.studentName} ditolak dan diubah menjadi Alpa.`
      );
      await loadRoster(selectedSessionId);
      await loadCore();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memverifikasi pengajuan.');
    }
  };

  const openEditRow = (row: SessionRosterRow) => {
    setEditRowForm({
      status: row.status ?? 'hadir',
      notes: row.notes ?? '',
      verificationStatus: row.verificationStatus ?? 'approved',
    });
    setEditRowModal({ open: true, row });
  };

  const handleSaveRowEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId || !editRowModal.row) return;
    try {
      await apiRequest(
        `/api/dosen/sessions/${selectedSessionId}/students/${editRowModal.row.studentId}`,
        {
          method: 'PUT',
          body: JSON.stringify(editRowForm),
        }
      );
      notifySuccess(`Status kehadiran ${editRowModal.row.studentName} berhasil diperbarui.`);
      setEditRowModal({ open: false, row: null });
      await loadRoster(selectedSessionId);
      await loadCore();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memperbarui status kehadiran.');
    }
  };

  const missingCount = useMemo(
    () => roster.filter((r) => !r.status).length,
    [roster]
  );

  const pendingCount = useMemo(
    () => roster.filter((r) => r.verificationStatus === 'pending').length,
    [roster]
  );

  const filteredRoster = useMemo(() => {
    if (rosterFilter === 'missing') return roster.filter((r) => !r.status);
    if (rosterFilter === 'pending')
      return roster.filter((r) => r.verificationStatus === 'pending');
    return roster;
  }, [roster, rosterFilter]);

  if (loading && !dashboard) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Memuat data pengajaran dosen...
      </div>
    );
  }

  // TAB: DASHBOARD DOSEN
  if (activeTab === 'dashboard' && dashboard) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Dashboard Dosen Pengampu</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Menampilkan mata kuliah yang menjadi tanggung jawab Anda di kelas MPI 3-A.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sessions')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Kelola Sesi Absensi
          </button>
        </div>

        {/* Info Pembatasan Akses per Mata Kuliah */}
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <div>
            <p className="font-semibold text-slate-900">
              Hak Akses Terbatas per Mata Kuliah Diampu
            </p>
            <p className="mt-0.5 text-slate-600">
              {dashboard.courses.length > 0
                ? `Akun Anda hanya memiliki kewenangan membuka sesi, memverifikasi, dan mengunduh rekap untuk mata kuliah: ${dashboard.courses.map((c) => `${c.code} · ${c.name}`).join(', ')}.`
                : 'Belum ada mata kuliah yang ditugaskan ke akun dosen Anda. Hubungi Admin Kelas (Sekretaris).'}
            </p>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Mata Kuliah Diampu</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.courses.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">Kelas MPI 3-A</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Sesi Absensi Aktif</p>
            <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {dashboard.openSessions.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">Sedang dibuka</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Menunggu Verifikasi</p>
            <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
              {dashboard.attendanceSummary.pending}
            </p>
            <p className="mt-1 text-xs text-slate-500">Pengajuan izin / sakit</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Total Kehadiran (Hadir)</p>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {dashboard.attendanceSummary.hadir}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Izin {dashboard.attendanceSummary.izin} · Sakit {dashboard.attendanceSummary.sakit} · Alpa{' '}
              {dashboard.attendanceSummary.alpa}
            </p>
          </div>
        </div>

        {/* Mata Kuliah yang Diampu */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900">
              Mata Kuliah &amp; Jadwal Mengajar Anda
            </h3>
            <p className="text-xs text-slate-500">
              Akses dibatasi secara sistem hanya untuk mata kuliah yang ditugaskan kepada akun Anda.
            </p>
          </div>
          {dashboard.courses.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada mata kuliah yang ditugaskan kepada akun Anda. Hubungi Admin Kelas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Kode</th>
                    <th className="px-5 py-3">Mata Kuliah</th>
                    <th className="px-5 py-3">Hari &amp; Waktu</th>
                    <th className="px-5 py-3">Ruang</th>
                    <th className="px-5 py-3 text-right">Pertemuan</th>
                    <th className="px-5 py-3 text-right">Status Sesi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dashboard.courses.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-700">
                        {c.code}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-700">
                        {c.dayOfWeek} ·{' '}
                        <span className="font-mono tabular-nums">
                          {c.startTime}–{c.endTime}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{c.room}</td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {c.sessionCount}
                      </td>
                      <td className="px-5 py-3 text-right text-xs">
                        {c.openSessionId ? (
                          <span className="font-semibold text-emerald-700">Sesi Dibuka</span>
                        ) : (
                          <span className="text-slate-500">Tidak ada sesi aktif</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // TAB: SESI ABSENSI (BUKA/TUTUP, PANTAU, VERIFIKASI, PERBAIKI)
  if (activeTab === 'sessions') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Pengelolaan Sesi Absensi</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Buka sesi perkuliahan, pantau pengisian mahasiswa MPI 3-A, verifikasi izin/sakit, dan tutup sesi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadCore();
                if (selectedSessionId) void loadRoster(selectedSessionId);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang
            </button>
            <button
              type="button"
              disabled={courses.length === 0}
              onClick={handleOpenSessionModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              Buka Sesi Absensi
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Daftar Sesi */}
          <div className="space-y-3 lg:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-900">Daftar Sesi Perkuliahan</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih sesi untuk melihat dan mengelola kehadiran mahasiswa.
              </p>

              <div className="mt-4 space-y-2">
                {sessions.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    Belum ada sesi absensi. Klik &ldquo;Buka Sesi Absensi&rdquo; untuk memulai.
                  </p>
                ) : (
                  sessions.map((s) => {
                    const selected = s.id === selectedSessionId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSessionId(s.id)}
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          selected
                            ? 'border-blue-700 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {s.courseName}
                          </span>
                          <span
                            className={`shrink-0 text-xs font-semibold ${
                              s.status === 'open' ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {s.status === 'open' ? 'Dibuka' : 'Ditutup'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Pertemuan ke-{s.meetingNumber} · {formatTanggalIndo(s.sessionDate)}
                        </p>
                        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                          <span className="font-mono tabular-nums">
                            {s.submittedCount}/{s.totalStudents} tercatat
                          </span>
                          {s.pendingVerificationCount > 0 && (
                            <span className="font-medium text-amber-700">
                              {s.pendingVerificationCount} perlu verifikasi
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Panel Roster Sesi Terpilih */}
          <div className="lg:col-span-8">
            {!selectedSessionMeta ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                Pilih sesi perkuliahan di sebelah kiri atau buka sesi absensi baru.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-medium text-blue-700">
                        {selectedSessionMeta.courseCode} · Pertemuan ke-
                        {selectedSessionMeta.meetingNumber} ·{' '}
                        {formatTanggalIndo(selectedSessionMeta.sessionDate)}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-slate-900">
                        {selectedSessionMeta.courseName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {selectedSessionMeta.topic || 'Tidak ada topik tercatat'} · Status:{' '}
                        <span
                          className={`font-semibold ${
                            selectedSessionMeta.status === 'open'
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {selectedSessionMeta.status === 'open' ? 'Sesi Sedang Dibuka' : 'Sesi Ditutup'}
                        </span>
                      </p>
                    </div>

                    {selectedSessionMeta.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMarkAbsentForMissing(true);
                          setCloseModal(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Tutup Sesi Absensi
                      </button>
                    )}
                  </div>

                  {/* Filter Tabs */}
                  <div className="mt-4 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
                    <button
                      type="button"
                      onClick={() => setRosterFilter('all')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        rosterFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua ({roster.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterFilter('missing')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        rosterFilter === 'missing'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Belum Mengisi ({missingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRosterFilter('pending')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        rosterFilter === 'pending'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Perlu Verifikasi ({pendingCount})
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-3">Mahasiswa</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Verifikasi</th>
                        <th className="px-4 py-3">Keterangan</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRoster.map((row) => (
                        <tr key={row.studentId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.studentName}</p>
                            <p className="font-mono text-xs text-slate-500 tabular-nums">
                              {row.nim}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <AttendanceStatusLabel status={row.status} />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <VerificationLabel status={row.verificationStatus} />
                          </td>
                          <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                            {row.notes || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {row.verificationStatus === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickVerify(row, 'approved')}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    <Check className="h-3 w-3" />
                                    Setujui
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickVerify(row, 'rejected')}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                  >
                                    <X className="h-3 w-3" />
                                    Tolak
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditRow(row)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit2 className="h-3 w-3" />
                                Perbaiki
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredRoster.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                            Tidak ada mahasiswa pada kategori filter ini.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Buka Sesi */}
        <Modal
          open={openModal}
          title="Buka Sesi Absensi Perkuliahan"
          onClose={() => setOpenModal(false)}
        >
          <form onSubmit={handleCreateSession} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Mata Kuliah</label>
              <select
                required
                value={openForm.courseId}
                onChange={(e) => {
                  const nextCourse = courses.find((c) => String(c.id) === e.target.value);
                  setOpenForm({
                    ...openForm,
                    courseId: e.target.value,
                    meetingNumber: nextCourse ? String(nextCourse.sessionCount + 1) : '1',
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                {courses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.code} · {c.name} ({c.dayOfWeek}, {c.startTime}–{c.endTime})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Pertemuan Ke-</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={openForm.meetingNumber}
                  onChange={(e) => setOpenForm({ ...openForm, meetingNumber: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Tanggal Perkuliahan
                </label>
                <input
                  type="date"
                  required
                  value={openForm.sessionDate}
                  onChange={(e) => setOpenForm({ ...openForm, sessionDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Topik / Materi Pertemuan (opsional)
              </label>
              <input
                type="text"
                value={openForm.topic}
                onChange={(e) => setOpenForm({ ...openForm, topic: e.target.value })}
                placeholder="Contoh: Analisis Kebutuhan Sistem"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Buka Sesi Sekarang
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal Konfirmasi Tutup Sesi */}
        <Modal
          open={closeModal}
          title="Konfirmasi Penutupan Sesi Absensi"
          onClose={() => setCloseModal(false)}
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Setelah sesi ditutup, mahasiswa tidak dapat lagi mengirimkan absensi mandiri pada
              pertemuan ini.
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <p>
                Saat ini terdapat{' '}
                <span className="font-mono font-bold text-slate-900">{missingCount} mahasiswa</span>{' '}
                yang belum mengirimkan kehadiran.
              </p>
              <label className="mt-3 flex items-center gap-2 font-medium text-slate-900">
                <input
                  type="checkbox"
                  checked={markAbsentForMissing}
                  onChange={(e) => setMarkAbsentForMissing(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                Tandai mahasiswa yang belum mengisi sebagai Alpa
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCloseModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleCloseSession()}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Konfirmasi &amp; Tutup Sesi
              </button>
            </div>
          </div>
        </Modal>

        {/* Modal Perbaiki Status Kehadiran */}
        <Modal
          open={editRowModal.open}
          title={
            editRowModal.row
              ? `Perbaiki Status · ${editRowModal.row.studentName}`
              : 'Perbaiki Status Kehadiran'
          }
          onClose={() => setEditRowModal({ open: false, row: null })}
        >
          <form onSubmit={handleSaveRowEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Status Kehadiran</label>
              <select
                value={editRowForm.status}
                onChange={(e) =>
                  setEditRowForm({
                    ...editRowForm,
                    status: e.target.value as AttendanceStatus,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="hadir">Hadir</option>
                <option value="izin">Izin</option>
                <option value="sakit">Sakit</option>
                <option value="alpa">Alpa</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Status Verifikasi</label>
              <select
                value={editRowForm.verificationStatus}
                onChange={(e) =>
                  setEditRowForm({
                    ...editRowForm,
                    verificationStatus: e.target.value as VerificationStatus,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              >
                <option value="approved">Terverifikasi / Disetujui</option>
                <option value="pending">Menunggu Verifikasi</option>
                <option value="rejected">Ditolak (otomatis menjadi Alpa untuk Izin/Sakit)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Keterangan / Catatan Koreksi
              </label>
              <textarea
                rows={3}
                value={editRowForm.notes}
                onChange={(e) => setEditRowForm({ ...editRowForm, notes: e.target.value })}
                placeholder="Catatan verifikasi atau alasan koreksi status"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditRowModal({ open: false, row: null })}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Simpan Perubahan
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // TAB: RIWAYAT KEHADIRAN (KHUSUS MK YANG DIAMPU)
  if (activeTab === 'history') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Riwayat Kehadiran Mata Kuliah Diampu
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Menampilkan riwayat kehadiran mahasiswa MPI 3-A khusus pada mata kuliah yang Anda ampu.
          </p>
        </div>
        <HistoryTableSection history={history} courses={courses} loading={loading} />
      </div>
    );
  }

  // TAB: REKAPITULASI KEHADIRAN (KHUSUS MK YANG DIAMPU)
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Rekapitulasi Kehadiran Mata Kuliah Diampu
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Rekapitulasi kehadiran mahasiswa kelas MPI 3-A pada mata kuliah tanggung jawab Anda.
        </p>
      </div>
      <RecapSection
        recap={recap}
        courses={courses}
        formula={formula}
        loading={loading}
        canSaveClassFormula={false}
        onFormulaChange={(next) => setFormula(next)}
        exportFilePrefix="rekap_dosen_mpi3a"
      />
    </div>
  );
}
