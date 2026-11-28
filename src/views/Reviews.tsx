import { useState } from 'react'
import { addDays, addMonths, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns'
import { BookHeart, CalendarCheck2, ChevronLeft, ChevronRight, Clock3, Save, Target, TrendingUp } from 'lucide-react'
import type { ReviewEntry } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, dateKey, focusMinutesOn, habitDueOn, habitProgress, minutesLabel, now, prettyDate, taskCompletionOn, uid } from '@/lib/utils'
import { caloriesOn } from '@/lib/nutrition'

export function Reviews() {
  const { state, addItem, updateItem } = useAppStore()
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly')
  const [cursor, setCursor] = useState(new Date())
  const startDate = period === 'weekly' ? startOfWeek(cursor, { weekStartsOn: state.preferences.weekStartsOn }) : startOfMonth(cursor)
  const endDate = period === 'weekly' ? endOfWeek(cursor, { weekStartsOn: state.preferences.weekStartsOn }) : endOfMonth(cursor)
  const start = dateKey(startDate)
  const end = dateKey(endDate)
  const key = `${period}-${start}`
  const existing = active(state.reviews).find(review => review.key === key)
  const days: string[] = []
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) days.push(dateKey(date))
  const completed = days.reduce((sum, day) => sum + taskCompletionOn(state, day), 0)
  const focus = days.reduce((sum, day) => sum + focusMinutesOn(state, day), 0)
  const sessions = active(state.sessions).filter(session => days.includes(session.date))
  const habits = active(state.habits)
  const habitScores = days.map(day => {
    const due = habits.filter(habit => habitDueOn(habit, day, state.logs))
    return due.length ? due.reduce((sum, habit) => sum + habitProgress(habit, day, state.logs, state.preferences.weekStartsOn).ratio, 0) / due.length : 0
  }).filter(value => value > 0)
  const habitConsistency = habitScores.length ? Math.round(habitScores.reduce((sum, value) => sum + value, 0) / habitScores.length * 100) : 0
  const nutritionDays = days.filter(day => state.nutrition.some(entry => !entry.deletedAt && entry.date === day))
  const calories = nutritionDays.reduce((sum, day) => sum + caloriesOn(state, day), 0)
  const weights = active(state.weights).filter(entry => days.includes(entry.date)).sort((a, b) => a.date.localeCompare(b.date))
  const memories = active(state.journal).filter(entry => days.includes(entry.date))
  const tasks = active(state.tasks).filter(task => days.includes(task.scheduledDate ?? ''))
  const estimate = tasks.reduce((sum, task) => sum + task.estimate, 0)
  const overtime = sessions.reduce((sum, session) => sum + (session.overtimeSeconds ?? 0) / 60, 0)
  const move = (direction: number) => setCursor(period === 'weekly' ? addDays(cursor, direction * 7) : addMonths(cursor, direction))
  const save = (values: Pick<ReviewEntry, 'wins' | 'challenges' | 'lessons' | 'nextPriorities'>) => {
    if (existing) updateItem('reviews', existing.id, { period, key, start, end, ...values })
    else addItem('reviews', { id: uid(), createdAt: now(), updatedAt: now(), period, key, start, end, ...values })
  }

  return <div className="page reviews-page">
    <header className="view-header"><div><p className="eyebrow">Review → adjust</p><h1>Reviews</h1><p>Statistics come from your records. Reflection comes from you. No AI or external service is used.</p></div><div className="segmented"><button className={period === 'weekly' ? 'active' : ''} onClick={() => setPeriod('weekly')}>Weekly</button><button className={period === 'monthly' ? 'active' : ''} onClick={() => setPeriod('monthly')}>Monthly</button></div></header>
    <section className="review-period"><button className="icon-button" onClick={() => move(-1)} aria-label="Previous review period"><ChevronLeft size={18} /></button><div><h2>{period === 'weekly' ? `${prettyDate(start, 'MMM d')} – ${prettyDate(end, 'MMM d, yyyy')}` : format(cursor, 'MMMM yyyy')}</h2><span>{days.length} days</span></div><button className="icon-button" onClick={() => move(1)} aria-label="Next review period"><ChevronRight size={18} /></button><button className="button secondary small" onClick={() => setCursor(new Date())}>Current {period === 'weekly' ? 'week' : 'month'}</button></section>
    <section className="review-stat-grid"><div><CalendarCheck2 size={20} /><span>Tasks completed<strong>{completed}</strong></span></div><div><Clock3 size={20} /><span>Focused time<strong>{minutesLabel(focus)}</strong></span></div><div><Target size={20} /><span>Habit consistency<strong>{habitConsistency}%</strong></span></div><div><TrendingUp size={20} /><span>Focus sessions<strong>{sessions.length}</strong></span></div></section>
    <div className="review-context-grid">
      <section className="panel"><header><h2>Work in context</h2></header><div className="review-context-list"><div><span>Estimated work</span><strong>{minutesLabel(estimate)}</strong></div><div><span>Actual focus</span><strong>{minutesLabel(focus)}</strong></div><div><span>Average session</span><strong>{minutesLabel(sessions.length ? focus / sessions.length : 0)}</strong></div><div><span>Overtime</span><strong>{minutesLabel(overtime)}</strong></div></div><p className="review-observation">Estimates and actual time are shown together so you can plan the next period more realistically—not judge the last one.</p></section>
      <section className="panel"><header><h2>Life in context</h2></header><div className="review-context-list"><div><span>Days with food logged</span><strong>{nutritionDays.length}</strong></div><div><span>Average intake on logged days</span><strong>{nutritionDays.length ? Math.round(calories / nutritionDays.length) : 0} kcal</strong></div><div><span>Weight measurements</span><strong>{weights.length}</strong></div><div><span>Memories and reflections</span><strong>{memories.length}</strong></div></div>{memories.length > 0 && <div className="review-memory-list">{memories.slice(0, 6).map(entry => <span key={entry.id}><BookHeart size={11} />{entry.title || 'Daily reflection'}</span>)}</div>}</section>
    </div>
    <ReflectionForm key={`${key}-${existing?.updatedAt ?? 'new'}`} existing={existing} onSave={save} />
  </div>
}

