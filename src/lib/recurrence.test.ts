import { describe, expect, it } from 'vitest'
import type { CalendarEvent, RecurrenceRule } from '@/types'
import {
  defaultRecurrenceRule,
  describeRecurrence,
  eventMatchesRecurrence,
  recurrenceFromGoogle,
  recurrenceRuleFor,
  recurrenceToGoogle,
} from './recurrence'

type RecurringEvent = Pick<CalendarEvent, 'date' | 'recurrence' | 'recurrenceRule' | 'excludedDates'>

const ev = (overrides: Partial<RecurringEvent> & { date: string }): RecurringEvent => ({
  recurrence: 'none',
  ...overrides,
})

const rule = (overrides: Partial<RecurrenceRule>): RecurrenceRule => ({
  frequency: 'weekly',
  interval: 1,
  weekdays: [],
  monthlyMode: 'date',
  monthlyOrdinal: 1,
  monthlyWeekday: 1,
  end: 'never',
  ...overrides,
})

const makeEvent = (overrides: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  revision: 1,
  title: 'Event',
  date: '2026-01-05', // a Monday
  startTime: '09:30',
  endTime: '10:00',
  category: 'Work',
  fixed: false,
  location: '',
  link: '',
  reminder: 0,
  notes: '',
  recurrence: 'none',
  ...overrides,
})

// 2026-01-05 is a Monday; 2026-01-11 is the Sunday of the same week.
describe('eventMatchesRecurrence', () => {
  it('matches only the exact date for non-recurring events', () => {
    const event = ev({ date: '2026-01-05', recurrence: 'none' })
    expect(eventMatchesRecurrence(event, '2026-01-05')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-06')).toBe(false)
  })

  it('never matches before the start date', () => {
    const event = ev({ date: '2026-01-05', recurrence: 'daily' })
    expect(eventMatchesRecurrence(event, '2026-01-04')).toBe(false)
  })

  it('matches daily and every-N-days patterns', () => {
    expect(eventMatchesRecurrence(ev({ date: '2026-01-05', recurrence: 'daily' }), '2026-01-09')).toBe(true)
    const everyThree = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', interval: 3 }),
    })
    expect(eventMatchesRecurrence(everyThree, '2026-01-06')).toBe(false)
    expect(eventMatchesRecurrence(everyThree, '2026-01-08')).toBe(true)
    expect(eventMatchesRecurrence(everyThree, '2026-01-11')).toBe(true)
  })

  it('defaults weekly recurrence to the weekday of the start date', () => {
    const event = ev({ date: '2026-01-05', recurrence: 'weekly' }) // Monday
    expect(eventMatchesRecurrence(event, '2026-01-12')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-13')).toBe(false)
  })

  it('matches each selected weekday within the week', () => {
    const event = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 1, weekdays: [1, 3] }), // Mon + Wed
    })
    expect(eventMatchesRecurrence(event, '2026-01-05')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-07')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-09')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-01-12')).toBe(true)
  })

  it('anchors every-N-weeks patterns to the week of the start date', () => {
    const event = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 2, weekdays: [1] }),
    })
    expect(eventMatchesRecurrence(event, '2026-01-05')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-12')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-01-19')).toBe(true)
  })

  it('matches a Monday in the starting week even when the start date is Sunday', () => {
    // Start date anchors the week cycle but does not have to be a matching weekday itself.
    const event = ev({
      date: '2026-01-11', // Sunday
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 1, weekdays: [1] }),
    })
    expect(eventMatchesRecurrence(event, '2026-01-11')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-01-12')).toBe(true)
  })

  it('matches monthly on the same day-of-month, skipping months without that day', () => {
    // RFC 5545 behavior (same as Google Calendar): a "31st of every month" event
    // does not occur at all in February rather than shifting to the 28th.
    const event = ev({ date: '2026-01-31', recurrence: 'monthly' })
    expect(eventMatchesRecurrence(event, '2026-02-28')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-03-31')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-03-30')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-04-30')).toBe(false)
  })

  it('matches monthly on an ordinal weekday', () => {
    const firstMonday = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'monthly', monthlyMode: 'weekday', monthlyOrdinal: 1, monthlyWeekday: 1 }),
    })
    expect(eventMatchesRecurrence(firstMonday, '2026-02-02')).toBe(true)
    expect(eventMatchesRecurrence(firstMonday, '2026-02-09')).toBe(false)

    const lastFriday = ev({
      date: '2026-01-30',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'monthly', monthlyMode: 'weekday', monthlyOrdinal: -1, monthlyWeekday: 5 }),
    })
    expect(eventMatchesRecurrence(lastFriday, '2026-02-27')).toBe(true)
    expect(eventMatchesRecurrence(lastFriday, '2026-02-20')).toBe(false)
    expect(eventMatchesRecurrence(lastFriday, '2026-03-27')).toBe(true)
  })

  it('matches yearly on the same month and day', () => {
    const event = ev({ date: '2026-02-14', recurrence: 'yearly' })
    expect(eventMatchesRecurrence(event, '2026-02-14')).toBe(true)
    expect(eventMatchesRecurrence(event, '2027-02-14')).toBe(true)
    expect(eventMatchesRecurrence(event, '2027-03-14')).toBe(false)
  })

  it('stops on the until date when the rule ends "on"', () => {
    const event = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', end: 'on', until: '2026-01-10' }),
    })
    expect(eventMatchesRecurrence(event, '2026-01-10')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-11')).toBe(false)
  })

  it('stops after the given number of occurrences when the rule ends "after"', () => {
    const daily = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', end: 'after', count: 3 }),
    })
    expect(eventMatchesRecurrence(daily, '2026-01-05')).toBe(true) // #1
    expect(eventMatchesRecurrence(daily, '2026-01-07')).toBe(true) // #3
    expect(eventMatchesRecurrence(daily, '2026-01-08')).toBe(false)

    const monWed = ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 1, weekdays: [1, 3], end: 'after', count: 3 }),
    })
    expect(eventMatchesRecurrence(monWed, '2026-01-05')).toBe(true) // #1
    expect(eventMatchesRecurrence(monWed, '2026-01-07')).toBe(true) // #2
    expect(eventMatchesRecurrence(monWed, '2026-01-12')).toBe(true) // #3
    expect(eventMatchesRecurrence(monWed, '2026-01-14')).toBe(false) // #4
  })

  it('skips excluded dates but keeps the rest of the pattern', () => {
    const event = ev({ date: '2026-01-05', recurrence: 'daily', excludedDates: ['2026-01-07'] })
    expect(eventMatchesRecurrence(event, '2026-01-06')).toBe(true)
    expect(eventMatchesRecurrence(event, '2026-01-07')).toBe(false)
    expect(eventMatchesRecurrence(event, '2026-01-08')).toBe(true)
  })
})

