import { useEffect, useRef, useState } from 'react';
import { useMe } from '../AppContext';
import { watchEvents } from '../data/calendar';
import { syncShiftReminders, watchSpaceSettings, type SpaceSettings } from '../data/space';
import { addDaysIso } from '../lib/space';
import { isoOf } from '../lib/money';
import type { CalendarEvent } from '../data/types';

/** Keeps the automatic shift reminders in step with My week, in the background. */
export function SpaceSync() {
  const me = useMe();
  const today = isoOf(new Date());
  const [settings, setSettings] = useState<SpaceSettings | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const last = useRef('');
  useEffect(() => watchSpaceSettings(me.uid, setSettings), [me.uid]);
  useEffect(() => watchEvents(me.uid, true, today, addDaysIso(today, 8), setEvents, () => setEvents(null)), [me.uid, today]);
  useEffect(() => {
    if (!settings || !events) return;
    const days = events.filter((e) => e.kind === 'shift' || e.kind === 'off' || e.kind === 'leave').map((e) => ({ date: e.date, kind: e.kind, start: e.start, end: e.end, title: e.title }));
    const key = JSON.stringify([settings.shiftBefore, settings.shiftBeforeMin, settings.evening, settings.eveningAt, days, today]);
    if (key === last.current) return;
    const t = window.setTimeout(() => {
      last.current = key;
      syncShiftReminders(me.uid, settings, days).catch(() => {
        last.current = '';
      });
    }, 2500);
    return () => window.clearTimeout(t);
  }, [settings, events, me.uid, today]);
  return null;
}
