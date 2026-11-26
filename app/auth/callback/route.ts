import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { finishSignIn, safeNext } from '@/lib/sign-in';

/** Google sign-in returns here with a one-time code. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  if (!code) return NextResponse.redirect(new URL('/login?error=google', request.url));

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL('/login?error=google', request.url));

  if (!(await finishSignIn())) return NextResponse.redirect(new URL('/login?error=not_staff', request.url));
  return NextResponse.redirect(new URL(next, request.url));
}
