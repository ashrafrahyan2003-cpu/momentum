import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppState, EntityCollection, Habit, TimerState } from '@/types'
import { createSeed, DEFAULT_PREFERENCES } from '@/lib/seed'
import { dateKey, now, uid } from '@/lib/utils'
import { normalizeHexColor, normalizePalette } from '@/lib/colors'
import { dueNotifications, isQuietHours, notificationSupported, sendNotification } from '@/lib/notifications'
import { playFocusSound } from '@/lib/sound'
import { recurrenceRuleFor } from '@/lib/recurrence'

const STORAGE_KEY = 'momentum-workspace-v1'
const collections: EntityCollection[] = ['tasks', 'habits', 'events', 'projects', 'journal', 'sessions', 'nutrition', 'weights', 'foods', 'inbox', 'reviews']
const validViews = ['today', 'calendar', 'habits', 'projects', 'journal', 'progress', 'focus', 'nutrition', 'inbox', 'reviews', 'history', 'settings']
const dashboardCards = ['metrics', 'plan', 'habits', 'year', 'memory', 'tomorrow']

interface StoreValue {
  state: AppState
  setState: React.Dispatch<React.SetStateAction<AppState>>
  addItem: (collection: EntityCollection, item: any) => void
  updateItem: (collection: EntityCollection, id: string, patch: Record<string, any>) => void
  removeItem: (collection: EntityCollection, id: string) => void
  restoreItem: (collection: EntityCollection, id: string) => void
  toggleTaskCompletion: (id: string) => void
  logHabit: (habitId: string, day: string, value: number, note?: string, fallback?: boolean) => void
  startTimer: (timer: { taskId?: string; habitId?: string; title: string; duration?: number }) => void
  pauseTimer: () => void
  resumeTimer: () => void
  cancelTimer: () => void
  finishTimer: (options?: { note?: string; completeTask?: boolean }) => void
  setTimerView: (view: TimerState['view']) => void
  adjustTimer: (minutes: number) => void
  startBreak: (minutes?: number) => void
  importState: (next: AppState) => void
  clearWorkspace: () => void
}

const Store = createContext<StoreValue | null>(null)

