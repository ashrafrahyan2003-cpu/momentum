import type { AppState, CalendarEvent, EntityBase, EntityCollection, GoogleIdentity, SyncConflict } from '@/types'
import { active, dateKey, now, uid } from './utils'
import { getPhoto, putPhoto } from './photos'
import { nativeGoogleAccessToken } from './nativeGoogle'
import { recurrenceFromGoogle, recurrenceToGoogle } from './recurrence'

const tokens: Record<'drive' | 'calendar', { value: string; expires: number } | undefined> = { drive: undefined, calendar: undefined }
const syncedCollections: EntityCollection[] = ['tasks', 'habits', 'events', 'projects', 'journal', 'sessions', 'nutrition', 'weights', 'foods', 'inbox', 'reviews']
let scriptPromise: Promise<void> | undefined

type RevisionRecord = Pick<EntityBase, 'id' | 'createdAt' | 'updatedAt' | 'revision' | 'syncedRevision'> & { deletedAt?: string }

function loadGoogleIdentity() {
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve()
  if (!scriptPromise) scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load Google sign-in. Check your connection.'))
    document.head.appendChild(script)
  })
  return scriptPromise
}

async function accessToken(clientId: string, kind: 'drive' | 'calendar', interactive = true) {
  const cached = tokens[kind]
  if (cached && cached.expires > Date.now() + 60000) return cached.value
  if (!interactive) throw new Error('Google sign-in needs to be refreshed. Use the manual sync button once; no local changes were lost.')
  const nativeToken = await nativeGoogleAccessToken(clientId, kind)
  if (nativeToken) {
    tokens[kind] = { value: nativeToken, expires: Date.now() + 50 * 60000 }
    return nativeToken
  }
  await loadGoogleIdentity()
  const scope = kind === 'drive' ? 'openid email profile https://www.googleapis.com/auth/drive.file' : 'https://www.googleapis.com/auth/calendar.events'
  const token = await new Promise<{ access_token: string; expires_in: number }>((resolve, reject) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({ client_id: clientId, scope, callback: (response: any) => response.error ? reject(new Error(response.error_description ?? response.error)) : resolve(response), error_callback: (error: any) => reject(new Error(error.message ?? 'Google authorization was closed.')) })
    client.requestAccessToken({ prompt: cached ? '' : 'consent' })
  })
  tokens[kind] = { value: token.access_token, expires: Date.now() + Number(token.expires_in) * 1000 }
  return token.access_token
}

