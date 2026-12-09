'use server';

import { redirect } from 'next/navigation';
import { isGoogleEnabled, isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { finishSignIn, safeNext, siteOrigin } from '@/lib/sign-in';

export type LoginState = { email?: string; error?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInWithPassword(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isSupabaseConfigured) return { error: 'The app is not connected to Supabase yet.' };
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const rawPassword = formData.get('password');
  const password = typeof rawPassword === 'string' ? rawPassword : '';

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { email, error: 'Enter a valid email address.' };
  }
  if (!password) {
    return { email, error: 'Enter your password.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      email,
      error:
        error.status === 429
          ? 'Too many sign-in attempts. Wait a minute and try again.'
          : 'Invalid email or password.',
    };
  }

  if (!(await finishSignIn())) {
    return { email, error: 'That email isn’t registered for the staff clock. Ask the office to add you.' };
  }
  redirect(safeNext(formData.get('next')));
}

export async function googleSignIn(formData: FormData): Promise<void> {
  if (!isGoogleEnabled) redirect('/login');
  const next = safeNext(formData.get('next'));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect('/login?error=google');
  redirect(data.url);
}
