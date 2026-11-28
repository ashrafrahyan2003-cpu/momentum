import { useEffect, useState } from 'react'
import { ArchiveRestore, ArrowDown, ArrowUp, Bell, BellOff, Check, Cloud, Database, Download, ExternalLink, Eye, EyeOff, HardDrive, Laptop, LogIn, Monitor, Moon, Music2, RotateCcw, ShieldCheck, Sun, Trash2, Upload, X } from 'lucide-react'
import { useAppStore } from '@/store/AppStore'
import type { AppState, DashboardCard, EntityCollection, GoogleIdentity, ThemeName, View } from '@/types'
import { active, downloadBlob, escapeHtml, now, prettyDate, readFile } from '@/lib/utils'
import { blobToDataUrl, dataUrlToBlob, getPhoto, photoKeys, putPhoto } from '@/lib/photos'
import { mergeStates, syncCalendar, syncDrive } from '@/lib/google'
import { notificationSupported, sendNotification } from '@/lib/notifications'
import { playFocusSound } from '@/lib/sound'
import { NumberInput } from '@/components/Common'
import { exportDietCsv, exportDietJson, exportDietText, parseDietImport, type DietExportOptions, type DietImportResult } from '@/lib/nutrition'

const themes: { id: ThemeName; label: string; colors: string[] }[] = [
  { id: 'original', label: 'Original', colors: ['#f4f1ea', '#d97757', '#758e69'] },
  { id: 'midnight', label: 'Midnight', colors: ['#191d31', '#6878c9', '#7a6fb1'] },
  { id: 'ocean', label: 'Ocean', colors: ['#edf4f4', '#397f89', '#4b7fa5'] },
  { id: 'forest', label: 'Forest', colors: ['#f0f3eb', '#668358', '#6e8b61'] },
  { id: 'sunset', label: 'Sunset', colors: ['#f7efe9', '#cc664d', '#8b749b'] },
  { id: 'lavender', label: 'Lavender', colors: ['#f3f0f7', '#8c72ad', '#6f8ea7'] },
  { id: 'rose', label: 'Rose', colors: ['#f8f0f1', '#b96878', '#7e8da5'] },
  { id: 'sand', label: 'Sand', colors: ['#f3efe5', '#a47d48', '#7d8860'] },
  { id: 'graphite', label: 'Graphite', colors: ['#efeff0', '#60646d', '#657f8c'] },
]
const dashboardLabels: Record<DashboardCard, string> = { metrics: 'Daily metrics', plan: 'Today’s plan', habits: 'Daily rhythms', year: 'Year grid', memory: 'Memory prompt', tomorrow: 'Tomorrow' }
const viewOptions: { id: View; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'calendar', label: 'Calendar' }, { id: 'habits', label: 'Habits' }, { id: 'projects', label: 'Projects' }, { id: 'focus', label: 'Focus' }, { id: 'nutrition', label: 'Nutrition' }, { id: 'journal', label: 'Memories' }, { id: 'inbox', label: 'Inbox' }, { id: 'reviews', label: 'Reviews' }, { id: 'progress', label: 'Progress' },
]
const recoverable: EntityCollection[] = ['tasks', 'habits', 'events', 'projects', 'journal', 'sessions', 'nutrition', 'weights', 'foods', 'inbox', 'reviews']

