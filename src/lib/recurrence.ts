import { addDays, addMonths, differenceInCalendarDays, startOfWeek } from 'date-fns'
import type { CalendarEvent, RecurrenceFrequency, RecurrenceRule } from '@/types'
import { dateKey, fromKey } from './utils'

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const dayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const ordinals: Record<number, string> = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', '-1': 'last' }

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function monthWeekday(date: Date) {
  const ordinal = Math.ceil(date.getDate() / 7)
  return { monthlyOrdinal: ordinal > 4 ? -1 : ordinal, monthlyWeekday: date.getDay() }
}

export function defaultRecurrenceRule(date: string, frequency: RecurrenceFrequency = 'weekly'): RecurrenceRule {
  const start = fromKey(date)
  return {
    frequency,
    interval: 1,
    weekdays: [start.getDay()],
    monthlyMode: 'date',
    ...monthWeekday(start),
    end: 'never',
    until: dateKey(addMonths(start, 3)),
    count: 10,
  }
}

export function recurrenceRuleFor(event: Pick<CalendarEvent, 'date' | 'recurrence' | 'recurrenceRule'>): RecurrenceRule | undefined {
  if (event.recurrence === 'none') return undefined
  const frequency = event.recurrence === 'custom' ? event.recurrenceRule?.frequency ?? 'weekly' : event.recurrence
  const fallback = defaultRecurrenceRule(event.date, frequency)
  const source = event.recurrenceRule ?? fallback
  const weekdays = Array.isArray(source.weekdays) ? Array.from(new Set(source.weekdays.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))) : fallback.weekdays
  return {
    ...fallback,
    ...source,
    frequency,
    interval: Math.min(99, Math.max(1, Math.floor(Number.isFinite(source.interval) ? source.interval : 1))),
    weekdays: weekdays.length ? weekdays : fallback.weekdays,
    monthlyOrdinal: [-1, 1, 2, 3, 4].includes(source.monthlyOrdinal) ? source.monthlyOrdinal : fallback.monthlyOrdinal,
    monthlyWeekday: Number.isInteger(source.monthlyWeekday) && source.monthlyWeekday >= 0 && source.monthlyWeekday <= 6 ? source.monthlyWeekday : fallback.monthlyWeekday,
    until: validDate(source.until) ? source.until : fallback.until,
    count: Number.isFinite(source.count) ? Math.min(730, Math.max(1, Math.floor(source.count!))) : fallback.count,
  }
}

function monthDifference(start: Date, day: Date) {
  return (day.getFullYear() - start.getFullYear()) * 12 + day.getMonth() - start.getMonth()
}

function monthlyWeekdayMatches(date: Date, ordinal: number, weekday: number) {
  if (date.getDay() !== weekday) return false
  if (ordinal === -1) return date.getDate() + 7 > new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  return Math.ceil(date.getDate() / 7) === ordinal
}

function matchesPattern(event: Pick<CalendarEvent, 'date' | 'recurrence' | 'recurrenceRule'>, day: string, rule: RecurrenceRule) {
  const start = fromKey(event.date)
  const date = fromKey(day)
  if (date < start) return false
  if (rule.frequency === 'daily') return differenceInCalendarDays(date, start) % rule.interval === 0
  if (rule.frequency === 'weekly') {
    if (!rule.weekdays.includes(date.getDay())) return false
    const startWeek = startOfWeek(start, { weekStartsOn: 1 })
    const dayWeek = startOfWeek(date, { weekStartsOn: 1 })
    const weeks = differenceInCalendarDays(dayWeek, startWeek) / 7
    return weeks >= 0 && weeks % rule.interval === 0
  }
  if (rule.frequency === 'monthly') {
    if (monthDifference(start, date) % rule.interval !== 0) return false
    return rule.monthlyMode === 'date' ? date.getDate() === start.getDate() : monthlyWeekdayMatches(date, rule.monthlyOrdinal, rule.monthlyWeekday)
  }
  return monthDifference(start, date) % (rule.interval * 12) === 0 && date.getMonth() === start.getMonth() && date.getDate() === start.getDate()
}

