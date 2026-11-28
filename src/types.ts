export type View = 'today' | 'calendar' | 'habits' | 'projects' | 'journal' | 'progress' | 'focus' | 'nutrition' | 'inbox' | 'reviews' | 'history' | 'settings'
export type Category = 'Study' | 'Language' | 'Fitness' | 'Personal' | 'Work'
export type Priority = 'low' | 'medium' | 'high'
export type EntityCollection = 'tasks' | 'habits' | 'events' | 'projects' | 'journal' | 'sessions' | 'nutrition' | 'weights' | 'foods' | 'inbox' | 'reviews'
export type DashboardCard = 'metrics' | 'plan' | 'habits' | 'year' | 'memory' | 'tomorrow'
export type ThemeName = 'original' | 'midnight' | 'ocean' | 'forest' | 'sunset' | 'lavender' | 'rose' | 'sand' | 'graphite'
export type FocusSound = 'chime' | 'bell' | 'beep' | 'silent'

export interface EntityBase {
  id: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  revision: number
  syncedRevision?: number
  originDeviceId?: string
}

export interface Subtask {
  id: string
  title: string
  done: boolean
}

export interface Task extends EntityBase {
  title: string
  notes: string
  category: Category
  projectId?: string
  priority: Priority
  deadline?: string
  scheduledDate?: string
  startTime?: string
  endTime?: string
  estimate: number
  remaining: number
  nextAction: string
  links: string[]
  subtasks: Subtask[]
  color?: string
  habitId?: string
  reminder?: number
  habitContribution?: number
  habitContributionDay?: string
  completedAt?: string
}

export type HabitKind = 'daily' | 'duration' | 'quantity' | 'weekdays' | 'weekly' | 'weeklyTotal' | 'interval' | 'checklist' | 'upperLimit'

export interface Habit extends EntityBase {
  title: string
  category: Category
  kind: HabitKind
  target: number
  unit: string
  color: string
  weekdays: number[]
  intervalDays: number
  fallback?: number
  checklist: string[]
  pausedUntil?: string
  note: string
  targetHistory: { date: string; target: number }[]
}

export interface HabitLog {
  value: number
  note?: string
  fallback?: boolean
  updatedAt: string
}

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type RecurrenceKind = 'none' | RecurrenceFrequency | 'custom'

export interface RecurrenceRule {
  frequency: RecurrenceFrequency
  interval: number
  weekdays: number[]
  monthlyMode: 'date' | 'weekday'
  monthlyOrdinal: number
  monthlyWeekday: number
  end: 'never' | 'on' | 'after'
  until?: string
  count?: number
}

export interface CalendarEvent extends EntityBase {
  title: string
  date: string
  startTime: string
  endTime: string
  category: Category
  fixed: boolean
  location: string
  link: string
  reminder: number
  notes: string
  recurrence: RecurrenceKind
  recurrenceRule?: RecurrenceRule
  recurrenceId?: string
  originalOccurrenceDate?: string
  excludedDates?: string[]
  googleRecurrence?: string[]
  taskId?: string
  source?: 'local' | 'google'
  externalId?: string
  externalUpdatedAt?: string
}

export interface Project extends EntityBase {
  title: string
  description: string
  category: Category
  color: string
  deadline?: string
  targetHours: number
  status: 'active' | 'someday' | 'completed'
}

export interface JournalEntry extends EntityBase {
  title: string
  body: string
  date: string
  tags: string[]
  mood: string
  photoIds: string[]
  linkedTaskId?: string
  linkedHabitId?: string
  reflectionType?: 'memory' | 'daily'
}

export interface FocusSession extends EntityBase {
  date: string
  startedAt: string
  endedAt?: string
  minutes: number
  seconds?: number
  plannedMinutes?: number
  overtimeSeconds?: number
  taskId?: string
  habitId?: string
  note?: string
  source?: 'timer' | 'manual'
}

export interface TimerState {
  id: string
  taskId?: string
  habitId?: string
  title: string
  duration: number
  startedAt: string
  elapsedSeconds: number
  segmentStartedAt?: number
  running: boolean
  view: 'full' | 'mini' | 'hidden'
  targetNotified: boolean
  note?: string
  breakEndAt?: number
  breakDuration?: number
  breakRemainingSeconds?: number
  breakCompleteNotified?: boolean
}

export interface NutritionValues {
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  fiber?: number
}

export interface NutritionEntry extends EntityBase, NutritionValues {
  date: string
  time: string
  meal: string
  name: string
  quantity: number
  unit: string
  notes?: string
  savedFoodId?: string
  source?: 'manual' | 'import' | 'huawei'
  externalId?: string
}

export interface SavedFood extends EntityBase, NutritionValues {
  name: string
  quantity: number
  unit: string
  favorite: boolean
}

export interface WeightEntry extends EntityBase {
  date: string
  time: string
  weight: number
  unit: 'kg' | 'lb'
  note?: string
  source?: 'manual' | 'import' | 'huawei'
  externalId?: string
}

export interface CalorieTarget {
  date: string
  target: number
}

export interface InboxItem extends EntityBase {
  text: string
  processedAt?: string
  processedAs?: 'task' | 'memory' | 'meal'
}

export interface ReviewEntry extends EntityBase {
  period: 'weekly' | 'monthly'
  key: string
  start: string
  end: string
  wins: string
  challenges: string
  lessons: string
  nextPriorities: string
}

export interface SyncConflict extends EntityBase {
  collection: EntityCollection
  recordId: string
  localValue: unknown
  remoteValue: unknown
  resolvedAt?: string
}

export interface Preferences {
  theme: 'light' | 'dark'
  appearance: 'light' | 'dark' | 'system'
  colorTheme: ThemeName
  density: 'comfortable' | 'compact'
  defaultView: View
  weekStartsOn: 0 | 1
  dayStartHour: number
  dailyGoal: number
  defaultFocusDuration: number
  defaultBreakDuration: number
  focusSound: FocusSound
  calorieTarget: number
  calorieTargetHistory: CalorieTarget[]
  weightUnit: 'kg' | 'lb'
  weightGoal?: number
  dashboardOrder: DashboardCard[]
  hiddenDashboardCards: DashboardCard[]
  googleClientId: string
  lastSynced?: string
  lastCalendarSync?: string
  driveConnected: boolean
  calendarConnected: boolean
  autoSync: boolean
  syncError?: string
  sampleData: boolean
  colorPalette: string[]
  notificationsEnabled: boolean
  habitReminderTime: string
  quietHoursStart?: string
  quietHoursEnd?: string
}

export interface AppState {
  version: number
  deviceId: string
  updatedAt: string
  tasks: Task[]
  habits: Habit[]
  events: CalendarEvent[]
  projects: Project[]
  journal: JournalEntry[]
  logs: Record<string, Record<string, HabitLog>>
  sessions: FocusSession[]
  nutrition: NutritionEntry[]
  weights: WeightEntry[]
  foods: SavedFood[]
  inbox: InboxItem[]
  reviews: ReviewEntry[]
  conflicts: SyncConflict[]
  timer?: TimerState
  preferences: Preferences
  notificationLog: Record<string, string>
}

export interface GoogleIdentity {
  email: string
  name: string
  picture?: string
}
