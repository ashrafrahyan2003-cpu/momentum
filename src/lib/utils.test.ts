import { describe, expect, it } from 'vitest'
import type { AppState, FocusSession, Habit, HabitLog, Task } from '@/types'
import {
  active,
  clamp,
  cn,
  dateKey,
  escapeHtml,
  focusMinutesOn,
  fromKey,
  habitDueOn,
  habitProgress,
  habitStreak,
  habitTargetOn,
  isToday,
  minutesLabel,
  prettyDate,
  taskCompletionOn,
  taskMinutes,
  taskStatus,
  weekRange,
} from './utils'

const makeHabit = (overrides: Partial<Habit>): Habit => ({
  id: 'h1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  revision: 1,
  title: 'Read',
  category: 'Study',
  kind: 'daily',
  target: 1,
  unit: 'session',
  color: '#000000',
  weekdays: [],
  intervalDays: 1,
  checklist: [],
  note: '',
  targetHistory: [],
  ...overrides,
})

const log = (value: number, extra: Partial<HabitLog> = {}): HabitLog => ({
  value,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extra,
})

const makeTask = (overrides: Partial<Task>): Task => ({
  id: 't1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  revision: 1,
  title: 'Task',
  notes: '',
  category: 'Study',
  priority: 'medium',
  estimate: 0,
  remaining: 0,
  nextAction: '',
  links: [],
  subtasks: [],
  ...overrides,
})

const makeSession = (overrides: Partial<FocusSession>): FocusSession => ({
  id: 's1',
  createdAt: '2026-01-05T08:00:00.000Z',
  updatedAt: '2026-01-05T08:00:00.000Z',
  revision: 1,
  date: '2026-01-05',
  startedAt: '2026-01-05T08:00:00.000Z',
  minutes: 25,
  ...overrides,
})

// The AppState helpers only read the collections relevant to them, so tests
// build a partial state and cast — keeps fixtures focused on what is asserted.
const stateWith = (partial: Partial<AppState>): AppState => partial as AppState

describe('cn', () => {
  it('joins class names and lets later utilities override earlier ones', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
    expect(cn('font-bold', undefined, 'text-sm')).toBe('font-bold text-sm')
  })
})

describe('date keys', () => {
  it('round-trips yyyy-MM-dd keys through Date objects in local time', () => {
    for (const key of ['2026-01-05', '2024-02-29', '2026-12-31']) {
      expect(dateKey(fromKey(key))).toBe(key)
    }
    const monday = fromKey('2026-01-05')
    expect(monday.getFullYear()).toBe(2026)
    expect(monday.getMonth()).toBe(0)
    expect(monday.getDate()).toBe(5)
    expect(monday.getDay()).toBe(1)
  })

  it('formats pretty dates with date-fns patterns', () => {
    expect(prettyDate('2026-01-05')).toBe('Mon, Jan 5')
    expect(prettyDate('2026-12-25', 'yyyy-MM-dd')).toBe('2026-12-25')
  })

  it('recognizes today', () => {
    expect(isToday(dateKey())).toBe(true)
    expect(isToday('1999-12-31')).toBe(false)
    expect(isToday(undefined)).toBe(false)
  })

  it('computes Monday-start week ranges', () => {
    const { start, end } = weekRange('2026-01-07') // a Wednesday
    expect(dateKey(start)).toBe('2026-01-05')
    expect(dateKey(end)).toBe('2026-01-11')
  })
})

describe('formatting and small helpers', () => {
  it('formats minute durations as compact labels', () => {
    expect(minutesLabel(0)).toBe('0m')
    expect(minutesLabel(45)).toBe('45m')
    expect(minutesLabel(60)).toBe('1h')
    expect(minutesLabel(95)).toBe('1h 35m')
  })

  it('clamps numbers into a range', () => {
    expect(clamp(5, 1, 10)).toBe(5)
    expect(clamp(-3, 1, 10)).toBe(1)
    expect(clamp(99, 1, 10)).toBe(10)
  })

  it('filters soft-deleted items', () => {
    expect(active([{ id: 'a' }, { id: 'b', deletedAt: '2026-01-01T00:00:00.000Z' }, { id: 'c' }])).toEqual([{ id: 'a' }, { id: 'c' }])
  })

  it('escapes HTML-special characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;')
  })
})