function occurrenceNumber(event: Pick<CalendarEvent, 'date'>, day: string, rule: RecurrenceRule) {
  const start = fromKey(event.date)
  const end = fromKey(day)
  if (rule.frequency === 'daily') return Math.floor(differenceInCalendarDays(end, start) / rule.interval) + 1
  if (rule.frequency === 'weekly') {
    const startWeek = startOfWeek(start, { weekStartsOn: 1 })
    const weeks = differenceInCalendarDays(startOfWeek(end, { weekStartsOn: 1 }), startWeek) / 7
    let count = 0
    for (let offset = 0; offset <= weeks; offset += rule.interval) {
      const weekdays = rule.weekdays.slice().sort((a, b) => (a + 6) % 7 - (b + 6) % 7)
      for (const weekday of weekdays) {
        const occurrence = addDays(startWeek, offset * 7 + (weekday + 6) % 7)
        if (occurrence >= start && occurrence <= end) count++
      }
    }
    return count
  }
  if (rule.frequency === 'monthly') {
    const months = monthDifference(start, end)
    let count = 0
    for (let offset = 0; offset <= months; offset += rule.interval) {
      const year = start.getFullYear()
      const month = start.getMonth() + offset
      let occurrence: Date
      if (rule.monthlyMode === 'date') {
        occurrence = new Date(year, month, start.getDate())
        if (occurrence.getMonth() !== ((month % 12) + 12) % 12) continue
      } else if (rule.monthlyOrdinal === -1) {
        occurrence = new Date(year, month + 1, 0)
        occurrence = addDays(occurrence, -((occurrence.getDay() - rule.monthlyWeekday + 7) % 7))
      } else {
        occurrence = new Date(year, month, 1)
        occurrence = addDays(occurrence, (rule.monthlyWeekday - occurrence.getDay() + 7) % 7 + (rule.monthlyOrdinal - 1) * 7)
        if (occurrence.getMonth() !== ((month % 12) + 12) % 12) continue
      }
      if (occurrence >= start && occurrence <= end) count++
    }
    return count
  }
  const years = end.getFullYear() - start.getFullYear()
  let count = 0
  for (let offset = 0; offset <= years; offset += rule.interval) {
    const occurrence = new Date(start.getFullYear() + offset, start.getMonth(), start.getDate())
    if (occurrence.getMonth() === start.getMonth() && occurrence.getDate() === start.getDate() && occurrence >= start && occurrence <= end) count++
  }
  return count
}

export function eventMatchesRecurrence(event: Pick<CalendarEvent, 'date' | 'recurrence' | 'recurrenceRule' | 'excludedDates'>, day: string) {
  if (event.date > day || event.excludedDates?.includes(day)) return false
  const rule = recurrenceRuleFor(event)
  if (!rule) return event.date === day
  if (rule.end === 'on' && rule.until && day > rule.until) return false
  if (!matchesPattern(event, day, rule)) return false
  return rule.end !== 'after' || !rule.count || occurrenceNumber(event, day, rule) <= rule.count
}

export function describeRecurrence(event: Pick<CalendarEvent, 'date' | 'recurrence' | 'recurrenceRule'>) {
  const rule = recurrenceRuleFor(event)
  if (!rule) return 'Does not repeat'
  const every = rule.interval === 1 ? `Every ${rule.frequency === 'daily' ? 'day' : rule.frequency === 'weekly' ? 'week' : rule.frequency === 'monthly' ? 'month' : 'year'}` : `Every ${rule.interval} ${rule.frequency === 'daily' ? 'days' : rule.frequency === 'weekly' ? 'weeks' : rule.frequency === 'monthly' ? 'months' : 'years'}`
  let detail = every
  if (rule.frequency === 'weekly') detail += ` on ${rule.weekdays.slice().sort().map(day => dayNames[day]).join(', ')}`
  if (rule.frequency === 'monthly') detail += rule.monthlyMode === 'date' ? ` on day ${fromKey(event.date).getDate()}` : ` on the ${ordinals[rule.monthlyOrdinal]} ${dayNames[rule.monthlyWeekday]}`
  if (rule.end === 'on' && rule.until) detail += `, until ${rule.until}`
  if (rule.end === 'after' && rule.count) detail += `, ${rule.count} times`
  return detail
}

