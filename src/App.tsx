import { useEffect, useMemo, useRef, useState } from 'react'
import { BookHeart, CalendarDays, Check, CheckCircle2, ChevronRight, EyeOff, FolderKanban, Inbox as InboxIcon, LayoutDashboard, Maximize2, Menu, Pause, Play, Plus, Search, Settings as SettingsIcon, Sparkles, Target, TimerReset, TrendingUp, Utensils } from 'lucide-react'
import { AppStoreProvider, useAppStore } from '@/store/AppStore'
import type { Task, View } from '@/types'
import { Today } from '@/views/Today'
import { Calendar } from '@/views/Calendar'
import { Habits } from '@/views/Habits'
import { Projects } from '@/views/Projects'
import { Journal } from '@/views/Journal'
import { Progress } from '@/views/Progress'
import { Settings } from '@/views/Settings'
import { Focus } from '@/views/Focus'
import { Nutrition } from '@/views/Nutrition'
import { Inbox } from '@/views/Inbox'
import { Reviews } from '@/views/Reviews'
import { History } from '@/views/History'
import { EventEditor, HabitEditor, JournalEditor, ProjectEditor, QuickAdd, TaskEditor, type QuickType } from '@/components/Editors'
import { Modal } from '@/components/Common'
import { DayDetail } from '@/components/DayDetail'
import { active, dateKey, now, prettyDate } from '@/lib/utils'
import { mergeStates, syncCalendar, syncDrive } from '@/lib/google'
import './App.css'
import './features.css'

type EditorState = { type: QuickType; item?: any; defaultDate?: string; occurrenceDate?: string; projectId?: string; linkedTaskId?: string; linkedHabitId?: string } | undefined

const navGroups: { label: string; items: { id: View; label: string; icon: typeof LayoutDashboard; shortcut?: string }[] }[] = [
  { label: 'Workspace', items: [
    { id: 'today', label: 'Today', icon: LayoutDashboard, shortcut: '1' },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, shortcut: '2' },
    { id: 'habits', label: 'Habits', icon: Target, shortcut: '3' },
    { id: 'projects', label: 'Projects', icon: FolderKanban, shortcut: '4' },
    { id: 'focus', label: 'Focus', icon: TimerReset, shortcut: '5' },
  ] },
  { label: 'Life', items: [
    { id: 'nutrition', label: 'Nutrition', icon: Utensils, shortcut: '6' },
    { id: 'journal', label: 'Memories', icon: BookHeart, shortcut: '7' },
    { id: 'inbox', label: 'Inbox', icon: InboxIcon, shortcut: '8' },
  ] },
  { label: 'Insights', items: [
    { id: 'reviews', label: 'Reviews', icon: CalendarDays, shortcut: '9' },
    { id: 'progress', label: 'Progress', icon: TrendingUp },
  ] },
]
const nav = navGroups.flatMap(group => group.items)

