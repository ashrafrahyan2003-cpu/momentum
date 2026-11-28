import { addDays } from 'date-fns'
import type { AppState, Preferences } from '@/types'
import { eventsOn } from './calendar'
import { active, dateKey, habitDueOn, habitProgress } from './utils'

export interface DueNotification {
  key: string
  title: string
  body: string
}

function localDateTime(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined
  const [year, month, date] = day.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  const value = new Date(year, month - 1, date, hours, minutes)
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== date) return undefined
  return value
}

function timeMinutes(value?: string) {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return undefined
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

export function isQuietHours(preferences: Preferences, at = new Date()) {
  const start = timeMinutes(preferences.quietHoursStart)
  const end = timeMinutes(preferences.quietHoursEnd)
  if (start === undefined || end === undefined || start === end) return false
  const current = at.getHours() * 60 + at.getMinutes()
  return start < end ? current >= start && current < end : current >= start || current < end
}

export function notificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function sendNotification(title: string, body: string, key: string) {
  if (!notificationSupported() || Notification.permission !== 'granted') return false
  try {
    const notification = new Notification(title, { body, tag: `momentum-${key}`, icon: '/icons/icon-192.png' })
    notification.onclick = () => window.focus()
    return true
  } catch {
    return false
  }
}

export function dueNotifications(state: AppState, at = new Date()): DueNotification[] {
  if (!state.preferences.notificationsEnabled || isQuietHours(state.preferences, at)) return []
  const due: DueNotification[] = []
  const timestamp = at.getTime()
  const today = dateKey(at)
  const days = [today, dateKey(addDays(at, 1))]
  const grace = 5 * 60 * 1000
  const add = (key: string, title: string, body: string, fireAt?: Date) => {
    if (!fireAt) return
    const elapsed = timestamp - fireAt.getTime()
    if (elapsed >= 0 && elapsed <= grace) due.push({ key, title, body })
  }

  for (const task of active(state.tasks)) {
    if (task.completedAt || task.reminder === undefined || !task.scheduledDate || !task.startTime || !days.includes(task.scheduledDate) || !Number.isFinite(task.reminder)) continue
    const start = localDateTime(task.scheduledDate, task.startTime)
    const fireAt = start ? new Date(start.getTime() - Math.max(0, task.reminder) * 60000) : undefined
    add(`task-${task.id}-${task.scheduledDate}-${task.startTime}-${task.reminder}`, 'Task reminder', task.title, fireAt)
  }

  for (const day of days) {
    for (const event of eventsOn(state, day)) {
      if (!Number.isFinite(event.reminder)) continue
      const start = localDateTime(day, event.startTime)
      const fireAt = start ? new Date(start.getTime() - Math.max(0, event.reminder) * 60000) : undefined
      add(`event-${event.id}-${day}-${event.startTime}-${event.reminder}`, event.title, `${event.startTime}${event.location ? ` · ${event.location}` : ''}`, fireAt)
    }
  }

  const habitTime = localDateTime(today, state.preferences.habitReminderTime)
  for (const habit of active(state.habits)) {
    if (!habitDueOn(habit, today, state.logs)) continue
    const progress = habitProgress(habit, today, state.logs, state.preferences.weekStartsOn)
    const fallbackMet = habit.fallback !== undefined && progress.value >= habit.fallback
    if (progress.ratio < 1 && !fallbackMet) add(`habit-${habit.id}-${today}`, 'Habit reminder', habit.title, habitTime)
  }
  return due
}
