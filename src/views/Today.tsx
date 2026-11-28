import { addDays, format } from 'date-fns'
import { ArrowRight, CalendarDays, CheckCircle2, ChevronRight, Clock3, Coffee, History, ImagePlus, Lightbulb, Plus, Sparkles, Utensils } from 'lucide-react'
import type { DashboardCard, Habit, Task, View } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, dateKey, focusMinutesOn, minutesLabel, prettyDate } from '@/lib/utils'
import { caloriesOn } from '@/lib/nutrition'
import { TaskRow } from '@/components/TaskRow'
import { HabitCard } from '@/components/HabitCard'
import { ContributionGrid } from '@/components/ContributionGrid'
import { eventsOn } from '@/lib/calendar'

export function Today({ onNavigate, onEditTask, onEditHabit, onNewJournal, onSelectDay }: { onNavigate: (view: View) => void; onEditTask: (task: Task) => void; onEditHabit: (habit: Habit) => void; onNewJournal: () => void; onSelectDay: (day: string) => void }) {
  const { state, startTimer } = useAppStore()
  const today = dateKey()
  const tomorrow = dateKey(addDays(new Date(), 1))
  const tasks = active(state.tasks).filter(task => !task.completedAt && (task.scheduledDate === today || (!!task.deadline && task.deadline <= today))).sort((a, b) => (a.startTime ?? '23:59').localeCompare(b.startTime ?? '23:59'))
  const events = eventsOn(state, today)
  const habits = active(state.habits)
  const planned = tasks.reduce((sum, task) => sum + task.remaining, 0)
  const focus = focusMinutesOn(state, today)
  const completedTasks = active(state.tasks).filter(task => task.completedAt && dateKey(new Date(task.completedAt)) === today)
  const next = tasks[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const focusDuration = state.preferences.defaultFocusDuration
  const calories = caloriesOn(state, today)
  const visible = (id: DashboardCard) => !state.preferences.hiddenDashboardCards.includes(id)

  const cards: Record<DashboardCard, React.ReactNode> = {
    metrics: <section className="metric-strip"><div><span className="metric-icon coral"><CalendarDays size={18} /></span><p>Planned work<strong>{minutesLabel(planned)}</strong></p></div><div><span className="metric-icon green"><CheckCircle2 size={18} /></span><p>Completed today<strong>{completedTasks.length} tasks</strong></p></div><div><span className="metric-icon blue"><Clock3 size={18} /></span><p>Focused today<strong>{minutesLabel(focus)}</strong></p></div><div><span className="metric-icon coral"><Utensils size={18} /></span><p>Nutrition today<strong>{Math.round(calories)} kcal</strong></p></div></section>,
    plan: <div className="today-plan-stack">
      {next && <section className="next-card"><div className="next-card-copy"><p className="eyebrow"><Lightbulb size={14} />Your next clear step</p><h2>{next.nextAction || next.title}</h2><p>{next.title} · {minutesLabel(next.remaining)} remaining</p><div className="next-actions"><button className="button light" onClick={() => startTimer({ taskId: next.id, title: next.title, duration: focusDuration })}><Clock3 size={16} />Start {focusDuration} minutes</button><button className="button text-light" onClick={() => startTimer({ taskId: next.id, title: next.title, duration: 5 })}>Just 5 minutes <ChevronRight size={15} /></button></div></div><button className="next-open" onClick={() => onEditTask(next)} aria-label="Edit next task"><ArrowRight size={22} /></button><div className="next-doodle"><i /><i /><i /></div></section>}
      <section className="panel"><header className="panel-header"><div><h2>Today’s plan</h2><p>{events.length} events · {tasks.length} open tasks</p></div><button className="button secondary small" onClick={() => onNavigate('calendar')}>Full calendar <ArrowRight size={14} /></button></header>
        {events.length > 0 && <div className="agenda-list">{events.map(event => <article className="agenda-row" key={event.id}><div className="agenda-time">{event.startTime}<small>{event.endTime}</small></div><span className={`agenda-line ${event.fixed ? 'fixed' : ''}`} style={{ background: 'var(--coral)' }} /><div><strong>{event.title}</strong><p>{event.location || (event.fixed ? 'Fixed commitment' : 'Work block')}</p></div></article>)}</div>}
        <div className="task-list">{tasks.map(task => <TaskRow key={task.id} task={task} onEdit={() => onEditTask(task)} onFocus={() => startTimer({ taskId: task.id, title: task.title, duration: focusDuration })} />)}</div>
        {completedTasks.length > 0 && <details className="completed-tasks"><summary>Completed today <span>{completedTasks.length}</span></summary><div className="task-list">{completedTasks.map(task => <TaskRow key={task.id} task={task} onEdit={() => onEditTask(task)} compact />)}</div></details>}
        {!tasks.length && !events.length && <div className="quiet-empty"><Coffee size={24} /><strong>Your day is open.</strong><span>Add something meaningful, or leave the space alone.</span></div>}
      </section>
    </div>,
    habits: <section className="panel habit-panel"><header className="panel-header"><div><h2>Daily rhythms</h2><p>Partial progress is still progress.</p></div><button className="button secondary small" onClick={() => onNavigate('habits')}>All habits <ArrowRight size={14} /></button></header><div className="habit-grid">{habits.map(habit => <HabitCard key={habit.id} habit={habit} day={today} onEdit={() => onEditHabit(habit)} />)}</div></section>,
    year: <section className="panel year-card"><header><div><p className="eyebrow">Your year in motion</p><h3>{new Date().getFullYear()}</h3></div><button className="icon-button" onClick={() => onNavigate('progress')} aria-label="Open progress"><ArrowRight size={17} /></button></header><ContributionGrid state={state} year={new Date().getFullYear()} onSelect={onSelectDay} compact /><div className="year-card-footer"><span><i className="legend-dot" />Every square is a real day</span><button onClick={() => onNavigate('progress')}>Explore progress</button></div></section>,
    memory: <section className="memory-prompt"><div className="memory-icon"><ImagePlus size={22} /></div><p className="eyebrow">A note for future you</p><h3>What made today feel like yours?</h3><p>Add a reflection, a few words, or an original photo. Everything stays together in Memories.</p><button className="button secondary" onClick={onNewJournal}><Plus size={16} />Keep a memory</button></section>,
    tomorrow: <section className="panel tomorrow-card"><p className="eyebrow">On the horizon</p><h3>{prettyDate(tomorrow, 'EEEE')}</h3><p>{active(state.tasks).filter(task => task.scheduledDate === tomorrow).length} tasks planned · {eventsOn(state, tomorrow).length} events</p><button onClick={() => onNavigate('calendar')}>Look ahead <ArrowRight size={14} /></button></section>,
  }

  return <div className="page today-page">
    <header className="page-hero"><div><p className="eyebrow">{format(new Date(), 'EEEE, MMMM d')}</p><h1>{greeting}.<br /><em>Make today yours.</em></h1><p className="hero-subtitle">A clear next step, a little progress, and something worth remembering.</p><button className="button secondary small hero-history" onClick={() => onNavigate('history')}><History size={15} />Open day history</button></div><div className="day-orbit"><span>{format(new Date(), 'd')}</span><small>{format(new Date(), 'MMM')}</small><i /></div></header>
    {state.preferences.sampleData && <div className="sample-note"><Sparkles size={15} /><span>You’re exploring a sample workspace. Your edits are saved locally; clear the samples anytime in Settings.</span><button onClick={() => onNavigate('settings')}>Manage data <ArrowRight size={13} /></button></div>}
    <div className="today-dashboard">{state.preferences.dashboardOrder.filter(visible).map(id => <div key={id} className={`dashboard-slot dashboard-${id}`}>{cards[id]}</div>)}</div>
  </div>
}
