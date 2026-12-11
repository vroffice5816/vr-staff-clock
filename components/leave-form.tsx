'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { LEAVE_TYPES, NOTICE_LEAVE_TYPES } from '@/lib/labels';
import { fmtDate } from '@/lib/time';
import type { ActionState } from '@/lib/types';
import { field, ui } from '@/lib/ui';

/**
 * Leave form for staff (asks the admin) and admins (records it directly).
 * With noticeFrom set (staff only), vacation and personal leave can't start before that date.
 */
export function LeaveForm({
  action,
  submit,
  defaultDate,
  minDate,
  maxDate,
  noticeFrom,
  noticeDays,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  submit: string;
  defaultDate: string;
  minDate?: string;
  maxDate?: string;
  noticeFrom?: string;
  noticeDays?: number;
}) {
  const [type, setType] = useState('sick');
  const [length, setLength] = useState<'full' | 'part'>('full');
  const [start, setStart] = useState(defaultDate);
  const needsNotice = Boolean(noticeFrom) && NOTICE_LEAVE_TYPES.includes(type);
  const earliest = needsNotice ? noticeFrom : minDate;

  function changeType(next: string) {
    setType(next);
    // Jump to the first allowed day so the picker never shows a date that will be refused.
    if (noticeFrom && NOTICE_LEAVE_TYPES.includes(next) && start < noticeFrom) setStart(noticeFrom);
  }

  return (
    <ActionForm action={action} submit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={field.label} htmlFor="type">Type of leave</label>
          <select id="type" name="type" className={field.select} value={type} onChange={(e) => changeType(e.target.value)}>
            {Object.entries(LEAVE_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {needsNotice && noticeFrom && (
            <p className="mt-1 text-xs text-slate-500">
              Needs {noticeDays ?? ''} days’ notice: the earliest day is {fmtDate(noticeFrom)}. For anything sooner, talk to the admin.
            </p>
          )}
        </div>
        <fieldset>
          <legend className={field.label}>How long?</legend>
          <div className="flex gap-4 pt-2 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <input type="radio" name="length" value="full" checked={length === 'full'} onChange={() => setLength('full')} />
              Full day(s)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="length" value="part" checked={length === 'part'} onChange={() => setLength('part')} />
              Part of a day
            </label>
          </div>
        </fieldset>

        <div>
          <label className={field.label} htmlFor="start_date">{length === 'full' ? 'First day' : 'Day'}</label>
          <input id="start_date" name="start_date" type="date" required min={earliest} max={maxDate} value={start}
            onChange={(e) => setStart(e.target.value)} className={ui.input} />
        </div>
        {length === 'full' ? (
          <div>
            <label className={field.label} htmlFor="end_date">Last day</label>
            <input key={start} id="end_date" name="end_date" type="date" required min={start} max={maxDate} defaultValue={start}
              className={ui.input} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={field.label} htmlFor="from_time">From</label>
              <input id="from_time" name="from_time" type="time" required className={ui.input} />
            </div>
            <div>
              <label className={field.label} htmlFor="to_time">To</label>
              <input id="to_time" name="to_time" type="time" required className={ui.input} />
            </div>
          </div>
        )}
      </div>
      <div>
        <label className={field.label} htmlFor="reason">Reason</label>
        <textarea id="reason" name="reason" required maxLength={500} rows={2} className={ui.input}
          placeholder="e.g. Fever, doctor’s appointment, family trip" />
      </div>
    </ActionForm>
  );
}
