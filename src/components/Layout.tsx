import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Icon } from './ui';
import { useAppData } from '../state/AppData';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'home', end: true },
  { to: '/latihan', label: 'Mulai Latihan', short: 'Latihan', icon: 'play' },
  // Disembunyikan sementara:
  // { to: '/bank-soal', label: 'Bank Soal', short: 'Bank', icon: 'book' },
  { to: '/riwayat', label: 'Riwayat', icon: 'history' },
  { to: '/statistik', label: 'Statistik', icon: 'chart' },
  { to: '/pengaturan', label: 'Pengaturan', icon: 'settings' },
] as const;

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-400 text-navy-900">
        <Icon name="check" className="h-5 w-5" strokeWidth={3} />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-extrabold tracking-tight text-white">SKD Practice</span>
        <span className="block text-xs font-medium text-navy-200">Center</span>
      </span>
    </Link>
  );
}

function ActiveSessionBanner() {
  const { activeSession } = useAppData();
  const loc = useLocation();
  if (!activeSession || loc.pathname.startsWith('/ujian')) return null;
  return (
    <div className="border-b border-accent-300 bg-accent-50 px-4 py-2.5 text-sm text-navy-900 lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <Icon name="clock" className="h-4 w-4" /> Ada ujian yang sedang berjalan ({activeSession.total_questions} soal).
        </span>
        <Link to={`/ujian/${activeSession.id}`} className="btn-primary px-3 py-1.5 text-xs">
          Lanjutkan Ujian
        </Link>
      </div>
    </div>
  );
}

export function Layout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  const navLinkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
      isActive ? 'bg-white/10 text-white shadow-[inset_3px_0_0_var(--color-accent-400)]' : 'text-navy-100 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-navy-800 px-4 py-6 lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <nav className="mt-8 flex flex-col gap-1">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={'end' in n} className={navLinkCls}>
              <Icon name={n.icon} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto rounded-xl bg-white/5 p-3 text-xs leading-relaxed text-navy-200">Latihan SKD CPNS dengan sistem CAT. Data progres tersimpan di perangkat ini.</div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-navy-800 px-4 py-3 lg:hidden">
        <Brand />
        <button className="rounded-lg p-2 text-white hover:bg-white/10" onClick={() => setOpen(true)} aria-label="Buka menu">
          <Icon name="menu" />
        </button>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setOpen(false)} />
          <div className="fade-in absolute inset-y-0 right-0 flex w-72 flex-col bg-navy-800 p-4">
            <div className="flex items-center justify-between">
              <Brand />
              <button className="rounded-lg p-2 text-white hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Tutup menu">
                <Icon name="close" />
              </button>
            </div>
            <nav className="mt-6 flex flex-col gap-1">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={'end' in n} className={navLinkCls}>
                  <Icon name={n.icon} />
                  {n.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      )}

      <ActiveSessionBanner />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <Outlet />
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.slice(0, 5).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={'end' in n}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-navy-800' : 'text-slate-400'}`}
          >
            {({ isActive }) => (
              <>
                <span className={`rounded-full px-3 py-0.5 ${isActive ? 'bg-accent-100' : ''}`}>
                  <Icon name={n.icon} />
                </span>
                {'short' in n ? n.short : n.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function EmptyBank({ compact = false }: { compact?: boolean }) {
  const { bank, reloadBank } = useAppData();
  const msg =
    bank.status === 'error'
      ? `File bank soal tidak dapat dibaca (${bank.error ?? 'format tidak valid'}).`
      : bank.status === 'empty'
        ? 'File bank soal ditemukan, tetapi belum berisi soal.'
        : 'File public/data/questions.json belum tersedia.';
  return (
    <div className={`card flex flex-col items-center text-center ${compact ? 'p-6' : 'p-10'}`}>
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-100 text-navy-800">
        <Icon name="book" className="h-7 w-7" />
      </span>
      <h2 className="mt-4 text-lg font-bold text-navy-900">Bank soal belum diimpor</h2>
      <p className="mt-1 max-w-md text-sm text-slate-500">{msg} Soal akan muncul otomatis setelah proses impor dari PDF sumber selesai.</p>
      <button className="btn-outline mt-5" onClick={() => void reloadBank()}>
        <Icon name="refresh" className="h-4 w-4" /> Muat ulang bank soal
      </button>
    </div>
  );
}