function finite(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function optionalNonNegative(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function normalizeEntity<T extends { id: string; createdAt: string; updatedAt: string; revision?: number; syncedRevision?: number }>(item: T): T & { revision: number } {
  const revision = Math.max(1, Math.floor(finite(item.revision, 1)))
  return { ...item, revision, syncedRevision: Math.max(0, Math.floor(finite(item.syncedRevision, revision))) }
}

export function timerElapsed(timer: TimerState, at = Date.now()) {
  const segment = timer.running && timer.segmentStartedAt ? Math.max(0, (at - timer.segmentStartedAt) / 1000) : 0
  return Math.max(0, timer.elapsedSeconds + segment)
}

export function normalizeState(state: AppState): AppState {
  const raw = state as AppState
  const result: any = { ...raw, version: 3 }
  for (const collection of collections) {
    const values = Array.isArray(raw[collection]) ? raw[collection] : []
    result[collection] = values.map((item: any) => normalizeEntity(item))
  }
  result.tasks = result.tasks.map((task: any) => ({
    ...task,
    color: normalizeHexColor(task.color),
    estimate: Math.max(0, finite(task.estimate, 25)),
    remaining: Math.max(0, finite(task.remaining, finite(task.estimate, 25))),
    links: Array.isArray(task.links) ? task.links : [],
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    reminder: typeof task.reminder === 'number' && Number.isFinite(task.reminder) && task.reminder >= 0 ? task.reminder : undefined,
  }))
  result.events = result.events.map((event: any) => {
    const recurrence = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(event.recurrence) ? event.recurrence : 'none'
    const normalized = { ...event, recurrence }
    const recurrenceRule = recurrenceRuleFor(normalized)
    return {
      ...normalized,
      recurrenceRule,
      excludedDates: Array.isArray(event.excludedDates) ? Array.from(new Set(event.excludedDates.filter((day: unknown) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))).sort() : [],
      googleRecurrence: Array.isArray(event.googleRecurrence) ? event.googleRecurrence.filter((line: unknown) => typeof line === 'string') : undefined,
    }
  })
  result.sessions = result.sessions.map((session: any) => {
    const seconds = Math.max(0, finite(session.seconds, finite(session.minutes, 0) * 60))
    return { ...session, seconds, minutes: seconds / 60 }
  })
  const normalizeFood = (entry: any) => ({
    ...entry,
    calories: Math.max(0, finite(entry.calories, 0)),
    quantity: Math.max(0, finite(entry.quantity, 1)),
    protein: optionalNonNegative(entry.protein),
    carbs: optionalNonNegative(entry.carbs),
    fat: optionalNonNegative(entry.fat),
    fiber: optionalNonNegative(entry.fiber),
  })
  result.nutrition = result.nutrition.map(normalizeFood)
  result.foods = result.foods.map((food: any) => ({ ...normalizeFood(food), favorite: food.favorite === true }))
  result.weights = result.weights.map((entry: any) => ({ ...entry, weight: Math.max(0, finite(entry.weight, 0)) }))
  result.logs = raw.logs && typeof raw.logs === 'object' && !Array.isArray(raw.logs) ? raw.logs : {}
  result.conflicts = Array.isArray(raw.conflicts) ? raw.conflicts.map((item: any) => normalizeEntity(item)) : []
  const oldPreferences = raw.preferences ?? DEFAULT_PREFERENCES
  const appearance = ['light', 'dark', 'system'].includes(oldPreferences.appearance) ? oldPreferences.appearance : oldPreferences.theme === 'dark' ? 'dark' : 'light'
  const order = Array.isArray(oldPreferences.dashboardOrder) ? oldPreferences.dashboardOrder.filter((item: any) => dashboardCards.includes(item)) : []
  const dashboardOrder = [...order, ...DEFAULT_PREFERENCES.dashboardOrder.filter(item => !order.includes(item))]
  const calorieTargetHistory = Array.isArray(oldPreferences.calorieTargetHistory) ? oldPreferences.calorieTargetHistory.filter((item: any) => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.target) && item.target > 0) : []
  result.preferences = {
    ...DEFAULT_PREFERENCES,
    ...oldPreferences,
    appearance,
    theme: appearance === 'dark' ? 'dark' : 'light',
    defaultView: validViews.includes(oldPreferences.defaultView) ? oldPreferences.defaultView : 'today',
    dayStartHour: Math.min(22, Math.max(0, Math.floor(finite(oldPreferences.dayStartHour, 6)))),
    defaultFocusDuration: Math.min(480, Math.max(1, finite(oldPreferences.defaultFocusDuration, 25))),
    defaultBreakDuration: Math.min(120, Math.max(1, finite(oldPreferences.defaultBreakDuration, 5))),
    focusSound: ['chime', 'bell', 'beep', 'silent'].includes(oldPreferences.focusSound) ? oldPreferences.focusSound : 'chime',
    calorieTarget: Math.max(1, finite(oldPreferences.calorieTarget, 2000)),
    calorieTargetHistory: calorieTargetHistory.length ? calorieTargetHistory : [{ date: '2020-01-01', target: Math.max(1, finite(oldPreferences.calorieTarget, 2000)) }],
    dashboardOrder,
    hiddenDashboardCards: Array.isArray(oldPreferences.hiddenDashboardCards) ? oldPreferences.hiddenDashboardCards.filter((item: any) => dashboardCards.includes(item)) : [],
    colorPalette: normalizePalette(oldPreferences.colorPalette),
    notificationsEnabled: oldPreferences.notificationsEnabled === true,
    driveConnected: oldPreferences.driveConnected === true,
    calendarConnected: oldPreferences.calendarConnected === true,
    autoSync: oldPreferences.autoSync !== false,
    habitReminderTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(oldPreferences.habitReminderTime) ? oldPreferences.habitReminderTime : DEFAULT_PREFERENCES.habitReminderTime,
  }
  result.notificationLog = raw.notificationLog && typeof raw.notificationLog === 'object' && !Array.isArray(raw.notificationLog)
    ? Object.fromEntries(Object.entries(raw.notificationLog).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    : {}
  const oldTimer = raw.timer as any
  if (oldTimer) {
    const duration = Math.max(1, finite(oldTimer.duration, 25))
    const elapsedSeconds = Math.max(0, finite(oldTimer.elapsedSeconds, Math.max(0, duration * 60 - finite(oldTimer.remaining, duration * 60))))
    const running = oldTimer.running === true && !oldTimer.breakEndAt
    result.timer = {
      id: typeof oldTimer.id === 'string' ? oldTimer.id : uid(),
      taskId: oldTimer.taskId,
      habitId: oldTimer.habitId,
      title: typeof oldTimer.title === 'string' ? oldTimer.title : 'Focus session',
      duration,
      startedAt: typeof oldTimer.startedAt === 'string' ? oldTimer.startedAt : now(),
      elapsedSeconds,
      segmentStartedAt: running ? Date.now() : undefined,
      running,
      view: ['full', 'mini', 'hidden'].includes(oldTimer.view) ? oldTimer.view : 'mini',
      targetNotified: oldTimer.targetNotified === true || elapsedSeconds >= duration * 60,
      note: oldTimer.note,
      breakEndAt: finite(oldTimer.breakEndAt, 0) || undefined,
      breakDuration: oldTimer.breakDuration,
      breakRemainingSeconds: oldTimer.breakEndAt ? Math.max(0, Math.ceil((oldTimer.breakEndAt - Date.now()) / 1000)) : undefined,
      breakCompleteNotified: oldTimer.breakCompleteNotified === true,
    }
  } else result.timer = undefined
  return result as AppState
}

function isTimeHabit(habit: Habit) {
  return habit.unit === 'min' || habit.kind === 'duration' || habit.kind === 'weeklyTotal'
}

function adjustHabitLog(logs: AppState['logs'], habitId: string, day: string, delta: number) {
  const existing = logs[habitId]?.[day]
  const current = typeof existing?.value === 'number' && Number.isFinite(existing.value) ? existing.value : 0
  return {
    ...logs,
    [habitId]: {
      ...logs[habitId],
      [day]: { ...existing, value: Math.max(0, current + delta), updatedAt: now() },
    },
  }
}

function setTaskCompletion(state: AppState, id: string, complete: boolean): AppState {
  const task = state.tasks.find(item => item.id === id)
  if (!task || task.deletedAt) return state
  const timestamp = now()
  if (complete) {
    if (task.completedAt) return state
    const habit = task.habitId ? state.habits.find(item => item.id === task.habitId && !item.deletedAt) : undefined
    const day = task.scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(task.scheduledDate) ? task.scheduledDate : dateKey()
    let contribution = 0
    if (habit && isTimeHabit(habit)) {
      const focused = state.sessions.reduce((sum, session) => session.taskId === task.id && session.habitId === habit.id && !session.deletedAt && Number.isFinite(session.minutes) ? sum + Math.max(0, session.minutes) : sum, 0)
      contribution = Math.max(0, task.estimate - focused)
    } else if (habit) contribution = 1
    return {
      ...state,
      tasks: state.tasks.map(item => item.id === id ? { ...item, completedAt: timestamp, habitContribution: contribution > 0 ? contribution : undefined, habitContributionDay: contribution > 0 ? day : undefined, updatedAt: timestamp, revision: item.revision + 1 } : item),
      logs: habit && contribution > 0 ? adjustHabitLog(state.logs, habit.id, day, contribution) : state.logs,
      updatedAt: timestamp,
    }
  }
  if (!task.completedAt) return state
  const contribution = finite(task.habitContribution, 0)
  const contributionDay = task.habitContributionDay
  return {
    ...state,
    tasks: state.tasks.map(item => item.id === id ? { ...item, completedAt: undefined, habitContribution: undefined, habitContributionDay: undefined, updatedAt: timestamp, revision: item.revision + 1 } : item),
    logs: task.habitId && contributionDay && contribution > 0 ? adjustHabitLog(state.logs, task.habitId, contributionDay, -contribution) : state.logs,
    updatedAt: timestamp,
  }
}

function loadState(): AppState {
  let raw = ''
  try {
    raw = localStorage.getItem(STORAGE_KEY) ?? ''
    if (!raw) return createSeed()
    const parsed = JSON.parse(raw) as AppState
    if (!Array.isArray(parsed.tasks) || !parsed.preferences) throw new Error('Invalid workspace')
    return normalizeState(parsed)
  } catch {
    if (raw) {
      try { localStorage.setItem(`momentum-recovery-${Date.now()}`, raw) } catch { /* retain the original key */ }
    }
    return createSeed()
  }
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch { /* storage errors remain visible to export/sync */ }
  }, [state])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = state.preferences.appearance === 'dark' || (state.preferences.appearance === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.dataset.colorTheme = state.preferences.colorTheme
      document.documentElement.dataset.density = state.preferences.density
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [state.preferences.appearance, state.preferences.colorTheme, state.preferences.density])

  useEffect(() => {
    const timer = state.timer
    if (!timer || (!timer.running && !timer.breakEndAt)) return
    const tick = () => setState(previous => {
      const current = previous.timer
      if (!current) return previous
      const elapsed = timerElapsed(current)
      const breakRemainingSeconds = current.breakEndAt ? Math.max(0, Math.ceil((current.breakEndAt - Date.now()) / 1000)) : undefined
      const breakComplete = breakRemainingSeconds === 0 && !!current.breakEndAt && !current.breakCompleteNotified
      if (Math.floor(elapsed) === Math.floor(current.elapsedSeconds) && breakRemainingSeconds === current.breakRemainingSeconds && !breakComplete) return previous
      return { ...previous, timer: { ...current, elapsedSeconds: Math.floor(elapsed), segmentStartedAt: current.running ? Date.now() : undefined, breakRemainingSeconds, breakCompleteNotified: breakComplete || current.breakCompleteNotified } }
    })
    tick()
    const interval = window.setInterval(tick, 500)
    return () => window.clearInterval(interval)
  }, [state.timer?.id, state.timer?.running, state.timer?.segmentStartedAt, state.timer?.breakEndAt, state.timer?.breakCompleteNotified])

  useEffect(() => {
    if (!state.preferences.notificationsEnabled || !notificationSupported() || Notification.permission !== 'granted') return
    const check = () => setState(previous => {
      if (!previous.preferences.notificationsEnabled || Notification.permission !== 'granted') return previous
      const delivered = dueNotifications(previous).filter(item => !previous.notificationLog[item.key] && sendNotification(item.title, item.body, item.key))
      if (!delivered.length) return previous
      const cutoff = Date.now() - 45 * 86400000
      const notificationLog = Object.fromEntries(Object.entries(previous.notificationLog).filter(([, value]) => new Date(value).getTime() > cutoff))
      delivered.forEach(item => { notificationLog[item.key] = now() })
      return { ...previous, notificationLog }
    })
    check()
    const interval = window.setInterval(check, 30000)
    return () => window.clearInterval(interval)
  }, [state.preferences.notificationsEnabled, state.preferences.habitReminderTime, state.preferences.weekStartsOn, state.preferences.quietHoursStart, state.preferences.quietHoursEnd, state.tasks, state.habits, state.events, state.logs, state.timer?.id, state.timer?.targetNotified, state.timer?.breakCompleteNotified])

  const targetReached = !!state.timer && state.timer.elapsedSeconds >= state.timer.duration * 60 && !state.timer.targetNotified
  useEffect(() => {
    if (!targetReached) return
    const timeout = window.setTimeout(() => setState(previous => previous.timer ? { ...previous, timer: { ...previous.timer, targetNotified: true } } : previous), 0)
    if (!isQuietHours(state.preferences)) playFocusSound(state.preferences.focusSound)
    if (state.preferences.notificationsEnabled && !isQuietHours(state.preferences)) sendNotification('Focus target reached', `${state.timer?.title} · You can finish or continue into overtime.`, `focus-${state.timer?.id}`)
    return () => window.clearTimeout(timeout)
  }, [targetReached, state.preferences, state.timer?.id, state.timer?.title])

  const breakComplete = !!state.timer?.breakCompleteNotified
  useEffect(() => {
    if (!breakComplete) return
    if (!isQuietHours(state.preferences)) playFocusSound(state.preferences.focusSound)
    if (state.preferences.notificationsEnabled && !isQuietHours(state.preferences)) sendNotification('Break finished', 'Your focus session is paused and ready when you are.', `break-${state.timer?.id}-${state.timer?.breakEndAt}`)
  }, [breakComplete])

  const touch = useCallback((previous: AppState): AppState => ({ ...previous, updatedAt: now() }), [])
  const addItem = useCallback((collection: EntityCollection, item: any) => {
    setState(previous => touch({ ...previous, [collection]: [...previous[collection], { ...item, revision: 1, syncedRevision: 0, originDeviceId: previous.deviceId }] }))
  }, [touch])
  const updateItem = useCallback((collection: EntityCollection, id: string, patch: Record<string, any>) => {
    setState(previous => touch({ ...previous, [collection]: previous[collection].map((item: any) => item.id === id ? { ...item, ...patch, updatedAt: now(), revision: finite(item.revision, 1) + 1, originDeviceId: previous.deviceId } : item) }))
  }, [touch])
  const removeItem = useCallback((collection: EntityCollection, id: string) => { updateItem(collection, id, { deletedAt: now() }) }, [updateItem])
  const restoreItem = useCallback((collection: EntityCollection, id: string) => { updateItem(collection, id, { deletedAt: undefined }) }, [updateItem])
  const toggleTaskCompletion = useCallback((id: string) => {
    setState(previous => setTaskCompletion(previous, id, !previous.tasks.find(item => item.id === id)?.completedAt))
  }, [])
  const logHabit = useCallback((habitId: string, day: string, value: number, note?: string, fallback?: boolean) => {
    setState(previous => touch({ ...previous, logs: { ...previous.logs, [habitId]: { ...previous.logs[habitId], [day]: { value: Math.max(0, finite(value, 0)), note, fallback, updatedAt: now() } } } }))
  }, [touch])
  const startTimer = useCallback((timer: { taskId?: string; habitId?: string; title: string; duration?: number }) => {
    setState(previous => {
      if (previous.timer) return previous
      const duration = Math.min(480, Math.max(1, Math.round(finite(timer.duration, previous.preferences.defaultFocusDuration))))
      return touch({ ...previous, timer: { id: uid(), taskId: timer.taskId, habitId: timer.habitId, title: timer.title.trim() || 'Focus session', duration, startedAt: now(), elapsedSeconds: 0, segmentStartedAt: Date.now(), running: true, view: 'full', targetNotified: false } })
    })
  }, [touch])
  const pauseTimer = useCallback(() => setState(previous => {
    if (!previous.timer) return previous
    return touch({ ...previous, timer: { ...previous.timer, elapsedSeconds: timerElapsed(previous.timer), running: false, segmentStartedAt: undefined, breakEndAt: undefined, breakRemainingSeconds: undefined, breakCompleteNotified: undefined } })
  }), [touch])
  const resumeTimer = useCallback(() => setState(previous => previous.timer ? touch({ ...previous, timer: { ...previous.timer, running: true, segmentStartedAt: Date.now(), breakEndAt: undefined, breakRemainingSeconds: undefined, breakCompleteNotified: undefined } }) : previous), [touch])
  const cancelTimer = useCallback(() => setState(previous => touch({ ...previous, timer: undefined })), [touch])
  const finishTimer = useCallback((options?: { note?: string; completeTask?: boolean }) => {
    setState(previous => {
      const timer = previous.timer
      if (!timer) return previous
      const seconds = Math.floor(timerElapsed(timer))
      if (seconds <= 0) return touch({ ...previous, timer: undefined })
      const endedAt = now()
      const day = dateKey()
      const linkedTask = timer.taskId ? previous.tasks.find(task => task.id === timer.taskId) : undefined
      const habitId = timer.habitId ?? linkedTask?.habitId
      const session = normalizeEntity({ id: uid(), createdAt: endedAt, updatedAt: endedAt, syncedRevision: 0, originDeviceId: previous.deviceId, date: day, startedAt: timer.startedAt, endedAt, minutes: seconds / 60, seconds, plannedMinutes: timer.duration, overtimeSeconds: Math.max(0, seconds - timer.duration * 60), taskId: timer.taskId, habitId, note: options?.note?.trim() || undefined, source: 'timer' as const })
      const tasks = timer.taskId ? previous.tasks.map(task => task.id === timer.taskId ? { ...task, remaining: Math.max(0, task.remaining - seconds / 60), updatedAt: endedAt, revision: task.revision + 1 } : task) : previous.tasks
      const habit = habitId ? previous.habits.find(item => item.id === habitId && !item.deletedAt) : undefined
      let next: AppState = touch({ ...previous, tasks, logs: habit && isTimeHabit(habit) ? adjustHabitLog(previous.logs, habit.id, day, seconds / 60) : previous.logs, sessions: [...previous.sessions, session], timer: undefined })
      if (options?.completeTask && timer.taskId) next = setTaskCompletion(next, timer.taskId, true)
      return next
    })
  }, [touch])
  const setTimerView = useCallback((view: TimerState['view']) => setState(previous => previous.timer ? { ...previous, timer: { ...previous.timer, view } } : previous), [])
  const adjustTimer = useCallback((minutes: number) => setState(previous => {
    if (!previous.timer) return previous
    const duration = Math.min(1440, Math.max(1, previous.timer.duration + minutes))
    const elapsed = timerElapsed(previous.timer)
    return touch({ ...previous, timer: { ...previous.timer, duration, targetNotified: elapsed < duration * 60 ? false : previous.timer.targetNotified } })
  }), [touch])
  const startBreak = useCallback((minutes?: number) => setState(previous => {
    if (!previous.timer) return previous
    const duration = Math.max(1, Math.round(minutes ?? previous.preferences.defaultBreakDuration))
    return touch({ ...previous, timer: { ...previous.timer, elapsedSeconds: timerElapsed(previous.timer), running: false, segmentStartedAt: undefined, breakDuration: duration, breakEndAt: Date.now() + duration * 60000, breakRemainingSeconds: duration * 60, breakCompleteNotified: false } })
  }), [touch])
  const importState = useCallback((next: AppState) => setState(previous => {
    try { localStorage.setItem(`momentum-pre-import-${Date.now()}`, JSON.stringify(previous)) } catch { /* continue with the validated import */ }
    return { ...normalizeState(next), deviceId: previous.deviceId, updatedAt: now() }
  }), [])
  const clearWorkspace = useCallback(() => {
    const empty = createSeed()
    setState(previous => ({ ...empty, tasks: [], habits: [], events: [], projects: [], journal: [], logs: {}, sessions: [], nutrition: [], weights: [], foods: [], inbox: [], reviews: [], conflicts: [], preferences: { ...previous.preferences, sampleData: false } }))
  }, [])

  const value = useMemo(() => ({ state, setState, addItem, updateItem, removeItem, restoreItem, toggleTaskCompletion, logHabit, startTimer, pauseTimer, resumeTimer, cancelTimer, finishTimer, setTimerView, adjustTimer, startBreak, importState, clearWorkspace }), [state, addItem, updateItem, removeItem, restoreItem, toggleTaskCompletion, logHabit, startTimer, pauseTimer, resumeTimer, cancelTimer, finishTimer, setTimerView, adjustTimer, startBreak, importState, clearWorkspace])
  return <Store.Provider value={value}>{children}</Store.Provider>
}

export function useAppStore() {
  const value = useContext(Store)
  if (!value) throw new Error('useAppStore must be used inside AppStoreProvider')
  return value
}
