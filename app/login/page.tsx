import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BrandLogo } from '@/components/brand-logo';
import { NotConfigured } from '@/components/not-configured';
import { APP_NAME, SCHOOL_NAME } from '@/lib/config';
import { isGoogleEnabled, isSupabaseConfigured } from '@/lib/env';
import { getStaff } from '@/lib/session';
import { safeNext } from '@/lib/sign-in';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

const ERRORS: Record<string, string> = {
  google: 'Google sign-in didn’t work. Try again or sign in with your email and password.',
  not_staff: 'That Google account isn’t registered for the staff clock. Use the email the office has on file.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  if (!isSupabaseConfigured) return <NotConfigured />;
  const { next, error } = await searchParams;
  if (await getStaff()) redirect(safeNext(next));

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <BrandLogo className="mx-auto mb-4 h-20 w-20" />
          <h1 className="text-xl font-bold text-slate-900">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-slate-600">{SCHOOL_NAME}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {error && ERRORS[error] && (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
              {ERRORS[error]}
            </div>
          )}
          <LoginForm next={safeNext(next)} google={isGoogleEnabled} />
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">Trouble signing in? Contact the school office.</p>
      </div>
    </div>
  );
}
