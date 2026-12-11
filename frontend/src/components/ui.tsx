import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef, useEffect } from 'react';
import clsx from 'clsx';
import { Loader2, X } from 'lucide-react';
import { useToasts } from '../lib';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'destructive'; loading?: boolean; size?: 'sm' | 'md' };
export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...p }: BtnProps) {
  return (
    <button
      {...p}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5 text-sm min-h-10',
        variant === 'primary' && 'bg-primary text-white hover:bg-primary-hover',
        variant === 'secondary' && 'bg-white border border-line text-ink hover:bg-slate-50',
        variant === 'ghost' && 'text-muted hover:bg-slate-100 hover:text-ink',
        variant === 'destructive' && 'bg-danger text-white hover:bg-red-600',
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

const fieldCls = 'w-full rounded-lg border bg-white px-3 py-2.5 text-sm placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

export const Field = ({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
    {children}
    {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    {error && <span role="alert" className="mt-1 block text-xs text-danger">{error}</span>}
  </label>
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ invalid, className, ...p }, ref) => (
  <input ref={ref} {...p} className={clsx(fieldCls, invalid ? 'border-danger' : 'border-line', className)} />
));
export const Textarea = ({ invalid, className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) => (
  <textarea {...p} className={clsx(fieldCls, invalid ? 'border-danger' : 'border-line', className)} />
);
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={clsx(fieldCls, 'border-line', className)} />
);

export const Badge = ({ cls, children }: { cls: string; children: ReactNode }) => (
  <span className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', cls)}>{children}</span>
);

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={clsx('rounded-card border border-line bg-surface', className)}>{children}</div>
);

export const Avatar = ({ name, size = 28 }: { name: string; size?: number }) => (
  <span
    title={name}
    style={{ width: size, height: size, fontSize: size * 0.4 }}
    className="inline-flex shrink-0 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-700"
  >
    {name.trim().charAt(0).toUpperCase()}
  </span>
);

export const Spinner = () => (
  <div className="flex justify-center p-10" role="status" aria-label="Memuat">
    <Loader2 className="size-6 animate-spin text-primary" />
  </div>
);

export const Empty = ({ title, text, action }: { title: string; text?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
    <p className="font-semibold">{title}</p>
    {text && <p className="max-w-sm text-sm text-muted">{text}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErrorBox = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="rounded-card border border-red-200 bg-red-50 p-6 text-center" role="alert">
    <p className="text-sm text-red-700">{message}</p>
    {onRetry && <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>Coba lagi</Button>}
  </div>
);

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx('max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-xl' : 'sm:max-w-md')}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button aria-label="Tutup" onClick={onClose} className="rounded p-1 text-muted hover:bg-slate-100"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, text, onConfirm, onCancel, loading }: { title: string; text: string; onConfirm: () => void; onCancel: () => void; loading?: boolean }) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="mb-5 text-sm text-muted">{text}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Batal</Button>
        <Button variant="destructive" loading={loading} onClick={onConfirm}>Hapus</Button>
      </div>
    </Modal>
  );
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={clsx('slide-in rounded-lg px-4 py-3 text-sm text-white shadow-lg', t.kind === 'success' ? 'bg-success' : 'bg-danger')}>{t.text}</div>
      ))}
    </div>
  );
}

export const PageHeader = ({ title, desc, actions }: { title: string; desc?: string; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
    </div>
    {actions && <div className="flex gap-2">{actions}</div>}
  </div>
);
