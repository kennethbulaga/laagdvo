import { describe, expect, it } from 'vitest';
import {
  comparePublishedByProximity,
  formatEventSchedule,
  getEventExpiryInfo,
  getManilaWallParts,
  getManilaWindow,
  isEventOngoingNow,
  isFreeEntry,
  matchesWhenFilter,
} from '@/lib/manila-time';

describe('manila-time (Asia/Manila UTC+8)', () => {
  it('shifts UTC timestamps past 16:00Z into the next Manila calendar day', () => {
    // 2026-12-23T16:30:00Z === 2026-12-24 00:30 PH (Thursday)
    const parts = getManilaWallParts(Date.parse('2026-12-23T16:30:00Z'));
    expect(parts).toEqual({
      year: 2026,
      month: 11, // December (0-indexed)
      day: 24,
      weekday: 4,
      hour: 0,
      minute: 30,
    });
  });

  it('computes This Weekend window from Fri 17:00 to Sun 23:59:59.999 PH', () => {
    // Wednesday Dec 23, 2026 10:00 PH
    const wedMs = Date.parse('2026-12-23T10:00:00+08:00');
    const win = getManilaWindow('weekend', wedMs);
    expect(win.startMs).toBe(Date.parse('2026-12-25T17:00:00+08:00'));
    expect(win.endMs).toBe(Date.parse('2026-12-27T23:59:59.999+08:00'));
    expect(win.weekdays).toEqual([5, 6, 0]);

    // Sunday Dec 27, 2026 12:00 PH still anchors to the same weekend
    const sunMs = Date.parse('2026-12-27T12:00:00+08:00');
    const sunWin = getManilaWindow('weekend', sunMs);
    expect(sunWin.startMs).toBe(win.startMs);
    expect(sunWin.endMs).toBe(win.endMs);
  });

  it('matches multi-day overlap, recurring weekdays, and hides expired one-offs', () => {
    const nowMs = Date.parse('2026-12-23T18:00:00+08:00'); // Wednesday

    const multiDay = {
      start_at: '2026-12-01T16:30:00+08:00',
      end_at: '2027-01-03T22:30:00+08:00',
      is_recurring: false,
      recurrence_days: null,
    };
    const expired = {
      start_at: '2026-12-10T10:00:00+08:00',
      end_at: '2026-12-10T18:00:00+08:00',
      is_recurring: false,
      recurrence_days: null,
    };
    const sundayRun = {
      start_at: '2026-01-04T04:00:00+08:00',
      end_at: '2026-01-04T08:00:00+08:00',
      is_recurring: true,
      recurrence_days: [0], // Sun only
    };

    expect(matchesWhenFilter(multiDay, 'all', nowMs)).toBe(true);
    expect(matchesWhenFilter(multiDay, 'today', nowMs)).toBe(true);
    expect(matchesWhenFilter(multiDay, 'weekend', nowMs)).toBe(true);
    expect(matchesWhenFilter(multiDay, 'ongoing', nowMs)).toBe(true);
    expect(matchesWhenFilter(multiDay, 'recurring', nowMs)).toBe(false);

    expect(matchesWhenFilter(expired, 'all', nowMs)).toBe(false);
    expect(matchesWhenFilter(expired, 'today', nowMs)).toBe(false);

    expect(matchesWhenFilter(sundayRun, 'all', nowMs)).toBe(true);
    expect(matchesWhenFilter(sundayRun, 'recurring', nowMs)).toBe(true);
    expect(matchesWhenFilter(sundayRun, 'weekend', nowMs)).toBe(true);
    expect(matchesWhenFilter(sundayRun, 'today', nowMs)).toBe(false);
    expect(matchesWhenFilter(sundayRun, 'ongoing', nowMs)).toBe(false);
  });

  it('computes urgency and status labels accurately for 1-day and multi-day events in PH time', () => {
    const nowMs = Date.parse('2026-12-23T14:00:00+08:00');

    // Multi-day ongoing events get expiry cues
    const multiDayEndsToday = {
      start_at: '2026-12-20T10:00:00+08:00',
      end_at: '2026-12-23T22:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(multiDayEndsToday, nowMs)).toMatchObject({
      label: 'LAST DAY!',
      urgent: true,
    });

    const multiDayEndsInTwoDays = {
      start_at: '2026-12-01T16:00:00+08:00',
      end_at: '2026-12-25T22:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(multiDayEndsInTwoDays, nowMs)).toMatchObject({
      label: 'ENDS IN 2D',
      urgent: true,
    });

    const multiDayLater = {
      start_at: '2026-12-01T16:30:00+08:00',
      end_at: '2027-01-03T22:30:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(multiDayLater, nowMs)).toMatchObject({
      label: 'UNTIL JAN 3',
      urgent: false,
    });

    // Multi-day event that hasn't started yet gets TODAY (if starting later today) or no badge
    const multiDayStartsLaterToday = {
      start_at: '2026-12-23T18:00:00+08:00',
      end_at: '2026-12-25T22:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(multiDayStartsLaterToday, nowMs)).toMatchObject({
      label: 'TODAY',
      urgent: false,
    });

    const multiDayStartsTomorrow = {
      start_at: '2026-12-24T10:00:00+08:00',
      end_at: '2026-12-25T22:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(multiDayStartsTomorrow, nowMs)).toMatchObject({
      label: '',
      urgent: false,
    });

    // 1-day events never get LAST DAY! or ENDS IN Xd
    const singleDayLiveNow = {
      start_at: '2026-12-23T10:00:00+08:00',
      end_at: '2026-12-23T21:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(singleDayLiveNow, nowMs)).toMatchObject({
      label: 'HAPPENING NOW',
      urgent: false,
    });

    const singleDayLaterToday = {
      start_at: '2026-12-23T18:00:00+08:00',
      end_at: '2026-12-23T21:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(singleDayLaterToday, nowMs)).toMatchObject({
      label: 'TODAY',
      urgent: false,
    });

    const singleDayInTwoDays = {
      start_at: '2026-12-25T18:00:00+08:00',
      end_at: '2026-12-25T21:00:00+08:00',
      is_recurring: false,
    };
    expect(getEventExpiryInfo(singleDayInTwoDays, nowMs)).toMatchObject({
      label: '',
      urgent: false,
    });

    expect(
      getEventExpiryInfo({ ...multiDayEndsToday, is_recurring: true }, nowMs),
    ).toBeNull();
    expect(isEventOngoingNow(multiDayEndsToday, nowMs)).toBe(true);
    expect(
      isEventOngoingNow({ ...multiDayEndsToday, is_recurring: true }, nowMs),
    ).toBe(false);
  });

  it('formats PH schedules including midnight, noon, ranges, and recurring days', () => {
    expect(
      formatEventSchedule({
        start_at: '2026-12-01T17:00:00+08:00',
        end_at: '2026-12-02T00:00:00+08:00',
        is_recurring: true,
        recurrence_days: [0, 1, 2, 3, 4, 5, 6],
      }),
    ).toBe('Daily · 5:00 PM – 12:00 MN');

    expect(
      formatEventSchedule({
        start_at: '2026-12-01T12:00:00+08:00',
        end_at: '2026-12-01T18:00:00+08:00',
        is_recurring: false,
        recurrence_days: null,
      }),
    ).toBe('Dec 1 · 12:00 NN – 6:00 PM');

    expect(
      formatEventSchedule({
        start_at: '2026-12-01T16:30:00+08:00',
        end_at: '2027-01-03T22:30:00+08:00',
        is_recurring: false,
        recurrence_days: null,
      }),
    ).toBe('Dec 1 – Jan 3 · 4:30 PM – 10:30 PM');

    expect(isFreeEntry('Free')).toBe(true);
    expect(isFreeEntry('  free admission ')).toBe(true);
    expect(isFreeEntry('PHP 250')).toBe(false);
  });

  it('orders published events: today (live & later by start) -> ongoing multi-day -> upcoming -> recurring -> expired', () => {
    const nowMs = Date.parse('2026-12-26T12:00:00+08:00');
    const list = [
      {
        title: 'Expired Earlier',
        start_at: '2026-12-01T10:00:00+08:00',
        end_at: '2026-12-10T22:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Roxas Night Market',
        start_at: '2026-12-01T17:00:00+08:00',
        end_at: '2026-12-02T00:00:00+08:00',
        is_recurring: true,
      },
      {
        title: 'Boyce Avenue',
        start_at: '2027-02-13T20:00:00+08:00',
        end_at: '2027-02-13T23:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Coastal Bazaar',
        start_at: '2026-12-05T17:00:00+08:00',
        end_at: '2026-12-30T23:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Panayegon Evening',
        start_at: '2026-12-26T18:00:00+08:00',
        end_at: '2026-12-26T21:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'City Hall Morning Fair',
        start_at: '2026-12-26T09:00:00+08:00',
        end_at: '2026-12-26T17:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Magsaysay Bazaar',
        start_at: '2026-12-01T10:00:00+08:00',
        end_at: '2026-12-27T22:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'New Year Eve Gig',
        start_at: '2026-12-31T20:00:00+08:00',
        end_at: '2027-01-01T01:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Expired Yesterday',
        start_at: '2026-12-20T10:00:00+08:00',
        end_at: '2026-12-25T22:00:00+08:00',
        is_recurring: false,
      },
      {
        title: 'Car-Free Sunday',
        start_at: '2026-12-06T04:00:00+08:00',
        end_at: '2026-12-06T08:00:00+08:00',
        is_recurring: true,
      },
    ];

    const sorted = [...list]
      .sort((a, b) => comparePublishedByProximity(a, b, nowMs))
      .map((e) => e.title);

    expect(sorted).toEqual([
      'City Hall Morning Fair',
      'Panayegon Evening',
      'Magsaysay Bazaar',
      'Coastal Bazaar',
      'New Year Eve Gig',
      'Boyce Avenue',
      'Car-Free Sunday',
      'Roxas Night Market',
      'Expired Yesterday',
      'Expired Earlier',
    ]);
  });
});
