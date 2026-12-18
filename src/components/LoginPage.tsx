import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  KeyRound,
  Lock,
  Search,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AuthStatusResponse, AuthUser, DemoAccountInfo } from '../types';
import { useToast } from './UiPrimitives';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
}

type DirectoryTab = 'admin' | 'dosen' | 'mahasiswa';

export function LoginPage({ onSuccess }: LoginPageProps) {
  const { notifySuccess, notifyError } = useToast();
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapConfirm, setBootstrapConfirm] = useState('');
  const [bootstrapping, setBootstrapping] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('dosen');
  const [dosenQuery, setDosenQuery] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = async () => {
    try {
      const res = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setStatus(res);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal memuat status sistem.');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const adminAccounts = useMemo(
    () => (status?.demoAccounts ?? []).filter((a) => a.role === 'admin'),
    [status]
  );

  const dosenAccounts = useMemo(() => {
    const list = (status?.demoAccounts ?? []).filter((a) => a.role === 'dosen');
    const q = dosenQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (d) =>
        d.username.toLowerCase().includes(q) ||
        d.label.toLowerCase().includes(q) ||
        d.courses.some(
          (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
        )
    );
  }, [status, dosenQuery]);

  const totalDosenCount = useMemo(
    () => (status?.demoAccounts ?? []).filter((a) => a.role === 'dosen').length,
    [status]
  );

  const totalStudentCount = useMemo(
    () => (status?.demoAccounts ?? []).filter((a) => a.role === 'mahasiswa').length,
    [status]
  );

  const studentAccounts = useMemo(() => {
    const list = (status?.demoAccounts ?? []).filter((a) => a.role === 'mahasiswa');
    const q = studentQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.username.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q) ||
        (s.nim && s.nim.toLowerCase().includes(q))
    );
  }, [status, studentQuery]);

  const selectAccount = (acc: DemoAccountInfo) => {
    setIdentifier(acc.username);
    window.setTimeout(() => {
      passwordInputRef.current?.focus();
    }, 30);
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bootstrapPassword.length < 6) {
      notifyError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (bootstrapPassword !== bootstrapConfirm) {
      notifyError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setBootstrapping(true);
    try {
      await apiRequest('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ password: bootstrapPassword }),
      });
      notifySuccess(
        'Kata sandi awal berhasil diaktifkan untuk Sekretaris Kelas, seluruh Dosen per MK, dan Mahasiswa MPI 3-A.'
      );
      setPassword(bootstrapPassword);
      setBootstrapPassword('');
      setBootstrapConfirm('');
      await loadStatus();
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Gagal mengaktifkan kata sandi awal.');
    } finally {
      setBootstrapping(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      notifyError('Masukkan username/email dan kata sandi.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setAuthToken(res.token);
      notifySuccess(`Selamat datang, ${res.user.fullName}.`);
      onSuccess(res.user);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login gagal.';
      notifyError(message);
      if (message.toLowerCase().includes('belum diaktifkan')) {
        void loadStatus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
              <BookOpen className="h-4 w-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">SIHADIR</span>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Kelas MPI 3-A</span>
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline">Sistem Informasi Kehadiran Mahasiswa</span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-start gap-8 px-6 py-10 lg:grid-cols-12">
        {/* Kolom Kiri: Penjelasan & Direktori Akses Peran */}
        <section className="space-y-6 lg:col-span-7">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              Program Studi MPI · Kelas MPI 3-A
            </p>
            <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Sistem Informasi Kehadiran Mahasiswa Terstruktur
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Akses terpisah untuk Sekretaris Kelas (Admin), setiap Dosen pengampu sesuai mata
              kuliahnya, dan seluruh Mahasiswa MPI 3-A.
            </p>
          </div>

          {/* Direktori Akses Per Peran */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Direktori Akun Akses SIHADIR
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Klik akun untuk mengisi kolom username pada formulir masuk.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
                <button
                  type="button"
                  onClick={() => setDirectoryTab('dosen')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    directoryTab === 'dosen'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Dosen per MK ({totalDosenCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryTab('admin')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    directoryTab === 'admin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  Admin / Sekretaris ({adminAccounts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryTab('mahasiswa')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    directoryTab === 'mahasiswa'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Mahasiswa ({totalStudentCount})
                </button>
              </div>
            </div>

            {loadingStatus ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Memuat daftar akun akses...
              </div>
            ) : directoryTab === 'dosen' ? (
              <div className="mt-4 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={dosenQuery}
                    onChange={(e) => setDosenQuery(e.target.value)}
                    placeholder="Cari nama dosen, mata kuliah, atau username..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {dosenAccounts.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">
                      Dosen atau mata kuliah tidak ditemukan.
                    </p>
                  ) : (
                    dosenAccounts.map((acc) => {
                      const selected = identifier.trim().toLowerCase() === acc.username;
                      return (
                        <button
                          key={acc.username}
                          type="button"
                          onClick={() => selectAccount(acc)}
                          className={`flex w-full flex-col gap-2 rounded-lg border p-3.5 text-left transition-colors sm:flex-row sm:items-center sm:justify-between ${
                            selected
                              ? 'border-blue-700 bg-blue-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">{acc.label}</p>
                            <p className="mt-0.5 text-xs text-slate-600">
                              {acc.courses.length > 0
                                ? `Mata Kuliah: ${acc.courses.map((c) => `${c.code} · ${c.name}`).join(', ')}`
                                : 'Belum ditugaskan ke mata kuliah'}
                            </p>
                          </div>
                          <div className="shrink-0 text-left sm:text-right">
                            <p className="font-mono text-xs font-semibold text-blue-700">
                              {acc.username}
                            </p>
                            <p className="text-xs text-slate-500">{acc.email}</p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : directoryTab === 'admin' ? (
              <div className="mt-4 space-y-2.5">
                {adminAccounts.map((acc) => {
                  const selected = identifier.trim().toLowerCase() === acc.username;
                  return (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => selectAccount(acc)}
                      className={`flex w-full flex-col gap-2 rounded-lg border p-3.5 text-left transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        selected
                          ? 'border-blue-700 bg-blue-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{acc.label}</p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Hak akses penuh: kelola mahasiswa, dosen, mata kuliah, jadwal, akun &amp; rekap kelas MPI 3-A.
                        </p>
                      </div>
                      <div className="shrink-0 text-left sm:text-right">
                        <p className="font-mono text-xs font-semibold text-blue-700">
                          {acc.username}
                        </p>
                        <p className="text-xs text-slate-500">{acc.email}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Cari username, nama, atau NIM mahasiswa..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {studentAccounts.map((acc) => {
                    const selected = identifier.trim().toLowerCase() === acc.username;
                    return (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => selectAccount(acc)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-700 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{acc.label}</p>
                          <p className="font-mono text-slate-500 tabular-nums">
                            {acc.nim ? `NIM ${acc.nim}` : acc.email}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono font-semibold text-blue-700">
                          {acc.username}
                        </span>
                      </button>
                    );
                  })}
                  {studentAccounts.length === 0 && (
                    <p className="py-4 text-center text-xs text-slate-500">
                      Mahasiswa tidak ditemukan.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Kolom Kanan: Aktivasi Awal atau Formulir Masuk */}
        <section className="lg:col-span-5">
          <div className="mx-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            {loadingStatus ? (
              <div className="space-y-4 py-8 text-center text-sm text-slate-500">
                Memeriksa kesiapan sistem...
              </div>
            ) : status && !status.bootstrapped ? (
              <div>
                <div className="mb-5 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      Aktivasi Awal Akun SIHADIR
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Tetapkan kata sandi awal untuk mengaktifkan akun Sekretaris Kelas (Admin),{' '}
                      {totalDosenCount} Dosen per Mata Kuliah, dan {totalStudentCount} Mahasiswa
                      MPI 3-A. Anda dapat mengganti kata sandi masing-masing akun kapan saja setelah
                      masuk sebagai Admin.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleBootstrap} className="space-y-4">
                  <div>
                    <label
                      htmlFor="bootstrap-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Kata Sandi Awal (min. 6 karakter)
                    </label>
                    <input
                      id="bootstrap-password"
                      type="password"
                      required
                      minLength={6}
                      value={bootstrapPassword}
                      onChange={(e) => setBootstrapPassword(e.target.value)}
                      placeholder="Masukkan kata sandi pilihan Anda"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="bootstrap-confirm"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Konfirmasi Kata Sandi
                    </label>
                    <input
                      id="bootstrap-confirm"
                      type="password"
                      required
                      minLength={6}
                      value={bootstrapConfirm}
                      onChange={(e) => setBootstrapConfirm(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={bootstrapping}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {bootstrapping ? 'Mengaktifkan...' : 'Aktifkan Semua Akun & Lanjut Masuk'}
                  </button>
                </form>
              </div>
            ) : (
              <div>
                <div className="mb-6">
                  <h2 className="text-xl font-semibold text-slate-900">Masuk ke SIHADIR</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Pilih akun di direktori atau ketik username/email Anda beserta kata sandi.
                  </p>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Username atau Email
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Contoh: admin, mukhlisoh, atau 2530109011"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        ref={passwordInputRef}
                        id="login-password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan kata sandi"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                      <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
                  >
                    <span>{submitting ? 'Memverifikasi...' : 'Masuk'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        SIHADIR · Sistem Informasi Kehadiran Mahasiswa Kelas MPI 3-A
      </footer>
    </div>
  );
}
