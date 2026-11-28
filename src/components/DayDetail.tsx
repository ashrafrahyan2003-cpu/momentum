import { BookHeart, Circle, Target, Utensils } from 'lucide-react'
import type { JournalEntry, Task } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, CATEGORY_COLORS, dateKey, focusMinutesOn, minutesLabel, prettyDate } from '@/lib/utils'
import { eventsOn, tasksOn } from '@/lib/calendar'
import { Modal, NumberInput, Photo } from './Common'

export function DayDetail({ day, onClose, onEditTask, onEditJournal, onNewJournal, onLogHabit }: { day?: string; onClose: () => void; onEditTask: (task: Task) => void; onEditJournal: (entry: JournalEntry) => void; onNewJournal: (day: string) => void; onLogHabit: ReturnType<typeof useAppStore>['logHabit'] }) {
  const { state } = useAppStore()
  if (!day) return null
  const habits = active(state.habits).filter(habit => (state.logs[habit.id]?.[day]?.value ?? 0) > 0)
  const tasks = tasksOn(state, day)
  const completed = active(state.tasks).filter(task => task.completedAt && dateKey(new Date(task.completedAt)) === day)
  const events = eventsOn(state, day)
  const sessions = active(state.sessions).filter(session => session.date === day)
  const memories = active(state.journal).filter(entry => entry.date === day)
  const foods = active(state.nutrition).filter(entry => entry.date === day)
  const calories = foods.reduce((sum, entry) => sum + entry.calories, 0)
  return <Modal open onClose={onClose} title={prettyDate(day, 'EEEE, MMMM d')} description="The actual activity behind this square." wide>
    <div className="day-detail-summary"><div><strong>{focusMinutesOn(state, day)}</strong><span>focus minutes</span></div><div><strong>{completed.length}</strong><span>tasks completed</span></div><div><strong>{habits.length}</strong><span>habits logged</span></div><div><strong>{memories.length}</strong><span>memories</span></div></div>
    <div className="day-detail-columns"><div>
      {events.length > 0 && <section><h3>Calendar</h3>{events.map(event => <div className="detail-row" key={event.id}><i style={{ background: CATEGORY_COLORS[event.category] }} /><div><strong>{event.title}</strong><span>{event.startTime}–{event.endTime}</span></div></div>)}</section>}
      {(tasks.length > 0 || completed.length > 0) && <section><h3>Tasks</h3>{[...tasks, ...completed].filter((task, index, all) => all.findIndex(other => other.id === task.id) === index).map(task => <button className="detail-row" key={task.id} onClick={() => onEditTask(task)}><i style={{ background: CATEGORY_COLORS[task.category] }} /><div><strong>{task.title}</strong><span>{task.completedAt ? 'Completed' : `${minutesLabel(task.remaining)} remaining`}</span></div></button>)}</section>}
      <section><h3>Habits</h3>{habits.map(habit => { const log = state.logs[habit.id][day]; return <div className="detail-row habit-detail" key={habit.id}><Target size={15} /><div><strong>{habit.title}</strong><span>{log.value} {habit.unit}{log.fallback ? ' · small win' : ''}</span></div><NumberInput aria-label={`${habit.title} value`} min={0} value={log.value} onValueChange={value => { if (value !== undefined) onLogHabit(habit.id, day, value, log.note, log.fallback) }} /></div> })}{!habits.length && <p className="muted-copy">No habit activity recorded.</p>}</section>
    </div><div>
      {sessions.length > 0 && <section><h3>Focus sessions</h3>{sessions.map(session => <div className="detail-row" key={session.id}><Circle size={15} /><div><strong>{minutesLabel(session.minutes)}</strong><span>{state.tasks.find(task => task.id === session.taskId)?.title ?? 'Unlinked focus'}</span></div></div>)}</section>}
      {foods.length > 0 && <section><h3>Nutrition</h3><div className="detail-row"><Utensils size={15} /><div><strong>{Math.round(calories)} kcal</strong><span>{foods.length} food entries</span></div></div></section>}
      <section><h3>Memories</h3>{memories.map(entry => <button className="memory-detail" key={entry.id} onClick={() => onEditJournal(entry)}>{entry.photoIds[0] ? <Photo id={entry.photoIds[0]} alt={entry.title} /> : <span><BookHeart size={20} /></span>}<div><strong>{entry.title}</strong><p>{entry.body}</p></div></button>)}<button className="button secondary full" onClick={() => onNewJournal(day)}>Add a memory or reflection</button></section>
    </div></div>
  </Modal>
}
