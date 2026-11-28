import { useState } from 'react'
import { addDays, format } from 'date-fns'
import { BarChart3, Check, ChevronDown, Clock3, Coffee, EyeOff, Minus, Pause, Play, Plus, TimerReset, Trash2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { FocusSession } from '@/types'
import { useAppStore, timerElapsed } from '@/store/AppStore'
import { active, dateKey, focusMinutesOn, minutesLabel, now, prettyDate, uid } from '@/lib/utils'
import { Modal, NumberInput } from '@/components/Common'

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const secs = whole % 60
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`
}

export function Focus() {
  const { state, startTimer, pauseTimer, resumeTimer, cancelTimer, setTimerView, adjustTimer, startBreak, removeItem } = useAppStore()
  const [taskId, setTaskId] = useState('')
  const [duration, setDuration] = useState(state.preferences.defaultFocusDuration)
  const [finishOpen, setFinishOpen] = useState(false)
  const [sessionEditor, setSessionEditor] = useState<FocusSession | 'new'>()
  const timer = state.timer
  const tasks = active(state.tasks).filter(task => !task.completedAt)
  const selectedTask = tasks.find(task => task.id === taskId)
  const chooseTask = (id: string) => {
    setTaskId(id)
    const task = tasks.find(item => item.id === id)
    if (!task) return
    const previous = state.sessions.filter(session => session.taskId === id && session.plannedMinutes).at(-1)
    setDuration(Math.round(previous?.plannedMinutes ?? Math.min(240, Math.max(5, task.remaining || task.estimate || state.preferences.defaultFocusDuration))))
  }
  const weekDays = Array.from({ length: 7 }, (_, index) => dateKey(addDays(new Date(), index - 6)))
  const chart = weekDays.map(day => ({ day: prettyDate(day, 'EEE'), minutes: Math.round(focusMinutesOn(state, day)) }))
  const weekMinutes = chart.reduce((sum, item) => sum + item.minutes, 0)
  const weekSessions = active(state.sessions).filter(session => weekDays.includes(session.date))
  const overtime = weekSessions.reduce((sum, session) => sum + (session.overtimeSeconds ?? 0) / 60, 0)
  const perTask = tasks.map(task => ({ task, actual: state.sessions.filter(session => session.taskId === task.id && !session.deletedAt).reduce((sum, session) => sum + session.minutes, 0) })).filter(item => item.actual > 0 || item.task.estimate > 0).sort((a, b) => b.actual - a.actual).slice(0, 6)
  const recent = active(state.sessions).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 10)

  return <div className="page focus-page">
    <header className="view-header"><div><p className="eyebrow">Attention, measured kindly</p><h1>Focus</h1><p>Start quickly. Pause honestly. Every real minute counts.</p></div>{!timer && <button className="button secondary" onClick={() => setSessionEditor('new')}><Plus size={16} />Add past session</button>}</header>
    {timer ? <section className="focus-stage panel">
      <div className="focus-stage-top"><span className={`live-pill ${timer.running ? 'active' : ''}`}>{timer.breakEndAt ? (timer.breakCompleteNotified ? 'Break complete' : 'On break') : timer.running ? 'Focus in progress' : 'Paused'}</span><div><button className="icon-button" onClick={() => setTimerView('mini')} title="Minimize timer"><ChevronDown size={18} /></button><button className="icon-button" onClick={() => setTimerView('hidden')} title="Hide timer"><EyeOff size={18} /></button></div></div>
      <div className="focus-stage-copy"><p>{timer.title}</p><h2>{clock(timer.elapsedSeconds)}</h2><span>{timer.elapsedSeconds >= timer.duration * 60 ? `${clock(timer.elapsedSeconds - timer.duration * 60)} overtime · target ${timer.duration} min` : `${clock(Math.max(0, timer.duration * 60 - timer.elapsedSeconds))} remaining · target ${timer.duration} min`}</span></div>
      <div className="focus-progress"><i style={{ width: `${Math.min(100, timer.elapsedSeconds / (timer.duration * 60) * 100)}%` }} /></div>
      {timer.breakEndAt && !timer.breakCompleteNotified && <div className="break-banner"><Coffee size={18} /><span>{clock(timer.breakRemainingSeconds ?? 0)} remaining in this break. Focus time is paused.</span></div>}
      <div className="focus-primary-actions">
        <button className="button primary large" onClick={timer.running ? pauseTimer : resumeTimer}>{timer.running ? <Pause size={18} /> : <Play size={18} />}{timer.running ? 'Pause' : timer.breakEndAt ? 'Resume focus' : 'Resume'}</button>
        <button className="button secondary large" disabled={timer.elapsedSeconds < 1} onClick={() => setFinishOpen(true)}><Check size={18} />Finish & save</button>
      </div>
      <div className="focus-secondary-actions"><button onClick={() => adjustTimer(-5)}><Minus size={14} />5 min target</button><button onClick={() => adjustTimer(5)}><Plus size={14} />5 min target</button><button onClick={() => startBreak()}><Coffee size={14} />{state.preferences.defaultBreakDuration} min break</button><button className="danger-text" onClick={() => { if (confirm('Discard this timer without saving a focus session?')) cancelTimer() }}><Trash2 size={14} />Discard</button></div>
      <p className="focus-note">The timer survives navigation and reloads. Hiding it never stops the session. Pauses and breaks are excluded from focus time.</p>
    </section> : <section className="focus-setup panel">
      <div className="focus-setup-heading"><span><TimerReset size={25} /></span><div><h2>What are you working on?</h2><p>Choose a task, or simply start an unlinked session.</p></div></div>
      <label className="field full"><span>Task (optional)</span><select value={taskId} onChange={event => chooseTask(event.target.value)}><option value="">Unlinked focus</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
      <div className="duration-presets">{[15, 25, 45, 60].map(minutes => <button key={minutes} className={duration === minutes ? 'selected' : ''} onClick={() => setDuration(minutes)}>{minutes}<small>min</small></button>)}</div>
      <div className="custom-duration"><button className="icon-button" onClick={() => setDuration(Math.max(5, duration - 5))}><Minus size={17} /></button><div><strong>{duration}</strong><span>minute target</span></div><button className="icon-button" onClick={() => setDuration(Math.min(480, duration + 5))}><Plus size={17} /></button></div>
      <label className="field duration-input"><span>Custom duration</span><NumberInput min={1} max={480} value={duration} onValueChange={value => { if (value !== undefined) setDuration(value) }} /></label>
      <button className="button primary large full" onClick={() => startTimer({ taskId: taskId || undefined, title: selectedTask?.title ?? 'Focus session', duration })}><Play size={18} />Start {duration} minutes</button>
      {selectedTask && <p className="focus-estimate-hint">Estimated {minutesLabel(selectedTask.estimate)} · {minutesLabel(selectedTask.remaining)} remaining · previous actual sessions count automatically</p>}
    </section>}

    <section className="focus-stats"><div><Clock3 size={19} /><span>Last 7 days<strong>{minutesLabel(weekMinutes)}</strong></span></div><div><BarChart3 size={19} /><span>Sessions<strong>{weekSessions.length}</strong></span></div><div><TimerReset size={19} /><span>Overtime<strong>{minutesLabel(overtime)}</strong></span></div><div><Check size={19} /><span>Average session<strong>{minutesLabel(weekSessions.length ? weekSessions.reduce((sum, session) => sum + session.minutes, 0) / weekSessions.length : 0)}</strong></span></div></section>

    <div className="focus-analysis-grid">
      <section className="panel"><header className="panel-header"><div><p className="eyebrow">Actual focus</p><h2>Last seven days</h2></div><span>{state.preferences.dailyGoal}m daily reference</span></header><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="day" tickLine={false} axisLine={false} /><YAxis tickLine={false} axisLine={false} width={32} /><Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10 }} /><ReferenceLine y={state.preferences.dailyGoal} stroke="var(--coral)" strokeDasharray="5 5" /><Bar dataKey="minutes" fill="var(--coral)" radius={[6, 6, 2, 2]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></section>
      <section className="panel"><header className="panel-header"><div><p className="eyebrow">Plan versus reality</p><h2>Estimated and actual</h2></div></header><div className="estimate-list">{perTask.map(({ task, actual }) => <div key={task.id}><div><strong>{task.title}</strong><span>{minutesLabel(actual)} / {minutesLabel(task.estimate)}</span></div><div className="estimate-track"><i style={{ width: `${Math.min(100, actual / Math.max(1, task.estimate) * 100)}%` }} /></div><small>{actual > task.estimate ? `${minutesLabel(actual - task.estimate)} above the original estimate` : `${minutesLabel(Math.max(0, task.estimate - actual))} not yet focused`}</small></div>)}{!perTask.length && <p className="muted-copy">Focus on a task to begin comparing estimated and actual time.</p>}</div></section>
    </div>

    <section className="panel session-history"><header className="panel-header"><div><p className="eyebrow">Editable history</p><h2>Recent sessions</h2></div><button className="button secondary small" onClick={() => setSessionEditor('new')}><Plus size={15} />Manual entry</button></header>{recent.map(session => <div className="session-row" key={session.id}><button onClick={() => setSessionEditor(session)}><span>{prettyDate(session.date, 'MMM d')} · {format(new Date(session.startedAt), 'HH:mm')}</span><strong>{state.tasks.find(task => task.id === session.taskId)?.title ?? 'Unlinked focus'}</strong><small>{minutesLabel(session.minutes)}{session.overtimeSeconds ? ` · ${minutesLabel(session.overtimeSeconds / 60)} overtime` : ''}{session.note ? ` · ${session.note}` : ''}</small></button><button className="icon-button subtle" title="Delete session" onClick={() => removeItem('sessions', session.id)}><Trash2 size={16} /></button></div>)}{!recent.length && <p className="muted-copy">No focus sessions recorded yet.</p>}</section>
    {finishOpen && timer && <FinishDialog onClose={() => setFinishOpen(false)} />}
    {sessionEditor && <SessionEditor item={sessionEditor === 'new' ? undefined : sessionEditor} onClose={() => setSessionEditor(undefined)} />}
  </div>
}

function FinishDialog({ onClose }: { onClose: () => void }) {
  const { state, finishTimer } = useAppStore()
  const [note, setNote] = useState('')
  const [completeTask, setCompleteTask] = useState(false)
  const timer = state.timer!
  return <Modal open onClose={onClose} title="Save this focus session" description="Only active focus time is recorded. Pauses and breaks are already excluded.">
    <div className="finish-summary"><div><span>Actual focus</span><strong>{minutesLabel(timerElapsed(timer) / 60)}</strong></div><div><span>Planned target</span><strong>{timer.duration} min</strong></div><div><span>Overtime</span><strong>{minutesLabel(Math.max(0, timerElapsed(timer) - timer.duration * 60) / 60)}</strong></div></div>
    <label className="field full"><span>Session note (optional)</span><textarea rows={3} value={note} onChange={event => setNote(event.target.value)} placeholder="What did you move forward?" /></label>
    {timer.taskId && <label className="toggle-field finish-complete"><input type="checkbox" checked={completeTask} onChange={event => setCompleteTask(event.target.checked)} /><span>Also mark the linked task complete</span></label>}
    <div className="editor-actions"><button className="button secondary" onClick={onClose}>Keep timing</button><button className="button primary" onClick={() => { finishTimer({ note, completeTask }); onClose() }}><Check size={16} />Save actual time</button></div>
  </Modal>
}

function SessionEditor({ item, onClose }: { item?: FocusSession; onClose: () => void }) {
  const { state, addItem, updateItem } = useAppStore()
  const [date, setDate] = useState(item?.date ?? dateKey())
  const [time, setTime] = useState(item ? format(new Date(item.startedAt), 'HH:mm') : '12:00')
  const [minutes, setMinutes] = useState(Math.round((item?.minutes ?? 25) * 100) / 100)
  const [taskId, setTaskId] = useState(item?.taskId ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const save = () => {
    if (minutes <= 0) return
    const startedAt = new Date(`${date}T${time}:00`).toISOString()
    const seconds = Math.round(minutes * 60)
    const task = state.tasks.find(item => item.id === taskId)
    const values = { date, startedAt, endedAt: new Date(new Date(startedAt).getTime() + seconds * 1000).toISOString(), minutes: seconds / 60, seconds, taskId: taskId || undefined, habitId: task?.habitId, note: note.trim() || undefined, source: 'manual' as const }
    if (item) updateItem('sessions', item.id, values)
    else addItem('sessions', { id: uid(), createdAt: now(), updatedAt: now(), ...values })
    onClose()
  }
  return <Modal open onClose={onClose} title={item ? 'Edit focus session' : 'Add past focus time'} description="Manual entries are included in task totals and focus graphs.">
    <div className="editor-form"><label className="field"><span>Date</span><input type="date" value={date} onChange={event => setDate(event.target.value)} /></label><label className="field"><span>Started</span><input type="time" value={time} onChange={event => setTime(event.target.value)} /></label><label className="field"><span>Actual minutes</span><NumberInput min={0.01} step={0.25} value={minutes} onValueChange={value => { if (value !== undefined) setMinutes(value) }} /></label><label className="field"><span>Task</span><select value={taskId} onChange={event => setTaskId(event.target.value)}><option value="">Unlinked focus</option>{active(state.tasks).map(task => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label><label className="field full"><span>Note</span><textarea rows={3} value={note} onChange={event => setNote(event.target.value)} /></label><div className="editor-actions full"><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" onClick={save}>Save session</button></div></div>
  </Modal>
}