function googleUntil(value: string) {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})/)
  if (!match) return undefined
  if (!value.endsWith('Z')) return `${match[1]}-${match[2]}-${match[3]}`
  const parsed = new Date(value.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, '$1-$2-$3T$4:$5:$6Z'))
  return Number.isNaN(parsed.getTime()) ? `${match[1]}-${match[2]}-${match[3]}` : dateKey(parsed)
}

export function recurrenceFromGoogle(lines: string[] | undefined, startDate: string) {
  if (!lines?.length) return { recurrence: 'none' as const, excludedDates: undefined, googleRecurrence: undefined }
  const ruleLine = lines.find(line => line.startsWith('RRULE:'))
  const excludedDates = Array.from(new Set(lines.filter(line => line.startsWith('EXDATE')).flatMap(line => Array.from(line.matchAll(/\d{8}/g), match => `${match[0].slice(0, 4)}-${match[0].slice(4, 6)}-${match[0].slice(6, 8)}`)))).sort()
  if (!ruleLine) return { recurrence: 'none' as const, excludedDates, googleRecurrence: lines }
  const values = Object.fromEntries(ruleLine.slice(6).split(';').map(part => part.split('=')))
  const frequency = String(values.FREQ ?? '').toLowerCase() as RecurrenceFrequency
  if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency)) return { recurrence: 'none' as const, excludedDates, googleRecurrence: lines }
  const rule = defaultRecurrenceRule(startDate, frequency)
  rule.interval = Math.min(99, Math.max(1, Number(values.INTERVAL) || 1))
  if (frequency === 'weekly' && values.BYDAY) rule.weekdays = values.BYDAY.split(',').map((code: string) => dayCodes.indexOf(code.slice(-2))).filter((day: number) => day >= 0)
  if (frequency === 'monthly' && values.BYDAY) {
    const match = values.BYDAY.match(/^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/)
    if (match) {
      rule.monthlyMode = 'weekday'
      rule.monthlyOrdinal = Number(match[1] ?? 1)
      rule.monthlyWeekday = dayCodes.indexOf(match[2])
    }
  }
  if (values.COUNT) { rule.end = 'after'; rule.count = Math.max(1, Number(values.COUNT) || 1) }
  else if (values.UNTIL) { rule.end = 'on'; rule.until = googleUntil(values.UNTIL) ?? rule.until }
  return { recurrence: frequency, recurrenceRule: rule, excludedDates, googleRecurrence: lines }
}

export function recurrenceToGoogle(event: CalendarEvent, timeZone: string) {
  const rule = recurrenceRuleFor(event)
  if (!rule) return undefined
  const parts = [`FREQ=${rule.frequency.toUpperCase()}`, `INTERVAL=${rule.interval}`]
  if (rule.frequency === 'weekly') parts.push(`BYDAY=${rule.weekdays.slice().sort().map(day => dayCodes[day]).join(',')}`)
  if (rule.frequency === 'monthly' && rule.monthlyMode === 'weekday') parts.push(`BYDAY=${rule.monthlyOrdinal === -1 ? '-1' : rule.monthlyOrdinal}${dayCodes[rule.monthlyWeekday]}`)
  if (rule.end === 'after' && rule.count) parts.push(`COUNT=${rule.count}`)
  if (rule.end === 'on' && rule.until) {
    const until = new Date(`${rule.until}T23:59:59`).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    parts.push(`UNTIL=${until}`)
  }
  const lines = [`RRULE:${parts.join(';')}`]
  if (event.excludedDates?.length) {
    const dates = event.excludedDates.slice().sort().map(day => `${day.replaceAll('-', '')}T${event.startTime.replace(':', '')}00`).join(',')
    lines.push(`EXDATE;TZID=${timeZone}:${dates}`)
  }
  return lines
}
