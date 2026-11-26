'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { REQUEST_TYPES } from '@/lib/labels';
import { field, ui } from '@/lib/ui';
import { submitRequest } from './actions';

type P = { id: string; work_date: string; kind: string; time: string };

export function RequestForm({ punches, defaultDate, minDate, maxDate }: { punches: P[]; defaultDate: string; minDate: string; maxDate: string }) {
  const [type, setType] = useState('missing_out');
  const [date, setDate] = useState(defaultDate);
  const dayPunches = punches.filter((p) => p.work_date === date);
  const needsTime = type === 'missing_in' || type === 'missing_out';
  const needsTarget = type === 'void' || type === 'missing_in';

  return (
    <ActionForm action={submitRequest} submit="Send request">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={field.label} htmlFor="type">What needs fixing?</label>
          <select id="type" name="type" className={field.select} value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(REQUEST_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className={field.label} htmlFor="date">Day</label>
          <input id="date" name="date" type="date" required min={minDate} max={maxDate} value={date}
            onChange={(e) => setDate(e.target.value)} className={ui.input} />
        </div>
        {needsTime && (
          <div>
            <label className={field.label} htmlFor="time">Actual time</label>
            <input id="time" name="time" type="time" required className={ui.input} />
          </div>
        )}
        {needsTarget && (
          <div>
            <label className={field.label} htmlFor="target">
              {type === 'void' ? 'Punch to remove' : 'Late clock-in to replace (optional)'}
            </label>
            <select id="target" name="target" className={field.select} required={type === 'void'} defaultValue="">
              <option value="">{dayPunches.length ? '—' : 'No punches that day'}</option>
              {dayPunches.map((p) => <option key={p.id} value={p.id}>{p.kind === 'in' ? 'In' : 'Out'} at {p.time}</option>)}
            </select>
          </div>
        )}
      </div>
      <div>
        <label className={field.label} htmlFor="reason">Reason</label>
        <textarea id="reason" name="reason" required maxLength={500} rows={2} className={ui.input}
          placeholder="e.g. Forgot to scan on the way out after pickup duty" />
      </div>
    </ActionForm>
  );
}
