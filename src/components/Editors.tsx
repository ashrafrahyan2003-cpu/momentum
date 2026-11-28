import { useState, type FormEvent } from 'react'
import { addDays } from 'date-fns'
import { CalendarDays, Check, Clock3, Flame, ImagePlus, Link2, Plus, Repeat2, Trash2 } from 'lucide-react'
import { ColorPaletteField, Modal, NumberInput, Photo } from './Common'
import { useAppStore } from '@/store/AppStore'
import type { CalendarEvent, Category, Habit, HabitKind, JournalEntry, Project, RecurrenceKind, RecurrenceRule, Subtask, Task } from '@/types'
import { CATEGORIES, CATEGORY_COLORS, dateKey, now, uid } from '@/lib/utils'
import { defaultRecurrenceRule, describeRecurrence, recurrenceRuleFor } from '@/lib/recurrence'
import { putPhoto } from '@/lib/photos'
import { QuickCaptureBox } from '@/views/Inbox'

const base = () => ({ id: uid(), createdAt: now(), updatedAt: now(), revision: 1, syncedRevision: 0 })
const categories = CATEGORIES.map(item => <option key={item}>{item}</option>)

export function TaskEditor({ open, onClose, item, defaultDate, projectId, onMemory }: { open: boolean; onClose: () => void; item?: Task; defaultDate?: string; projectId?: string; onMemory?: (task: Task) => void }) {
  const { state, addItem, updateItem, removeItem, startTimer } = useAppStore()
  const [form, setForm] = useState<Task>(() => item ? { ...item, subtasks: item.subtasks.map(sub => ({ ...sub })) } : { ...base(), title: '', notes: '', category: 'Study', projectId, priority: 'medium', scheduledDate: defaultDate ?? dateKey(), estimate: 25, remaining: 25, nextAction: '', links: [], subtasks: [] })
  const [subtask, setSubtask] = useState('')
  const set = (patch: Partial<Task>) => setForm(previous => ({ ...previous, ...patch }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!form.title.trim()) return
    const clean: Task = { ...form, title: form.title.trim(), estimate: Number(form.estimate), remaining: Number(form.remaining), reminder: form.scheduledDate && form.startTime ? form.reminder : undefined }
    item ? updateItem('tasks', item.id, clean) : addItem('tasks', clean)
    onClose()
  }
  return <Modal open={open} onClose={onClose} title={item ? 'Edit task' : 'Create a task'} description="A clear next action is easier to start than a vague obligation." wide>
    <form onSubmit={submit} className="editor-form">
      <label className="field full"><span>Task</span><input autoFocus value={form.title} onChange={e => set({ title: e.target.value })} placeholder="What needs doing?" required /></label>
      <label className="field"><span>Category</span><select value={form.category} onChange={e => set({ category: e.target.value as Category })}>{categories}</select></label>
      <label className="field"><span>Project</span><select value={form.projectId ?? ''} onChange={e => set({ projectId: e.target.value || undefined })}><option value="">No project</option>{state.projects.filter(p => !p.deletedAt).map(p => <option value={p.id} key={p.id}>{p.title}</option>)}</select></label>
      <label className="field full"><span>Counts toward habit</span><select value={form.habitId ?? ''} disabled={!!form.completedAt} onChange={e => set({ habitId: e.target.value || undefined })}><option value="">No linked habit</option>{state.habits.filter(habit => !habit.deletedAt).map(habit => <option value={habit.id} key={habit.id}>{habit.title} · {habit.target} {habit.unit}</option>)}</select><small className="field-hint">{form.completedAt ? 'Reopen this task before changing its habit link.' : 'Completion adds progress here. Focus minutes are counted only once; reopening removes only the completion contribution.'}</small></label>
      <label className="field"><span>Work date</span><input type="date" value={form.scheduledDate ?? ''} onChange={e => set({ scheduledDate: e.target.value || undefined })} /></label>
      <label className="field"><span>Actual deadline</span><input type="date" value={form.deadline ?? ''} onChange={e => set({ deadline: e.target.value || undefined })} /></label>
      <label className="field"><span>Start</span><input type="time" value={form.startTime ?? ''} onChange={e => set({ startTime: e.target.value || undefined })} /></label>
      <label className="field"><span>End</span><input type="time" value={form.endTime ?? ''} onChange={e => set({ endTime: e.target.value || undefined })} /></label>
      <label className="field"><span>Estimate (minutes)</span><NumberInput min={1} value={form.estimate} onValueChange={value => { if (value !== undefined) set({ estimate: value }) }} /></label>
      <label className="field"><span>Remaining (minutes)</span><NumberInput min={0} value={form.remaining} onValueChange={value => { if (value !== undefined) set({ remaining: value }) }} /></label>
      <label className="field"><span>Priority</span><select value={form.priority} onChange={e => set({ priority: e.target.value as Task['priority'] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label className="field"><span>Reminder</span><select aria-label="Reminder" value={form.reminder ?? ''} disabled={!form.scheduledDate || !form.startTime} onChange={e => set({ reminder: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">No reminder</option><option value={0}>At start</option><option value={5}>5 minutes before</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option><option value={60}>1 hour before</option></select><small className="field-hint">Requires a work date and start time; delivered while Momentum is open.</small></label>
      <ColorPaletteField label="Task color" value={form.color ?? CATEGORY_COLORS[form.category]} onChange={color => set({ color })} />
      <label className="field full"><span>Smallest next action</span><input value={form.nextAction} onChange={e => set({ nextAction: e.target.value })} placeholder="Write the recurrence on paper" /></label>
      <label className="field full"><span>Notes</span><textarea rows={3} value={form.notes} onChange={e => set({ notes: e.target.value })} /></label>
      <label className="field full"><span>Reference links (one per line)</span><textarea rows={2} value={form.links.join('\n')} onChange={e => set({ links: e.target.value.split('\n').filter(Boolean) })} /></label>
      <div className="field full">
        <span>Subtasks</span>
        <div className="subtask-list">
          {form.subtasks.map(sub => (
            <div key={sub.id} className="subtask-row">
              <button type="button" className={`check-button ${sub.done ? 'checked' : ''}`} onClick={() => set({ subtasks: form.subtasks.map(s => s.id === sub.id ? { ...s, done: !s.done } : s) })}>
                {sub.done && <Check size={13} />}
              </button>
              <span className={sub.done ? 'done' : ''}>{sub.title}</span>
              <button type="button" className="icon-button subtle" onClick={() => set({ subtasks: form.subtasks.filter(s => s.id !== sub.id) })}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="inline-add">
          <input
            value={subtask}
            onChange={e => setSubtask(e.target.value)}
            placeholder="Add a subtask"
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (subtask.trim()) {
                  const next: Subtask = { id: uid(), title: subtask.trim(), done: false }
                  set({ subtasks: [...form.subtasks, next] })
                  setSubtask('')
                }
              }
            }}
          />
          <button type="button" className="button secondary" onClick={() => {
            if (subtask.trim()) {
              const next: Subtask = { id: uid(), title: subtask.trim(), done: false }
              set({ subtasks: [...form.subtasks, next] })
              setSubtask('')
            }
          }}><Plus size={15} />Add</button>
        </div>
      </div>
      <div className="editor-actions full">
        <div>{item && <><button type="button" className="button ghost danger" onClick={() => { removeItem('tasks', item.id); onClose() }}><Trash2 size={16} />Delete</button><button type="button" className="button ghost" onClick={() => { startTimer({ taskId: item.id, title: item.title, duration: state.preferences.defaultFocusDuration }); onClose() }}><Clock3 size={16} />Start focus</button>{onMemory && <button type="button" className="button ghost" onClick={() => onMemory(item)}><ImagePlus size={16} />Add memory</button>}</>}</div>
        <div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" type="submit">{item ? 'Save changes' : 'Create task'}</button></div>
      </div>
    </form>
  </Modal>
}

export function HabitEditor({ open, onClose, item }: { open: boolean; onClose: () => void; item?: Habit }) {
  const { addItem, updateItem, removeItem } = useAppStore()
  const [form, setForm] = useState<Habit>(() => item ? { ...item } : { ...base(), title: '', category: 'Personal', kind: 'daily', target: 1, unit: 'times', color: '#a77c9c', weekdays: [1,2,3,4,5], intervalDays: 7, checklist: [], note: '', targetHistory: [{ date: dateKey(), target: 1 }] })
  const set = (patch: Partial<Habit>) => setForm(previous => ({ ...previous, ...patch }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!form.title.trim()) return
    const targetHistory = item && item.target !== Number(form.target) && !form.targetHistory.some(h => h.date === dateKey()) ? [...form.targetHistory, { date: dateKey(), target: Number(form.target) }] : form.targetHistory.map(h => h.date === dateKey() ? { ...h, target: Number(form.target) } : h)
    const clean = { ...form, target: Number(form.target), fallback: form.fallback === undefined ? undefined : Number(form.fallback), targetHistory }
    item ? updateItem('habits', item.id, clean) : addItem('habits', clean)
    onClose()
  }
  return <Modal open={open} onClose={onClose} title={item ? 'Edit habit' : 'Design a habit'} description="Set a target that reflects real life, including a smaller fallback for difficult days." wide>
    <form onSubmit={submit} className="editor-form">
      <label className="field full"><span>Habit</span><input autoFocus required value={form.title} onChange={e => set({ title: e.target.value })} placeholder="Practice Mandarin" /></label>
      <label className="field"><span>Schedule / measure</span><select value={form.kind} onChange={e => set({ kind: e.target.value as HabitKind })}><option value="daily">Daily check-in</option><option value="duration">Daily duration</option><option value="quantity">Daily quantity</option><option value="weekdays">Specific weekdays</option><option value="weekly">Weekly frequency</option><option value="weeklyTotal">Weekly total</option><option value="interval">Interval after completion</option><option value="checklist">Routine checklist</option><option value="upperLimit">Upper limit</option></select></label>
      <label className="field"><span>Category</span><select value={form.category} onChange={e => set({ category: e.target.value as Category })}>{categories}</select></label>
      <label className="field"><span>Target</span><NumberInput min={1} value={form.target} onValueChange={value => { if (value !== undefined) set({ target: value }) }} /></label>
      <label className="field"><span>Unit</span><input value={form.unit} onChange={e => set({ unit: e.target.value })} placeholder="minutes" /></label>
      <label className="field"><span>Fallback target (optional)</span><NumberInput min={0} allowEmpty value={form.fallback} onValueChange={fallback => set({ fallback })} /></label>
      {(form.kind === 'interval') && <label className="field"><span>Days after last completion</span><NumberInput min={1} value={form.intervalDays} onValueChange={value => { if (value !== undefined) set({ intervalDays: value }) }} /></label>}
      {form.kind === 'weekdays' && <div className="field full"><span>Active weekdays</span><div className="weekday-picker">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((label, index) => <button type="button" key={label} className={form.weekdays.includes(index) ? 'selected' : ''} onClick={() => set({ weekdays: form.weekdays.includes(index) ? form.weekdays.filter(d => d !== index) : [...form.weekdays, index] })}>{label}</button>)}</div></div>}
      {form.kind === 'checklist' && <label className="field full"><span>Checklist steps (one per line)</span><textarea rows={3} value={form.checklist.join('\n')} onChange={e => set({ checklist: e.target.value.split('\n').filter(Boolean), target: e.target.value.split('\n').filter(Boolean).length || 1 })} /></label>}
      <ColorPaletteField label="Habit color" value={form.color} onChange={color => set({ color })} />
      <label className="field"><span>Pause through (optional)</span><input type="date" value={form.pausedUntil ?? ''} onChange={e => set({ pausedUntil: e.target.value || undefined })} /></label>
      <label className="field full"><span>Note</span><textarea rows={2} value={form.note} onChange={e => set({ note: e.target.value })} /></label>
      <div className="editor-actions full"><div>{item && <button type="button" className="button ghost danger" onClick={() => { removeItem('habits', item.id); onClose() }}><Trash2 size={16} />Delete</button>}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary">{item ? 'Save habit' : 'Create habit'}</button></div></div>
    </form>
  </Modal>
}

type SeriesScope = 'this' | 'future' | 'all'

export function EventEditor({ open, onClose, item, defaultDate, occurrenceDate }: { open: boolean; onClose: () => void; item?: CalendarEvent; defaultDate?: string; occurrenceDate?: string }) {
  const { addItem, updateItem, removeItem } = useAppStore()
  const [form, setForm] = useState<CalendarEvent>(() => item ? { ...item, excludedDates: [...(item.excludedDates ?? [])] } : { ...base(), title: '', date: defaultDate ?? dateKey(), startTime: '09:00', endTime: '10:00', category: 'Personal', fixed: true, location: '', link: '', reminder: 15, notes: '', recurrence: 'none', source: 'local' })
  const [scope, setScope] = useState<SeriesScope>('all')
  const isSeries = !!item && item.recurrence !== 'none'
  const occurrence = occurrenceDate ?? item?.date ?? form.date
  const rule = recurrenceRuleFor(form)
  const set = (patch: Partial<CalendarEvent>) => setForm(previous => ({ ...previous, ...patch }))
  const updateRule = (patch: Partial<RecurrenceRule>) => { if (rule) set({ recurrenceRule: { ...rule, ...patch } }) }
  const chooseScope = (next: SeriesScope) => {
    setScope(next)
    if (item) set({ date: next === 'all' ? item.date : occurrence })
  }
  const chooseRecurrence = (recurrence: RecurrenceKind) => {
    if (recurrence === 'none') { set({ recurrence, recurrenceRule: undefined }); return }
    const current = recurrenceRuleFor(form)
    const frequency = recurrence === 'custom' ? current?.frequency ?? 'weekly' : recurrence
    set({ recurrence, recurrenceRule: recurrence === 'custom' && current ? { ...current } : defaultRecurrenceRule(form.date, frequency) })
  }
  const changeDate = (date: string) => {
    let recurrenceRule = rule
    if (rule && form.recurrence !== 'custom') {
      const next = defaultRecurrenceRule(date, rule.frequency)
      recurrenceRule = { ...rule, weekdays: next.weekdays, monthlyOrdinal: next.monthlyOrdinal, monthlyWeekday: next.monthlyWeekday }
    }
    set({ date, recurrenceRule })
  }
  const endPreviousSeries = () => {
    if (!item) return {}
    const previous = recurrenceRuleFor(item)
    return {
      recurrenceRule: previous ? { ...previous, end: 'on' as const, until: dateKey(addDays(new Date(`${occurrence}T12:00:00`), -1)), count: undefined } : undefined,
      googleRecurrence: undefined,
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!form.title.trim() || !form.date) return
    const clean: CalendarEvent = { ...form, title: form.title.trim(), recurrenceRule: form.recurrence === 'none' ? undefined : recurrenceRuleFor(form), googleRecurrence: undefined }
    if (!item) addItem('events', clean)
    else if (!isSeries || scope === 'all' || (scope === 'future' && occurrence <= item.date)) updateItem('events', item.id, clean)
    else if (scope === 'this') {
      updateItem('events', item.id, { excludedDates: [...new Set([...(item.excludedDates ?? []), occurrence])].sort() })
      addItem('events', { ...clean, ...base(), date: form.date, recurrence: 'none', recurrenceRule: undefined, recurrenceId: item.id, originalOccurrenceDate: occurrence, excludedDates: [], source: 'local', externalId: undefined, externalUpdatedAt: undefined })
    } else {
      updateItem('events', item.id, endPreviousSeries())
      addItem('events', { ...clean, ...base(), date: form.date, recurrenceId: item.id, originalOccurrenceDate: undefined, excludedDates: [], source: 'local', externalId: undefined, externalUpdatedAt: undefined })
    }
    onClose()
  }
  const deleteEvent = () => {
    if (!item) return
    if (!isSeries || scope === 'all' || (scope === 'future' && occurrence <= item.date)) removeItem('events', item.id)
    else if (scope === 'this') updateItem('events', item.id, { excludedDates: [...new Set([...(item.excludedDates ?? []), occurrence])].sort() })
    else updateItem('events', item.id, endPreviousSeries())
    onClose()
  }
  return <Modal open={open} onClose={onClose} title={item ? 'Edit calendar block' : 'Add to calendar'} description="Repeat plans can be changed for one occurrence without disturbing the rest.">
    <form onSubmit={submit} className="editor-form">
      {isSeries && <div className="field full recurrence-scope"><span>Apply changes to</span><div className="segmented"><button type="button" className={scope === 'this' ? 'active' : ''} onClick={() => chooseScope('this')}>This occurrence</button><button type="button" className={scope === 'future' ? 'active' : ''} onClick={() => chooseScope('future')}>This and future</button><button type="button" className={scope === 'all' ? 'active' : ''} onClick={() => chooseScope('all')}>Entire series</button></div><small className="field-hint">Selected occurrence: {occurrence}</small></div>}
      <label className="field full"><span>Title</span><input autoFocus required value={form.title} onChange={e => set({ title: e.target.value })} /></label>
      <label className="field full"><span>{scope === 'all' ? 'Series start / date' : 'Date'}</span><input type="date" value={form.date} onChange={e => changeDate(e.target.value)} /></label>
      <label className="field"><span>Starts</span><input type="time" value={form.startTime} onChange={e => set({ startTime: e.target.value })} /></label>
      <label className="field"><span>Ends</span><input type="time" value={form.endTime} onChange={e => set({ endTime: e.target.value })} /></label>
      <label className="field"><span>Category</span><select value={form.category} onChange={e => set({ category: e.target.value as Category })}>{categories}</select></label>
      <label className="field"><span>Reminder</span><select value={form.reminder} onChange={e => set({ reminder: Number(e.target.value) })}><option value={0}>At start</option><option value={5}>5 minutes before</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option><option value={60}>1 hour before</option><option value={1440}>1 day before</option></select></label>
      <label className="field full"><span>Repeats</span><select aria-label="Repeats" value={form.recurrence} onChange={e => chooseRecurrence(e.target.value as RecurrenceKind)}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom…</option></select></label>
      {rule && <div className="field full recurrence-editor"><div className="recurrence-title"><Repeat2 size={16} /><strong>Repeat details</strong></div><div className="editor-form">
        <label className="field"><span>Repeat every</span><div className="recurrence-interval"><NumberInput aria-label="Recurrence interval" min={1} max={99} value={rule.interval} onValueChange={value => value !== undefined && updateRule({ interval: Math.floor(value) })} /><select aria-label="Recurrence frequency" value={rule.frequency} onChange={e => set({ recurrence: 'custom', recurrenceRule: defaultRecurrenceRule(form.date, e.target.value as RecurrenceRule['frequency']) })}><option value="daily">Days</option><option value="weekly">Weeks</option><option value="monthly">Months</option><option value="yearly">Years</option></select></div></label>
        {rule.frequency === 'weekly' && <div className="field full"><span>On these weekdays</span><div className="weekday-picker">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, index) => <button type="button" key={label} aria-pressed={rule.weekdays.includes(index)} className={rule.weekdays.includes(index) ? 'selected' : ''} onClick={() => { if (rule.weekdays.includes(index) && rule.weekdays.length === 1) return; updateRule({ weekdays: rule.weekdays.includes(index) ? rule.weekdays.filter(day => day !== index) : [...rule.weekdays, index].sort() }) }}>{label}</button>)}</div></div>}
        {rule.frequency === 'monthly' && <><label className="field"><span>Monthly pattern</span><select aria-label="Monthly pattern" value={rule.monthlyMode} onChange={e => updateRule({ monthlyMode: e.target.value as RecurrenceRule['monthlyMode'] })}><option value="date">Same date each month</option><option value="weekday">Same weekday pattern</option></select></label>{rule.monthlyMode === 'weekday' && <><label className="field"><span>Which occurrence</span><select aria-label="Monthly ordinal" value={rule.monthlyOrdinal} onChange={e => updateRule({ monthlyOrdinal: Number(e.target.value) })}><option value={1}>First</option><option value={2}>Second</option><option value={3}>Third</option><option value={4}>Fourth</option><option value={-1}>Last</option></select></label><label className="field"><span>Weekday</span><select aria-label="Monthly weekday" value={rule.monthlyWeekday} onChange={e => updateRule({ monthlyWeekday: Number(e.target.value) })}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((label, index) => <option key={label} value={index}>{label}</option>)}</select></label></>}</>}
        <label className="field"><span>Ends</span><select aria-label="Recurrence end" value={rule.end} onChange={e => updateRule({ end: e.target.value as RecurrenceRule['end'] })}><option value="never">Never</option><option value="on">On a date</option><option value="after">After a number of occurrences</option></select></label>
        {rule.end === 'on' && <label className="field"><span>End date</span><input aria-label="Recurrence end date" type="date" min={form.date} value={rule.until ?? form.date} onChange={e => updateRule({ until: e.target.value })} /></label>}
        {rule.end === 'after' && <label className="field"><span>Number of occurrences</span><NumberInput aria-label="Recurrence count" min={1} max={730} value={rule.count ?? 1} onValueChange={value => value !== undefined && updateRule({ count: Math.floor(value) })} /></label>}
      </div><p className="recurrence-preview">{describeRecurrence(form)}</p></div>}
      <label className="toggle-field"><input type="checkbox" checked={form.fixed} onChange={e => set({ fixed: e.target.checked })} /><span>Fixed commitment</span></label>
      <label className="field full"><span>Location</span><input value={form.location} onChange={e => set({ location: e.target.value })} /></label>
      <label className="field full"><span>Meeting / reference link</span><input type="url" value={form.link} onChange={e => set({ link: e.target.value })} placeholder="https://…" /></label>
      <label className="field full"><span>Notes</span><textarea rows={3} value={form.notes} onChange={e => set({ notes: e.target.value })} /></label>
      <div className="editor-actions full"><div>{item && <button type="button" className="button ghost danger" onClick={deleteEvent}><Trash2 size={16} />Delete</button>}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary">{item ? 'Save block' : 'Add block'}</button></div></div>
    </form>
  </Modal>
}

export function ProjectEditor({ open, onClose, item }: { open: boolean; onClose: () => void; item?: Project }) {
  const { addItem, updateItem, removeItem } = useAppStore()
  const [form, setForm] = useState<Project>(() => item ? { ...item } : { ...base(), title: '', description: '', category: 'Study', color: '#d97757', targetHours: 5, status: 'active' })
  const set = (patch: Partial<Project>) => setForm(previous => ({ ...previous, ...patch }))
  const submit = (event: FormEvent) => { event.preventDefault(); if (!form.title.trim()) return; item ? updateItem('projects', item.id, form) : addItem('projects', form); onClose() }
  return <Modal open={open} onClose={onClose} title={item ? 'Edit project' : 'Create a project'} description="Give the work a finish line, then break it into actionable sessions.">
    <form onSubmit={submit} className="editor-form">
      <label className="field full"><span>Project name</span><input autoFocus required value={form.title} onChange={e => set({ title: e.target.value })} /></label>
      <label className="field full"><span>Description / definition of done</span><textarea rows={3} value={form.description} onChange={e => set({ description: e.target.value })} /></label>
      <label className="field"><span>Category</span><select value={form.category} onChange={e => set({ category: e.target.value as Category })}>{categories}</select></label>
      <label className="field"><span>Status</span><select value={form.status} onChange={e => set({ status: e.target.value as Project['status'] })}><option value="active">Active</option><option value="someday">Someday</option><option value="completed">Completed</option></select></label>
      <label className="field"><span>Deadline</span><input type="date" value={form.deadline ?? ''} onChange={e => set({ deadline: e.target.value || undefined })} /></label>
      <label className="field"><span>Estimated hours</span><NumberInput min={1} value={form.targetHours} onValueChange={value => { if (value !== undefined) set({ targetHours: value }) }} /></label>
      <ColorPaletteField label="Project color" value={form.color} onChange={color => set({ color })} />
      <div className="editor-actions full"><div>{item && <button type="button" className="button ghost danger" onClick={() => { removeItem('projects', item.id); onClose() }}><Trash2 size={16} />Delete</button>}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary">{item ? 'Save project' : 'Create project'}</button></div></div>
    </form>
  </Modal>
}

export function JournalEditor({ open, onClose, item, defaultDate, linkedTaskId, linkedHabitId }: { open: boolean; onClose: () => void; item?: JournalEntry; defaultDate?: string; linkedTaskId?: string; linkedHabitId?: string }) {
  const { addItem, updateItem, removeItem } = useAppStore()
  const [form, setForm] = useState<JournalEntry>(() => item ? { ...item, reflectionType: item.reflectionType ?? 'memory' } : { ...base(), title: '', body: '', date: defaultDate ?? dateKey(), tags: [], mood: 'Good', photoIds: [], linkedTaskId, linkedHabitId, reflectionType: 'memory' })
  const [savingPhotos, setSavingPhotos] = useState(false)
  const set = (patch: Partial<JournalEntry>) => setForm(previous => ({ ...previous, ...patch }))
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setSavingPhotos(true)
    try {
      const ids: string[] = []
      for (const file of Array.from(files)) { const id = uid(); await putPhoto(id, file); ids.push(id) }
      set({ photoIds: [...form.photoIds, ...ids] })
    } finally { setSavingPhotos(false) }
  }
  const submit = (event: FormEvent) => { event.preventDefault(); if (!form.title.trim() && !form.body.trim()) return; item ? updateItem('journal', item.id, form) : addItem('journal', form); onClose() }
  const reflection = form.reflectionType === 'daily'
  return <Modal open={open} onClose={onClose} title={item ? reflection ? 'Edit daily reflection' : 'Edit memory' : reflection ? 'Reflect on today' : 'Keep a memory'} description="Writing and original photos stay together in Memories—no separate journal to learn." wide>
    <form onSubmit={submit} className="editor-form">
      <div className="field full"><span>Entry type</span><div className="segmented"><button type="button" className={!reflection ? 'active' : ''} onClick={() => set({ reflectionType: 'memory' })}>Photo / memory</button><button type="button" className={reflection ? 'active' : ''} onClick={() => set({ reflectionType: 'daily' })}>Daily reflection</button></div></div>
      <label className="field full"><span>Title {reflection && '(optional)'}</span><input autoFocus value={form.title} onChange={e => set({ title: e.target.value })} placeholder={reflection ? 'Today in a few words' : 'What do you want to remember?'} /></label>
      <label className="field"><span>Date</span><input type="date" value={form.date} onChange={e => set({ date: e.target.value })} /></label>
      <label className="field"><span>How did it feel?</span><select value={form.mood} onChange={e => set({ mood: e.target.value })}><option>Good</option><option>Clear</option><option>Calm</option><option>Proud</option><option>Tired</option><option>Difficult</option><option>Mixed</option></select></label>
      <label className="field full"><span>{reflection ? 'Reflection' : 'Your note'}</span><textarea rows={6} value={form.body} onChange={e => set({ body: e.target.value })} placeholder={reflection ? 'What went well? What was difficult? What would you like to do differently tomorrow?' : 'Small details make the memory yours…'} /></label>
      <label className="field full"><span>Tags (comma separated, optional)</span><input value={form.tags.join(', ')} onChange={e => set({ tags: e.target.value.split(',').map(tag => tag.trim()).filter(Boolean) })} /></label>
      <div className="field full"><span>Original photos</span><label className="photo-drop"><ImagePlus size={22} /><strong>{savingPhotos ? 'Saving originals…' : 'Add photos'}</strong><small>No compression. The original file is preserved.</small><input type="file" accept="image/*" multiple disabled={savingPhotos} onChange={e => addPhotos(e.target.files)} /></label>{form.photoIds.length > 0 && <div className="photo-edit-grid">{form.photoIds.map(id => <div key={id}><Photo id={id} alt="Memory attachment" /><button type="button" className="photo-remove" onClick={() => set({ photoIds: form.photoIds.filter(photoId => photoId !== id) })}><Trash2 size={14} /></button></div>)}</div>}</div>
      <div className="editor-actions full"><div>{item && <button type="button" className="button ghost danger" onClick={() => { removeItem('journal', item.id); onClose() }}><Trash2 size={16} />Delete</button>}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={savingPhotos}>Save entry</button></div></div>
    </form>
  </Modal>
}

export type QuickType = 'task' | 'habit' | 'event' | 'journal' | 'project'
export function QuickAdd({ open, onClose, onSelect }: { open: boolean; onClose: () => void; onSelect: (type: QuickType) => void }) {
  const options = [
    { type: 'task' as const, icon: <Check />, title: 'Task', body: 'A next action, deadline, or work session' },
    { type: 'event' as const, icon: <CalendarDays />, title: 'Calendar block', body: 'A fixed event or movable work block' },
    { type: 'habit' as const, icon: <Flame />, title: 'Habit', body: 'A rhythm with flexible targets' },
    { type: 'journal' as const, icon: <ImagePlus />, title: 'Memory', body: 'A note and original-quality photos' },
    { type: 'project' as const, icon: <Link2 />, title: 'Project', body: 'A larger outcome with connected tasks' },
  ]
  return <Modal open={open} onClose={onClose} title="Quick capture" description="Save the thought first, or open a full editor when you already know the details." wide><QuickCaptureBox /><div className="quick-divider">Or create with details</div><div className="quick-grid">{options.map(option => <button key={option.type} onClick={() => onSelect(option.type)}><span>{option.icon}</span><div><strong>{option.title}</strong><small>{option.body}</small></div></button>)}</div></Modal>
}