describe('defaultRecurrenceRule', () => {
  it('derives weekday and monthly position from the start date', () => {
    expect(defaultRecurrenceRule('2026-01-05')).toEqual({
      frequency: 'weekly',
      interval: 1,
      weekdays: [1], // Monday
      monthlyMode: 'date',
      monthlyOrdinal: 1, // first Monday
      monthlyWeekday: 1,
      end: 'never',
      until: '2026-04-05',
      count: 10,
    })
  })

  it('uses "last" for the fifth-or-later occurrence of a weekday in a month', () => {
    const saturday = defaultRecurrenceRule('2026-01-31') // the fifth Saturday of Jan 2026
    expect(saturday.monthlyOrdinal).toBe(-1)
    expect(saturday.monthlyWeekday).toBe(6)
  })
})

describe('recurrenceRuleFor', () => {
  it('returns undefined for non-recurring events', () => {
    expect(recurrenceRuleFor(ev({ date: '2026-01-05', recurrence: 'none' }))).toBeUndefined()
  })

  it('sanitizes out-of-range values from stored rules', () => {
    const result = recurrenceRuleFor(ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({
        frequency: 'weekly',
        interval: 0,
        weekdays: [1, 9, -2, 3],
        monthlyOrdinal: 7,
        monthlyWeekday: 11,
        end: 'after',
        until: 'not-a-date',
        count: 5000,
      }),
    }))
    expect(result?.interval).toBe(1)
    expect(result?.weekdays).toEqual([1, 3])
    expect(result?.count).toBe(730) // capped
    expect(result?.monthlyOrdinal).toBe(1) // falls back to the start date's position
    expect(result?.monthlyWeekday).toBe(1)
    expect(result?.until).toBe('2026-04-05') // falls back to start + 3 months
  })
})

describe('describeRecurrence', () => {
  it('describes non-recurring events', () => {
    expect(describeRecurrence(ev({ date: '2026-01-05', recurrence: 'none' }))).toBe('Does not repeat')
  })

  it('describes common patterns in plain language', () => {
    expect(describeRecurrence(ev({ date: '2026-01-05', recurrence: 'weekly' }))).toBe('Every week on Monday')
    expect(describeRecurrence(ev({ date: '2026-01-15', recurrence: 'monthly' }))).toBe('Every month on day 15')
    expect(describeRecurrence(ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', interval: 2, end: 'after', count: 5 }),
    }))).toBe('Every 2 days, 5 times')
    expect(describeRecurrence(ev({
      date: '2026-01-05',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', end: 'on', until: '2026-03-31' }),
    }))).toBe('Every day, until 2026-03-31')
    expect(describeRecurrence(ev({
      date: '2026-01-30',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'monthly', monthlyMode: 'weekday', monthlyOrdinal: -1, monthlyWeekday: 5 }),
    }))).toBe('Every month on the last Friday')
  })
})

