import { Capacitor } from '@capacitor/core'
import { addDays, subDays } from 'date-fns'
import type { AppState, CalendarEvent, Habit, JournalEntry, Preferences, Project, Task } from '@/types'
import { dateKey, now, uid } from './utils'
import { DEFAULT_COLOR_PALETTE } from './colors'

const stamp = () => ({ createdAt: now(), updatedAt: now(), revision: 1, syncedRevision: 1 })

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  appearance: 'light',
  colorTheme: 'original',
  density: 'comfortable',
  defaultView: 'today',
  weekStartsOn: 1,
  dayStartHour: 6,
  dailyGoal: 120,
  defaultFocusDuration: 25,
  defaultBreakDuration: 5,
  focusSound: 'chime',
  calorieTarget: 2000,
  calorieTargetHistory: [{ date: '2020-01-01', target: 2000 }],
  weightUnit: 'kg',
  dashboardOrder: ['metrics', 'plan', 'habits', 'year', 'memory', 'tomorrow'],
  hiddenDashboardCards: [],
  googleClientId: Capacitor.isNativePlatform() ? '589652006565-43flaj8etig44lacn29f62l73eit3apm.apps.googleusercontent.com' : '',
  driveConnected: false,
  calendarConnected: false,
  autoSync: true,
  sampleData: true,
  colorPalette: [...DEFAULT_COLOR_PALETTE],
  notificationsEnabled: false,
  habitReminderTime: '20:00',
  quietHoursStart: '22:30',
  quietHoursEnd: '07:00',
}

