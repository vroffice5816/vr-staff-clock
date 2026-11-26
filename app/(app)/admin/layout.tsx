import { NavLinks } from '@/components/nav-links';
import { requireRole } from '@/lib/session';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole('admin');
  return (
    <div>
      <div className="mb-5 border-b border-slate-200 pb-2">
        <AdminNav />
      </div>
      {children}
    </div>
  );
}

function AdminNav() {
  return (
    <NavLinks
      exact
      links={[
        { href: '/admin/staff', label: 'Staff' },
        { href: '/admin/locations', label: 'Locations' },
        { href: '/admin/periods', label: 'Periods & holidays' },
        { href: '/admin/settings', label: 'Settings' },
        { href: '/admin/export', label: 'Export' },
      ]}
    />
  );
}
