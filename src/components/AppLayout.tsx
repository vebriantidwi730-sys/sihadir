import React, { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../types';
import { roleLabel } from './UiPrimitives';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function getNavItemsForRole(role: AuthUser['role']): NavItem[] {
  if (role === 'admin') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'students', label: 'Data Mahasiswa', icon: GraduationCap },
      { id: 'lecturers', label: 'Data Dosen', icon: Users },
      { id: 'courses', label: 'Mata Kuliah & Jadwal', icon: CalendarDays },
      { id: 'history', label: 'Riwayat Kehadiran', icon: History },
      { id: 'recap', label: 'Rekapitulasi Kehadiran', icon: ClipboardList },
      { id: 'users', label: 'Akun & Hak Akses', icon: Shield },
    ];
  }
  if (role === 'dosen') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'sessions', label: 'Sesi Absensi', icon: CheckSquare },
      { id: 'history', label: 'Riwayat Kehadiran', icon: History },
      { id: 'recap', label: 'Rekapitulasi Kehadiran', icon: ClipboardList },
    ];
  }
  return [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'attend', label: 'Isi Absensi', icon: CheckSquare },
    { id: 'schedule', label: 'Jadwal Perkuliahan', icon: CalendarDays },
    { id: 'history', label: 'Riwayat & Rekap', icon: ClipboardList },
  ];
}

interface AppLayoutProps {
  user: AuthUser;
  activeTab: string;
  onTabChange: (tabId: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function AppLayout({
  user,
  activeTab,
  onTabChange,
  onLogout,
  children,
}: AppLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navItems = getNavItemsForRole(user.role);
  const activeItem = navItems.find((item) => item.id === activeTab) ?? navItems[0];

  const handleSelectTab = (id: string) => {
    onTabChange(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
            <BookOpen className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            SIHADIR
          </span>
        </div>

        <div className="px-4 py-4 border-b border-slate-100">
          <p className="text-xs font-medium text-slate-500">Ruang Lingkup</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-900">Kelas MPI 3-A</p>
        </div>

        <nav aria-label="Menu utama" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {roleLabel(user.role)}
              {user.studentNim ? ` · NIM ${user.studentNim}` : ''}
              {user.lecturerNidn ? ` · NIDN ${user.lecturerNidn}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col bg-white border-r border-slate-200">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
                  <BookOpen className="h-4 w-4" />
                </div>
                <span className="text-base font-bold text-slate-900">SIHADIR</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav aria-label="Menu seluler" className="flex-1 space-y-1 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-4">
              <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
              <p className="mt-0.5 text-xs text-slate-500">{roleLabel(user.role)}</p>
              <button
                type="button"
                onClick={onLogout}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka navigasi"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden text-slate-400 sm:inline">SIHADIR MPI 3-A</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-semibold text-slate-900">{activeItem.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-slate-900">{user.fullName}</p>
              <p className="text-xs text-slate-500">{roleLabel(user.role)}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-rose-700 whitespace-nowrap shrink-0 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
