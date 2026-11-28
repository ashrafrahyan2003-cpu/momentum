import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { X, ImageOff } from 'lucide-react'
import { getPhoto } from '@/lib/photos'
import { CATEGORY_COLORS, now } from '@/lib/utils'
import { normalizeHexColor, normalizePalette } from '@/lib/colors'
import { useAppStore } from '@/store/AppStore'
import type { Category } from '@/types'

interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'> {
  value: number | undefined
  onValueChange: (value: number | undefined) => void
  min?: number
  max?: number
  allowEmpty?: boolean
}

export function NumberInput({ value, onValueChange, min, max, allowEmpty = false, ...props }: NumberInputProps) {
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState(value === undefined ? '' : String(value))
  const clampValue = (number: number) => Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? Number.NEGATIVE_INFINITY, number))
  return <input
    {...props}
    type="number"
    inputMode={props.inputMode ?? 'decimal'}
    min={min}
    max={max}
    value={focused ? draft : value === undefined ? '' : String(value)}
    onFocus={event => {
      setDraft(value === undefined ? '' : String(value))
      setFocused(true)
      event.currentTarget.select()
    }}
    onChange={event => {
      const raw = event.target.value
      setDraft(raw)
      if (raw === '') {
        if (allowEmpty) onValueChange(undefined)
        return
      }
      const parsed = Number(raw)
      if (Number.isFinite(parsed)) onValueChange(parsed)
    }}
    onBlur={() => {
      setFocused(false)
      if (draft === '') {
        if (allowEmpty) onValueChange(undefined)
        else setDraft(value === undefined ? '' : String(value))
        return
      }
      const parsed = Number(draft)
      if (!Number.isFinite(parsed)) {
        setDraft(value === undefined ? '' : String(value))
        return
      }
      const normalized = clampValue(parsed)
      setDraft(String(normalized))
      onValueChange(normalized)
    }}
  />
}

export function Modal({ open, onClose, title, description, children, wide = false }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', close)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', close); document.body.style.overflow = '' }
  }, [open, onClose])
  if (!open) return null
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section role="dialog" aria-modal="true" aria-label={title} className={`modal-card ${wide ? 'modal-wide' : ''}`}>
      <header className="modal-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></header>
      <div className="modal-body">{children}</div>
    </section>
  </div>
}

export function CategoryBadge({ category }: { category: Category }) {
  return <span className="category-badge" style={{ '--category': CATEGORY_COLORS[category] } as React.CSSProperties}><i />{category}</span>
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><h3>{title}</h3><p>{body}</p>{action}</div>
}

export function Photo({ id, alt, className = '' }: { id: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let objectUrl = ''
    let live = true
    getPhoto(id).then(blob => {
      if (!blob || !live) { if (live) setFailed(true); return }
      objectUrl = URL.createObjectURL(blob)
      setFailed(false)
      setUrl(objectUrl)
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [id])
  if (failed) return <div className={`photo-missing ${className}`}><ImageOff size={22} /><span>Original not on this device</span></div>
  if (!url) return <div className={`photo-loading ${className}`} />
  return <img src={url} alt={alt} className={className} />
}

export function ColorPaletteField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  const { state, setState } = useAppStore()
  const selected = normalizeHexColor(value) ?? '#d97757'
  const [draft, setDraft] = useState(selected)
  const colors = normalizePalette([...state.preferences.colorPalette, selected])
  const saveColor = () => {
    const color = normalizeHexColor(draft)
    if (!color) return
    setState(previous => ({
      ...previous,
      preferences: { ...previous.preferences, colorPalette: normalizePalette([...previous.preferences.colorPalette, color]) },
      updatedAt: now(),
    }))
    onChange(color)
  }
  return <div className="field full color-field">
    <span>{label}</span>
    <div className="color-palette" role="group" aria-label={label}>
      {colors.map(color => <button type="button" key={color} className={`color-swatch ${selected === color ? 'selected' : ''}`} style={{ '--swatch': color } as React.CSSProperties} aria-label={`Use color ${color}`} aria-pressed={selected === color} title={color} onClick={() => onChange(color)} />)}
    </div>
    <div className="custom-color-row">
      <label><span>Custom color</span><input type="color" value={draft} onChange={event => setDraft(normalizeHexColor(event.target.value) ?? selected)} /></label>
      <button type="button" className="button secondary small" onClick={saveColor}>Save color</button>
      <small>Save a custom shade once, then reuse it anywhere.</small>
    </div>
  </div>
}

export function ProgressRing({ value, size = 52, stroke = 5, color = '#d97757', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return <div className="progress-ring" style={{ width: size, height: size }}><svg width={size} height={size}><circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={stroke} /><circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(1, Math.max(0, value)))} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></svg><div>{children}</div></div>
}