function focusClock(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`
}

function MomentumApp() {
  const { state, setState, pauseTimer, resumeTimer, finishTimer, setTimerView, logHabit } = useAppStore()
  const [view, setView] = useState<View>(state.preferences.defaultView)
  const [quickOpen, setQuickOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [editor, setEditor] = useState<EditorState>()
  const [selectedDay, setSelectedDay] = useState<string>()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [query, setQuery] = useState('')
  const syncInFlight = useRef(false)
  const lastAutoSync = useRef(0)
  const navigate = (next: View) => { setView(next); setSidebarOpen(false) }
  const openEditor = (type: QuickType, item?: any, extra: Partial<EditorState> = {}) => setEditor({ type, item, ...extra })
  const timer = state.timer
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(true) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') { event.preventDefault(); setQuickOpen(true) }
      if ((event.ctrlKey || event.metaKey) && /^[1-9]$/.test(event.key)) {
        const item = nav.find(entry => entry.shortcut === event.key)
        if (item) { event.preventDefault(); navigate(item.id) }
      }
      if (event.key === 'Escape') { setSearchOpen(false); setSelectedDay(undefined) }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
  useEffect(() => {
    const install = (event: Event) => { event.preventDefault(); (window as any).momentumInstallPrompt = event }
    window.addEventListener('beforeinstallprompt', install)
    return () => window.removeEventListener('beforeinstallprompt', install)
  }, [])
  useEffect(() => {
    const preferences = state.preferences
    if (!preferences.autoSync || !preferences.googleClientId || (!preferences.driveConnected && !preferences.calendarConnected)) return
    let disposed = false
    const run = async (periodic = false) => {
      if (disposed || syncInFlight.current || !navigator.onLine) return
      if (Date.now() - lastAutoSync.current < 15000) return
      const collections = ['tasks', 'habits', 'events', 'projects', 'journal', 'sessions', 'nutrition', 'weights', 'foods', 'inbox', 'reviews'] as const
      const recordsDirty = collections.some(collection => state[collection].some(item => item.revision > (item.syncedRevision ?? item.revision)))
      const driveDue = preferences.driveConnected && (recordsDirty || !preferences.lastSynced || state.updatedAt > preferences.lastSynced)
      const calendarDue = preferences.calendarConnected && (!preferences.lastCalendarSync || state.events.some(event => event.updatedAt > preferences.lastCalendarSync!))
      if (!periodic && !driveDue && !calendarDue) return
      syncInFlight.current = true
      lastAutoSync.current = Date.now()
      try {
        let next = state
        if (preferences.calendarConnected) next = await syncCalendar(preferences.googleClientId, next, false)
        if (preferences.driveConnected) next = (await syncDrive(preferences.googleClientId, next, false)).state
        if (!disposed) setState(current => {
          const merged = mergeStates(current, next)
          return { ...merged, preferences: { ...merged.preferences, lastSynced: next.preferences.lastSynced ?? merged.preferences.lastSynced, lastCalendarSync: next.preferences.lastCalendarSync ?? merged.preferences.lastCalendarSync, syncError: undefined }, updatedAt: now() }
        })
      } catch (error) {
        if (!disposed) setState(current => ({ ...current, preferences: { ...current.preferences, syncError: error instanceof Error ? error.message : 'Automatic sync failed.' } }))
      } finally { syncInFlight.current = false }
    }
    const timeout = window.setTimeout(() => run(false), 4000)
    const interval = window.setInterval(() => run(true), 5 * 60000)
    return () => { disposed = true; window.clearTimeout(timeout); window.clearInterval(interval) }
  }, [state.updatedAt, state.preferences.autoSync, state.preferences.googleClientId, state.preferences.driveConnected, state.preferences.calendarConnected])
  useEffect(() => {
    if (timer?.view === 'full') navigate('focus')
  }, [timer?.id, timer?.view])
  useEffect(() => {
    document.title = timer ? `${focusClock(timer.elapsedSeconds)} · ${timer.title}` : 'Momentum — Your life in motion'
  }, [timer?.elapsedSeconds, timer?.title])
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const all = [
      ...active(state.tasks).map(item => ({ type: 'task' as QuickType, view: 'today' as View, item, text: `${item.title} ${item.notes} ${item.nextAction}`, icon: <CheckCircle2 size={17} /> })),
      ...active(state.habits).map(item => ({ type: 'habit' as QuickType, view: 'habits' as View, item, text: `${item.title} ${item.note}`, icon: <Target size={17} /> })),
      ...active(state.events).map(item => ({ type: 'event' as QuickType, view: 'calendar' as View, item, text: `${item.title} ${item.location} ${item.notes}`, icon: <CalendarDays size={17} /> })),
      ...active(state.projects).map(item => ({ type: 'project' as QuickType, view: 'projects' as View, item, text: `${item.title} ${item.description}`, icon: <FolderKanban size={17} /> })),
      ...active(state.journal).map(item => ({ type: 'journal' as QuickType, view: 'journal' as View, item, text: `${item.title} ${item.body} ${item.tags.join(' ')}`, icon: <BookHeart size={17} /> })),
    ]
    return all.filter(result => result.text.toLowerCase().includes(q)).slice(0, 12)
  }, [query, state.tasks, state.habits, state.events, state.projects, state.journal])
  const timerProgress = timer ? Math.min(1, timer.elapsedSeconds / (timer.duration * 60)) : 0
  const inboxCount = active(state.inbox).filter(item => !item.processedAt).length
  return <div className="app-shell">
    {sidebarOpen && <button className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <button className="brand" onClick={() => navigate('today')}><span className="brand-mark"><i /><i /><i /></span><span>Momentum<small>Your life in motion</small></span></button>
      <button className="quick-add" onClick={() => setQuickOpen(true)}><Plus size={18} /><span>Quick capture</span><kbd>Ctrl N</kbd></button>
      <div className="main-nav">{navGroups.map(group => <div className="nav-group" key={group.label}><p>{group.label}</p>{group.items.map(item => <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => navigate(item.id)}><item.icon size={18} /><span>{item.label}</span>{item.id === 'inbox' && inboxCount > 0 && <b className="nav-badge">{inboxCount}</b>}{view === item.id && <i />}</button>)}</div>)}</div>
      <div className="sidebar-spacer" />
      <div className="sidebar-quote"><Sparkles size={16} /><p>Build a clear plan, record the real day, and adjust without judgement.</p></div>
      <button className={`settings-link ${view === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><SettingsIcon size={18} /><span>Settings</span></button>
      <div className="local-status"><span /><div><strong>Saved locally</strong><small>{state.preferences.lastSynced ? `Cloud synced ${new Date(state.preferences.lastSynced).toLocaleString()}` : 'Private on this device'}</small></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><button className="icon-button menu-button" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button><button className="global-search" onClick={() => setSearchOpen(true)}><Search size={17} /><span>Search tasks, events, habits, memories…</span><kbd>Ctrl K</kbd></button><div className="topbar-right">{timer?.view === 'hidden' && <button className="icon-button active-timer-indicator" onClick={() => setTimerView('full')} title="Show hidden focus timer"><TimerReset size={18} /></button>}<span className="topbar-date">{prettyDate(dateKey(), 'EEE, MMM d')}</span><button className="avatar" onClick={() => navigate('settings')} title="Workspace settings">M</button></div></header>
      {view === 'today' && <Today onNavigate={navigate} onEditTask={task => openEditor('task', task)} onEditHabit={habit => openEditor('habit', habit)} onNewJournal={() => openEditor('journal')} onSelectDay={setSelectedDay} />}
      {view === 'calendar' && <Calendar onEditEvent={(event, occurrenceDate) => openEditor('event', event, { occurrenceDate })} onNewEvent={day => openEditor('event', undefined, { defaultDate: day })} onEditTask={task => openEditor('task', task)} />}
      {view === 'habits' && <Habits onEditHabit={habit => openEditor('habit', habit)} onNewHabit={() => openEditor('habit')} onSelectDay={setSelectedDay} />}
      {view === 'projects' && <Projects onEditProject={project => openEditor('project', project)} onNewProject={() => openEditor('project')} onEditTask={task => openEditor('task', task)} onNewTask={projectId => openEditor('task', undefined, { projectId })} />}
      {view === 'focus' && <Focus />}
      {view === 'nutrition' && <Nutrition onOpenSettings={() => navigate('settings')} />}
      {view === 'journal' && <Journal onEditJournal={entry => openEditor('journal', entry)} onNewJournal={day => openEditor('journal', undefined, { defaultDate: day })} />}
      {view === 'inbox' && <Inbox />}
      {view === 'reviews' && <Reviews />}
      {view === 'progress' && <Progress onSelectDay={setSelectedDay} />}
      {view === 'history' && <History onNavigate={navigate} onEditTask={task => openEditor('task', task)} onEditJournal={entry => openEditor('journal', entry)} />}
      {view === 'settings' && <Settings />}
    </main>
    {timer?.view === 'mini' && view !== 'focus' && <div className={`timer-dock ${timer.running ? 'running' : ''}`}><button className="timer-expand-area" onClick={() => setTimerView('full')}><div className="timer-ring" style={{ '--timer-progress': `${timerProgress * 360}deg` } as React.CSSProperties}><TimerReset size={19} /></div><div className="timer-copy"><small>{timer.breakEndAt ? 'Break' : timer.running ? timer.elapsedSeconds >= timer.duration * 60 ? 'Overtime' : 'Focus in progress' : 'Focus paused'}</small><strong>{timer.title}</strong></div><span className="timer-time">{focusClock(timer.elapsedSeconds)}</span></button><div className="timer-controls"><button className="icon-button" onClick={timer.running ? pauseTimer : resumeTimer} title={timer.running ? 'Pause' : 'Resume'}>{timer.running ? <Pause size={17} /> : <Play size={17} />}</button><button className="button light small" onClick={() => finishTimer()} disabled={timer.elapsedSeconds < 1}><Check size={15} />Finish</button><button className="icon-button subtle" onClick={() => setTimerView('full')} title="Expand timer"><Maximize2 size={16} /></button><button className="icon-button subtle" onClick={() => setTimerView('hidden')} title="Hide timer"><EyeOff size={16} /></button></div></div>}
    {timer?.view === 'hidden' && view !== 'focus' && <button className="hidden-timer-restore" onClick={() => setTimerView('full')}><TimerReset size={16} /><span>{focusClock(timer.elapsedSeconds)}</span><small>Focus running</small></button>}
    <QuickAdd open={quickOpen} onClose={() => setQuickOpen(false)} onSelect={type => { setQuickOpen(false); openEditor(type) }} />
    {editor?.type === 'task' && <TaskEditor key={editor.item?.id ?? 'new-task'} open onClose={() => setEditor(undefined)} item={editor.item} defaultDate={editor.defaultDate} projectId={editor.projectId} onMemory={task => openEditor('journal', undefined, { linkedTaskId: task.id })} />}
    {editor?.type === 'habit' && <HabitEditor key={editor.item?.id ?? 'new-habit'} open onClose={() => setEditor(undefined)} item={editor.item} />}
    {editor?.type === 'event' && <EventEditor key={`${editor.item?.id ?? 'new-event'}-${editor.occurrenceDate ?? editor.defaultDate ?? ''}`} open onClose={() => setEditor(undefined)} item={editor.item} defaultDate={editor.defaultDate} occurrenceDate={editor.occurrenceDate} />}
    {editor?.type === 'project' && <ProjectEditor key={editor.item?.id ?? 'new-project'} open onClose={() => setEditor(undefined)} item={editor.item} />}
    {editor?.type === 'journal' && <JournalEditor key={editor.item?.id ?? `new-journal-${editor.defaultDate}`} open onClose={() => setEditor(undefined)} item={editor.item} defaultDate={editor.defaultDate} linkedTaskId={editor.linkedTaskId} linkedHabitId={editor.linkedHabitId} />}
    <Modal open={searchOpen} onClose={() => { setSearchOpen(false); setQuery('') }} title="Search your workspace" description="One place for plans, habits, events, projects, and memories."><div className="search-input-large"><Search size={20} /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Try “DPP”, “Mandarin”, or a memory tag" /></div><div className="search-results">{results.map(result => <button key={`${result.type}-${result.item.id}`} onClick={() => { navigate(result.view); openEditor(result.type, result.item); setSearchOpen(false); setQuery('') }}><span>{result.icon}</span><div><strong>{result.item.title}</strong><small>{result.type} · {'category' in result.item ? result.item.category : 'date' in result.item ? result.item.date : ''}</small></div><ChevronRight size={16} /></button>)}{query && !results.length && <p className="muted-copy">No results for “{query}”.</p>}{!query && <p className="search-hint">Search covers titles, notes, next actions, locations, and memory tags.</p>}</div></Modal>
    <DayDetail day={selectedDay} onClose={() => setSelectedDay(undefined)} onEditTask={(task: Task) => { setSelectedDay(undefined); openEditor('task', task) }} onEditJournal={entry => { setSelectedDay(undefined); openEditor('journal', entry) }} onNewJournal={day => { setSelectedDay(undefined); openEditor('journal', undefined, { defaultDate: day }) }} onLogHabit={logHabit} />
  </div>
}

export default function App() {
  return <AppStoreProvider><MomentumApp /></AppStoreProvider>
}
