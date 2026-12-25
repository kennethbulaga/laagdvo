import type { EventRecord } from '@/lib/events-schema';

export const WHEN_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'today', label: 'Today' },
  { value: 'weekend', label: 'This Weekend' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'recurring', label: 'Recurring' },
] as const;

export type WhenFilter = (typeof WHEN_FILTERS)[number]['value'];

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Shifts an epoch timestamp into Asia/Manila wall-clock UTC fields (no DST in PH). */
export function getManilaWallParts(ms: number) {
  const shifted = new Date(ms + MANILA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(), // 0 = Sun .. 6 = Sat
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function manilaStartOfDayMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month, day, 0, 0, 0, 0) - MANILA_OFFSET_MS;
}

/** Returns [startMs, endMs] for Today or This Weekend (Fri 17:00 -> Sun 23:59:59) in Asia/Manila. */
export function getManilaWindow(
  when: 'today' | 'weekend',
  nowMs: number = Date.now(),
): { startMs: number; endMs: number; weekdays: number[] } {
  const p = getManilaWallParts(nowMs);
  const todayStart = manilaStartOfDayMs(p.year, p.month, p.day);

  if (when === 'today') {
    return {
      startMs: todayStart,
      endMs: todayStart + DAY_MS - 1,
      weekdays: [p.weekday],
    };
  }

  // Weekend = upcoming (or current) Friday 17:00 through Sunday 23:59:59 Manila time
  const daysToFriday = p.weekday === 0 ? -2 : p.weekday === 6 ? -1 : 5 - p.weekday;
  const fridayStart = todayStart + daysToFriday * DAY_MS;
  const startMs = fridayStart + 17 * 60 * 60 * 1000;
  const endMs = fridayStart + 3 * DAY_MS - 1; // Sunday 23:59:59.999
  return { startMs, endMs, weekdays: [5, 6, 0] };
}

export function matchesWhenFilter(
  event: Pick<EventRecord, 'start_at' | 'end_at' | 'is_recurring' | 'recurrence_days'>,
  when: WhenFilter,
  nowMs: number = Date.now(),
): boolean {
  const startMs = Date.parse(event.start_at);
  const endMs = Date.parse(event.end_at);

  if (when === 'recurring') {
    return event.is_recurring;
  }

  if (when === 'all') {
    return event.is_recurring || endMs >= nowMs;
  }

  if (when === 'ongoing') {
    if (event.is_recurring) {
      const todayWeekday = getManilaWallParts(nowMs).weekday;
      return (event.recurrence_days ?? []).includes(todayWeekday);
    }
    return startMs <= nowMs && endMs >= nowMs;
  }

  if (when === 'upcoming') {
    if (event.is_recurring) return false;
    const todayWindow = getManilaWindow('today', nowMs);
    return startMs > todayWindow.endMs;
  }

  const window = getManilaWindow(when, nowMs);
  if (event.is_recurring) {
    const days = event.recurrence_days ?? [];
    return window.weekdays.some((d) => days.includes(d));
  }

  // Interval overlap: multi-day events remain visible on Day 2+
  return startMs <= window.endMs && endMs >= window.startMs;
}

export type PinPriorityTier = 'active' | 'upcoming' | 'recurring';

/** 3-tier map pin hierarchy: happening now / within 7 days > far-future upcoming > recurring staples. */
export function getPinPriorityTier(
  event: Pick<EventRecord, 'start_at' | 'end_at' | 'is_recurring'>,
  nowMs: number = Date.now(),
): PinPriorityTier {
  if (event.is_recurring) return 'recurring';
  const startMs = Date.parse(event.start_at);
  if (startMs > nowMs + 7 * DAY_MS) return 'upcoming';
  return 'active';
}

export function isFreeEntry(entryFee: string): boolean {
  return entryFee.trim().toLowerCase().startsWith('free');
}

export function isEventOngoingNow(
  event: Pick<EventRecord, 'start_at' | 'end_at' | 'is_recurring'>,
  nowMs: number = Date.now(),
): boolean {
  if (event.is_recurring) return false;
  return Date.parse(event.start_at) <= nowMs && Date.parse(event.end_at) >= nowMs;
}

/**
 * Sorts published events by proximity to nowMs (Asia/Manila):
 * today's events (live now & later today by start time) -> ongoing multi-day (ending soonest)
 * -> upcoming (starting soonest) -> recurring -> expired (most recently ended).
 */
export function comparePublishedByProximity(
  a: Pick<EventRecord, 'title' | 'start_at' | 'end_at' | 'is_recurring'>,
  b: Pick<EventRecord, 'title' | 'start_at' | 'end_at' | 'is_recurring'>,
  nowMs: number = Date.now(),
): number {
  const nowParts = getManilaWallParts(nowMs);
  const todayStart = manilaStartOfDayMs(
    nowParts.year,
    nowParts.month,
    nowParts.day,
  );
  const todayEnd = todayStart + DAY_MS - 1;

  const rank = (e: typeof a) => {
    if (e.is_recurring) return 3;
    const start = Date.parse(e.start_at);
    const end = Date.parse(e.end_at);
    if (end < nowMs) return 4;
    // Starts today (live or later today) or an overnight <24h event still live now
    if (
      (start >= todayStart && start <= todayEnd) ||
      (start <= nowMs && end - start < DAY_MS)
    ) {
      return 0;
    }
    if (start < todayStart) return 1;
    return 2;
  };

  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;

  if (ra === 0) {
    return (
      Date.parse(a.start_at) - Date.parse(b.start_at) ||
      Date.parse(a.end_at) - Date.parse(b.end_at) ||
      a.title.localeCompare(b.title)
    );
  }
  if (ra === 1) {
    return (
      Date.parse(a.end_at) - Date.parse(b.end_at) ||
      Date.parse(b.start_at) - Date.parse(a.start_at) ||
      a.title.localeCompare(b.title)
    );
  }
  if (ra === 2) {
    return (
      Date.parse(a.start_at) - Date.parse(b.start_at) ||
      Date.parse(a.end_at) - Date.parse(b.end_at) ||
      a.title.localeCompare(b.title)
    );
  }
  if (ra === 3) {
    return a.title.localeCompare(b.title);
  }
  return Date.parse(b.end_at) - Date.parse(a.end_at);
}

