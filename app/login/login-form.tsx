'use client';

import { useActionState } from 'react';
import { googleSignIn, sendCode, verifyCode, type LoginState } from './actions';
import { ui } from '@/lib/ui';

export function LoginForm({ next, google }: { next: string; google: boolean }) {
  const [sent, send, sending] = useActionState<LoginState, FormData>(sendCode, { step: 'email' });
  const [checked, check, checking] = useActionState<LoginState, FormData>(verifyCode, { step: 'code' });

  const onCodeStep = sent.step === 'code' && checked.step !== 'email';
  const error = onCodeStep ? checked.error : (checked.step === 'email' ? checked.error : undefined) ?? sent.error;

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{error}</div>
      )}

      {!onCodeStep ? (
        <>
          {google && (
            <>
              <form action={googleSignIn}>
                <input type="hidden" name="next" value={next} />
                <button type="submit" className={`${ui.btnSecondary} w-full py-2.5`}>
                  <GoogleIcon /> Continue with Google
                </button>
              </form>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
              </div>
            </>
          )}
          <form action={send} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input id="email" name="email" type="email" required autoComplete="email" defaultValue={sent.email}
                placeholder="you@example.com" className={ui.input} />
            </div>
            <button type="submit" disabled={sending} className={`${ui.btnPrimary} w-full py-2.5`}>
              {sending ? 'Sending…' : 'Email me a code'}
            </button>
          </form>
        </>
      ) : (
        <form action={check} className="space-y-4">
          {sent.info && <p className="text-sm text-slate-600">{sent.info}</p>}
          <input type="hidden" name="email" value={sent.email} />
          <input type="hidden" name="next" value={next} />
          <div>
            <label htmlFor="code" className="mb-1 block text-sm font-medium text-slate-700">Code</label>
            <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={10}
              className={`${ui.input} text-center text-2xl tracking-[0.4em]`} autoFocus />
          </div>
          <button type="submit" disabled={checking} className={`${ui.btnPrimary} w-full py-2.5`}>
            {checking ? 'Checking…' : 'Sign in'}
          </button>
          <button type="button" onClick={() => window.location.reload()} className={`${ui.btnGhost} w-full`}>
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.1 14.7 2.1 12 2.1 6.5 2.1 2.1 6.5 2.1 12s4.4 9.9 9.9 9.9c5.7 0 9.5-4 9.5-9.7 0-.7-.1-1.2-.2-1.7H12z" />
    </svg>
  );
}
