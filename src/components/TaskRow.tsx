import { CalendarClock, Check, Clock3, MoreHorizontal, Target } from 'lucide-react'
import type { Task } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { CategoryBadge } from './Common'
import { CATEGORY_COLORS, minutesLabel } from '@/lib/utils'

export function TaskRow({ task, onEdit, onFocus, compact = false, draggable = false }: { task: Task; onEdit: () => void; onFocus?: () => void; compact?: boolean; draggable?: boolean }) {
  const { state, toggleTaskCompletion } = useAppStore()
  const done = !!task.completedAt
  const habit = state.habits.find(item => item.id === task.habitId && !item.deletedAt)
  return <article className={`task-row ${done ? 'is-done' : ''} ${compact ? 'compact' : ''}`} style={{ '--task-accent': task.color ?? CATEGORY_COLORS[task.category] } as React.CSSProperties} draggable={draggable} onDragStart={event => { event.dataTransfer.setData('text/task-id', task.id); event.dataTransfer.effectAllowed = 'move' }}>
    <button className={`task-check ${done ? 'checked' : ''}`} aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`} onClick={() => toggleTaskCompletion(task.id)}>{done ? <Check size={15} /> : <span />}</button>
    <button className="task-main" onClick={onEdit}><strong>{task.title}</strong>{!compact && task.nextAction && <small>Next: {task.nextAction}</small>}<div className="task-meta"><CategoryBadge category={task.category} />{habit && <span className="linked-habit"><Target size={12} />{habit.title}</span>}{task.deadline && <span><CalendarClock size={12} />Due {task.deadline}</span>}<span><Clock3 size={12} />{minutesLabel(task.remaining)} left</span></div></button>
    <div className="task-actions">{!done && onFocus && <button className="icon-button" onClick={onFocus} title="Start focus session"><Clock3 size={17} /></button>}<button className="icon-button subtle" onClick={onEdit} title="Edit task"><MoreHorizontal size={18} /></button></div>
  </article>
}