export function Settings() {
  const { state, setState, importState, clearWorkspace, restoreItem } = useAppStore()
  const [identity, setIdentity] = useState<GoogleIdentity>()
  const [busy, setBusy] = useState<'drive' | 'calendar' | 'export' | ''>('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string }>()
  const [storage, setStorage] = useState<{ usage?: number; quota?: number }>({})
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => notificationSupported() ? Notification.permission : 'unsupported')
  const [dietOptions, setDietOptions] = useState<DietExportOptions>({ includeWeight: true, includeTargets: true, includeItemCalories: true, ascending: true })
  const [dietImport, setDietImport] = useState<{ filename: string; result: DietImportResult }>()
  const [dietMode, setDietMode] = useState<'merge' | 'replace'>('merge')
  useEffect(() => { navigator.storage?.estimate?.().then(setStorage).catch(() => {}) }, [])
  const setPreference = (patch: Partial<AppState['preferences']>) => setState(previous => ({ ...previous, preferences: { ...previous.preferences, ...patch }, updatedAt: now() }))
  const notificationsActive = state.preferences.notificationsEnabled && permission === 'granted'
  const quietEnabled = state.preferences.quietHoursStart !== undefined && state.preferences.quietHoursEnd !== undefined

  const toggleNotifications = async () => {
    setMessage(undefined)
    if (!notificationSupported()) { setMessage({ type: 'error', text: 'This browser does not support notifications.' }); return }
    if (notificationsActive) {
      setPreference({ notificationsEnabled: false })
      setMessage({ type: 'success', text: 'Momentum notifications are turned off.' })
      return
    }
    try {
      const result = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
      setPermission(result)
      if (result !== 'granted') {
        setPreference({ notificationsEnabled: false })
        setMessage({ type: 'error', text: 'Notification permission was not granted. Allow it in browser site settings and try again.' })
        return
      }
      setPreference({ notificationsEnabled: true })
      const delivered = sendNotification('Momentum notifications are on', 'Task, habit, calendar, and focus reminders can appear here.', `setup-${Date.now()}`)
      setMessage({ type: delivered ? 'success' : 'error', text: delivered ? 'Notifications enabled. A confirmation should appear now.' : 'Permission is granted, but the browser could not display the test notification.' })
    } catch { setMessage({ type: 'error', text: 'The browser could not request notification permission.' }) }
  }
  const testNotification = () => {
    const delivered = sendNotification('Momentum test reminder', 'Your notifications are working.', `test-${Date.now()}`)
    setMessage({ type: delivered ? 'success' : 'error', text: delivered ? 'Test notification sent.' : 'Enable notifications and allow browser permission first.' })
  }
  const applySyncedState = (next: AppState) => setState(current => {
    const merged = mergeStates(current, next)
    return { ...merged, preferences: { ...merged.preferences, driveConnected: merged.preferences.driveConnected || next.preferences.driveConnected, calendarConnected: merged.preferences.calendarConnected || next.preferences.calendarConnected, lastSynced: next.preferences.lastSynced ?? merged.preferences.lastSynced, lastCalendarSync: next.preferences.lastCalendarSync ?? merged.preferences.lastCalendarSync, syncError: undefined }, updatedAt: now() }
  })
  const runDrive = async () => {
    setBusy('drive'); setMessage(undefined)
    try {
      const result = await syncDrive(state.preferences.googleClientId, state)
      applySyncedState(result.state)
      setIdentity(result.identity)
      setMessage({ type: 'success', text: `Workspace and original photos synced for ${result.identity.email}. Automatic sync can now run while Momentum is open.` })
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Sync failed.'
      setPreference({ syncError: text })
      setMessage({ type: 'error', text })
    } finally { setBusy('') }
  }
  const runCalendar = async () => {
    setBusy('calendar'); setMessage(undefined)
    try {
      const next = await syncCalendar(state.preferences.googleClientId, state)
      applySyncedState(next)
      setMessage({ type: 'success', text: 'Primary Google Calendar synchronized. Local calendar blocks were included.' })
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Calendar sync failed.'
      setPreference({ syncError: text })
      setMessage({ type: 'error', text })
    } finally { setBusy('') }
  }

  const exportBackup = async () => {
    setBusy('export')
    try {
      const photos: Record<string, string> = {}
      for (const id of await photoKeys()) { const blob = await getPhoto(id); if (blob) photos[id] = await blobToDataUrl(blob) }
      downloadBlob(new Blob([JSON.stringify({ ...state, photos }, null, 2)], { type: 'application/json' }), `momentum-backup-${new Date().toISOString().slice(0, 10)}.json`)
      setMessage({ type: 'success', text: `Full backup exported with ${Object.keys(photos).length} original photos.` })
    } catch (error) { setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Export failed.' }) } finally { setBusy('') }
  }
  const importBackup = async (file?: File) => {
    if (!file) return
    try {
      const parsed = JSON.parse(await readFile(file)) as AppState & { photos?: Record<string, string> }
      if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.habits) || !parsed.preferences) throw new Error('This is not a valid Momentum backup.')
      if (!confirm('Restore this backup into the current workspace? A local pre-import recovery copy will be created first.')) return
      for (const [id, data] of Object.entries(parsed.photos ?? {})) await putPhoto(id, await dataUrlToBlob(data))
      const workspace = { ...parsed }
      delete workspace.photos
      importState(workspace)
      setMessage({ type: 'success', text: 'Backup restored, including original photos. A pre-import recovery copy remains in local storage.' })
    } catch (error) { setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Import failed.' }) }
  }
  const exportJournal = async () => {
    setBusy('export')
    try {
      const sections = []
      for (const entry of active(state.journal).sort((a, b) => a.date.localeCompare(b.date))) {
        const images = []
        for (const id of entry.photoIds) { const blob = await getPhoto(id); if (blob) images.push(`<img src="${await blobToDataUrl(blob)}" alt="${escapeHtml(entry.title)}">`) }
        sections.push(`<article><time>${escapeHtml(prettyDate(entry.date, 'MMMM d, yyyy'))}</time><h2>${escapeHtml(entry.title || 'Daily reflection')}</h2><p>${escapeHtml(entry.body).replaceAll('\n', '<br>')}</p><div class="tags">${entry.tags.map(escapeHtml).join(' · ')}</div><div class="photos">${images.join('')}</div></article>`)
      }
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Momentum Memories</title><style>body{max-width:760px;margin:40px auto;padding:20px;font:16px/1.7 Georgia,serif;color:#292c29}article{border-bottom:1px solid #ddd;padding:32px 0}time{color:#777}h1{font-size:48px}h2{margin-bottom:8px}.tags{color:#777}.photos{display:grid;gap:16px;margin-top:20px}img{max-width:100%;height:auto}</style></head><body><h1>Momentum Memories</h1><p>Exported ${escapeHtml(new Date().toLocaleString())}. Original photos are embedded without compression.</p>${sections.join('')}</body></html>`
      downloadBlob(new Blob([html], { type: 'text/html' }), `momentum-memories-${new Date().toISOString().slice(0, 10)}.html`)
    } finally { setBusy('') }
  }

  const exportDiet = (format: 'txt' | 'csv' | 'json') => {
    const content = format === 'txt' ? exportDietText(state, dietOptions) : format === 'csv' ? exportDietCsv(state, dietOptions) : exportDietJson(state, dietOptions)
    const type = format === 'json' ? 'application/json' : format === 'csv' ? 'text/csv' : 'text/plain'
    downloadBlob(new Blob([content], { type }), `momentum-diet-${new Date().toISOString().slice(0, 10)}.${format}`)
    setMessage({ type: 'success', text: `Diet ${format.toUpperCase()} exported in ${dietOptions.ascending ? 'chronological' : 'reverse-chronological'} order.` })
  }
  const previewDiet = async (file?: File) => {
    if (!file) return
    try { setDietImport({ filename: file.name, result: parseDietImport(await readFile(file), file.name) }) }
    catch (error) { setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not read this diet file.' }) }
  }
  const applyDietImport = () => {
    if (!dietImport) return
    const { result } = dietImport
    if (!result.nutrition.length && !result.weights.length && !result.foods.length && !result.calorieTargetHistory?.length) return
    if (dietMode === 'replace' && (result.nutrition.length > 0 || result.weights.length > 0) && !confirm('Replace existing food and weight entries on the dates present in this import? Other dates and your food library will not be changed.')) return
    const importedDates = new Set([...result.nutrition, ...result.weights].map(item => item.date))
    let added = 0
    let skipped = 0
    setState(previous => {
      const foodFingerprint = (item: any) => [item.date, item.time, item.meal, item.name.trim().toLowerCase(), item.quantity, item.unit, item.calories, item.protein, item.carbs, item.fat, item.fiber].join('|')
      const weightFingerprint = (item: any) => [item.date, item.time, item.weight, item.unit].join('|')
      const libraryFingerprint = (item: any) => [item.name.trim().toLowerCase(), item.quantity, item.unit, item.calories, item.protein, item.carbs, item.fat, item.fiber].join('|')
      const existingFood = new Set(previous.nutrition.filter(item => !item.deletedAt && (dietMode === 'merge' || !importedDates.has(item.date))).flatMap(item => [item.id, foodFingerprint(item)]))
      const existingWeight = new Set(previous.weights.filter(item => !item.deletedAt && (dietMode === 'merge' || !importedDates.has(item.date))).flatMap(item => [item.id, weightFingerprint(item)]))
      const existingLibrary = new Set(previous.foods.filter(item => !item.deletedAt).flatMap(item => [item.id, libraryFingerprint(item)]))
      const newFood = result.nutrition.filter(item => {
        const duplicate = existingFood.has(item.id) || existingFood.has(foodFingerprint(item))
        if (duplicate) skipped++; else { added++; existingFood.add(item.id); existingFood.add(foodFingerprint(item)) }
        return !duplicate
      })
      const newWeight = result.weights.filter(item => {
        const duplicate = existingWeight.has(item.id) || existingWeight.has(weightFingerprint(item))
        if (duplicate) skipped++; else { added++; existingWeight.add(item.id); existingWeight.add(weightFingerprint(item)) }
        return !duplicate
      })
      const newLibrary = result.foods.filter(item => {
        const duplicate = existingLibrary.has(item.id) || existingLibrary.has(libraryFingerprint(item))
        if (duplicate) skipped++; else { added++; existingLibrary.add(item.id); existingLibrary.add(libraryFingerprint(item)) }
        return !duplicate
      })
      const targetMap = new Map(previous.preferences.calorieTargetHistory.map(item => [item.date, item]))
      ;(result.calorieTargetHistory ?? []).forEach(item => targetMap.set(item.date, item))
      const calorieTargetHistory = Array.from(targetMap.values()).sort((a, b) => a.date.localeCompare(b.date))
      return {
        ...previous,
        nutrition: [...previous.nutrition.filter(item => dietMode === 'merge' || !importedDates.has(item.date)), ...newFood.map(item => ({ ...item, originDeviceId: previous.deviceId }))],
        weights: [...previous.weights.filter(item => dietMode === 'replace' ? !importedDates.has(item.date) : true), ...newWeight.map(item => ({ ...item, originDeviceId: previous.deviceId }))],
        foods: [...previous.foods, ...newLibrary.map(item => ({ ...item, originDeviceId: previous.deviceId }))],
        preferences: { ...previous.preferences, calorieTargetHistory, calorieTarget: calorieTargetHistory.at(-1)?.target ?? previous.preferences.calorieTarget },
        updatedAt: now(),
      }
    })
    setMessage({ type: 'success', text: `Diet import complete: ${added} new entries, ${skipped} duplicates skipped.` })
    setDietImport(undefined)
  }

  const moveDashboard = (id: DashboardCard, direction: -1 | 1) => {
    const order = [...state.preferences.dashboardOrder]
    const index = order.indexOf(id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    setPreference({ dashboardOrder: order })
  }
  const resolveConflict = (conflictId: string, choice: 'local' | 'remote') => {
    setState(previous => {
      const conflict = previous.conflicts.find(item => item.id === conflictId)
      if (!conflict) return previous
      const selected = (choice === 'local' ? conflict.localValue : conflict.remoteValue) as any
      const current = (previous[conflict.collection] as any[]).find(item => item.id === conflict.recordId)
      if (!selected || !current) return previous
      return {
        ...previous,
        [conflict.collection]: (previous[conflict.collection] as any[]).map(item => item.id === conflict.recordId ? { ...selected, id: current.id, createdAt: current.createdAt, updatedAt: now(), revision: current.revision + 1, syncedRevision: 0, originDeviceId: previous.deviceId } : item),
        conflicts: previous.conflicts.map(item => item.id === conflictId ? { ...item, resolvedAt: now(), updatedAt: now(), revision: item.revision + 1, syncedRevision: 0 } : item),
        updatedAt: now(),
      }
    })
  }

  const deleted = recoverable.flatMap(collection => state[collection].filter((item: any) => item.deletedAt).map((item: any) => ({ ...item, collection })))
  const unresolvedConflicts = state.conflicts.filter(conflict => !conflict.resolvedAt)
  const permanentlyDelete = (collection: EntityCollection, id: string) => setState(previous => ({ ...previous, [collection]: previous[collection].filter((item: any) => item.id !== id), updatedAt: now() }))
  const install = async () => { const prompt = (window as any).momentumInstallPrompt; if (prompt) { await prompt.prompt(); (window as any).momentumInstallPrompt = undefined } }

  return <div className="page settings-page">
    <header className="view-header"><div><p className="eyebrow">Your data, your rules</p><h1>Settings</h1><p>Appearance, focus, connections, portability, and recovery.</p></div></header>
    <div className="settings-layout"><div>
      <section className="panel settings-section"><header><span className="settings-icon"><Sun size={19} /></span><div><h2>Appearance & planning</h2><p>Choose a coordinated palette, then decide how the workspace opens.</p></div></header>
        <div className="theme-gallery">{themes.map(theme => <button key={theme.id} className={`theme-choice ${state.preferences.colorTheme === theme.id ? 'active' : ''}`} onClick={() => setPreference({ colorTheme: theme.id })}><div className="theme-dots">{theme.colors.map(color => <i key={color} style={{ background: color }} />)}</div><span>{theme.label}</span>{state.preferences.colorTheme === theme.id && <Check size={13} />}</button>)}</div>
        <div className="setting-row"><div><strong>Light / dark</strong><small>System follows your device automatically</small></div><div className="segmented"><button className={state.preferences.appearance === 'light' ? 'active' : ''} onClick={() => setPreference({ appearance: 'light', theme: 'light' })}><Sun size={14} />Light</button><button className={state.preferences.appearance === 'dark' ? 'active' : ''} onClick={() => setPreference({ appearance: 'dark', theme: 'dark' })}><Moon size={14} />Dark</button><button className={state.preferences.appearance === 'system' ? 'active' : ''} onClick={() => setPreference({ appearance: 'system' })}><Monitor size={14} />System</button></div></div>
        <div className="setting-row"><div><strong>Density</strong><small>Compact reduces vertical spacing without hiding features</small></div><div className="segmented"><button className={state.preferences.density === 'comfortable' ? 'active' : ''} onClick={() => setPreference({ density: 'comfortable' })}>Comfortable</button><button className={state.preferences.density === 'compact' ? 'active' : ''} onClick={() => setPreference({ density: 'compact' })}>Compact</button></div></div>
        <div className="setting-row"><div><strong>Default view</strong><small>The first page when Momentum opens</small></div><select value={state.preferences.defaultView} onChange={event => setPreference({ defaultView: event.target.value as View })}>{viewOptions.map(view => <option key={view.id} value={view.id}>{view.label}</option>)}</select></div>
        <div className="setting-row"><div><strong>Week starts on</strong><small>Used in calendars, weekly habits, and reviews</small></div><select value={state.preferences.weekStartsOn} onChange={event => setPreference({ weekStartsOn: Number(event.target.value) as 0 | 1 })}><option value={1}>Monday</option><option value={0}>Sunday</option></select></div>
        <div className="setting-row"><div><strong>Timeline starts at</strong><small>Changes the visible calendar range, not your data</small></div><select value={state.preferences.dayStartHour} onChange={event => setPreference({ dayStartHour: Number(event.target.value) })}>{Array.from({ length: 13 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>)}</select></div>
        <div className="setting-row"><div><strong>Daily focus reference</strong><small>A chart guide, not a grade</small></div><NumberInput aria-label="Daily focus goal" min={0} max={1440} value={state.preferences.dailyGoal} onValueChange={value => value !== undefined && setPreference({ dailyGoal: value })} /></div>
        <div className="dashboard-order"><h3>Today dashboard order</h3>{state.preferences.dashboardOrder.map((id, index) => { const hidden = state.preferences.hiddenDashboardCards.includes(id); return <div key={id}><button className="icon-button subtle" disabled={index === 0} onClick={() => moveDashboard(id, -1)} title="Move up"><ArrowUp size={14} /></button><button className="icon-button subtle" disabled={index === state.preferences.dashboardOrder.length - 1} onClick={() => moveDashboard(id, 1)} title="Move down"><ArrowDown size={14} /></button><span>{dashboardLabels[id]}</span><button onClick={() => setPreference({ hiddenDashboardCards: hidden ? state.preferences.hiddenDashboardCards.filter(card => card !== id) : [...state.preferences.hiddenDashboardCards, id] })}>{hidden ? <Eye size={13} /> : <EyeOff size={13} />}{hidden ? 'Show' : 'Hide'}</button></div> })}</div>
      </section>

      <section className="panel settings-section"><header><span className="settings-icon"><Music2 size={19} /></span><div><h2>Focus, sound & reminders</h2><p>Defaults keep starting a session fast. Every timer can still be adjusted.</p></div></header>
        <div className="setting-row"><div><strong>Default focus target</strong><small>Overtime continues automatically after this target</small></div><NumberInput aria-label="Default focus minutes" min={1} max={480} value={state.preferences.defaultFocusDuration} onValueChange={value => value !== undefined && setPreference({ defaultFocusDuration: value })} /></div>
        <div className="setting-row"><div><strong>Default break</strong><small>Break time is excluded from actual focus</small></div><NumberInput aria-label="Default break minutes" min={1} max={120} value={state.preferences.defaultBreakDuration} onValueChange={value => value !== undefined && setPreference({ defaultBreakDuration: value })} /></div>
        <div className="setting-row"><div><strong>Completion sound</strong><small>Generated locally; no audio download or account needed</small></div><div className="connection-actions"><select value={state.preferences.focusSound} onChange={event => setPreference({ focusSound: event.target.value as AppState['preferences']['focusSound'] })}><option value="chime">Soft chime</option><option value="bell">Bell</option><option value="beep">Simple beep</option><option value="silent">Silent</option></select><button className="button secondary small" onClick={() => playFocusSound(state.preferences.focusSound)}>Test sound</button></div></div>
        <div className="setting-row"><div><strong>Browser notifications</strong><small>{permission === 'unsupported' ? 'Not supported by this browser' : notificationsActive ? 'Enabled and allowed' : permission === 'denied' ? 'Blocked in browser site settings' : 'Not enabled'}</small></div><div className="connection-actions"><button className={`button ${notificationsActive ? 'secondary' : 'primary'}`} onClick={toggleNotifications} disabled={permission === 'unsupported'}>{notificationsActive ? <BellOff size={16} /> : <Bell size={16} />}{notificationsActive ? 'Disable' : 'Enable notifications'}</button><button className="button secondary" onClick={testNotification} disabled={!notificationsActive}>Send test</button></div></div>
        <div className="setting-row"><div><strong>Daily habit reminder</strong><small>One reminder for due habits that still need attention</small></div><input aria-label="Daily habit reminder time" type="time" value={state.preferences.habitReminderTime} disabled={!notificationsActive} onChange={event => setPreference({ habitReminderTime: event.target.value })} /></div>
        <div className="setting-row"><div><strong>Quiet hours</strong><small>Suppress reminder and timer sounds/notifications during this interval</small></div><div className="connection-actions"><button className="button secondary small" onClick={() => setPreference(quietEnabled ? { quietHoursStart: undefined, quietHoursEnd: undefined } : { quietHoursStart: '22:30', quietHoursEnd: '07:00' })}>{quietEnabled ? 'Turn off' : 'Turn on'}</button><input aria-label="Quiet hours start" type="time" value={state.preferences.quietHoursStart ?? '22:30'} disabled={!quietEnabled} onChange={event => setPreference({ quietHoursStart: event.target.value })} /><input aria-label="Quiet hours end" type="time" value={state.preferences.quietHoursEnd ?? '07:00'} disabled={!quietEnabled} onChange={event => setPreference({ quietHoursEnd: event.target.value })} /></div></div>
        <div className="connection-explainer"><ShieldCheck size={18} /><p>Reminders and timer completion alerts are checked while Momentum is open. Sounds use the same built-in tones on PC and Android; actual device volume and notification policy remain under system control.</p></div>
      </section>

      <section className="panel settings-section"><header><span className="settings-icon"><Cloud size={19} /></span><div><h2>Google connections & automatic sync</h2><p>Connect once manually, then synchronize safely while Momentum is open.</p></div></header>
        <div className="connection-explainer"><ShieldCheck size={18} /><p>Drive access is limited to files Momentum creates. Calendar permission is separate. Access tokens stay in memory and are never included in backups.</p></div>
        <label className="field full"><span>Google OAuth Client ID</span><input value={state.preferences.googleClientId} onChange={event => setPreference({ googleClientId: event.target.value.trim() })} placeholder="xxxx.apps.googleusercontent.com" /></label>
        <details className="setup-details"><summary>How to create the Client ID <ExternalLink size={13} /></summary><ol><li>Create a project in Google Cloud Console.</li><li>Configure the OAuth consent screen and add yourself as a test user.</li><li>Create a Web application OAuth client and add this app’s local/preview URL as an authorized JavaScript origin.</li><li>Enable Google Drive API and Google Calendar API, then paste the Client ID above.</li></ol><a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Open Google Cloud Console <ExternalLink size={13} /></a></details>
        <div className="connection-actions"><button className="button primary" disabled={!!busy || !state.preferences.googleClientId} onClick={runDrive}>{busy === 'drive' ? <RotateCcw className="spin" size={16} /> : <LogIn size={16} />}{busy === 'drive' ? 'Syncing…' : state.preferences.driveConnected ? 'Sync workspace now' : 'Connect & sync workspace'}</button><button className="button secondary" disabled={!!busy || !state.preferences.googleClientId} onClick={runCalendar}>{busy === 'calendar' ? <RotateCcw className="spin" size={16} /> : <Cloud size={16} />}{busy === 'calendar' ? 'Syncing…' : state.preferences.calendarConnected ? 'Sync calendar now' : 'Connect & sync calendar'}</button></div>
        <div className="setting-row"><div><strong>Automatic synchronization</strong><small>Runs after a successful manual connection, after local edits, and periodically while online. No surprise sign-in prompts.</small></div><button className={`button ${state.preferences.autoSync ? 'secondary' : 'primary'}`} onClick={() => setPreference({ autoSync: !state.preferences.autoSync })}>{state.preferences.autoSync ? 'On · turn off' : 'Off · turn on'}</button></div>
        <div className="sync-status"><span className={state.preferences.lastSynced ? 'online' : ''}>{state.preferences.lastSynced ? `Workspace synced ${new Date(state.preferences.lastSynced).toLocaleString()}` : 'Workspace not synced yet'}</span><span className={state.preferences.lastCalendarSync ? 'online' : ''}>{state.preferences.lastCalendarSync ? `Calendar synced ${new Date(state.preferences.lastCalendarSync).toLocaleString()}` : 'Calendar not synced yet'}</span>{identity && <span>{identity.email}</span>}</div>
        {state.preferences.syncError && <p className="sync-error">Last sync issue: {state.preferences.syncError}. Your local changes remain saved and will be retried later.</p>}
        {unresolvedConflicts.length > 0 && <div className="conflict-list"><h3>{unresolvedConflicts.length} sync conflicts need a choice</h3><p className="muted-copy">Both versions were preserved. Neither device silently overwrites the other.</p>{unresolvedConflicts.map(conflict => <div key={conflict.id}><p><strong>{conflict.collection}</strong> · record {conflict.recordId.slice(0, 8)}</p><small>Detected {new Date(conflict.createdAt).toLocaleString()}</small><div><button className="button secondary small" onClick={() => resolveConflict(conflict.id, 'local')}>Use this device’s version</button><button className="button secondary small" onClick={() => resolveConflict(conflict.id, 'remote')}>Use the other version</button></div></div>)}</div>}
      </section>

      <section className="panel settings-section"><header><span className="settings-icon"><Download size={19} /></span><div><h2>Diet import & export</h2><p>Chronological food and weight records, with preview and duplicate protection.</p></div></header>
        <div className="diet-export-options"><label className="field"><span>From (optional)</span><input type="date" value={dietOptions.start ?? ''} onChange={event => setDietOptions({ ...dietOptions, start: event.target.value || undefined })} /></label><label className="field"><span>To (optional)</span><input type="date" value={dietOptions.end ?? ''} onChange={event => setDietOptions({ ...dietOptions, end: event.target.value || undefined })} /></label></div>
        <div className="diet-checks"><label><input type="checkbox" checked={dietOptions.includeWeight} onChange={event => setDietOptions({ ...dietOptions, includeWeight: event.target.checked })} />Weight</label><label><input type="checkbox" checked={dietOptions.includeTargets} onChange={event => setDietOptions({ ...dietOptions, includeTargets: event.target.checked })} />Calorie targets</label><label><input type="checkbox" checked={dietOptions.includeItemCalories} onChange={event => setDietOptions({ ...dietOptions, includeItemCalories: event.target.checked })} />Calories per item</label><label><input type="checkbox" checked={dietOptions.ascending} onChange={event => setDietOptions({ ...dietOptions, ascending: event.target.checked })} />Oldest first</label></div>
        <div className="connection-actions"><button className="button secondary" onClick={() => exportDiet('txt')}><Download size={15} />Readable TXT</button><button className="button secondary" onClick={() => exportDiet('csv')}><Download size={15} />CSV</button><button className="button secondary" onClick={() => exportDiet('json')}><Download size={15} />JSON</button></div>
        {!dietOptions.includeItemCalories && <p className="field-hint">A readable TXT without per-item calories is intended for reading. Reimporting it cannot reconstruct each item’s calories; use TXT with item calories, CSV, or JSON for a complete round trip.</p>}
        <div className="quick-divider">Import a Momentum diet file</div>
        <label className="photo-drop"><Upload size={22} /><strong>Choose TXT, CSV, or JSON</strong><small>Nothing changes until you review the preview and confirm.</small><input type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" onChange={event => previewDiet(event.target.files?.[0])} /></label>
        {dietImport && <div className="diet-import-preview"><strong>{dietImport.filename}</strong><p>{dietImport.result.nutrition.length} diary entries · {dietImport.result.foods.length} library foods · {dietImport.result.weights.length} weights · {dietImport.result.calorieTargetHistory?.length ?? 0} targets · {dietImport.result.errors.length} issues</p>{dietImport.result.errors.length > 0 && <ul>{dietImport.result.errors.slice(0, 20).map((error, index) => <li key={index}>{error}</li>)}</ul>}<div className="setting-row"><div><strong>Import mode</strong><small>Merge skips matching IDs and identical entries. Replace affects only diary and weight dates present in the file; library foods are merged.</small></div><div className="segmented"><button className={dietMode === 'merge' ? 'active' : ''} onClick={() => setDietMode('merge')}>Merge safely</button><button className={dietMode === 'replace' ? 'active' : ''} onClick={() => setDietMode('replace')}>Replace dates</button></div></div><div className="connection-actions"><button className="button secondary" onClick={() => setDietImport(undefined)}>Cancel</button><button className="button primary" disabled={!dietImport.result.nutrition.length && !dietImport.result.weights.length && !dietImport.result.foods.length && !dietImport.result.calorieTargetHistory?.length} onClick={applyDietImport}>Import valid entries</button></div></div>}
      </section>

      <section className="panel settings-section"><header><span className="settings-icon"><Database size={19} /></span><div><h2>Backup & portable archive</h2><p>Full backups include every collection and exact original photo bytes.</p></div></header><div className="backup-grid"><button onClick={exportBackup} disabled={!!busy}><Download size={21} /><strong>Full backup</strong><span>JSON + original photos</span></button><label><Upload size={21} /><strong>Restore backup</strong><span>Creates a recovery copy first</span><input type="file" accept="application/json" onChange={event => importBackup(event.target.files?.[0])} /></label><button onClick={exportJournal} disabled={!!busy}><BookOpenIcon /><strong>HTML memories</strong><span>Readable archive + photos</span></button></div><div className="storage-note"><HardDrive size={16} /><span>{storage.usage ? `${(storage.usage / 1048576).toFixed(1)} MB used in this browser` : 'Browser storage is used for local data'} · App updates preserve the same local workspace</span></div></section>
    </div><aside>
      <section className="panel settings-section install-card"><span className="settings-icon"><Laptop size={20} /></span><h2>Install on this PC</h2><p>Use Momentum in its own window. Offline loading is enabled after the first successful production visit.</p>{(window as any).momentumInstallPrompt ? <button className="button primary full" onClick={install}><Download size={16} />Install Momentum</button> : <div className="browser-hint">Use your browser’s <strong>Install app</strong> or <strong>Add to desktop</strong> command if available.</div>}</section>
      <section className="panel settings-section"><header><span className="settings-icon"><ArchiveRestore size={19} /></span><div><h2>Trash & recovery</h2><p>{deleted.length} deleted items can be restored.</p></div></header><div className="trash-list">{deleted.map((item: any) => <div key={`${item.collection}-${item.id}`}><div><strong>{item.title || item.name || item.text || item.date || 'Untitled'}</strong><small>{item.collection.slice(0, -1)} · deleted {new Date(item.deletedAt).toLocaleDateString()}</small></div><button className="icon-button" title="Restore" onClick={() => restoreItem(item.collection, item.id)}><ArchiveRestore size={16} /></button><button className="icon-button danger" title="Delete permanently" onClick={() => permanentlyDelete(item.collection, item.id)}><X size={16} /></button></div>)}{!deleted.length && <p className="muted-copy">Deleted items stay recoverable here. Permanent deletion is always a separate action.</p>}</div></section>
      <section className="panel settings-section danger-zone"><h2>Start with a blank workspace</h2><p>This removes current entries from this device. Export a backup first if you want to keep them.</p><button className="button danger-outline full" onClick={() => { if (confirm('Clear this entire local workspace? Export a backup first if you need one.')) clearWorkspace() }}><Trash2 size={16} />Clear workspace</button></section>
    </aside></div>
    {message && <div className={`settings-message ${message.type}`}><span>{message.text}</span><button onClick={() => setMessage(undefined)} aria-label="Dismiss message"><X size={15} /></button></div>}
  </div>
}

function BookOpenIcon() { return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg> }