export function createSeed(): AppState {
  const today = new Date()
  const day = dateKey(today)
  const habits: Habit[] = [
    { id: 'habit-duolingo', ...stamp(), title: 'Mandarin on Duolingo', category: 'Language', kind: 'duration', target: 15, unit: 'min', color: '#758e69', weekdays: [1,2,3,4,5,6,0], intervalDays: 1, fallback: 3, checklist: [], note: 'A short session still counts as showing up.', targetHistory: [{ date: dateKey(subDays(today, 180)), target: 15 }] },
    { id: 'habit-move', ...stamp(), title: 'Move my body', category: 'Fitness', kind: 'weekly', target: 3, unit: 'sessions', color: '#5f8f8b', weekdays: [], intervalDays: 1, fallback: 1, checklist: [], note: 'Walk, run, swim—anything intentional.', targetHistory: [{ date: dateKey(subDays(today, 180)), target: 3 }] },
    { id: 'habit-review', ...stamp(), title: 'Review lecture notes', category: 'Study', kind: 'weekdays', target: 20, unit: 'min', color: '#d97757', weekdays: [1,2,3,4,5], intervalDays: 1, fallback: 5, checklist: [], note: '', targetHistory: [{ date: dateKey(subDays(today, 180)), target: 20 }] },
    { id: 'habit-evening', ...stamp(), title: 'Close the day well', category: 'Personal', kind: 'checklist', target: 3, unit: 'steps', color: '#a77c9c', weekdays: [], intervalDays: 1, checklist: ['Prepare tomorrow', 'Tidy desk', 'Read something'], note: '', targetHistory: [{ date: dateKey(subDays(today, 180)), target: 3 }] },
  ]
  const projects: Project[] = [
    { id: 'project-dpp', ...stamp(), title: 'DPP assignment', description: 'Implement, test, and explain the dynamic programming assignment.', category: 'Study', color: '#d97757', deadline: dateKey(addDays(today, 5)), targetHours: 8, status: 'active' },
    { id: 'portfolio', ...stamp(), title: 'Personal portfolio', description: 'A small home for selected work and experiments.', category: 'Personal', color: '#a77c9c', targetHours: 12, status: 'active' },
  ]
  const tasks: Task[] = [
    { id: 'task-dpp', ...stamp(), title: 'Implement the first DPP recurrence', notes: 'Start with the base cases, then write the recurrence before coding.', category: 'Study', projectId: 'project-dpp', priority: 'high', deadline: dateKey(addDays(today, 5)), scheduledDate: day, startTime: '10:30', endTime: '11:15', estimate: 180, remaining: 120, nextAction: 'Write the recurrence on paper', links: ['https://example.com'], subtasks: [{ id: 'sub-1', title: 'Read requirements', done: true }, { id: 'sub-2', title: 'Implement first recurrence', done: false }, { id: 'sub-3', title: 'Test edge cases', done: false }] },
    { id: 'task-reading', ...stamp(), title: 'Read chapter 4 and capture questions', notes: '', category: 'Study', priority: 'medium', deadline: dateKey(addDays(today, 2)), scheduledDate: day, estimate: 45, remaining: 45, nextAction: 'Open the PDF at chapter 4', links: [], subtasks: [] },
    { id: 'task-email', ...stamp(), title: 'Reply to the project group', notes: '', category: 'Work', priority: 'low', scheduledDate: day, estimate: 10, remaining: 10, nextAction: 'Draft a three-line reply', links: [], subtasks: [] },
    { id: 'task-portfolio', ...stamp(), title: 'Choose three portfolio projects', notes: '', category: 'Personal', projectId: 'portfolio', priority: 'medium', scheduledDate: dateKey(addDays(today, 1)), estimate: 30, remaining: 30, nextAction: 'List every candidate', links: [], subtasks: [] },
  ]
  const events: CalendarEvent[] = [
    { id: 'event-class', ...stamp(), title: 'Algorithms lecture', date: day, startTime: '09:00', endTime: '10:15', category: 'Study', fixed: true, location: 'Room B2.14', link: '', reminder: 15, notes: '', recurrence: 'weekly', source: 'local' },
    { id: 'event-lunch', ...stamp(), title: 'Lunch with Sam', date: dateKey(addDays(today, 1)), startTime: '12:30', endTime: '13:30', category: 'Personal', fixed: true, location: 'Café Plenty', link: '', reminder: 30, notes: '', recurrence: 'none', source: 'local' },
  ]
  const journal: JournalEntry[] = [
    { id: 'journal-today', ...stamp(), title: 'A small win worth keeping', body: 'The first recurrence finally made sense after I stopped trying to hold the whole problem in my head. Writing it down helped.', date: day, tags: ['university', 'learning'], mood: 'Clear', photoIds: [], linkedTaskId: 'task-dpp', reflectionType: 'memory' },
    { id: 'journal-walk', ...stamp(), title: 'The long way home', body: 'Took the quieter route and noticed how much lighter the evening felt. No metric for that, thankfully.', date: dateKey(subDays(today, 3)), tags: ['walking', 'personal'], mood: 'Good', photoIds: [], reflectionType: 'memory' },
  ]
  const logs: AppState['logs'] = {}
  habits.forEach(habit => { logs[habit.id] = {} })
  for (let i = 1; i <= 150; i++) {
    const date = subDays(today, i)
    const key = dateKey(date)
    if ((i * 7) % 11 > 2) logs['habit-duolingo'][key] = { value: i % 9 === 0 ? 8 : 15, fallback: i % 9 === 0, updatedAt: now() }
    if (date.getDay() !== 0 && date.getDay() !== 6 && i % 6 !== 0) logs['habit-review'][key] = { value: i % 8 === 0 ? 10 : 20, updatedAt: now() }
    if (i % 3 === 0) logs['habit-move'][key] = { value: 1, updatedAt: now() }
    if (i % 4 !== 0) logs['habit-evening'][key] = { value: 3, updatedAt: now() }
  }
  logs['habit-duolingo'][day] = { value: 8, updatedAt: now() }
  const sessions = Array.from({ length: 36 }, (_, i) => {
    const date = dateKey(subDays(today, i * 4 + 1))
    const minutes = 25 + (i % 3) * 15
    return { id: `session-${i}`, ...stamp(), date, startedAt: `${date}T10:00:00.000Z`, endedAt: `${date}T10:${String(minutes).padStart(2, '0')}:00.000Z`, minutes, seconds: minutes * 60, plannedMinutes: minutes, taskId: i % 2 ? 'task-dpp' : 'task-reading', source: 'timer' as const }
  })
  return {
    version: 2,
    deviceId: uid(),
    updatedAt: now(),
    tasks,
    habits,
    events,
    projects,
    journal,
    logs,
    sessions,
    nutrition: [
      { id: 'food-sample-1', ...stamp(), date: day, time: '12:30', meal: 'Lunch', name: 'Chicken and potato bowl', quantity: 1, unit: 'serving', calories: 650, protein: 42, source: 'manual' },
    ],
    weights: [{ id: 'weight-sample-1', ...stamp(), date: day, time: '07:30', weight: 70, unit: 'kg', source: 'manual' }],
    foods: [{ id: 'food-saved-1', ...stamp(), name: 'Chicken and potato bowl', quantity: 1, unit: 'serving', calories: 650, protein: 42, favorite: true }],
    inbox: [],
    reviews: [],
    conflicts: [],
    notificationLog: {},
    preferences: { ...DEFAULT_PREFERENCES, calorieTargetHistory: [...DEFAULT_PREFERENCES.calorieTargetHistory], colorPalette: [...DEFAULT_COLOR_PALETTE], dashboardOrder: [...DEFAULT_PREFERENCES.dashboardOrder] },
  }
}
