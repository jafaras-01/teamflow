import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import clsx from 'clsx';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const pad = (n: number) => String(n).padStart(2, '0');
const toStr = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m: m - 1, d };
};

export function DatePicker({ value, onChange, disabled, placeholder = 'Pilih tanggal' }: { value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string }) {
  const now = new Date();
  const init = value ? parse(value) : { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [view, setView] = useState({ y: init.y, m: init.m });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false));
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k, true);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k, true); };
  }, [open]);

  const shift = (n: number) => {
    const d = new Date(view.y, view.m + n, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const offset = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // minggu mulai Senin
  const total = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const today = toStr(now.getFullYear(), now.getMonth(), now.getDate());
  const label = value ? new Date(parse(value).y, parse(value).m, parse(value).d).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const pick = (v: string) => { onChange(v); setOpen(false); };

  return (
    <div ref={ref} className="relative">
      <button type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          if (value) { const p = parse(value); setView({ y: p.y, m: p.m }); }
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setAlignRight(rect.left + 296 > window.innerWidth);
          }
          setOpen(!open);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2.5 text-left text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-slate-50">
        <span className={label ? '' : 'text-slate-400'}>{label || placeholder}</span>
        <CalendarDays className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div role="dialog" aria-label="Pilih tanggal" onClick={(e) => e.preventDefault()} className={clsx('absolute z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white p-3 shadow-xl', alignRight ? 'right-0' : 'left-0')}>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Bulan sebelumnya" onClick={() => shift(-1)} className="rounded p-1.5 hover:bg-slate-100"><ChevronLeft className="size-4" /></button>
            <span className="text-sm font-semibold">{MONTHS[view.m]} {view.y}</span>
            <button type="button" aria-label="Bulan berikutnya" onClick={() => shift(1)} className="rounded p-1.5 hover:bg-slate-100"><ChevronRight className="size-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-muted">{DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const s = toStr(view.y, view.m, d);
              return (
                <button type="button" key={i} onClick={() => pick(s)} aria-label={s} aria-pressed={s === value}
                  className={clsx('mx-auto size-9 rounded-full text-sm hover:bg-indigo-50', s === value && '!bg-primary font-semibold text-white', s === today && s !== value && 'border border-primary text-primary')}>
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-sm">
            <button type="button" className="text-primary hover:underline" onClick={() => pick(today)}>Hari ini</button>
            {value && <button type="button" className="flex items-center gap-1 text-muted hover:text-danger" onClick={() => pick('')}><X className="size-3.5" />Hapus</button>}
          </div>
        </div>
      )}
    </div>
  );
}