async function googleFetch(url: string, token: string, options: RequestInit = {}) {
  const response = await fetch(url, { ...options, headers: { ...(options.body instanceof Blob ? { 'Content-Type': options.body.type } : options.body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}`, ...options.headers } })
  if (!response.ok) throw new Error(`Google request failed (${response.status}): ${await response.text()}`)
  return response.status === 204 ? null : response.json()
}

async function driveFetch(path: string, token: string, options: RequestInit = {}) {
  return googleFetch(`https://www.googleapis.com/drive/v3${path}`, token, options)
}

async function findFile(token: string, name: string, parent?: string) {
  const query = [`name = '${name.replaceAll("'", "\\'")}'`, 'trashed = false', parent ? `'${parent}' in parents` : ''].filter(Boolean).join(' and ')
  const result = await driveFetch(`/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime,mimeType)`, token)
  return result.files?.[0]
}

async function createFolder(token: string) {
  return driveFetch('/files', token, { method: 'POST', body: JSON.stringify({ name: 'Momentum', mimeType: 'application/vnd.google-apps.folder' }) })
}

async function downloadDriveFile(token: string, id: string): Promise<Blob> {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error(`Drive download failed (${response.status})`)
  return response.blob()
}

async function uploadNewFile(token: string, name: string, parent: string, blob: Blob) {
  const metadata = { name, parents: [parent] }
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('file', blob)
  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
  if (!response.ok) throw new Error(`Drive upload failed (${response.status}): ${await response.text()}`)
  return response.json()
}

async function updateFile(token: string, id: string, blob: Blob) {
  const response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': blob.type || 'application/octet-stream' }, body: blob })
  if (!response.ok) throw new Error(`Drive update failed (${response.status})`)
  return response.json()
}

function revisionOf(item: RevisionRecord) {
  return Number.isFinite(item.revision) ? Math.max(1, Math.floor(item.revision)) : 1
}

function equivalent(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function conflictFor(collection: EntityCollection, local: RevisionRecord, remote: RevisionRecord, deviceId: string): SyncConflict {
  const timestamp = now()
  return {
    id: `conflict-${collection}-${local.id}-${revisionOf(local)}-${revisionOf(remote)}`,
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
    syncedRevision: 0,
    originDeviceId: deviceId,
    collection,
    recordId: local.id,
    localValue: local,
    remoteValue: remote,
  }
}

function sameContentIgnoringSync(a: RevisionRecord, b: RevisionRecord) {
  const local = { ...a }
  const remote = { ...b }
  delete local.syncedRevision
  delete remote.syncedRevision
  return equivalent(local, remote)
}

function mergeCollection<T extends RevisionRecord>(local: T[], remote: T[], collection: EntityCollection, deviceId: string, existingConflicts: SyncConflict[]) {
  const map = new Map<string, T>()
  const conflicts: SyncConflict[] = []
  remote.forEach(item => map.set(item.id, item))
  local.forEach(item => {
    const other = map.get(item.id)
    if (!other) { map.set(item.id, item); return }
    const localRevision = revisionOf(item)
    const remoteRevision = revisionOf(other)
    if (localRevision === remoteRevision && sameContentIgnoringSync(item, other)) {
      const newer = item.updatedAt >= other.updatedAt ? item : other
      map.set(item.id, { ...newer, syncedRevision: Math.max(item.syncedRevision ?? 0, other.syncedRevision ?? 0) })
      return
    }
    const resolution = existingConflicts.filter(conflict => conflict.resolvedAt && conflict.collection === collection && conflict.recordId === item.id).sort((a, b) => b.resolvedAt!.localeCompare(a.resolvedAt!))[0]
    if (resolution) {
      const resolvedRevision = Math.max(revisionOf(resolution.localValue as RevisionRecord), revisionOf(resolution.remoteValue as RevisionRecord))
      const localResolution = localRevision > resolvedRevision
      const remoteResolution = remoteRevision > resolvedRevision
      if (localResolution !== remoteResolution) { map.set(item.id, localResolution ? item : other); return }
    }
    const sharedRevision = Math.min(localRevision, Math.max(0, Math.floor(item.syncedRevision ?? localRevision)))
    const localChanged = localRevision > sharedRevision
    const remoteChanged = remoteRevision > sharedRevision
    if (localChanged && remoteChanged && !sameContentIgnoringSync(item, other)) {
      const alreadyRecorded = existingConflicts.some(conflict => !conflict.resolvedAt && conflict.collection === collection && conflict.recordId === item.id && equivalent(conflict.localValue, item) && equivalent(conflict.remoteValue, other))
      if (!alreadyRecorded) conflicts.push(conflictFor(collection, item, other, deviceId))
      const winner = localRevision === remoteRevision ? (item.updatedAt >= other.updatedAt ? item : other) : localRevision > remoteRevision ? item : other
      map.set(item.id, winner)
    } else if (localChanged) map.set(item.id, item)
    else if (remoteChanged) map.set(item.id, other)
    else map.set(item.id, localRevision === remoteRevision ? (item.updatedAt >= other.updatedAt ? item : other) : localRevision > remoteRevision ? item : other)
  })
  return { records: Array.from(map.values()), conflicts }
}

export function mergeStates(local: AppState, remote: AppState): AppState {
  const merged: any = { ...remote, ...local, deviceId: local.deviceId, timer: local.timer }
  const existingConflicts = [...(local.conflicts ?? []), ...(remote.conflicts ?? [])]
  const newConflicts: SyncConflict[] = []
  syncedCollections.forEach(collection => {
    const result = mergeCollection((local[collection] ?? []) as RevisionRecord[], (remote[collection] ?? []) as RevisionRecord[], collection, local.deviceId, existingConflicts)
    merged[collection] = result.records
    newConflicts.push(...result.conflicts)
  })
  const conflictMap = new Map<string, SyncConflict>()
  ;[...(remote.conflicts ?? []), ...(local.conflicts ?? [])].forEach(conflict => {
    const other = conflictMap.get(conflict.id)
    if (!other || conflict.updatedAt >= other.updatedAt) conflictMap.set(conflict.id, conflict)
  })
  merged.conflicts = [...conflictMap.values(), ...newConflicts.filter(conflict => !conflictMap.has(conflict.id))]
  const logs = { ...(remote.logs ?? {}) }
  Object.entries(local.logs ?? {}).forEach(([habitId, days]) => {
    logs[habitId] = { ...logs[habitId] }
    Object.entries(days).forEach(([day, log]) => { const other = logs[habitId][day]; if (!other || log.updatedAt >= other.updatedAt) logs[habitId][day] = log })
  })
  merged.logs = logs
  merged.notificationLog = { ...(remote.notificationLog ?? {}) }
  Object.entries(local.notificationLog ?? {}).forEach(([key, value]) => { if (!merged.notificationLog[key] || value >= merged.notificationLog[key]) merged.notificationLog[key] = value })
  const preferred = local.updatedAt >= remote.updatedAt ? local : remote
  merged.preferences = {
    ...preferred.preferences,
    googleClientId: local.preferences.googleClientId || remote.preferences.googleClientId,
    driveConnected: local.preferences.driveConnected || remote.preferences.driveConnected,
    calendarConnected: local.preferences.calendarConnected || remote.preferences.calendarConnected,
    syncError: local.preferences.syncError,
  }
  merged.updatedAt = now()
  return merged as AppState
}

function markCollectionsSynced(state: AppState) {
  const result: any = { ...state }
  syncedCollections.forEach(collection => { result[collection] = (state[collection] ?? []).map(item => ({ ...item, syncedRevision: item.revision })) })
  result.conflicts = state.conflicts.map(item => ({ ...item, syncedRevision: item.revision }))
  return result as AppState
}

export async function syncDrive(clientId: string, local: AppState, interactive = true): Promise<{ state: AppState; identity: GoogleIdentity }> {
  if (!clientId.trim()) throw new Error('Add your Google OAuth Client ID first.')
  const token = await accessToken(clientId, 'drive', interactive)
  const identity = await googleFetch('https://www.googleapis.com/oauth2/v3/userinfo', token) as GoogleIdentity
  let folder = await findFile(token, 'Momentum')
  if (!folder) folder = await createFolder(token)
  const workspaceFile = await findFile(token, 'workspace.json', folder.id)
  let merged = local
  if (workspaceFile) {
    const remote = JSON.parse(await (await downloadDriveFile(token, workspaceFile.id)).text()) as AppState
    if (!remote || !remote.preferences) throw new Error('The Drive workspace file is not a valid Momentum backup. Local data was not changed.')
    merged = mergeStates(local, remote)
  }
  const photoIds = Array.from(new Set(active(merged.journal).flatMap(entry => entry.photoIds)))
  for (const photoId of photoIds) {
    let existing = await findFile(token, photoId, folder.id)
    const localPhoto = await getPhoto(photoId)
    if (localPhoto && !existing) existing = await uploadNewFile(token, photoId, folder.id, localPhoto)
    if (!localPhoto && existing) await putPhoto(photoId, await downloadDriveFile(token, existing.id))
  }
  const timestamp = now()
  const synchronized = markCollectionsSynced({ ...merged, preferences: { ...merged.preferences, lastSynced: timestamp, driveConnected: true, syncError: undefined }, updatedAt: timestamp })
  const body = new Blob([JSON.stringify(synchronized)], { type: 'application/json' })
  if (workspaceFile) await updateFile(token, workspaceFile.id, body)
  else await uploadNewFile(token, 'workspace.json', folder.id, body)
  return { state: synchronized, identity }
}

export function googleEventToLocal(event: any): CalendarEvent {
  const start = event.start?.dateTime ? new Date(event.start.dateTime) : new Date(`${event.start?.date}T00:00:00`)
  const end = event.end?.dateTime ? new Date(event.end.dateTime) : new Date(`${event.end?.date}T23:59:00`)
  const originalStart = event.originalStartTime?.dateTime ? new Date(event.originalStartTime.dateTime) : event.originalStartTime?.date ? new Date(`${event.originalStartTime.date}T00:00:00`) : undefined
  const time = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const recurrence = event.recurringEventId ? { recurrence: 'none' as const, recurrenceRule: undefined, excludedDates: undefined, googleRecurrence: undefined } : recurrenceFromGoogle(event.recurrence, dateKey(start))
  return {
    id: uid(), createdAt: now(), updatedAt: now(), revision: 1, syncedRevision: 0,
    title: event.summary || 'Untitled event', date: dateKey(start), startTime: time(start), endTime: time(end), category: 'Personal', fixed: true,
    location: event.location ?? '', link: event.hangoutLink ?? '', reminder: event.reminders?.overrides?.[0]?.minutes ?? 15, notes: event.description ?? '',
    ...recurrence,
    recurrenceId: event.recurringEventId,
    originalOccurrenceDate: originalStart ? dateKey(originalStart) : undefined,
    deletedAt: event.status === 'cancelled' ? now() : undefined,
    source: 'google', externalId: event.id, externalUpdatedAt: event.updated,
  }
}

export function localEventToGoogle(event: CalendarEvent) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return {
    summary: event.title, description: event.notes, location: event.location,
    start: { dateTime: `${event.date}T${event.startTime}:00`, timeZone },
    end: { dateTime: `${event.date}T${event.endTime}:00`, timeZone },
    recurrence: recurrenceToGoogle(event, timeZone) ?? [],
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: event.reminder }] },
  }
}

