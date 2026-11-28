import { addDays, endOfYear, format, startOfWeek, startOfYear } from 'date-fns'
import type { AppState, Category, Habit } from '@/types'
import { active, clamp, dateKey, focusMinutesOn, habitDueOn, habitProgress, taskCompletionOn } from '@/lib/utils'

export type GridMetric = 'consistency' | 'focus' | 'tasks'

export function ContributionGrid({ state, year, metric = 'consistency', category, habit, onSelect, compact = false }: { state: AppState; year: number; metric?: GridMetric; category?: Category | 'All'; habit?: Habit; onSelect?: (day: string) => void; compact?: boolean }) {
  const start = startOfWeek(startOfYear(new Date(year, 0, 1)), { weekStartsOn: state.preferences.weekStartsOn })
  const end = endOfYear(new Date(year, 0, 1))
  const days: string[] = []
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) days.push(dateKey(cursor))
  const months = Array.from({ length: 12 }, (_, month) => {
    const first = dateKey(new Date(year, month, 1))
    return { label: format(new Date(year, month, 1), 'MMM'), index: Math.floor(days.indexOf(first) / 7) }
  }).filter(item => item.index >= 0)
  const valueFor = (day: string) => {
    if (habit) return habitProgress(habit, day, state.logs, state.preferences.weekStartsOn).ratio
    if (metric === 'focus') return clamp(focusMinutesOn(state, day) / state.preferences.dailyGoal, 0, 1)
    if (metric === 'tasks') return clamp(taskCompletionOn(state, day) / 4, 0, 1)
    const habits = active(state.habits).filter(item => (!category || category === 'All' || item.category === category) && habitDueOn(item, day, state.logs))
    if (!habits.length) return 0
    return habits.reduce((sum, item) => sum + habitProgress(item, day, state.logs, state.preferences.weekStartsOn).ratio, 0) / habits.length
  }
  const labelFor = (day: string) => {
    if (metric === 'focus' && !habit) return `${focusMinutesOn(state, day)} focus minutes`
    if (metric === 'tasks' && !habit) return `${taskCompletionOn(state, day)} completed tasks`
    return `${Math.round(valueFor(day) * 100)}% ${habit ? 'of target' : 'consistency'}`
  }
  return <div className={`contribution-wrap ${compact ? 'compact' : ''}`}>
    <div className="month-labels">{months.map(item => <span key={item.label} style={{ gridColumn: item.index + 1 }}>{item.label}</span>)}</div>
    <div className="grid-with-days"><div className="weekday-labels">{(state.preferences.weekStartsOn === 1 ? ['Mon','Wed','Fri'] : ['Sun','Tue','Thu']).map(label => <span key={label}>{label}</span>)}</div><div className="contribution-grid" role="grid" aria-label={`${year} activity`}>
      {days.map(day => { const value = day <= dateKey() ? valueFor(day) : 0; return <button key={day} role="gridcell" aria-label={`${format(new Date(`${day}T12:00:00`), 'MMM d, yyyy')}: ${labelFor(day)}`} title={`${format(new Date(`${day}T12:00:00`), 'MMM d, yyyy')} · ${labelFor(day)}`} className={`contribution-cell level-${value === 0 ? 0 : value < .35 ? 1 : value < .7 ? 2 : value < 1 ? 3 : 4} ${day > dateKey() ? 'future' : ''}`} style={habit ? { '--grid-accent': habit.color } as React.CSSProperties : undefined} onClick={() => onSelect?.(day)} /> })}
    </div></div>
    <div className="grid-legend"><span>Less</span>{[0,1,2,3,4].map(level => <i key={level} className={`contribution-cell level-${level}`} style={habit ? { '--grid-accent': habit.color } as React.CSSProperties : undefined} />)}<span>More</span></div>
  </div>
}
