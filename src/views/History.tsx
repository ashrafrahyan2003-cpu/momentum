import { useMemo, useState } from 'react'
import { addDays, format } from 'date-fns'
import { BookHeart, CheckCircle2, ChevronLeft, ChevronRight, Clock3, History as HistoryIcon, Target, Utensils } from 'lucide-react'
import type { JournalEntry, Task, View } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, dateKey, minutesLabel, prettyDate } from '@/lib/utils'
import { eventsOn } from '@/lib/calendar'

type HistoryFilter = 'all' | 'tasks' | 'focus' | 'habits' | 'nutrition' | 'memories'
type HistoryItem = { id: string; type: Exclude<HistoryFilter, 'all'>; time: string; title: string; detail: string; task?: Task; journal?: JournalEntry }

export function History({ onNavigate, onEditTask, onEditJournal }: { onNavigate: (view: View) => void; onEditTask: (task: Task) => void; onEditJournal: (entry: JournalEntry) => void }) {
  const { state } = useAppStore()
  const [day, setDay] = useState(dateKey())
  const [filter, setFilter] = useState<HistoryFilter>('all')
  const items = useMemo(() => {
    const result: HistoryItem[] = []
    active(state.tasks).filter(task => task.completedAt && dateKey(new Date(task.completedAt)) === day).forEach(task => result.push({ id: `task-${task.id}`, type: 'tasks', time: format(new Date(task.completedAt!), 'HH:mm'), title: task.title, detail: 'Task completed', task }))
    active(state.sessions).filter(session => session.date === day).forEach(session => result.push({ id: `session-${session.id}`, type: 'focus', time: format(new Date(session.startedAt), 'HH:mm'), title: state.tasks.find(task => task.id === session.taskId)?.title ?? 'Unlinked focus', detail: `${minutesLabel(session.minutes)} focused${session.overtimeSeconds ? ` · ${minutesLabel(session.overtimeSeconds / 60)} overtime` : ''}` }))
    active(state.habits).filter(habit => (state.logs[habit.id]?.[day]?.value ?? 0) > 0).forEach(habit => { const log = state.logs[habit.id][day]; result.push({ id: `habit-${habit.id}`, type: 'habits', time: format(new Date(log.updatedAt), 'HH:mm'), title: habit.title, detail: `${log.value} ${habit.unit}` }) })
    active(state.nutrition).filter(entry => entry.date === day).forEach(entry => result.push({ id: `food-${entry.id}`, type: 'nutrition', time: entry.time, title: entry.name, detail: `${entry.meal} · ${Math.round(entry.calories)} kcal` }))
    active(state.weights).filter(entry => entry.date === day).forEach(entry => result.push({ id: `weight-${entry.id}`, type: 'nutrition', time: entry.time, title: 'Weight recorded', detail: `${entry.weight} ${entry.unit}` }))
    active(state.journal).filter(entry => entry.date === day).forEach(entry => result.push({ id: `memory-${entry.id}`, type: 'memories', time: format(new Date(entry.createdAt), 'HH:mm'), title: entry.title || 'Daily reflection', detail: entry.mood, journal: entry }))
    eventsOn(state, day).filter(event => event.source === 'google').forEach(event => result.push({ id: `event-${event.id}`, type: 'tasks', time: event.startTime, title: event.title, detail: 'Calendar event' }))
    return result.sort((a, b) => a.time.localeCompare(b.time))
  }, [state, day])
  const filtered = items.filter(item => filter === 'all' || item.type === filter)
  const open = (item: HistoryItem) => {
    if (item.task) onEditTask(item.task)
    else if (item.journal) onEditJournal(item.journal)
    else if (item.type === 'focus') onNavigate('focus')
    else if (item.type === 'habits') onNavigate('habits')
    else if (item.type === 'nutrition') onNavigate('nutrition')
    else onNavigate('calendar')
  }
  const icons = { tasks: CheckCircle2, focus: Clock3, habits: Target, nutrition: Utensils, memories: BookHeart }
  return <div className="page history-page"><header className="view-header"><div><p className="eyebrow">What actually happened</p><h1>Day history</h1><p>One chronological record built automatically from your existing activity.</p></div></header><section className="history-controls"><button className="icon-button" onClick={() => setDay(dateKey(addDays(new Date(`${day}T12:00:00`), -1)))}><ChevronLeft size={18} /></button><input aria-label="History date" type="date" value={day} onChange={event => event.target.value && setDay(event.target.value)} /><button className="button secondary small" onClick={() => setDay(dateKey())}>Today</button><button className="icon-button" onClick={() => setDay(dateKey(addDays(new Date(`${day}T12:00:00`), 1)))}><ChevronRight size={18} /></button></section><div className="filter-row">{(['all', 'tasks', 'focus', 'habits', 'nutrition', 'memories'] as HistoryFilter[]).map(value => <button className={filter === value ? 'active' : ''} key={value} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div><section className="panel history-timeline"><header><p className="eyebrow">{prettyDate(day, 'EEEE, MMMM d, yyyy')}</p><span>{filtered.length} recorded moments</span></header>{filtered.map(item => { const Icon = icons[item.type]; return <button className={`history-item history-${item.type}`} key={item.id} onClick={() => open(item)}><time>{item.time}</time><span className="history-icon"><Icon size={17} /></span><div><strong>{item.title}</strong><p>{item.detail}</p></div><ChevronRight size={16} /></button> })}{!filtered.length && <div className="quiet-empty"><HistoryIcon size={25} /><strong>No recorded activity for this view.</strong><span>Your completed tasks, focus, habits, nutrition, and memories will appear here automatically.</span></div>}</section></div>
}