export async function syncCalendar(clientId: string, local: AppState, interactive = true): Promise<AppState> {
  if (!clientId.trim()) throw new Error('Add your Google OAuth Client ID first.')
  const token = await accessToken(clientId, 'calendar', interactive)
  const remoteEvents: any[] = []
  let pageToken = ''
  do {
    const response = await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=false&showDeleted=true&maxResults=2500${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, token)
    remoteEvents.push(...(response.items ?? []))
    pageToken = response.nextPageToken ?? ''
  } while (pageToken)
  const remoteById = new Map(remoteEvents.map(event => [event.id, event]))
  let events = [...local.events]
  const conflicts = [...local.conflicts]
  const previousSync = local.preferences.lastCalendarSync
  const localChanged = (event: CalendarEvent) => !!previousSync && event.updatedAt > previousSync
  const excludeOriginalOccurrence = (remote: any, localMasterId?: string) => {
    if (!remote.recurringEventId) return
    const converted = googleEventToLocal(remote)
    const occurrence = converted.originalOccurrenceDate
    const master = events.find(event => event.externalId === remote.recurringEventId)
    if (master && occurrence && !master.excludedDates?.includes(occurrence)) {
      events = events.map(event => event.id === master.id ? { ...event, excludedDates: [...(event.excludedDates ?? []), occurrence].sort(), updatedAt: now(), revision: event.revision + 1 } : event)
    }
    return localMasterId ?? master?.id ?? remote.recurringEventId
  }

  const orderedRemote = [...remoteEvents.filter(event => !event.recurringEventId), ...remoteEvents.filter(event => event.recurringEventId)]
  for (const remote of orderedRemote) {
    const existing = events.find(event => event.externalId === remote.id)
    if (remote.status === 'cancelled') {
      excludeOriginalOccurrence(remote)
      if (existing && !existing.deletedAt) {
        const converted = { ...googleEventToLocal(remote), id: existing.id, createdAt: existing.createdAt, revision: existing.revision }
        if (localChanged(existing)) {
          const conflict = conflictFor('events', existing, converted, local.deviceId)
          if (!conflicts.some(item => item.id === conflict.id && !item.resolvedAt)) conflicts.push(conflict)
        } else events = events.map(event => event.id === existing.id ? { ...event, deletedAt: converted.deletedAt, externalUpdatedAt: remote.updated, updatedAt: now(), revision: event.revision + 1 } : event)
      }
      continue
    }
    if (!existing) {
      const converted = googleEventToLocal(remote)
      const recurrenceId = excludeOriginalOccurrence(remote)
      events.push({ ...converted, recurrenceId: recurrenceId ?? converted.recurrenceId })
      continue
    }
    const remoteChanged = (remote.updated ?? '') > (existing.externalUpdatedAt ?? '')
    const changedLocally = localChanged(existing)
    const converted = { ...googleEventToLocal(remote), id: existing.id, createdAt: existing.createdAt, taskId: existing.taskId, recurrenceId: existing.recurrenceId ?? (remote.recurringEventId ? excludeOriginalOccurrence(remote) : undefined) }
    if (remoteChanged && changedLocally) {
      const conflict = conflictFor('events', existing, converted, local.deviceId)
      if (!conflicts.some(item => item.id === conflict.id && !item.resolvedAt)) conflicts.push(conflict)
      continue
    }
    if (remoteChanged) {
      events = events.map(event => event.id === existing.id ? { ...converted, revision: existing.revision + 1, syncedRevision: existing.syncedRevision } : event)
    } else if ((changedLocally || (existing.recurrence !== 'none' && !remote.recurrence)) && !existing.deletedAt) {
      const updated = await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${existing.externalId}`, token, { method: 'PATCH', body: JSON.stringify(localEventToGoogle(existing)) })
      events = events.map(event => event.id === existing.id ? { ...event, googleRecurrence: updated.recurrence, externalUpdatedAt: updated.updated, updatedAt: now(), revision: event.revision + 1 } : event)
    }
  }

  // Older versions imported each Google occurrence as a separate event. Supersede only
  // unchanged legacy instances once their actual recurring master has been imported.
  const recurringMasterIds = remoteEvents.filter(event => !event.recurringEventId && event.status !== 'cancelled' && event.recurrence?.length).map(event => event.id)
  events = events.map(event => {
    const legacy = event.source === 'google' && event.recurrence === 'none' && !event.recurrenceId && !remoteById.has(event.externalId) && !localChanged(event) && recurringMasterIds.some(id => event.externalId?.startsWith(`${id}_`))
    return legacy ? { ...event, deletedAt: now(), updatedAt: now(), revision: event.revision + 1 } : event
  })

  for (const event of events.filter(item => item.source === 'google' && item.externalId)) {
    const remote = remoteById.get(event.externalId)
    if (event.deletedAt && remote && remote.status !== 'cancelled' && localChanged(event)) {
      await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${event.externalId}`, token, { method: 'DELETE' })
    } else if (!remote && !event.deletedAt) {
      if (localChanged(event)) {
        const conflict = conflictFor('events', event, { ...event, deletedAt: now() }, local.deviceId)
        if (!conflicts.some(item => item.id === conflict.id && !item.resolvedAt)) conflicts.push(conflict)
        events = events.map(item => item.id === event.id ? { ...item, source: 'local' as const, externalId: undefined, externalUpdatedAt: undefined } : item)
      } else events = events.map(item => item.id === event.id ? { ...item, deletedAt: now(), updatedAt: now(), revision: item.revision + 1 } : item)
    }
  }

  for (const event of events.filter(event => event.source !== 'google' && !event.deletedAt)) {
    const created = await googleFetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', token, { method: 'POST', body: JSON.stringify(localEventToGoogle(event)) })
    events = events.map(item => item.id === event.id ? { ...item, source: 'google' as const, externalId: created.id, googleRecurrence: created.recurrence, externalUpdatedAt: created.updated, updatedAt: now(), revision: item.revision + 1 } : item)
  }
  const timestamp = now()
  return { ...local, events, conflicts, preferences: { ...local.preferences, lastCalendarSync: timestamp, calendarConnected: true, syncError: undefined }, updatedAt: timestamp }
}
