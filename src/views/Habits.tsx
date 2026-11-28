import { useState } from 'react'
import { Flame, Pause, Plus, Target, TrendingUp } from 'lucide-react'
import type { Category, Habit } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, CATEGORIES, dateKey, habitProgress, habitStreak } from '@/lib/utils'
import { HabitCard } from '@/components/HabitCard'
import { ContributionGrid } from '@/components/ContributionGrid'
import { EmptyState } from '@/components/Common'

export function Habits({ onEditHabit, onNewHabit, onSelectDay }: { onEditHabit: (habit?: Habit) => void; onNewHabit: () => void; onSelectDay: (day: string, habit?: Habit) => void }) {
  const { state } = useAppStore()
  const [category, setCategory] = useState<Category | 'All'>('All')
  const [selectedId, setSelectedId] = useState<string>()
  const habits = active(state.habits).filter(habit => category === 'All' || habit.category === category)
  const selected = habits.find(habit => habit.id === selectedId) ?? habits[0]
  const totals = habits.map(habit => ({ habit, streak: habitStreak(habit, state.logs, state.preferences.weekStartsOn), ratio: habitProgress(habit, dateKey(), state.logs, state.preferences.weekStartsOn).ratio }))
  const best = totals.reduce((max, item) => Math.max(max, item.streak), 0)
  const completed = totals.filter(item => item.ratio >= 1).length
  return <div className="page habits-page">
    <header className="view-header"><div><p className="eyebrow">Consistency without the punishment</p><h1>Habits</h1><p>Build a record you can trust—full days, small wins, and planned rest.</p></div><button className="button primary" onClick={onNewHabit}><Plus size={17} />New habit</button></header>
    <section className="habit-summary"><div><span><Target size={19} /></span><p>Today’s targets<strong>{completed} of {habits.length} reached</strong></p></div><div><span><Flame size={19} /></span><p>Longest active streak<strong>{best} days</strong></p></div><div><span><TrendingUp size={19} /></span><p>Tracking style<strong>{habits.length} flexible rhythms</strong></p></div></section>
    <div className="filter-row">{(['All', ...CATEGORIES] as const).map(item => <button className={category === item ? 'active' : ''} key={item} onClick={() => { setCategory(item); setSelectedId(undefined) }}>{item}</button>)}</div>
    {habits.length ? <><div className="habits-grid-large">{habits.map(habit => <div key={habit.id} className={selected?.id === habit.id ? 'habit-selected' : ''} onClick={() => setSelectedId(habit.id)}><HabitCard habit={habit} day={dateKey()} onEdit={() => onEditHabit(habit)} detailed /></div>)}</div>
      {selected && <section className="panel habit-history"><header className="panel-header"><div><p className="eyebrow">The honest record</p><h2>{selected.title}</h2><p>Lighter shades show partial progress. Planned pauses do not punish your streak.</p></div><div className="habit-history-stat"><strong>{habitStreak(selected, state.logs, state.preferences.weekStartsOn)}</strong><span>day streak</span></div></header><ContributionGrid state={state} year={new Date().getFullYear()} habit={selected} onSelect={day => onSelectDay(day, selected)} /><div className="history-foot"><span>{selected.note || 'Your history remains tied to the target that applied on each day.'}</span>{selected.pausedUntil && <span><Pause size={13} />Paused through {selected.pausedUntil}</span>}</div></section>}</> : <EmptyState icon={<Flame />} title="No habits in this view" body="Create a rhythm that fits your actual life, or choose another category." action={<button className="button primary" onClick={onNewHabit}><Plus size={16} />New habit</button>} />}
  </div>
}
