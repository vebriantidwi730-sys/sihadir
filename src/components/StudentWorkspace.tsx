import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, Lock, Send } from 'lucide-react';
import { apiRequest, formatTanggalIndo, formatWaktuIndo } from '../lib/api';
import type {
  AttendanceFormulaConfig,
  AttendanceHistoryRow,
  AttendanceRecapRow,
  CourseRecord,
  StudentOpenSessionRow,
} from '../types';
import { HistoryTableSection } from './RecapAndHistoryShared';
import { AttendanceStatusLabel, Modal, VerificationLabel, useToast } from './UiPrimitives';

interface StudentDashboardData {
  schedules: CourseRecord[];
  openSessions: StudentOpenSessionRow[];
  personalSummary: {
    totalSessions: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
    overallPercentage: number;
  };
  formula: AttendanceFormulaConfig;
}

export function StudentWorkspace({
  activeTab,
  onNavigate,
}: {
  activeTab: string;
  onNavigate: (tab: string) => void;
}) {
  const { notifySuccess, notifyError } = useToast();

  const [dashboard, setDashboard] = useState<StudentDashboardData | null>(null);
  const [schedules, setSchedules] = useState<CourseRecord[]>([]);
  const [openSessions, setOpenSessions] = useState<StudentOpenSessionRow[]>([]);
  const [history, setHistory] = useState<AttendanceHistoryRow[]>([]);
  const [recap, setRecap] = useState<AttendanceRecapRow[]>([]);
  const [formula, setFormula] = useState<AttendanceFormulaConfig>({
    izinWeight: 0.5,
    sakitWeight: 1,
  });
  const [loading, setLoading] = useState(true);

  const [attendModal, setAttendModal] = useState<{
    open: boolean;
    session: StudentOpenSessionRow | null;
  }>({ open: false, session: null });
  const [attendStatus, setAttendStatus] = useState<'hadir' | 'izin' | 'sakit'>('hadir');
  const [attendNotes, setAttendNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCore = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, schedRes, openRes] = await Promise.all([
        apiRequest<StudentDashboardData>('/api/student/dashboard'),
        apiRequest<{ schedules: CourseRecord[] }>('/api/student/schedule'),
        apiRequest<{ sessions: StudentOpenSessionRow[] }>('/api/student/sessions/open'),
      ]);
      setDashboard(dashRes);
      setSchedules(schedRes.schedules);
      setOpenSessions(openRes.sessions);
      setFormula(dashRes.formula);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memuat data mahasiswa.');
    } finally {
      setLoading(false);
    }
  }, [notifyError]);

  const loadHistoryAndRecap = useCallback(
    async (activeFormula: AttendanceFormulaConfig) => {
      try {
        const [histRes, recapRes] = await Promise.all([
          apiRequest<{ history: AttendanceHistoryRow[] }>('/api/student/attendance/history'),
          apiRequest<{ recap: AttendanceRecapRow[] }>(
            `/api/student/attendance/recap?izinWeight=${activeFormula.izinWeight}&sakitWeight=${activeFormula.sakitWeight}`
          ),
        ]);
        setHistory(histRes.history);
        setRecap(recapRes.recap);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Gagal memuat riwayat pribadi.');
      }
    },
    [notifyError]
  );

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadHistoryAndRecap(formula);
    }
  }, [activeTab, formula, loadHistoryAndRecap]);

  const openAttendDialog = (session: StudentOpenSessionRow) => {
    setAttendStatus('hadir');
    setAttendNotes('');
    setAttendModal({ open: true, session });
  };

  const handleSubmitAttend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attendModal.session) return;
    if ((attendStatus === 'izin' || attendStatus === 'sakit') && attendNotes.trim().length < 5) {
      notifyError('Pengajuan Izin atau Sakit wajib menyertakan keterangan (min. 5 karakter).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>(
        `/api/student/sessions/${attendModal.session.sessionId}/attend`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: attendStatus,
            notes: attendNotes.trim(),
          }),
        }
      );
      notifySuccess(res.message);
      setAttendModal({ open: false, session: null });
      await loadCore();
      if (activeTab === 'history') {
        await loadHistoryAndRecap(formula);
      }
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal mengirim absensi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !dashboard) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Memuat informasi kehadiran mahasiswa...
      </div>
    );
  }

  // TAB: DASHBOARD MAHASISWA
  if (activeTab === 'dashboard' && dashboard) {
    const pendingSessions = dashboard.openSessions.filter((s) => !s.myRecord);

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Dashboard Mahasiswa MPI 3-A</h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Pantau sesi absensi yang sedang dibuka, jadwal kuliah, dan persentase kehadiran pribadi Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attend')}
            className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
          >
            Buka Menu Isi Absensi ({pendingSessions.length} belum diisi)
          </button>
        </div>

        {/* KPI Kehadiran Pribadi */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:col-span-2 lg:col-span-1">
            <p className="text-xs font-medium text-slate-500">Persentase Kehadiran</p>
            <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {dashboard.personalSummary.totalSessions > 0
                ? `${dashboard.personalSummary.overallPercentage.toFixed(1)}%`
                : '0.0%'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Dari {dashboard.personalSummary.totalSessions} sesi
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-emerald-700">Hadir</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.personalSummary.hadir}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-amber-700">Izin</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.personalSummary.izin}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-blue-700">Sakit</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.personalSummary.sakit}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-rose-700">Alpa</p>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {dashboard.personalSummary.alpa}
            </p>
          </div>
        </div>

        {/* Sesi Absensi Dibuka */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Sesi Absensi Sedang Dibuka
              </h3>
              <p className="text-xs text-slate-500">
                Kirimkan kehadiran atau pengajuan izin/sakit selama sesi dibuka dosen.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {dashboard.openSessions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Saat ini belum ada sesi absensi yang dibuka oleh dosen pengampu.
              </div>
            ) : (
              dashboard.openSessions.map((ses) => (
                <div
                  key={ses.sessionId}
                  className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {ses.courseName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({ses.courseCode})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {ses.lecturerName ?? 'Dosen Pengampu'} · Pertemuan ke-{ses.meetingNumber} ·{' '}
                      {formatTanggalIndo(ses.sessionDate)} · {ses.room}
                    </p>
                    {ses.topic && <p className="mt-1 text-xs text-slate-500">Materi: {ses.topic}</p>}
                  </div>
                  <div className="shrink-0">
                    {ses.myRecord ? (
                      <div className="flex items-center gap-2 text-xs">
                        <AttendanceStatusLabel status={ses.myRecord.status} />
                        <span className="text-slate-300">·</span>
                        <VerificationLabel status={ses.myRecord.verificationStatus} />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openAttendDialog(ses)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Isi Absensi
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Ringkasan Jadwal Perkuliahan */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900">Jadwal Perkuliahan MPI 3-A</h3>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              Lihat Lengkap
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Mata Kuliah</th>
                  <th className="px-5 py-3">Dosen Pengampu</th>
                  <th className="px-5 py-3">Hari &amp; Waktu</th>
                  <th className="px-5 py-3">Ruang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.schedules.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      {c.lecturerName ?? '-'}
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

  // TAB: ISI ABSENSI MANDIRI
  if (activeTab === 'attend') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Pengisian Absensi Mandiri</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Pilih sesi perkuliahan yang sedang dibuka. Data absensi yang sudah dikirimkan tidak dapat diubah kembali oleh mahasiswa.
          </p>
        </div>

        {openSessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
            <Clock className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-800">
              Tidak ada sesi absensi yang sedang dibuka
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Silakan menunggu hingga dosen membuka sesi absensi saat perkuliahan berlangsung.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {openSessions.map((ses) => (
              <div
                key={ses.sessionId}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-blue-700">{ses.courseCode}</span>
                    <span>
                      Pertemuan ke-{ses.meetingNumber} · {formatTanggalIndo(ses.sessionDate)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900">{ses.courseName}</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Pengampu: {ses.lecturerName ?? '-'} · {ses.room}
                  </p>
                  {ses.topic && (
                    <p className="mt-2 text-xs text-slate-500">Materi: {ses.topic}</p>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  {ses.myRecord ? (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <AttendanceStatusLabel status={ses.myRecord.status} />
                        <VerificationLabel status={ses.myRecord.verificationStatus} />
                      </div>
                      {ses.myRecord.notes && (
                        <p className="text-xs text-slate-600">Keterangan: {ses.myRecord.notes}</p>
                      )}
                      <p className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Lock className="h-3 w-3" />
                        Terkirim pada {formatWaktuIndo(ses.myRecord.submittedAt)} (terkunci)
                      </p>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openAttendDialog(ses)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Kirim Kehadiran / Ajukan Izin
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal
          open={attendModal.open}
          title={
            attendModal.session
              ? `Absensi · ${attendModal.session.courseName}`
              : 'Kirim Absensi'
          }
          onClose={() => setAttendModal({ open: false, session: null })}
        >
          <form onSubmit={handleSubmitAttend} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Pertemuan ke-{attendModal.session?.meetingNumber} ·{' '}
              {attendModal.session ? formatTanggalIndo(attendModal.session.sessionDate) : ''}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Pilih Status Kehadiran
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['hadir', 'izin', 'sakit'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAttendStatus(opt)}
                    className={`rounded-lg border py-2.5 text-xs font-semibold capitalize transition-colors ${
                      attendStatus === opt
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt === 'hadir' ? 'Hadir' : opt === 'izin' ? 'Izin' : 'Sakit'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Keterangan{' '}
                {attendStatus === 'hadir' ? '(opsional)' : '(wajib diisi untuk Izin / Sakit)'}
              </label>
              <textarea
                rows={3}
                required={attendStatus !== 'hadir'}
                value={attendNotes}
                onChange={(e) => setAttendNotes(e.target.value)}
                placeholder={
                  attendStatus === 'hadir'
                    ? 'Catatan tambahan bila perlu'
                    : 'Tuliskan alasan izin atau kondisi sakit Anda secara jelas...'
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none"
              />
            </div>

            <p className="text-xs text-slate-500">
              Perhatian: Data absensi yang telah dikirim tidak dapat diubah lagi oleh mahasiswa.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAttendModal({ open: false, session: null })}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {submitting ? 'Mengirim...' : 'Kirim Absensi'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // TAB: JADWAL PERKULIAHAN
  if (activeTab === 'schedule') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Jadwal Perkuliahan Kelas MPI 3-A</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Jadwal perkuliahan resmi yang ditetapkan oleh Admin Kelas MPI 3-A.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Kode</th>
                  <th className="px-5 py-3">Mata Kuliah</th>
                  <th className="px-5 py-3">Dosen Pengampu</th>
                  <th className="px-5 py-3">Hari</th>
                  <th className="px-5 py-3">Waktu</th>
                  <th className="px-5 py-3">Ruang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-700">
                      {c.code}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      {c.lecturerName ?? 'Belum ditetapkan'}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-800">{c.dayOfWeek}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-700 tabular-nums">
                      {c.startTime}–{c.endTime}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                        {c.room}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // TAB: RIWAYAT & REKAP PRIBADI
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Riwayat &amp; Persentase Kehadiran Pribadi</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Menampilkan catatan kehadiran milik Anda sendiri di setiap mata kuliah kelas MPI 3-A.
        </p>
      </div>

      {/* Rekap Pribadi per Mata Kuliah */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Rekapitulasi Persentase per Mata Kuliah
            </h3>
            <p className="text-xs text-slate-500">
              Aturan aktif kelas: Izin berbobot {(formula.izinWeight * 100).toFixed(0)}% · Sakit
              berbobot {(formula.sakitWeight * 100).toFixed(0)}%
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>Izin:</span>
              <select
                value={String(formula.izinWeight)}
                onChange={(e) => setFormula({ ...formula, izinWeight: Number(e.target.value) })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800"
              >
                <option value="0">0%</option>
                <option value="0.5">50%</option>
                <option value="1">100%</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-600">
              <span>Sakit:</span>
              <select
                value={String(formula.sakitWeight)}
                onChange={(e) => setFormula({ ...formula, sakitWeight: Number(e.target.value) })}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-800"
              >
                <option value="0">0%</option>
                <option value="0.5">50%</option>
                <option value="1">100%</option>
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Mata Kuliah</th>
                <th className="px-5 py-3 text-right">Sesi</th>
                <th className="px-5 py-3 text-right">Hadir</th>
                <th className="px-5 py-3 text-right">Izin</th>
                <th className="px-5 py-3 text-right">Sakit</th>
                <th className="px-5 py-3 text-right">Alpa</th>
                <th className="px-5 py-3 text-right">Persentase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recap.map((r) => (
                <tr key={r.courseId} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <span className="font-medium text-slate-900">{r.courseName}</span>
                    <span className="ml-2 font-mono text-xs text-slate-400">{r.courseCode}</span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                    {r.totalSessions}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    {r.hadirCount}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">
                    {r.izinCount}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {r.sakitCount}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-rose-700 tabular-nums">
                    {r.alpaCount}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {r.totalSessions > 0 ? `${r.attendancePercentage.toFixed(1)}%` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Riwayat Pertemuan Pribadi */}
      <HistoryTableSection
        history={history}
        courses={schedules}
        loading={loading}
        showStudentColumn={false}
      />
    </div>
  );
}