export interface ExpiryBadgeInfo {
  label: string;
  urgent: boolean;
  untilText: string;
}

/**
 * Computes a Manila-timezone status/expiry cue for non-recurring events:
 * - 1-day: HAPPENING NOW (live), TODAY (later today), or empty before event day.
 * - Multi-day: TODAY (starts later today), LAST DAY! / ENDS IN Xd / UNTIL <date> once started, or empty before start day.
 */
export function getEventExpiryInfo(
  event: Pick<EventRecord, 'start_at' | 'end_at' | 'is_recurring'>,
  nowMs: number = Date.now(),
): ExpiryBadgeInfo | null {
  if (event.is_recurring) return null;

  const startMs = Date.parse(event.start_at);
  const endMs = Date.parse(event.end_at);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < nowMs) {
    return null;
  }

  const nowParts = getManilaWallParts(nowMs);
  const startParts = getManilaWallParts(startMs);
  const endParts = getManilaWallParts(endMs);

  const nowDayStart = manilaStartOfDayMs(
    nowParts.year,
    nowParts.month,
    nowParts.day,
  );
  const startDayStart = manilaStartOfDayMs(
    startParts.year,
    startParts.month,
    startParts.day,
  );
  const endDayStart = manilaStartOfDayMs(
    endParts.year,
    endParts.month,
    endParts.day,
  );
  const untilDate = `${SHORT_MONTHS[endParts.month]} ${endParts.day}`;
  const untilText = `Auto-expires after ${untilDate}, ${endParts.year} · ${formatManilaTime(endParts.hour, endParts.minute)} (PH)`;

  const isMultiDay = startDayStart !== endDayStart;
  const hasStarted = startMs <= nowMs;

  if (!isMultiDay) {
    if (hasStarted) {
      return { label: 'HAPPENING NOW', urgent: false, untilText };
    }
    if (startDayStart === nowDayStart) {
      return { label: 'TODAY', urgent: false, untilText };
    }
    return { label: '', urgent: false, untilText };
  }

  if (!hasStarted) {
    if (startDayStart === nowDayStart) {
      return { label: 'TODAY', urgent: false, untilText };
    }
    return { label: '', urgent: false, untilText };
  }

  const daysLeft = Math.round((endDayStart - nowDayStart) / DAY_MS);
  if (daysLeft === 0) {
    return { label: 'LAST DAY!', urgent: true, untilText };
  }
  if (daysLeft > 0 && daysLeft <= 3) {
    return {
      label: `ENDS IN ${daysLeft}D`,
      urgent: true,
      untilText,
    };
  }
  return { label: `UNTIL ${untilDate.toUpperCase()}`, urgent: false, untilText };
}

function formatManilaTime(hour: number, minute: number): string {
  if (hour === 0 && minute === 0) return '12:00 MN';
  if (hour === 12 && minute === 0) return '12:00 NN';
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const mm = String(minute).padStart(2, '0');
  return `${h12}:${mm} ${suffix}`;
}

function formatRecurrenceDays(days: readonly number[] | null): string {
  if (!days || days.length === 0) return 'Weekly';
  const unique = [...new Set(days)];
  if (unique.length === 7) return 'Daily';
  if (unique.length === 1) {
    const day = unique[0];
    return day !== undefined && SHORT_DAYS[day]
      ? `Every ${SHORT_DAYS[day]}`
      : 'Weekly';
  }
  if (
    unique.length === 3 &&
    unique.includes(5) &&
    unique.includes(6) &&
    unique.includes(0)
  ) {
    return 'Fri–Sun';
  }
  if (unique.length === 2 && unique.includes(6) && unique.includes(0)) {
    return 'Sat–Sun';
  }
  if (unique.length === 2 && unique.includes(5) && unique.includes(6)) {
    return 'Fri–Sat';
  }
  return unique.map((d) => SHORT_DAYS[d]).join(', ');
}

export function formatEventSchedule(
  event: Pick<EventRecord, 'start_at' | 'end_at' | 'is_recurring' | 'recurrence_days'>,
): string {
  const s = getManilaWallParts(Date.parse(event.start_at));
  const e = getManilaWallParts(Date.parse(event.end_at));
  const timeRange = `${formatManilaTime(s.hour, s.minute)} – ${formatManilaTime(e.hour, e.minute)}`;

  if (event.is_recurring) {
    return `${formatRecurrenceDays(event.recurrence_days)} · ${timeRange}`;
  }

  const sameDay = s.year === e.year && s.month === e.month && s.day === e.day;
  if (sameDay) {
    return `${SHORT_MONTHS[s.month]} ${s.day} · ${timeRange}`;
  }

  const sameMonth = s.year === e.year && s.month === e.month;
  if (sameMonth) {
    return `${SHORT_MONTHS[s.month]} ${s.day}–${e.day} · ${timeRange}`;
  }

  return `${SHORT_MONTHS[s.month]} ${s.day} – ${SHORT_MONTHS[e.month]} ${e.day} · ${timeRange}`;
}