describe('taskStatus', () => {
  it('prioritizes completion over every other state', () => {
    expect(taskStatus(makeTask({ completedAt: '2026-01-05T10:00:00.000Z', deadline: '2000-01-01' }))).toBe('Completed')
  })

  it('labels overdue, today, and planned tasks', () => {
    expect(taskStatus(makeTask({ deadline: '2000-01-01' }))).toBe('Overdue')
    expect(taskStatus(makeTask({ scheduledDate: dateKey() }))).toBe('Today')
    expect(taskStatus(makeTask({}))).toBe('Planned')
  })
})

describe('habitTargetOn', () => {
  const habit = makeHabit({
    target: 10,
    targetHistory: [
      { date: '2026-02-01', target: 5 },
      { date: '2026-01-01', target: 3 },
    ],
  })

  it('uses the most recent historical target on or before the day', () => {
    expect(habitTargetOn(habit, '2026-01-15')).toBe(3)
    expect(habitTargetOn(habit, '2026-02-10')).toBe(5)
  })

  it('falls back to the current target before any history entry', () => {
    expect(habitTargetOn(habit, '2025-12-31')).toBe(10)
  })
})

describe('habitDueOn', () => {
  it('treats daily habits as due every day', () => {
    expect(habitDueOn(makeHabit({ kind: 'daily' }), '2026-01-06', {})).toBe(true)
  })

  it('checks the weekday mask for weekday habits', () => {
    const mondays = makeHabit({ kind: 'weekdays', weekdays: [1] })
    expect(habitDueOn(mondays, '2026-01-05', {})).toBe(true) // Monday
    expect(habitDueOn(mondays, '2026-01-06', {})).toBe(false) // Tuesday
  })

  it('paces interval habits by days since the last positive log', () => {
    const habit = makeHabit({ kind: 'interval', intervalDays: 3 })
    const logs = { h1: { '2026-01-05': log(1) } }
    expect(habitDueOn(habit, '2026-01-07', logs)).toBe(false) // 2 days later
    expect(habitDueOn(habit, '2026-01-08', logs)).toBe(true) // 3 days later
  })

  it('treats interval habits with no positive logs as due', () => {
    const habit = makeHabit({ kind: 'interval', intervalDays: 3 })
    expect(habitDueOn(habit, '2026-01-07', {})).toBe(true)
    expect(habitDueOn(habit, '2026-01-07', { h1: { '2026-01-05': log(0) } })).toBe(true)
  })

  it('respects planned pauses through the pause date', () => {
    const habit = makeHabit({ kind: 'daily', pausedUntil: '2026-01-10' })
    expect(habitDueOn(habit, '2026-01-10', {})).toBe(false)
    expect(habitDueOn(habit, '2026-01-11', {})).toBe(true)
  })
})

describe('habitProgress', () => {
  it('compares the day value against the target', () => {
    const habit = makeHabit({ kind: 'daily', target: 2 })
    expect(habitProgress(habit, '2026-01-05', {})).toEqual({ value: 0, target: 2, ratio: 0 })
    expect(habitProgress(habit, '2026-01-05', { h1: { '2026-01-05': log(1) } })).toEqual({ value: 1, target: 2, ratio: 0.5 })
    expect(habitProgress(habit, '2026-01-05', { h1: { '2026-01-05': log(3) } })).toEqual({ value: 3, target: 2, ratio: 1 })
  })

  it('sums the whole Monday-start week for weekly habits', () => {
    const habit = makeHabit({ kind: 'weekly', target: 10 })
    const logs = { h1: { '2026-01-05': log(3), '2026-01-09': log(4) } }
    // Checking on Wednesday still includes the whole week (Mon–Sun), past and future days alike.
    expect(habitProgress(habit, '2026-01-07', logs)).toEqual({ value: 7, target: 10, ratio: 0.7 })
  })
})

