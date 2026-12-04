'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/auth-context';
import { useCart } from '@/lib/cart-context';

const links = [
  { href: '/hizmetlerimiz', label: 'Hizmetlerimiz' },
  { href: '/portfolyo', label: 'Portföy' },
  { href: '/hakkimizda', label: 'Hakkımızda' },
  { href: '/dilek-ve-oneri', label: 'İletişim' },
  { href: '/panel', label: 'Müşteri Paneli' },
];

const navText = 'text-xs uppercase tracking-[0.15em] text-white/70 transition hover:text-paper';

// "Müşteri Paneli" alt maddeleri: müşteriye ve yöneticiye göre farklı.
function panelLinks(isAdmin: boolean) {
  return isAdmin
    ? [
        { href: '/panel', label: 'Müşteriler ve dosyalar', hint: 'Yüklenenler, teslim videoları' },
        { href: '/yonetim?tab=panel', label: 'Bekleyen istekler', hint: 'Yükleme izni onayı' },
      ]
    : [
        { href: '/panel', label: 'Dosya yükle', hint: 'Ham çekimlerinizi gönderin' },
        { href: '/panel?tab=teslim', label: 'Teslim edilen videolar', hint: 'İzle, onayla veya düzeltme iste' },
      ];
}

function PanelMenu() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (!user) return <Link href="/panel" className={navText}>Müşteri Paneli</Link>;
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';
  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(true);
  };
  const hide = () => {
    timer.current = setTimeout(() => setOpen(false), 150);
  };
  return (
    <div className="relative" onMouseEnter={show} onMouseLeave={hide}>
      <Link href="/panel" className={`${navText} flex items-center gap-1`} onFocus={show}>
        Müşteri Paneli <span className="text-[9px]">▾</span>
      </Link>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.15 }}
            className="absolute left-1/2 top-full z-20 w-64 -translate-x-1/2 pt-3"
          >
            <div className="rounded-2xl bg-surface-card p-2 shadow-2xl shadow-black/50">
              {panelLinks(isAdmin).map((l) => (
                <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 transition hover:bg-white/5">
                  <span className="block text-sm text-paper">{l.label}</span>
                  <span className="block text-xs text-white/40">{l.hint}</span>
                </Link>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
const menuItem = 'block w-full rounded-xl px-3 py-2 text-left text-sm text-white/70 transition hover:bg-white/5 hover:text-paper';

function ProfileMenu() {
  const { user, logout } = useAuth();
  const { items } = useCart();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!user) return null;
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} className={`flex items-center gap-2 ${navText}`} aria-expanded={open}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-500/20 text-sm text-paper">
          {user.name?.charAt(0).toUpperCase()}
        </span>
        <span className="max-w-[8rem] truncate normal-case tracking-normal">{user.name}</span>
        <span className="text-[10px]">▾</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            className="absolute right-0 top-full z-20 mt-3 w-52 rounded-2xl bg-surface-card p-2"
          >
            <Link href="/hesabim/profil" onClick={() => setOpen(false)} className={menuItem}>Profilim</Link>
            <Link href="/hesabim/profil#promosyon" onClick={() => setOpen(false)} className={menuItem}>Promosyon Kodu</Link>
            <Link href="/sepet" onClick={() => setOpen(false)} className={menuItem}>
              Sepetim{items.length > 0 && ` (${items.length})`}
            </Link>
            {isAdmin && (
              <Link href="/yonetim" onClick={() => setOpen(false)} className={menuItem}>Yönetim Paneli</Link>
            )}
            <button onClick={() => { setOpen(false); logout(); }} className={`${menuItem} text-white/50`}>
              Çıkış Yap
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const { items } = useCart();
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-50">
      <div className="container-page flex h-20 items-center justify-between gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Image src="/pm-logo.png" alt="Proces Media" width={26} height={26} className="rounded-md" priority />
          <span className="font-display text-sm font-semibold uppercase tracking-[0.2em]">Proces Media</span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {links.map((link) =>
            link.href === '/panel' ? (
              <PanelMenu key={link.href} />
            ) : (
              <Link key={link.href} href={link.href} className={navText}>{link.label}</Link>
            )
          )}
        </nav>

        <div className="hidden shrink-0 items-center gap-5 md:flex">
          {user ? (
            <ProfileMenu />
          ) : (
            <>
              <Link href="/giris" className={navText}>Giriş Yap</Link>
              <Link href="/kayit" className="btn-noir !px-5 !py-2.5 text-xs uppercase tracking-[0.15em]">Kayıt Ol</Link>
            </>
          )}
        </div>

        <button className="text-paper md:hidden" onClick={() => setOpen((v) => !v)} aria-label="Menüyü aç/kapat">
          <motion.div animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.2 }}>
            {open ? '✕' : '☰'}
          </motion.div>
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden bg-surface md:hidden"
          >
            <div className="container-page flex flex-col gap-4 pb-6 pt-2">
              {links.map((link) => (
                <Link key={link.href} href={link.href} onClick={close} className="text-white/80">{link.label}</Link>
              ))}
              {user &&
                panelLinks(user.role === 'admin' || user.role === 'super_admin').map((l) => (
                  <Link key={l.href} href={l.href} onClick={close} className="-mt-2 pl-4 text-sm text-white/50">
                    ↳ {l.label}
                  </Link>
                ))}
              <div className="border-t border-white/10" />
              {user ? (
                <>
                  <Link href="/hesabim/profil" onClick={close} className="text-white/80">Profilim</Link>
                  <Link href="/hesabim/profil#promosyon" onClick={close} className="text-white/80">Promosyon Kodu</Link>
                  <Link href="/sepet" onClick={close} className="text-white/80">Sepetim ({items.length})</Link>
                  {(user.role === 'admin' || user.role === 'super_admin') && (
                    <Link href="/yonetim" onClick={close} className="text-white/80">Yönetim Paneli</Link>
                  )}
                  <button onClick={() => { close(); logout(); }} className="text-left text-white/50">Çıkış Yap</button>
                </>
              ) : (
                <>
                  <Link href="/giris" onClick={close} className="text-white/80">Giriş Yap</Link>
                  <Link href="/kayit" onClick={close} className="text-white/80">Kayıt Ol</Link>
                </>
              )}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
