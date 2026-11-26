'use server';

import { redirect } from 'next/navigation';
import { isGoogleEnabled, isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { db } from '@/lib/supabase/admin';
import { finishSignIn, safeNext, siteOrigin } from '@/lib/sign-in';

export type LoginState = { step: 'email' | 'code'; email?: string; error?: string; info?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendCode(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isSupabaseConfigured) return { step: 'email', error: 'The app is not connected to Supabase yet.' };
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) return { step: 'email', error: 'Enter a valid email address.' };

  const { data: staff } = await db().from('staff').select('id, active').eq('email', email).maybeSingle();
  if (!staff?.active) {
    return { step: 'email', email, error: 'That email isn’t registered for the staff clock. Ask the office to add you.' };
  }

  // Sign-ups are switched off in Supabase, so staff need an Auth user before a code can
  // be sent. Create it here (an "already registered" error is fine).
  await db().auth.admin.createUser({ email, email_confirm: true });

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    return {
      step: 'email',
      email,
      error: error.status === 429 ? 'Too many codes requested. Wait a minute and try again.' : 'Couldn’t send the code. Try again shortly.',
    };
  }
  return { step: 'code', email, info: `We emailed a 6-digit code to ${email}.` };
}

export async function verifyCode(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const token = String(formData.get('code') ?? '').replace(/\s/g, '');
  if (!/^\d{6,10}$/.test(token)) return { step: 'code', email, error: 'Enter the code from the email.' };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error) return { step: 'code', email, error: 'That code is wrong or has expired. Request a new one.' };

  if (!(await finishSignIn())) return { step: 'email', error: 'That email isn’t registered for the staff clock.' };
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
