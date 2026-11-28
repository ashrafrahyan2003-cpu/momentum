import { useState } from 'react'
import { addDays } from 'date-fns'
import { ArrowRight, BookHeart, CheckCircle2, Inbox as InboxIcon, Plus, Trash2, Utensils } from 'lucide-react'
import type { InboxItem } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, dateKey, now, uid } from '@/lib/utils'

export function QuickCaptureBox({ onCaptured }: { onCaptured?: () => void }) {
  const { addItem } = useAppStore()
  const [text, setText] = useState('')
  const capture = () => {
    if (!text.trim()) return
    addItem('inbox', { id: uid(), createdAt: now(), updatedAt: now(), text: text.trim() })
    setText('')
    onCaptured?.()
  }
  return <div className="quick-capture-box"><label><span>Capture before you organize</span><textarea autoFocus rows={3} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') capture() }} placeholder="A task, thought, reminder, meal, or idea…" /></label><button className="button primary full" disabled={!text.trim()} onClick={capture}><Plus size={16} />Save to inbox <kbd>Ctrl Enter</kbd></button><small>No date, category, or other decision is required right now.</small></div>
}

export function Inbox() {
  const { state, addItem, updateItem, removeItem } = useAppStore()
  const [showProcessed, setShowProcessed] = useState(false)
  const pending = active(state.inbox).filter(item => !item.processedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const processed = active(state.inbox).filter(item => item.processedAt).sort((a, b) => b.processedAt!.localeCompare(a.processedAt!))
  const mark = (item: InboxItem, as: 'task' | 'memory' | 'meal') => updateItem('inbox', item.id, { processedAt: now(), processedAs: as })
  const toTask = (item: InboxItem) => {
    const lower = item.text.toLowerCase()
    const scheduledDate = lower.includes('tomorrow') ? dateKey(addDays(new Date(), 1)) : dateKey()
    const time = item.text.match(/(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)/i)
    addItem('tasks', { id: uid(), createdAt: now(), updatedAt: now(), title: item.text, notes: '', category: 'Personal', priority: /urgent|important/i.test(item.text) ? 'high' : 'medium', scheduledDate, startTime: time ? `${time[1].padStart(2, '0')}:${time[2]}` : undefined, estimate: 25, remaining: 25, nextAction: '', links: [], subtasks: [] })
    mark(item, 'task')
  }
  const toMemory = (item: InboxItem) => {
    addItem('journal', { id: uid(), createdAt: now(), updatedAt: now(), title: item.text.slice(0, 80), body: item.text, date: dateKey(), tags: ['inbox'], mood: 'Mixed', photoIds: [], reflectionType: 'daily' })
    mark(item, 'memory')
  }
  const toMeal = (item: InboxItem) => {
    const calories = item.text.match(/(\d+(?:\.\d+)?)\s*(?:kcal|calories?|cals?)\b/i)
    addItem('nutrition', { id: uid(), createdAt: now(), updatedAt: now(), date: dateKey(), time: new Date().toTimeString().slice(0, 5), meal: 'Snacks', name: item.text, quantity: 1, unit: 'serving', calories: calories ? Number(calories[1]) : 0, source: 'manual' })
    mark(item, 'meal')
  }
  return <div className="page inbox-page"><header className="view-header"><div><p className="eyebrow">Catch first, organize later</p><h1>Inbox</h1><p>A low-friction holding place for anything on your mind.</p></div><span className="inbox-count">{pending.length} unprocessed</span></header><section className="panel inbox-capture"><QuickCaptureBox /></section><section className="panel inbox-list"><header className="panel-header"><div><h2>Waiting for a decision</h2><p>Convert an item now, or leave it safely here.</p></div></header>{pending.map(item => <article key={item.id} className="inbox-item"><p>{item.text}</p><small>Captured {new Date(item.createdAt).toLocaleString()}</small><div><button onClick={() => toTask(item)}><CheckCircle2 size={15} />Task</button><button onClick={() => toMemory(item)}><BookHeart size={15} />Memory</button><button onClick={() => toMeal(item)}><Utensils size={15} />Meal</button><button className="danger-text" onClick={() => removeItem('inbox', item.id)}><Trash2 size={15} />Delete</button></div></article>)}{!pending.length && <div className="quiet-empty"><InboxIcon size={26} /><strong>Your inbox is clear.</strong><span>Capture anything above without interrupting your current work.</span></div>}</section>{processed.length > 0 && <section className="panel processed-inbox"><button onClick={() => setShowProcessed(!showProcessed)}><span>{processed.length} processed items</span><ArrowRight size={16} /></button>{showProcessed && processed.map(item => <div key={item.id}><span>{item.text}</span><small>{item.processedAs}</small><button className="button ghost small" onClick={() => updateItem('inbox', item.id, { processedAt: undefined, processedAs: undefined })}>Return to inbox</button></div>)}</section>}</div>
}
