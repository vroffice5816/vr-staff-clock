import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';
import { NotConfigured } from '@/components/not-configured';
import { NavLinks } from '@/components/nav-links';
import { APP_NAME } from '@/lib/config';
import { isSupabaseConfigured } from '@/lib/env';
import { requireStaff } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) return <NotConfigured />;
  const staff = await requireStaff();

  const links =
    staff.role === 'admin'
      ? [
          { href: '/manage', label: 'Manage' },
          { href: '/admin/staff', label: 'Admin' },
        ]
      : [
          { href: '/', label: 'Home' },
          { href: '/hours', label: 'My punches' },
          { href: '/requests', label: 'Fix a punch' },
          { href: '/leave', label: 'Leave' },
        ];

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo className="h-8 w-8" />
            <span className="hidden text-sm font-bold text-slate-900 sm:inline">{APP_NAME}</span>
          </Link>
          <NavLinks links={links} />
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 md:inline">{staff.full_name}</span>
            <form action="/auth/signout" method="post">
              <button className="text-sm font-medium text-slate-500 hover:text-slate-900">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
