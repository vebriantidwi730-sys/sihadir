import React, { useMemo, useState } from 'react';
import { Download, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { downloadCsv, formatTanggalIndo } from '../lib/api';
import type {
  AttendanceFormulaConfig,
  AttendanceHistoryRow,
  AttendanceRecapRow,
  AttendanceStatus,
} from '../types';
import { AttendanceStatusLabel, VerificationLabel } from './UiPrimitives';

interface HistoryTableSectionProps {
  history: AttendanceHistoryRow[];
  courses: Array<{ id: number; code: string; name: string }>;
  loading: boolean;
  showStudentColumn?: boolean;
}

export function HistoryTableSection({
  history,
  courses,
  loading,
  showStudentColumn = true,
}: HistoryTableSectionProps) {
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return history.filter((row) => {
      if (courseFilter !== 'all' && String(row.courseId) !== courseFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.studentName} ${row.studentNim} ${row.courseName} ${row.topic} ${row.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [history, courseFilter, statusFilter, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              showStudentColumn
                ? 'Cari nama mahasiswa, NIM, mata kuliah, atau keterangan...'
                : 'Cari mata kuliah, topik, atau keterangan...'
            }
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            <span>Filter:</span>
          </div>
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter mata kuliah"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">Semua Mata Kuliah</option>
            {courses.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status kehadiran"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">Semua Status</option>
            <option value="hadir">Hadir</option>
            <option value="izin">Izin</option>
            <option value="sakit">Sakit</option>
            <option value="alpa">Alpa</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat riwayat kehadiran...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Belum ada data riwayat kehadiran yang sesuai.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Data akan muncul setelah dosen membuka sesi perkuliahan dan mahasiswa mencatat kehadiran.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Mata Kuliah</th>
                  <th className="px-4 py-3">Pertemuan</th>
                  {showStudentColumn && <th className="px-4 py-3">Mahasiswa</th>}
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verifikasi</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                      {formatTanggalIndo(row.sessionDate)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{row.courseName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{row.courseCode}</span>
                        {row.topic ? ` · ${row.topic}` : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                      Ke-{row.meetingNumber}
                    </td>
                    {showStudentColumn && (
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{row.studentName}</p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {row.studentNim}
                        </p>
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-3">
                      <AttendanceStatusLabel status={row.status as AttendanceStatus} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <VerificationLabel status={row.verificationStatus} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                      {row.notes || <span className="text-slate-400">-</span>}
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

interface RecapSectionProps {
  recap: AttendanceRecapRow[];
  courses: Array<{ id: number; code: string; name: string }>;
  formula: AttendanceFormulaConfig;
  loading: boolean;
  canSaveClassFormula?: boolean;
  onFormulaChange: (nextFormula: AttendanceFormulaConfig) => void;
  onSaveClassFormula?: (nextFormula: AttendanceFormulaConfig) => Promise<void>;
  exportFilePrefix: string;
}

export function RecapSection({
  recap,
  courses,
  formula,
  loading,
  canSaveClassFormula = false,
  onFormulaChange,
  onSaveClassFormula,
  exportFilePrefix,
}: RecapSectionProps) {
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [savingFormula, setSavingFormula] = useState(false);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return recap.filter((row) => {
      if (courseFilter !== 'all' && String(row.courseId) !== courseFilter) return false;
      if (q) {
        const hay = `${row.studentName} ${row.nim} ${row.courseName} ${row.courseCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recap, courseFilter, searchTerm]);

  const handleDownloadCsv = () => {
    const headers = [
      'NIM',
      'Nama Mahasiswa',
      'Kode MK',
      'Mata Kuliah',
      'Total Sesi',
      'Hadir',
      'Izin',
      'Sakit',
      'Alpa',
      'Persentase Kehadiran (%)',
    ];
    const rows = filtered.map((r) => [
      r.nim,
      r.studentName,
      r.courseCode,
      r.courseName,
      r.totalSessions,
      r.hadirCount,
      r.izinCount,
      r.sakitCount,
      r.alpaCount,
      r.attendancePercentage,
    ]);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`${exportFilePrefix}_${dateStamp}.csv`, headers, rows);
  };

  const handleSaveDefault = async () => {
    if (!onSaveClassFormula) return;
    setSavingFormula(true);
    try {
      await onSaveClassFormula(formula);
    } finally {
      setSavingFormula(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Aturan Perhitungan Persentase yang Dapat Disesuaikan */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-2.5">
            <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Aturan Perhitungan Persentase Kehadiran
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Sesuaikan bobot status Izin dan Sakit terhadap perhitungan persentase kehadiran.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <span>Bobot Izin:</span>
              <select
                value={String(formula.izinWeight)}
                onChange={(e) =>
                  onFormulaChange({ ...formula, izinWeight: Number(e.target.value) })
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
              >
                <option value="0">0% (Tidak dihitung hadir)</option>
                <option value="0.5">50% (Dihitung setengah)</option>
                <option value="1">100% (Dihitung hadir penuh)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <span>Bobot Sakit:</span>
              <select
                value={String(formula.sakitWeight)}
                onChange={(e) =>
                  onFormulaChange({ ...formula, sakitWeight: Number(e.target.value) })
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
              >
                <option value="0">0% (Tidak dihitung hadir)</option>
                <option value="0.5">50% (Dihitung setengah)</option>
                <option value="1">100% (Dihitung hadir penuh)</option>
              </select>
            </label>

            {canSaveClassFormula && onSaveClassFormula && (
              <button
                type="button"
                disabled={savingFormula}
                onClick={handleSaveDefault}
                className="rounded-lg border border-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap"
              >
                {savingFormula ? 'Menyimpan...' : 'Simpan Aturan Kelas'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filter & Unduh Laporan */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama mahasiswa atau NIM..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter mata kuliah rekap"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
          >
            <option value="all">Semua Mata Kuliah</option>
            {courses.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh Laporan (CSV)
        </button>
      </div>

      {/* Tabel Rekapitulasi */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Menghitung rekapitulasi kehadiran...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada data rekapitulasi yang cocok dengan filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Mahasiswa</th>
                  <th className="px-4 py-3">NIM</th>
                  <th className="px-4 py-3">Mata Kuliah</th>
                  <th className="px-4 py-3 text-right">Sesi</th>
                  <th className="px-4 py-3 text-right">Hadir</th>
                  <th className="px-4 py-3 text-right">Izin</th>
                  <th className="px-4 py-3 text-right">Sakit</th>
                  <th className="px-4 py-3 text-right">Alpa</th>
                  <th className="px-4 py-3 text-right">Persentase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={`${row.studentId}-${row.courseId}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{row.studentName}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600 tabular-nums">
                      {row.nim}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-slate-900">{row.courseName}</span>
                      <span className="ml-1.5 font-mono text-xs text-slate-400">
                        {row.courseCode}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {row.totalSessions}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                      {row.hadirCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">
                      {row.izinCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums">
                      {row.sakitCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-rose-700 tabular-nums">
                      {row.alpaCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {row.totalSessions > 0 ? `${row.attendancePercentage.toFixed(1)}%` : '-'}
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
