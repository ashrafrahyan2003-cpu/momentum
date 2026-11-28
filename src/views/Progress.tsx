import { useState } from 'react'
import { addDays, endOfWeek, format, startOfWeek, subDays } from 'date-fns'
import { ArrowDownToLine, BarChart3, CalendarCheck2, ChevronLeft, ChevronRight, Clock3, Flame, RotateCcw, TrendingUp } from 'lucide-react'
import type { Category } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, CATEGORIES, dateKey, downloadBlob, focusMinutesOn, habitDueOn, habitProgress, minutesLabel, prettyDate, taskCompletionOn } from '@/lib/utils'
import { ContributionGrid, type GridMetric } from '@/components/ContributionGrid'

export function Progress({ onSelectDay }: { onSelectDay: (day: string) => void }) {
  const { state } = useAppStore()
  const [year, setYear] = useState(new Date().getFullYear())
  const [metric, setMetric] = useState<GridMetric>('consistency')
  const [category, setCategory] = useState<Category | 'All'>('All')
  const today = new Date()
  const thisWeekStart = startOfWeek(today, { weekStartsOn: state.preferences.weekStartsOn })
  const weekDays = Array.from({ length: 7 }, (_, i) => dateKey(addDays(thisWeekStart, i)))
  const lastWeekDays = Array.from({ length: 7 }, (_, i) => dateKey(addDays(thisWeekStart, i - 7)))
  const focusWeek = weekDays.reduce((sum, day) => sum + focusMinutesOn(state, day), 0)
  const focusLast = lastWeekDays.reduce((sum, day) => sum + focusMinutesOn(state, day), 0)
  const completedWeek = weekDays.reduce((sum, day) => sum + taskCompletionOn(state, day), 0)
  const plannedWeek = active(state.tasks).filter(task => weekDays.includes(task.scheduledDate ?? '')).reduce((sum, task) => sum + task.estimate, 0)
  const overdue = active(state.tasks).filter(task => !task.completedAt && task.deadline && task.deadline < dateKey())
  const upcoming = active(state.tasks).filter(task => !task.completedAt && task.deadline && task.deadline >= dateKey() && task.deadline <= dateKey(addDays(today, 14))).sort((a, b) => a.deadline!.localeCompare(b.deadline!))
  const weeks = Array.from({ length: 10 }, (_, index) => {
    const start = startOfWeek(subDays(today, (9 - index) * 7), { weekStartsOn: state.preferences.weekStartsOn })
    const days = Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i)))
    return { label: format(start, 'MMM d'), focus: days.reduce((sum, day) => sum + focusMinutesOn(state, day), 0), tasks: days.reduce((sum, day) => sum + taskCompletionOn(state, day), 0) }
  })
  const maxFocus = Math.max(1, ...weeks.map(week => week.focus))
  const totalFocus = state.sessions.filter(session => !session.deletedAt).reduce((sum, session) => sum + session.minutes, 0)
  const activeDays = Array.from({ length: 365 }, (_, i) => dateKey(subDays(today, i))).filter(day => focusMinutesOn(state, day) > 0 || taskCompletionOn(state, day) > 0 || Object.values(state.logs).some(logs => (logs[day]?.value ?? 0) > 0)).length
  const exportImage = () => {
    const canvas = document.createElement('canvas'); canvas.width = 1400; canvas.height = 760
    const context = canvas.getContext('2d')!
    const dark = state.preferences.theme === 'dark'
    context.fillStyle = dark ? '#1e211f' : '#f5f3ed'; context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = dark ? '#f2efe7' : '#292c29'; context.font = '700 50px Arial'; context.fillText('My year in motion', 72, 92)
    context.fillStyle = dark ? '#a9ada6' : '#777a73'; context.font = '24px Arial'; context.fillText(`${year} · ${metric} · Momentum`, 74, 132)
    const start = startOfWeek(new Date(year, 0, 1), { weekStartsOn: state.preferences.weekStartsOn })
    const cell = 22, gap = 5, originX = 74, originY = 190
    for (let i = 0; i < 371; i++) {
      const date = addDays(start, i); if (date.getFullYear() > year) break
      const day = dateKey(date)
      let value = 0
      if (metric === 'focus') value = Math.min(1, focusMinutesOn(state, day) / state.preferences.dailyGoal)
      else if (metric === 'tasks') value = Math.min(1, taskCompletionOn(state, day) / 4)
      else { const habits = active(state.habits).filter(habit => (category === 'All' || habit.category === category) && habitDueOn(habit, day, state.logs)); value = habits.length ? habits.reduce((sum, habit) => sum + habitProgress(habit, day, state.logs, state.preferences.weekStartsOn).ratio, 0) / habits.length : 0 }
      const level = value === 0 ? 0 : value < .35 ? 1 : value < .7 ? 2 : value < 1 ? 3 : 4
      const light = ['#e5e3dc','#e8c4b4','#d99a80','#c97352','#9f4f35']; const darkColors = ['#30342f','#604237','#87533f','#bd7555','#e39a77']
      context.fillStyle = (dark ? darkColors : light)[level]
      const x = originX + Math.floor(i / 7) * (cell + gap), y = originY + (i % 7) * (cell + gap)
      context.beginPath(); context.roundRect(x, y, cell, cell, 5); context.fill()
    }
    context.fillStyle = dark ? '#f2efe7' : '#292c29'; context.font = '700 30px Arial'; context.fillText(`${minutesLabel(totalFocus)} focused`, 74, 610); context.fillText(`${activeDays} active days`, 430, 610)
    context.fillStyle = dark ? '#a9ada6' : '#777a73'; context.font = '20px Arial'; context.fillText('Generated from my actual Momentum history', 74, 680)
    canvas.toBlob(blob => { if (blob) downloadBlob(blob, `momentum-${year}-${metric}.png`) }, 'image/png')
  }
  return <div className="page progress-page">
    <header className="view-header"><div><p className="eyebrow">Evidence, not a mysterious score</p><h1>Progress</h1><p>Separate consistency, focused time, and finished work—each tells a different truth.</p></div><button className="button primary" onClick={exportImage}><ArrowDownToLine size={17} />Share image</button></header>
    <section className="progress-stats"><div><span><Clock3 size={20} /></span><p>Total focused<strong>{minutesLabel(totalFocus)}</strong><small>Across recorded sessions</small></p></div><div><span><CalendarCheck2 size={20} /></span><p>Active days<strong>{activeDays}</strong><small>In the last 365 days</small></p></div><div><span><TrendingUp size={20} /></span><p>This week<strong>{minutesLabel(focusWeek)}</strong><small>{focusLast ? `${Math.round((focusWeek - focusLast) / focusLast * 100)}% versus last week` : 'Start a focus session to compare'}</small></p></div></section>
    <section className="panel progress-grid-panel"><header className="progress-controls"><div className="year-switch"><button className="icon-button" onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></button><h2>{year}</h2><button className="icon-button" disabled={year >= new Date().getFullYear()} onClick={() => setYear(year + 1)}><ChevronRight size={18} /></button></div><div className="segmented">{(['consistency','focus','tasks'] as GridMetric[]).map(item => <button className={metric === item ? 'active' : ''} key={item} onClick={() => setMetric(item)}>{item === 'focus' ? 'Focus minutes' : item === 'tasks' ? 'Completed tasks' : 'Consistency'}</button>)}</div></header><div className="filter-row compact">{(['All', ...CATEGORIES] as const).map(item => <button className={category === item ? 'active' : ''} key={item} onClick={() => setCategory(item)} disabled={metric !== 'consistency'}>{item}</button>)}</div><ContributionGrid state={state} year={year} metric={metric} category={category} onSelect={onSelectDay} /><p className="grid-caption">Select any square to see the tasks, habits, focus sessions, and memories behind it.</p></section>
    <div className="progress-lower"><section className="panel weekly-review"><header className="panel-header"><div><p className="eyebrow">Review → adjust</p><h2>Your week in context</h2></div><span className="review-badge">{format(thisWeekStart, 'MMM d')}–{format(endOfWeek(today, { weekStartsOn: state.preferences.weekStartsOn }), 'd')}</span></header><div className="review-numbers"><div><strong>{minutesLabel(plannedWeek)}</strong><span>planned this week</span></div><div><strong>{minutesLabel(focusWeek)}</strong><span>focused this week</span></div><div><strong>{completedWeek}</strong><span>tasks completed</span></div></div><div className="observation"><RotateCcw size={18} /><p>{plannedWeek > focusWeek * 2 && plannedWeek > 0 ? `You planned ${minutesLabel(plannedWeek)} and have logged ${minutesLabel(focusWeek)} so far. Consider shorter sessions or fewer commitments next week.` : focusWeek >= focusLast ? 'Your focused time is at or above last week’s level. Keep the plan sustainable rather than automatically adding more.' : 'Your focused time is below last week. Look at the coming week’s capacity before adding new commitments.'}</p></div>{overdue.length > 0 && <p className="review-warning">{overdue.length} open {overdue.length === 1 ? 'deadline has' : 'deadlines have'} passed. Reschedule the work without hiding the original deadline.</p>}</section>
      <section className="panel trend-panel"><header><div><p className="eyebrow">Ten-week pattern</p><h2>Focused time</h2></div><BarChart3 size={20} /></header><div className="bar-chart">{weeks.map(week => <div key={week.label}><div className="bar-track"><i style={{ height: `${Math.max(2, week.focus / maxFocus * 100)}%` }} title={`${week.label}: ${minutesLabel(week.focus)}`} /></div><span>{week.label}</span></div>)}</div></section></div>
    {upcoming.length > 0 && <section className="panel upcoming-deadlines"><header><div><p className="eyebrow">Next 14 days</p><h2>Deadlines to protect</h2></div><Flame size={20} /></header>{upcoming.map(task => <div key={task.id}><span>{prettyDate(task.deadline!, 'MMM d')}</span><strong>{task.title}</strong><small>{minutesLabel(task.remaining)} remaining</small></div>)}</section>}
  </div>
}
