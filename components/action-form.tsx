'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/lib/types';
import { ui } from '@/lib/ui';

/**
 * A form that posts to a Server Action and shows its success or error message inline.
 * The action returns { ok } or { error }.
 */
export function ActionForm({
  action,
  children,
  submit,
  className = 'space-y-3',
  buttonClass = ui.btnPrimary,
  confirm,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  submit: string;
  className?: string;
  buttonClass?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? 'Working…' : submit}
        </button>
        {state?.error && <span role="alert" className="text-sm font-medium text-red-700">{state.error}</span>}
        {state?.ok && <span role="status" className="text-sm font-medium text-emerald-700">{state.ok}</span>}
      </div>
    </form>
  );
}