describe('recurrenceFromGoogle', () => {
  it('returns "none" when there are no recurrence lines', () => {
    expect(recurrenceFromGoogle(undefined, '2026-01-05')).toEqual({
      recurrence: 'none',
      excludedDates: undefined,
      googleRecurrence: undefined,
    })
  })

  it('parses weekly rules with interval and weekday list', () => {
    expect(recurrenceFromGoogle(['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE'], '2026-01-05')).toMatchObject({
      recurrence: 'weekly',
      recurrenceRule: { frequency: 'weekly', interval: 2, weekdays: [1, 3] },
    })
  })

  it('parses monthly ordinal-weekday rules', () => {
    expect(recurrenceFromGoogle(['RRULE:FREQ=MONTHLY;BYDAY=-1FR'], '2026-01-05')).toMatchObject({
      recurrence: 'monthly',
      recurrenceRule: { monthlyMode: 'weekday', monthlyOrdinal: -1, monthlyWeekday: 5 },
    })
  })

  it('parses COUNT and UNTIL end conditions', () => {
    expect(recurrenceFromGoogle(['RRULE:FREQ=DAILY;COUNT=5'], '2026-01-05')).toMatchObject({
      recurrenceRule: { end: 'after', count: 5 },
    })
    expect(recurrenceFromGoogle(['RRULE:FREQ=DAILY;UNTIL=20260331'], '2026-01-05')).toMatchObject({
      recurrenceRule: { end: 'on', until: '2026-03-31' },
    })
  })

  it('collects EXDATE exclusions as sorted date keys', () => {
    expect(recurrenceFromGoogle(
      ['RRULE:FREQ=DAILY', 'EXDATE:20260112T090000,20260110T090000'],
      '2026-01-05',
    )).toMatchObject({ excludedDates: ['2026-01-10', '2026-01-12'] })
  })

  it('keeps unparseable frequencies as "none" without dropping the original lines', () => {
    const lines = ['RRULE:FREQ=HOURLY;INTERVAL=4']
    expect(recurrenceFromGoogle(lines, '2026-01-05')).toEqual({
      recurrence: 'none',
      excludedDates: [],
      googleRecurrence: lines,
    })
  })
})

describe('recurrenceToGoogle', () => {
  it('returns undefined for non-recurring events', () => {
    expect(recurrenceToGoogle(makeEvent({ recurrence: 'none' }), 'Europe/Berlin')).toBeUndefined()
  })

  it('serializes weekly rules with sorted weekdays', () => {
    const lines = recurrenceToGoogle(makeEvent({
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 1, weekdays: [3, 1] }),
    }), 'Europe/Berlin')
    expect(lines).toEqual(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE'])
  })

  it('serializes end conditions', () => {
    const count = recurrenceToGoogle(makeEvent({
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', end: 'after', count: 5 }),
    }), 'Europe/Berlin')
    expect(count).toEqual(['RRULE:FREQ=DAILY;INTERVAL=1;COUNT=5'])

    const until = recurrenceToGoogle(makeEvent({
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'daily', end: 'on', until: '2026-03-31' }),
    }), 'Europe/Berlin')
    expect(until?.[0]).toMatch(/^RRULE:FREQ=DAILY;INTERVAL=1;UNTIL=\d{8}T\d{6}Z$/)
  })

  it('serializes monthly ordinal-weekday rules', () => {
    const lines = recurrenceToGoogle(makeEvent({
      date: '2026-01-30',
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'monthly', monthlyMode: 'weekday', monthlyOrdinal: -1, monthlyWeekday: 5 }),
    }), 'Europe/Berlin')
    expect(lines).toEqual(['RRULE:FREQ=MONTHLY;INTERVAL=1;BYDAY=-1FR'])
  })

  it('appends exclusions as an EXDATE line in the event timezone', () => {
    const lines = recurrenceToGoogle(makeEvent({
      recurrence: 'daily',
      excludedDates: ['2026-01-12', '2026-01-07'],
    }), 'Europe/Berlin')
    expect(lines).toEqual([
      'RRULE:FREQ=DAILY;INTERVAL=1',
      'EXDATE;TZID=Europe/Berlin:20260107T093000,20260112T093000',
    ])
  })

  it('round-trips a rule through Google format without losing information', () => {
    const event = makeEvent({
      recurrence: 'custom',
      recurrenceRule: rule({ frequency: 'weekly', interval: 1, weekdays: [1, 3], end: 'after', count: 10 }),
    })
    const lines = recurrenceToGoogle(event, 'Europe/Berlin')
    expect(recurrenceFromGoogle(lines, event.date)).toMatchObject({
      recurrence: 'weekly',
      recurrenceRule: { frequency: 'weekly', interval: 1, weekdays: [1, 3], end: 'after', count: 10 },
    })
  })
})
