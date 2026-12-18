import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  HeartPulse,
  X,
  XCircle,
} from 'lucide-react';
import type { AttendanceStatus, UserRole, VerificationStatus } from '../types';

interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastContextValue {
  notifySuccess: (message: string) => void;
  notifyError: (message: string) => void;
  notifyInfo: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const notifySuccess = useCallback((msg: string) => pushToast('success', msg), [pushToast]);
  const notifyError = useCallback((msg: string) => pushToast('error', msg), [pushToast]);
  const notifyInfo = useCallback((msg: string) => pushToast('info', msg), [pushToast]);

  return (
    <ToastContext.Provider value={{ notifySuccess, notifyError, notifyInfo }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-sm transition-opacity ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-white text-slate-900'
                : toast.type === 'error'
                  ? 'border-rose-200 bg-white text-slate-900'
                  : 'border-blue-200 bg-white text-slate-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {toast.type === 'success' && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              )}
              {toast.type === 'error' && (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              {toast.type === 'info' && (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              )}
              <span className="leading-snug">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              aria-label="Tutup notifikasi"
              className="rounded p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast harus digunakan di dalam ToastProvider');
  }
  return ctx;
}

export function AttendanceStatusLabel({ status }: { status: AttendanceStatus | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <Clock className="h-3.5 w-3.5 text-slate-400" />
        Belum Mengisi
      </span>
    );
  }
  if (status === 'hadir') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        Hadir
      </span>
    );
  }
  if (status === 'izin') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <FileText className="h-3.5 w-3.5 text-amber-600" />
        Izin
      </span>
    );
  }
  if (status === 'sakit') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
        <HeartPulse className="h-3.5 w-3.5 text-blue-600" />
        Sakit
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
      <XCircle className="h-3.5 w-3.5 text-rose-600" />
      Alpa
    </span>
  );
}

export function VerificationLabel({ status }: { status: VerificationStatus | null }) {
  if (!status) return <span className="text-xs text-slate-400">-</span>;
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        <Clock className="h-3.5 w-3.5" />
        Menunggu Verifikasi
      </span>
    );
  }
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Terverifikasi
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
      <XCircle className="h-3.5 w-3.5" />
      Ditolak
    </span>
  );
}

export function roleLabel(role: UserRole): string {
  if (role === 'admin') return 'Admin Kelas';
  if (role === 'dosen') return 'Dosen Pengampu';
  return 'Mahasiswa';
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className={`w-full ${maxWidth} rounded-xl border border-slate-200 bg-white shadow-lg`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="modal-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[80vh] overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
