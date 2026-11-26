'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLinks({ links, exact = false }: { links: { href: string; label: string }[]; exact?: boolean }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto">
      {links.map((l) => {
        const active = exact
          ? path.startsWith(l.href)
          : l.href === '/' ? path === '/' : path.startsWith(l.href.split('/').slice(0, 2).join('/'));
        return (
          <Link key={l.href} href={l.href}
            className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium ${active ? 'bg-emerald-50 text-emerald-900' : 'text-slate-600 hover:bg-slate-100'}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