describe('habitStreak', () => {
  const through = new Date(2026, 0, 10) // Saturday, Jan 10 2026 (local time)

  it('counts consecutive due days that meet the target', () => {
    const habit = makeHabit({ kind: 'daily', target: 1 })
    const logs = { h1: { '2026-01-08': log(1), '2026-01-09': log(1), '2026-01-10': log(1) } }
    expect(habitStreak(habit, logs, 1, through)).toBe(3)
  })

  it('stops at the first missed due day', () => {
    const habit = makeHabit({ kind: 'daily', target: 1 })
    const logs = { h1: { '2026-01-09': log(1), '2026-01-10': log(1) } }
    expect(habitStreak(habit, logs, 1, through)).toBe(2)
  })

  it('counts due days, not calendar days', () => {
    const mondays = makeHabit({ kind: 'weekdays', weekdays: [1], target: 1 })
    const logs = { h1: { '2026-01-05': log(1), '2026-01-12': log(1) } }
    expect(habitStreak(mondays, logs, 1, new Date(2026, 0, 12))).toBe(2)
  })

  it('treats every day up to the pause date as not due, so a pause restarts the streak (pins current behavior)', () => {
    // NOTE: `pausedUntil` is a single "pause through" date and every earlier day
    // counts as paused too — so completions before the pause stop counting and
    // the streak effectively restarts once the pause ends. Paused days never
    // count as misses, which is what the UI means by "pauses do not punish you".
    // If a pause should instead preserve the pre-pause streak, this test should flip.
    const habit = makeHabit({ kind: 'daily', target: 1, pausedUntil: '2026-01-09' })
    const logs = { h1: { '2026-01-08': log(1), '2026-01-10': log(1), '2026-01-11': log(1) } }
    expect(habitStreak(habit, logs, 1, new Date(2026, 0, 11))).toBe(2)
    // While the pause is still active nothing is due, so the streak shows 0.
    expect(habitStreak(habit, logs, 1, new Date(2026, 0, 8))).toBe(0)
  })

  it('accepts the fallback threshold as a pass', () => {
    const habit = makeHabit({ kind: 'daily', target: 5, fallback: 2 })
    const logs = { h1: { '2026-01-09': log(3), '2026-01-10': log(0, { fallback: true }) } }
    expect(habitStreak(habit, logs, 1, through)).toBe(2)
  })

  it('returns 0 when today is due but has no log yet (pins current behavior)', () => {
    // NOTE: an empty, not-yet-logged today resets the displayed streak even
    // with a long run behind it. This pins the behavior as implemented; if the
    // intended UX is "streak survives until the day ends", this test should flip.
    const habit = makeHabit({ kind: 'daily', target: 1 })
    const logs = { h1: { '2026-01-08': log(1), '2026-01-09': log(1) } }
    expect(habitStreak(habit, logs, 1, through)).toBe(0)
  })
})

describe('AppState aggregations', () => {
  it('sums focus minutes for a day, ignoring soft-deleted sessions', () => {
    const state = stateWith({
      sessions: [
        makeSession({ id: 'a', date: '2026-01-05', minutes: 25 }),
        makeSession({ id: 'b', date: '2026-01-05', minutes: 30, deletedAt: '2026-01-05T09:00:00.000Z' }),
        makeSession({ id: 'c', date: '2026-01-06', minutes: 10 }),
      ],
    })
    expect(focusMinutesOn(state, '2026-01-05')).toBe(25)
    expect(focusMinutesOn(state, '2026-01-07')).toBe(0)
  })

  it('sums focus minutes per task, ignoring soft-deleted sessions', () => {
    const state = stateWith({
      sessions: [
        makeSession({ id: 'a', taskId: 't1', minutes: 25 }),
        makeSession({ id: 'b', taskId: 't1', minutes: 15, deletedAt: '2026-01-05T09:00:00.000Z' }),
        makeSession({ id: 'c', taskId: 't2', minutes: 40 }),
        makeSession({ id: 'd', minutes: 10 }), // no task linked
      ],
    })
    expect(taskMinutes(state, 't1')).toBe(25)
    expect(taskMinutes(state, 't2')).toBe(40)
  })

  it('counts tasks completed on a day, ignoring soft-deleted tasks', () => {
    const completedAt = new Date().toISOString()
    const day = dateKey(new Date(completedAt))
    const state = stateWith({
      tasks: [
        makeTask({ id: 'a', completedAt }),
        makeTask({ id: 'b', completedAt, deletedAt: completedAt }),
        makeTask({ id: 'c', completedAt: '2020-05-04T10:00:00.000Z' }),
        makeTask({ id: 'd' }),
      ],
    })
    expect(taskCompletionOn(state, day)).toBe(1)
    expect(taskCompletionOn(state, '2020-05-04')).toBe(1)
  })
})
