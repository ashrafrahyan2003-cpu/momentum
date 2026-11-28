import { addDays, addMonths, isSameDay } from 'date-fns'
import type { AppState, CalendarEvent } from '@/types'
import { active, dateKey } from './utils'
import { eventMatchesRecurrence } from './recurrence'

export function eventOccursOn(event: CalendarEvent, day: string) {
  return !event.deletedAt && eventMatchesRecurrence(event, day)
}

export function eventsOn(state: AppState, day: string) {
  return active(state.events).filter(event => eventOccursOn(event, day)).sort((a, b) => a.startTime.localeCompare(b.startTime))
}

export function tasksOn(state: AppState, day: string) {
  return active(state.tasks).filter(task => task.scheduledDate === day && !task.completedAt).sort((a, b) => (a.startTime ?? '23:59').localeCompare(b.startTime ?? '23:59'))
}

export function deadlinesOn(state: AppState, day: string) {
  return active(state.tasks).filter(task => task.deadline === day && !task.completedAt)
}

export function minutesBetween(start: string, end: string) {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  return Math.max(0, eh * 60 + em - sh * 60 - sm)
}

export function upcomingDays(count = 35, from = new Date()) {
  return Array.from({ length: count }, (_, index) => dateKey(addDays(from, index)))
}

export function sameDay(a: Date, b: Date) { return isSameDay(a, b) }
export function nextMonth(date: Date) { return addMonths(date, 1) }
