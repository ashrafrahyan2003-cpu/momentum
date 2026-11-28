import { useState } from 'react'
import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight, Clock3, ExternalLink, GripVertical, MapPin, Play, Plus } from 'lucide-react'
import type { CalendarEvent, Task } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { CATEGORY_COLORS, dateKey, minutesLabel, now, prettyDate, uid } from '@/lib/utils'
import { deadlinesOn, eventsOn, minutesBetween, tasksOn, upcomingDays } from '@/lib/calendar'

type CalendarMode = 'day' | 'week' | 'month' | 'agenda'

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function minutesToTime(value: number) {
  const safe = Math.max(0, Math.min(1439, Math.round(value)))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export function Calendar({ onEditEvent, onNewEvent, onEditTask }: { onEditEvent: (event: CalendarEvent, occurrenceDate?: string) => void; onNewEvent: (day?: string) => void; onEditTask: (task: Task) => void }) {
  const { state, updateItem, addItem, startTimer } = useAppStore()
  const [cursor, setCursor] = useState(new Date())
  const [mode, setMode] = useState<CalendarMode>('week')
  const selected = dateKey(cursor)
  const startHour = state.preferences.dayStartHour
  const hours = Array.from({ length: 24 - startHour }, (_, index) => startHour + index)
  const weekStart = startOfWeek(cursor, { weekStartsOn: state.preferences.weekStartsOn })
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const monthStart = startOfWeek(startOfMonth(cursor), { weekStartsOn: state.preferences.weekStartsOn })
  const monthDays = Array.from({ length: 42 }, (_, index) => addDays(monthStart, index))
  const move = (direction: number) => setCursor(previous => mode === 'month' || mode === 'agenda' ? addMonths(previous, direction) : addDays(previous, direction * (mode === 'week' ? 7 : 1)))
  const focusTask = (task: Task) => startTimer({ taskId: task.id, title: task.title, duration: state.preferences.defaultFocusDuration })
  const taskDrag = (task: Task) => ({ draggable: true, onDragStart: (event: React.DragEvent) => { event.dataTransfer.setData('text/task-id', task.id); event.dataTransfer.effectAllowed = 'move' } })
  const eventDrag = (event: CalendarEvent, occurrenceDate: string) => ({ draggable: true, onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('text/event-id', event.id); e.dataTransfer.setData('text/event-date', occurrenceDate); e.dataTransfer.effectAllowed = 'move' } })

  const drop = (event: React.DragEvent, day: string, targetMinutes?: number) => {
    event.preventDefault()
    const taskId = event.dataTransfer.getData('text/task-id')
    const eventId = event.dataTransfer.getData('text/event-id')
    const sourceDate = event.dataTransfer.getData('text/event-date')
    if (taskId) {
      const task = state.tasks.find(item => item.id === taskId)
      if (!task) return
      const patch: Partial<Task> = { scheduledDate: day }
      if (targetMinutes !== undefined) {
        patch.startTime = minutesToTime(targetMinutes)
        patch.endTime = minutesToTime(targetMinutes + Math.max(15, task.remaining || task.estimate || 25))
      }
      updateItem('tasks', taskId, patch)
    }
    if (eventId) {
      const original = state.events.find(item => item.id === eventId)
      const occurrenceDate = sourceDate || original?.date
      if (!original || !occurrenceDate) return
      const duration = Math.max(15, minutesBetween(original.startTime, original.endTime))
      const startTime = targetMinutes === undefined ? original.startTime : minutesToTime(targetMinutes)
      const endTime = targetMinutes === undefined ? original.endTime : minutesToTime(targetMinutes + duration)
      if (occurrenceDate === day && startTime === original.startTime) return
      if (original.recurrence === 'none') updateItem('events', eventId, { date: day, startTime, endTime })
      else {
        updateItem('events', eventId, { excludedDates: [...new Set([...(original.excludedDates ?? []), occurrenceDate])] })
        addItem('events', { ...original, id: uid(), createdAt: now(), updatedAt: now(), date: day, startTime, endTime, recurrence: 'none', recurrenceRule: undefined, recurrenceId: original.id, originalOccurrenceDate: occurrenceDate, excludedDates: undefined, googleRecurrence: undefined, source: 'local', externalId: undefined, externalUpdatedAt: undefined })
      }
    }
  }
  const dropOnTimeline = (event: React.DragEvent, day: string, pixelsPerHour: number) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const minutes = startHour * 60 + Math.floor((event.clientY - rect.top) / pixelsPerHour * 60 / 15) * 15
    drop(event, day, Math.max(startHour * 60, Math.min(1425, minutes)))
  }
  const blockStyle = (start: string, end: string, hourHeight: number, color: string) => ({
    '--event-color': color,
    top: `${Math.max(0, (timeToMinutes(start) - startHour * 60) / 60 * hourHeight)}px`,
    height: `${Math.max(44, minutesBetween(start, end) / 60 * hourHeight)}px`,
  }) as React.CSSProperties
  const isCurrent = (day: string, start: string, end: string) => {
    if (day !== dateKey()) return false
    const current = new Date().getHours() * 60 + new Date().getMinutes()
    return current >= timeToMinutes(start) && current < timeToMinutes(end)
  }

  const fixedMinutes = eventsOn(state, selected).filter(event => event.fixed).reduce((sum, event) => sum + minutesBetween(event.startTime, event.endTime), 0)
  const plannedMinutes = tasksOn(state, selected).reduce((sum, task) => sum + task.remaining, 0)
  return <div className="page calendar-page">
    <header className="view-header"><div><p className="eyebrow">Time is the canvas</p><h1>Calendar</h1><p>Drag work into a realistic slot. Start focus directly when the time arrives.</p></div><button className="button primary" onClick={() => onNewEvent(selected)}><Plus size={17} />Add block</button></header>
    <section className="calendar-toolbar"><div className="calendar-nav"><button className="icon-button" onClick={() => move(-1)} aria-label="Previous period"><ChevronLeft size={19} /></button><button className="button secondary small" onClick={() => setCursor(new Date())}>Today</button><button className="icon-button" onClick={() => move(1)} aria-label="Next period"><ChevronRight size={19} /></button><h2>{mode === 'month' || mode === 'agenda' ? format(cursor, 'MMMM yyyy') : mode === 'week' ? `${format(weekStart, 'MMM d')} – ${format(addDays(weekStart, 6), 'MMM d, yyyy')}` : format(cursor, 'EEEE, MMM d')}</h2></div><div className="segmented">{(['day', 'week', 'month', 'agenda'] as CalendarMode[]).map(item => <button className={mode === item ? 'active' : ''} key={item} onClick={() => setMode(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div></section>
    <div className="calendar-workload"><Clock3 size={15} /><span>{prettyDate(selected)}</span><strong>{minutesLabel(fixedMinutes)} fixed</strong><strong>{minutesLabel(plannedMinutes)} planned work</strong><span className={plannedMinutes + fixedMinutes > 600 ? 'overbooked' : ''}>{plannedMinutes + fixedMinutes > 600 ? 'This day may be overbooked' : `${minutesLabel(Math.max(0, 600 - fixedMinutes - plannedMinutes))} flexible within a 10-hour day`}</span></div>

    {mode === 'month' && <section className="month-calendar"><div className="month-weekdays">{(state.preferences.weekStartsOn === 1 ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map(day => <span key={day}>{day}</span>)}</div><div className="month-grid">{monthDays.map(date => {
      const day = dateKey(date)
      const events = eventsOn(state, day)
      const tasks = tasksOn(state, day)
      const deadlines = deadlinesOn(state, day)
      return <div key={day} className={`month-day ${!isSameMonth(date, cursor) ? 'outside' : ''} ${day === dateKey() ? 'today' : ''}`} onDragOver={event => event.preventDefault()} onDrop={event => drop(event, day)}><button className="month-day-number" onClick={() => { setCursor(date); setMode('day') }}>{format(date, 'd')}</button><div className="month-items">{deadlines.map(task => <button key={task.id} className="month-deadline" onClick={() => onEditTask(task)}>Due · {task.title}</button>)}{events.slice(0, 3).map(event => <button key={event.id} {...eventDrag(event, day)} className={`month-event ${event.fixed ? 'fixed' : ''}`} style={{ '--event-color': CATEGORY_COLORS[event.category] } as React.CSSProperties} onClick={() => onEditEvent(event, day)}><span>{event.startTime}</span>{event.title}</button>)}{tasks.slice(0, Math.max(0, 3 - events.length)).map(task => <button key={task.id} {...taskDrag(task)} className="month-task" onClick={() => onEditTask(task)}>{task.title}</button>)}{events.length + tasks.length + deadlines.length > 3 && <button className="month-more" onClick={() => { setCursor(date); setMode('day') }}>+{events.length + tasks.length + deadlines.length - 3} more</button>}</div><button className="month-add" onClick={() => onNewEvent(day)} aria-label={`Add block on ${day}`}><Plus size={13} /></button></div>
    })}</div></section>}

    {mode === 'week' && <section className="week-calendar"><div className="week-header"><span />{weekDays.map(date => <button key={dateKey(date)} className={dateKey(date) === dateKey() ? 'today' : ''} onClick={() => { setCursor(date); setMode('day') }}><small>{format(date, 'EEE')}</small><strong>{format(date, 'd')}</strong></button>)}</div><div className="week-body" style={{ height: `${(24 - startHour) * 64}px` }}><div className="week-times">{hours.filter((_, index) => index % 2 === 0).map(hour => <span key={hour}>{String(hour).padStart(2, '0')}:00</span>)}</div>{weekDays.map(date => {
      const day = dateKey(date)
      return <div className={`week-day ${day === dateKey() ? 'today' : ''}`} key={day} onDragOver={event => event.preventDefault()} onDrop={event => dropOnTimeline(event, day, 64)}><div className="week-column-bg">{hours.map(hour => <i key={hour} />)}</div>{deadlinesOn(state, day).map(task => <button className="week-deadline" key={task.id} onClick={() => onEditTask(task)}>Due · {task.title}</button>)}{eventsOn(state, day).map(event => <button key={event.id} {...eventDrag(event, day)} onClick={() => onEditEvent(event, day)} className={`week-event ${event.fixed ? 'fixed' : ''}`} style={blockStyle(event.startTime, event.endTime, 64, CATEGORY_COLORS[event.category])}><GripVertical size={12} /><strong>{event.title}</strong><span>{event.startTime}–{event.endTime}</span></button>)}{tasksOn(state, day).filter(task => task.startTime).map(task => <div key={task.id} className={`week-task-block ${isCurrent(day, task.startTime!, task.endTime ?? minutesToTime(timeToMinutes(task.startTime!) + task.remaining)) ? 'current' : ''}`} style={blockStyle(task.startTime!, task.endTime ?? minutesToTime(timeToMinutes(task.startTime!) + task.remaining), 64, task.color ?? CATEGORY_COLORS[task.category])}><button {...taskDrag(task)} onClick={() => onEditTask(task)}><strong>{task.title}</strong><span>{task.startTime} · {minutesLabel(task.remaining)}</span></button><button className="task-block-focus" onClick={() => focusTask(task)} title={`Focus on ${task.title}`} aria-label={`Focus on ${task.title}`}><Play size={12} /></button></div>)}<div className="week-backlog">{tasksOn(state, day).filter(task => !task.startTime).map(task => <button key={task.id} {...taskDrag(task)} className="week-unscheduled" onClick={() => onEditTask(task)}><GripVertical size={11} />{task.title}<small>{minutesLabel(task.remaining)} · drag to a time</small></button>)}</div></div>
    })}</div></section>}

    {mode === 'day' && <section className="day-calendar"><div className="day-timeline" style={{ height: `${(24 - startHour) * 72}px` }} onDragOver={event => event.preventDefault()} onDrop={event => dropOnTimeline(event, selected, 72)}>{hours.map(hour => <div className="day-hour" key={hour}><span>{String(hour).padStart(2, '0')}:00</span><i /></div>)}{eventsOn(state, selected).map(event => <button key={event.id} {...eventDrag(event, selected)} onClick={() => onEditEvent(event, selected)} className={`day-event ${event.fixed ? 'fixed' : ''}`} style={blockStyle(event.startTime, event.endTime, 72, CATEGORY_COLORS[event.category])}><strong>{event.title}</strong><span>{event.startTime}–{event.endTime}</span>{event.location && <small><MapPin size={12} />{event.location}</small>}</button>)}{tasksOn(state, selected).filter(task => task.startTime).map(task => {
      const end = task.endTime ?? minutesToTime(timeToMinutes(task.startTime!) + task.remaining)
      return <div key={task.id} className={`day-task-block ${isCurrent(selected, task.startTime!, end) ? 'current' : ''}`} style={blockStyle(task.startTime!, end, 72, task.color ?? CATEGORY_COLORS[task.category])}><button {...taskDrag(task)} onClick={() => onEditTask(task)}><strong>{task.title}</strong><span>{task.startTime}–{end} · {minutesLabel(task.remaining)} remaining</span></button><button className="task-block-focus" onClick={() => focusTask(task)} title={`Focus on ${task.title}`}><Play size={15} />Focus</button></div>
    })}</div><aside className="day-sidebar"><h3>Work for this day</h3><p className="calendar-drag-hint">Drag an unscheduled task onto the timeline. Focus remains one click away.</p>{tasksOn(state, selected).map(task => <div className="day-task" key={task.id}><button {...taskDrag(task)} onClick={() => onEditTask(task)}><GripVertical size={13} /><strong>{task.title}</strong><span>{task.startTime ? `${task.startTime} · ` : ''}{minutesLabel(task.remaining)} remaining</span></button><button className="icon-button" onClick={() => focusTask(task)} title={`Focus on ${task.title}`}><Play size={16} /></button></div>)}{deadlinesOn(state, selected).length > 0 && <><h3>Deadlines</h3>{deadlinesOn(state, selected).map(task => <button className="deadline-card" key={task.id} onClick={() => onEditTask(task)}>{task.title}</button>)}</>}<button className="button secondary full" onClick={() => onNewEvent(selected)}><Plus size={15} />Add a block</button></aside></section>}

    {mode === 'agenda' && <section className="agenda-view">{upcomingDays(35, cursor).map(day => {
      const events = eventsOn(state, day)
      const tasks = tasksOn(state, day)
      const deadlines = deadlinesOn(state, day)
      if (!events.length && !tasks.length && !deadlines.length) return null
      return <div className="agenda-day" key={day}><header><strong>{prettyDate(day, 'EEE, MMM d')}</strong>{day === dateKey() && <span>Today</span>}</header><div>{deadlines.map(task => <button className="agenda-item deadline" key={task.id} onClick={() => onEditTask(task)}><span className="agenda-item-time">Due</span><div><strong>{task.title}</strong><small>Deadline stays fixed when work sessions move</small></div></button>)}{events.map(event => <button className="agenda-item" key={event.id} onClick={() => onEditEvent(event, day)}><span className="agenda-item-time">{event.startTime}</span><i style={{ background: CATEGORY_COLORS[event.category] }} /><div><strong>{event.title}</strong><small>{event.location || `${minutesBetween(event.startTime, event.endTime)} minutes`}</small></div>{event.link && <ExternalLink size={15} />}</button>)}{tasks.map(task => <div className="agenda-task-row" key={task.id}><button className="agenda-item" onClick={() => onEditTask(task)}><span className="agenda-item-time">{task.startTime ?? 'Anytime'}</span><i style={{ background: task.color ?? CATEGORY_COLORS[task.category] }} /><div><strong>{task.title}</strong><small>{minutesLabel(task.remaining)} planned</small></div></button><button className="icon-button" onClick={() => focusTask(task)} title={`Focus on ${task.title}`}><Play size={15} /></button></div>)}</div></div>
    })}</section>}
  </div>
}
