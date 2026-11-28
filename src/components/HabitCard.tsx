import { useState } from 'react'
import { Check, Clock3, Minus, MoreHorizontal, Plus } from 'lucide-react'
import type { Habit } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { habitDueOn, habitProgress, habitStreak } from '@/lib/utils'
import { ProgressRing } from './Common'

export function HabitCard({ habit, day, onEdit, detailed = false }: { habit: Habit; day: string; onEdit: () => void; detailed?: boolean }) {
  const { state, logHabit, startTimer } = useAppStore()
  const progress = habitProgress(habit, day, state.logs, state.preferences.weekStartsOn)
  const streak = habitStreak(habit, state.logs, state.preferences.weekStartsOn)
  const due = habitDueOn(habit, day, state.logs)
  const [note, setNote] = useState(state.logs[habit.id]?.[day]?.note ?? '')
  const complete = progress.ratio >= 1
  const displayValue = Number(progress.value.toFixed(2))
  const step = habit.unit === 'min' ? 5 : 1
  const update = (value: number, fallback = false) => logHabit(habit.id, day, Math.max(0, value), note || undefined, fallback)
  return <article className={`habit-card ${complete ? 'complete' : ''} ${!due ? 'not-due' : ''}`} style={{ '--habit': habit.color } as React.CSSProperties}>
    <div className="habit-card-top"><div className="habit-title"><span className="habit-dot" /><div><h3>{habit.title}</h3><p>{streak} day streak · {habit.category}</p></div></div><button className="icon-button subtle" onClick={onEdit}><MoreHorizontal size={18} /></button></div>
    <div className="habit-progress-row"><ProgressRing value={progress.ratio} color={habit.color}>{complete ? <Check size={19} /> : <span>{Math.round(progress.ratio * 100)}%</span>}</ProgressRing><div className="habit-value"><strong>{displayValue}<small> / {progress.target} {habit.unit}</small></strong><p>{habit.kind === 'weekly' || habit.kind === 'weeklyTotal' ? 'This week' : complete ? 'Target reached' : due ? 'Today' : 'Not scheduled today'}</p></div><div className="habit-stepper"><button aria-label={`Decrease ${habit.title}`} onClick={() => update(progress.value - step)}><Minus size={15} /></button><button aria-label={`Increase ${habit.title}`} onClick={() => update(progress.value + step)}><Plus size={15} /></button></div></div>
    {habit.kind === 'checklist' && <div className="habit-checklist">{habit.checklist.map((stepTitle, index) => <button key={stepTitle} className={progress.value > index ? 'checked' : ''} onClick={() => update(progress.value > index ? index : index + 1)}><span>{progress.value > index && <Check size={12} />}</span>{stepTitle}</button>)}</div>}
    {detailed && <div className="habit-note"><input value={note} onChange={e => setNote(e.target.value)} onBlur={() => update(progress.value, state.logs[habit.id]?.[day]?.fallback)} placeholder="Add a note for today…" /></div>}
    <div className="habit-footer">{habit.fallback !== undefined && !complete && <button onClick={() => update(Math.max(progress.value, habit.fallback!), true)}>Count a small win ({habit.fallback} {habit.unit})</button>}<span />{(habit.kind === 'duration' || habit.kind === 'weeklyTotal' || habit.unit === 'min') && <button onClick={() => startTimer({ habitId: habit.id, title: habit.title, duration: Math.max(5, Math.ceil(progress.target - progress.value)) })}><Clock3 size={14} />Focus</button>}</div>
  </article>
}
