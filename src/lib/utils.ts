import { addDays, differenceInCalendarDays, endOfWeek, format, isSameDay, parseISO, startOfWeek } from 'date-fns'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { AppState, Category, Habit, HabitLog, Task } from '@/types'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const CATEGORIES: Category[] = ['Study', 'Language', 'Fitness', 'Personal', 'Work']
export const CATEGORY_COLORS: Record<Category, string> = {
  Study: '#d97757', Language: '#758e69', Fitness: '#5f8f8b', Personal: '#a77c9c', Work: '#6f7fa6',
}
export const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
export const now = () => new Date().toISOString()
export const dateKey = (date = new Date()) => format(date, 'yyyy-MM-dd')
export const fromKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d) }
export const prettyDate = (key: string, pattern = 'EEE, MMM d') => format(fromKey(key), pattern)
export const minutesLabel = (minutes: number) => minutes < 60 ? `${Math.round(minutes)}m` : `${Math.floor(minutes / 60)}h ${Math.round(minutes % 60) ? `${Math.round(minutes % 60)}m` : ''}`.trim()
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const active = <T extends { deletedAt?: string }>(items: T[]) => items.filter(item => !item.deletedAt)
export const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]!)

export function habitTargetOn(habit: Habit, day: string) {
  const historical = [...habit.targetHistory].filter(item => item.date <= day).sort((a, b) => b.date.localeCompare(a.date))[0]
  return historical?.target ?? habit.target
}

export function habitDueOn(habit: Habit, day: string, logs: Record<string, Record<string, HabitLog>>) {
  const date = fromKey(day)
  if (habit.pausedUntil && habit.pausedUntil >= day) return false
  if (habit.kind === 'weekdays') return habit.weekdays.includes(date.getDay())
  if (habit.kind === 'interval') {
    const dates = Object.keys(logs[habit.id] ?? {}).filter(key => key < day && (logs[habit.id][key]?.value ?? 0) > 0).sort()
    const last = dates.at(-1)
    return !last || differenceInCalendarDays(date, fromKey(last)) >= habit.intervalDays
  }
  return true
}

export function habitProgress(habit: Habit, day: string, logs: Record<string, Record<string, HabitLog>>, weekStartsOn: 0 | 1 = 1) {
  const value = logs[habit.id]?.[day]?.value ?? 0
  const target = habitTargetOn(habit, day)
  if (habit.kind === 'weekly' || habit.kind === 'weeklyTotal') {
    const start = startOfWeek(fromKey(day), { weekStartsOn })
    const total = Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))).reduce((sum, key) => sum + (logs[habit.id]?.[key]?.value ?? 0), 0)
    return { value: total, target, ratio: target ? clamp(total / target, 0, 1) : 0 }
  }
  return { value, target, ratio: target ? clamp(value / target, 0, 1) : value > 0 ? 1 : 0 }
}

export function habitStreak(habit: Habit, logs: Record<string, Record<string, HabitLog>>, weekStartsOn: 0 | 1 = 1, through = new Date()) {
  let streak = 0
  for (let i = 0; i < 370; i++) {
    const day = dateKey(addDays(through, -i))
    if (!habitDueOn(habit, day, logs)) continue
    const progress = habitProgress(habit, day, logs, weekStartsOn)
    const log = logs[habit.id]?.[day]
    const passed = progress.ratio >= 1 || (habit.fallback !== undefined && (log?.fallback || progress.value >= habit.fallback))
    if (passed) streak++
    else if (i > 0 || progress.value === 0) break
  }
  return streak
}

export function taskMinutes(state: AppState, taskId: string) {
  return state.sessions.filter(session => session.taskId === taskId && !session.deletedAt).reduce((sum, session) => sum + session.minutes, 0)
}

export function taskCompletionOn(state: AppState, day: string) {
  return active(state.tasks).filter(task => task.completedAt && dateKey(new Date(task.completedAt)) === day).length
}

export function focusMinutesOn(state: AppState, day: string) {
  return state.sessions.filter(session => session.date === day && !session.deletedAt).reduce((sum, session) => sum + session.minutes, 0)
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

export function isToday(key?: string) { return !!key && isSameDay(parseISO(key), new Date()) }
export function weekRange(day: string) {
  const start = startOfWeek(fromKey(day), { weekStartsOn: 1 })
  return { start, end: endOfWeek(fromKey(day), { weekStartsOn: 1 }) }
}

export function taskStatus(task: Task) {
  if (task.completedAt) return 'Completed'
  if (task.deadline && task.deadline < dateKey()) return 'Overdue'
  if (task.scheduledDate === dateKey()) return 'Today'
  return 'Planned'
}
