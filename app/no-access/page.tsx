import { BrandLogo } from '@/components/brand-logo';
import { ui } from '@/lib/ui';

export default function NoAccess() {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className={ui.centeredCard}>
        <BrandLogo className="mb-4 h-14 w-14" />
        <h1 className="text-xl font-bold text-slate-900">No staff account</h1>
        <p className="mt-2 text-sm text-slate-600">
          You’re signed in, but this email isn’t set up as active staff. Ask the office to add you, then sign in again.
        </p>
        <form action="/auth/signout" method="post" className="mt-6">
          <button className={ui.btnSecondary}>Sign out</button>
        </form>
      </div>
    </div>
  );
}