function ReflectionForm({ existing, onSave }: { existing?: ReviewEntry; onSave: (values: Pick<ReviewEntry, 'wins' | 'challenges' | 'lessons' | 'nextPriorities'>) => void }) {
  const [form, setForm] = useState({ wins: existing?.wins ?? '', challenges: existing?.challenges ?? '', lessons: existing?.lessons ?? '', nextPriorities: existing?.nextPriorities ?? '' })
  const [saved, setSaved] = useState(false)
  const update = (field: keyof typeof form, value: string) => { setForm(previous => ({ ...previous, [field]: value })); setSaved(false) }
  const submit = () => { onSave(form); setSaved(true) }
  const fields: { id: keyof typeof form; title: string; prompt: string }[] = [
    { id: 'wins', title: 'What went well?', prompt: 'Progress, useful choices, small wins…' },
    { id: 'challenges', title: 'What was difficult?', prompt: 'Friction, interruptions, unrealistic plans…' },
    { id: 'lessons', title: 'What did you learn?', prompt: 'Patterns worth remembering…' },
    { id: 'nextPriorities', title: 'What matters next?', prompt: 'A few clear priorities and adjustments…' },
  ]
  return <section className="panel reflection-editor"><header><div><p className="eyebrow">Written reflection</p><h2>Make the record useful</h2></div>{existing && <span className="muted-copy">Last saved {new Date(existing.updatedAt).toLocaleString()}</span>}</header><div className="reflection-grid">{fields.map(field => <label key={field.id}><span>{field.title}</span><textarea rows={4} value={form[field.id]} onChange={event => update(field.id, event.target.value)} placeholder={field.prompt} /></label>)}</div><div className="review-save"><span>{saved ? 'Saved locally and included in your next workspace sync.' : 'Your words are optional. Save only what is useful.'}</span><button className="button primary" onClick={submit}><Save size={16} />{saved ? 'Saved' : 'Save reflection'}</button></div></section>
}
