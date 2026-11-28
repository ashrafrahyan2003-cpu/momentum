import { useMemo, useState } from 'react'
import { addDays } from 'date-fns'
import { BarChart3, BookOpen, ChevronLeft, ChevronRight, Copy, Download, Pencil, Plus, Scale, Search, Star, Trash2, Utensils } from 'lucide-react'
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { NutritionEntry, NutritionValues, SavedFood, WeightEntry } from '@/types'
import { useAppStore } from '@/store/AppStore'
import { active, dateKey, now, prettyDate, uid } from '@/lib/utils'
import { caloriesOn, calorieTargetOn } from '@/lib/nutrition'
import { Modal, NumberInput } from '@/components/Common'

const mealOrder = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']
const units = ['g', 'ml', 'serving', 'piece', 'slice', 'cup']
const macroLabels: { key: keyof Omit<NutritionValues, 'calories'>; label: string }[] = [
  { key: 'protein', label: 'Protein' },
  { key: 'carbs', label: 'Carbs' },
  { key: 'fat', label: 'Fat' },
  { key: 'fiber', label: 'Fibre' },
]

type FoodEditorState = { item?: NutritionEntry; saved?: SavedFood; meal?: string }
type OptionalNutritionValues = { calories?: number; protein?: number; carbs?: number; fat?: number; fiber?: number }

function rounded(value: number) {
  return Math.round(value * 100) / 100
}

function scaledValues(source: NutritionValues, sourceQuantity: number, quantity: number): NutritionValues {
  if (!(sourceQuantity > 0) || !(quantity >= 0)) return { ...source }
  const ratio = quantity / sourceQuantity
  return {
    calories: rounded(source.calories * ratio),
    protein: source.protein === undefined ? undefined : rounded(source.protein * ratio),
    carbs: source.carbs === undefined ? undefined : rounded(source.carbs * ratio),
    fat: source.fat === undefined ? undefined : rounded(source.fat * ratio),
    fiber: source.fiber === undefined ? undefined : rounded(source.fiber * ratio),
  }
}

function macroSummary(values: NutritionValues) {
  return macroLabels.filter(({ key }) => values[key] !== undefined).map(({ key, label }) => `${label} ${values[key]} g`).join(' · ')
}

export function Nutrition({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { state, setState, updateItem, removeItem } = useAppStore()
  const [selected, setSelected] = useState(dateKey())
  const [section, setSection] = useState<'diary' | 'library'>('diary')
  const [foodEditor, setFoodEditor] = useState<FoodEditorState>()
  const [libraryEditor, setLibraryEditor] = useState<SavedFood | 'new'>()
  const [weightEditor, setWeightEditor] = useState<WeightEntry | 'new'>()
  const [librarySearch, setLibrarySearch] = useState('')
  const [range, setRange] = useState<7 | 30 | 90 | 3650>(30)
  const [targetDraft, setTargetDraft] = useState<number>(state.preferences.calorieTarget)
  const entries = active(state.nutrition).filter(entry => entry.date === selected).sort((a, b) => a.time.localeCompare(b.time))
  const meals = [...mealOrder.filter(meal => entries.some(entry => entry.meal === meal)), ...Array.from(new Set(entries.map(entry => entry.meal))).filter(meal => !mealOrder.includes(meal))]
  const consumed = caloriesOn(state, selected)
  const target = calorieTargetOn(state.preferences, selected)
  const dayWeights = active(state.weights).filter(entry => entry.date === selected)
  const foods = active(state.foods)
  const visibleFoods = foods.filter(food => food.name.toLowerCase().includes(librarySearch.trim().toLowerCase())).sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name))
  const chartDays = useMemo(() => Array.from({ length: range }, (_, index) => dateKey(addDays(new Date(), index - range + 1))), [range])
  const calorieData = chartDays.map(day => ({ day: prettyDate(day, 'dd MMM'), calories: state.nutrition.some(entry => !entry.deletedAt && entry.date === day) ? Math.round(caloriesOn(state, day)) : undefined, target: calorieTargetOn(state.preferences, day) }))
  const weightData = chartDays.map(day => {
    const dayEntries = active(state.weights).filter(entry => entry.date === day)
    const value = dayEntries.at(-1)?.weight
    const history = active(state.weights).filter(entry => entry.date <= day).sort((a, b) => a.date.localeCompare(b.date)).slice(-7)
    return { day: prettyDate(day, 'dd MMM'), weight: value, trend: history.length ? rounded(history.reduce((sum, entry) => sum + entry.weight, 0) / history.length) : undefined }
  })
  const latestWeight = active(state.weights).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).at(-1)
  const saveTarget = () => {
    if (!Number.isFinite(targetDraft) || targetDraft < 1) return
    const history = [...state.preferences.calorieTargetHistory.filter(item => item.date !== selected), { date: selected, target: targetDraft }].sort((a, b) => a.date.localeCompare(b.date))
    setState(previous => ({ ...previous, preferences: { ...previous.preferences, calorieTarget: targetDraft, calorieTargetHistory: history }, updatedAt: now() }))
  }
  const copyYesterday = () => {
    const previousDay = dateKey(addDays(new Date(`${selected}T12:00:00`), -1))
    const previous = active(state.nutrition).filter(entry => entry.date === previousDay)
    if (!previous.length) return
    if (entries.length && !confirm(`Add ${previous.length} copied foods to the existing entries for this day?`)) return
    setState(current => ({
      ...current,
      nutrition: [...current.nutrition, ...previous.map(entry => ({ ...entry, id: uid(), createdAt: now(), updatedAt: now(), date: selected, source: 'manual' as const, externalId: undefined, revision: 1, syncedRevision: 0, originDeviceId: current.deviceId }))],
      updatedAt: now(),
    }))
  }
  const totals = macroLabels.map(({ key, label }) => ({ key, label, value: entries.some(entry => entry[key] !== undefined) ? rounded(entries.reduce((sum, entry) => sum + (entry[key] ?? 0), 0)) : undefined })).filter(item => item.value !== undefined)

  return <div className="page nutrition-page">
    <header className="view-header"><div><p className="eyebrow">A record, not a judgement</p><h1>Nutrition</h1><p>Build a reusable food library, then log the portion you actually ate.</p></div><div className="header-actions"><button className="button secondary" onClick={onOpenSettings}><Download size={16} />Import & export</button><button className="button primary" onClick={() => section === 'library' ? setLibraryEditor('new') : setFoodEditor({})}><Plus size={17} />{section === 'library' ? 'New library food' : 'Add food'}</button></div></header>
    <div className="segmented nutrition-section-switch" aria-label="Nutrition section"><button className={section === 'diary' ? 'active' : ''} onClick={() => setSection('diary')}><Utensils size={15} />Food diary</button><button className={section === 'library' ? 'active' : ''} onClick={() => setSection('library')}><BookOpen size={15} />Food library <span>{foods.length}</span></button></div>

    {section === 'diary' && <>
      <section className="nutrition-day-nav"><button className="icon-button" aria-label="Previous nutrition day" onClick={() => setSelected(dateKey(addDays(new Date(`${selected}T12:00:00`), -1)))}><ChevronLeft size={18} /></button><button onClick={() => setSelected(dateKey())}>Today</button><input aria-label="Nutrition date" type="date" value={selected} onChange={event => event.target.value && setSelected(event.target.value)} /><button className="icon-button" aria-label="Next nutrition day" onClick={() => setSelected(dateKey(addDays(new Date(`${selected}T12:00:00`), 1)))}><ChevronRight size={18} /></button></section>
      <section className="nutrition-summary"><div><Utensils size={19} /><span>Consumed<strong>{Math.round(consumed)} kcal</strong></span></div><div><BarChart3 size={19} /><span>Target<strong>{target} kcal</strong></span></div><div><Plus size={19} /><span>{consumed <= target ? 'Remaining' : 'Above target'}<strong>{Math.abs(Math.round(target - consumed))} kcal</strong></span></div><div><Scale size={19} /><span>Latest weight<strong>{latestWeight ? `${latestWeight.weight} ${latestWeight.unit}` : 'Not recorded'}</strong></span></div></section>
      <div className="nutrition-main-grid">
        <section className="panel food-diary"><header className="panel-header"><div><p className="eyebrow">{prettyDate(selected, 'EEEE, MMMM d')}</p><h2>Food diary</h2></div><div className="header-actions"><button className="button secondary small" onClick={copyYesterday}><Copy size={14} />Copy previous day</button><button className="button secondary small" onClick={() => setWeightEditor('new')}><Scale size={14} />Add weight</button></div></header>
          {meals.map(meal => <div className="meal-group" key={meal}><header><h3>{meal}</h3><span>{Math.round(entries.filter(entry => entry.meal === meal).reduce((sum, entry) => sum + entry.calories, 0))} kcal</span><button className="icon-button subtle" title={`Add food to ${meal}`} onClick={() => setFoodEditor({ meal })}><Plus size={15} /></button></header>{entries.filter(entry => entry.meal === meal).map(entry => <div className="food-row" key={entry.id}><button onClick={() => setFoodEditor({ item: entry })}><strong>{entry.name}</strong><span>{entry.quantity} {entry.unit}{macroSummary(entry) ? ` · ${macroSummary(entry)}` : ''}</span></button><b>{Math.round(entry.calories)} kcal</b><button className="icon-button subtle" title="Delete food" onClick={() => removeItem('nutrition', entry.id)}><Trash2 size={15} /></button></div>)}</div>)}
          {!entries.length && <div className="quiet-empty"><Utensils size={25} /><strong>No food logged for this day.</strong><span>Add a manual entry or log a portion from your food library.</span></div>}
          {totals.length > 0 && <div className="nutrition-macro-totals">{totals.map(item => <span key={item.key}>{item.label}<strong>{item.value} g</strong></span>)}</div>}
          <div className="saved-foods"><h3>Favourite foods</h3><div>{foods.filter(food => food.favorite).map(food => <button key={food.id} onClick={() => setFoodEditor({ saved: food })}><strong>{food.name}</strong><span>{food.calories} kcal · {food.quantity} {food.unit}</span></button>)}{!foods.some(food => food.favorite) && <p className="muted-copy">Mark library foods as favourites for quick access here.</p>}<button onClick={() => setSection('library')}><strong>Open food library</strong><span>Browse every saved reference</span></button></div></div>
        </section>
        <aside className="nutrition-side"><section className="panel target-card"><header><h2>Daily calorie target</h2><span>Effective from the selected day</span></header><label className="field"><span>Target (kcal)</span><NumberInput min={1} value={targetDraft} onValueChange={value => value !== undefined && setTargetDraft(value)} /></label><button className="button secondary full" onClick={saveTarget}>Save target</button><p>Changing a target never rewrites the target shown on previous days.</p></section><section className="panel weight-today"><header><h2>Weight on this day</h2><button className="icon-button" aria-label="Add weight" onClick={() => setWeightEditor('new')}><Plus size={16} /></button></header>{dayWeights.map(entry => <button key={entry.id} onClick={() => setWeightEditor(entry)}><Scale size={17} /><strong>{entry.weight} {entry.unit}</strong><span>{entry.time}</span><Pencil size={13} /></button>)}{!dayWeights.length && <p className="muted-copy">No weight entry for this date.</p>}</section></aside>
      </div>
      <section className="nutrition-chart-toolbar"><div><h2>Trends</h2><p>Separate scales, shared dates. Missing days are never treated as zero.</p></div><div className="segmented">{([7, 30, 90, 3650] as const).map(value => <button key={value} className={range === value ? 'active' : ''} onClick={() => setRange(value)}>{value === 3650 ? 'All' : `${value}D`}</button>)}</div></section>
      <div className="nutrition-charts"><section className="panel"><header><div><p className="eyebrow">Intake</p><h2>Calories versus target</h2></div></header><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={calorieData}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis tickLine={false} axisLine={false} width={40} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10 }} /><Bar dataKey="calories" fill="var(--blue)" radius={[5, 5, 1, 1]} isAnimationActive={false} /><Line type="stepAfter" dataKey="target" name="Daily target" stroke="var(--coral)" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={false} /></ComposedChart></ResponsiveContainer></div></section><section className="panel"><header><div><p className="eyebrow">Body weight</p><h2>Measurements and trend</h2></div></header><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={weightData}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" /><YAxis domain={['dataMin - 1', 'dataMax + 1']} tickLine={false} axisLine={false} width={40} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10 }} />{state.preferences.weightGoal && <ReferenceLine y={state.preferences.weightGoal} stroke="var(--coral)" strokeDasharray="5 5" />}<Line type="monotone" dataKey="weight" stroke="var(--coral)" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} /><Line type="monotone" dataKey="trend" stroke="var(--blue)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} /></LineChart></ResponsiveContainer></div></section></div>
    </>}

    {section === 'library' && <section className="panel food-library"><header className="panel-header"><div><p className="eyebrow">Your reusable nutrition references</p><h2>Food library</h2><p>Store values for a reference amount, such as 100 g. Logging a different amount never changes this reference.</p></div><button className="button primary" onClick={() => setLibraryEditor('new')}><Plus size={16} />New food</button></header><label className="library-search"><Search size={17} /><input aria-label="Search food library" value={librarySearch} onChange={event => setLibrarySearch(event.target.value)} placeholder="Search your foods…" /></label><div className="food-library-grid">{visibleFoods.map(food => <article key={food.id} className="library-food-card"><div className="library-food-heading"><div><strong>{food.name}</strong><span>Per {food.quantity} {food.unit}</span></div><button className={`icon-button subtle ${food.favorite ? 'favorite-active' : ''}`} aria-label={`${food.favorite ? 'Remove' : 'Add'} ${food.name} ${food.favorite ? 'from' : 'to'} favourites`} onClick={() => updateItem('foods', food.id, { favorite: !food.favorite })}><Star size={17} fill={food.favorite ? 'currentColor' : 'none'} /></button></div><b>{food.calories} kcal</b><p>{macroSummary(food) || 'Macros not recorded'}</p><div className="library-food-actions"><button className="button primary small" onClick={() => setFoodEditor({ saved: food })}><Plus size={14} />Log portion</button><button className="button secondary small" onClick={() => setLibraryEditor(food)}><Pencil size={14} />Edit reference</button><button className="icon-button subtle danger" aria-label={`Delete ${food.name} from library`} onClick={() => removeItem('foods', food.id)}><Trash2 size={15} /></button></div></article>)}{!visibleFoods.length && <div className="quiet-empty"><BookOpen size={25} /><strong>{foods.length ? 'No foods match this search.' : 'Your food library is empty.'}</strong><span>{foods.length ? 'Try a different name.' : 'Create a reference once, then reuse it with any portion.'}</span></div>}</div></section>}

    {foodEditor && <FoodEditor date={selected} item={foodEditor.item} saved={foodEditor.saved} meal={foodEditor.meal} onClose={() => setFoodEditor(undefined)} />}
    {libraryEditor && <LibraryEditor item={libraryEditor === 'new' ? undefined : libraryEditor} onClose={() => setLibraryEditor(undefined)} />}
    {weightEditor && <WeightEditor date={selected} item={weightEditor === 'new' ? undefined : weightEditor} onClose={() => setWeightEditor(undefined)} />}
  </div>
}

function FoodEditor({ date, item, saved, meal, onClose }: { date: string; item?: NutritionEntry; saved?: SavedFood; meal?: string; onClose: () => void }) {
  const { addItem, updateItem } = useAppStore()
  const source = item ?? saved
  const initialQuantity = item?.quantity ?? saved?.quantity ?? 1
  const sourceValues: NutritionValues = { calories: source?.calories ?? 0, protein: source?.protein, carbs: source?.carbs, fat: source?.fat, fiber: source?.fiber }
  const [form, setForm] = useState({ name: item?.name ?? saved?.name ?? '', date: item?.date ?? date, time: item?.time ?? new Date().toTimeString().slice(0, 5), meal: item?.meal ?? meal ?? 'Lunch', quantity: initialQuantity as number | undefined, unit: item?.unit ?? saved?.unit ?? 'g', notes: item?.notes ?? '', ...sourceValues, calories: item?.calories ?? saved?.calories } as OptionalNutritionValues & { name: string; date: string; time: string; meal: string; quantity?: number; unit: string; notes: string })
  const [scaleWithQuantity, setScaleWithQuantity] = useState(!!source && initialQuantity > 0)
  const [saveToLibrary, setSaveToLibrary] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm(previous => ({ ...previous, ...patch }))
  const changeQuantity = (quantity: number | undefined) => {
    if (quantity === undefined) { set({ quantity: undefined }); return }
    set({ quantity, ...(scaleWithQuantity && source ? scaledValues(sourceValues, initialQuantity, quantity) : {}) })
  }
  const setNutrition = (key: keyof OptionalNutritionValues, value: number | undefined) => {
    setScaleWithQuantity(false)
    set({ [key]: value })
  }
  const valid = form.name.trim() && form.quantity !== undefined && form.quantity > 0 && form.calories !== undefined && Number.isFinite(form.calories) && form.calories >= 0 && form.date
  const save = () => {
    if (!valid) return
    const values = {
      name: form.name.trim(), date: form.date, time: form.time, meal: form.meal.trim() || 'Meals', quantity: form.quantity!, unit: form.unit.trim() || 'serving', notes: form.notes,
      calories: form.calories!, protein: form.protein, carbs: form.carbs, fat: form.fat, fiber: form.fiber,
      savedFoodId: saved?.id ?? item?.savedFoodId, source: item?.source ?? 'manual' as const,
    }
    if (item) updateItem('nutrition', item.id, values)
    else addItem('nutrition', { id: uid(), createdAt: now(), updatedAt: now(), ...values })
    if (!item && !saved && saveToLibrary) addItem('foods', { id: uid(), createdAt: now(), updatedAt: now(), name: values.name, quantity: values.quantity, unit: values.unit, calories: values.calories, protein: values.protein, carbs: values.carbs, fat: values.fat, fiber: values.fiber, favorite: true })
    onClose()
  }
  return <Modal open onClose={onClose} title={item ? 'Edit diary entry' : saved ? 'Log a library food' : 'Add food'} description={saved ? 'Adjust only today’s portion. The library reference stays unchanged.' : item ? 'Change the portion to recalculate from this entry’s original values.' : 'Enter the actual amount and nutrition for this diary entry.'} wide><div className="editor-form">
    <label className="field full"><span>Food or meal</span><input autoFocus value={form.name} onChange={event => set({ name: event.target.value })} placeholder="Chicken breast shawarma" /></label>
    <label className="field"><span>Date</span><input type="date" value={form.date} onChange={event => set({ date: event.target.value })} /></label>
    <label className="field"><span>Time</span><input type="time" value={form.time} onChange={event => set({ time: event.target.value })} /></label>
    <label className="field"><span>Meal</span><input list="meal-options" value={form.meal} onChange={event => set({ meal: event.target.value })} /><datalist id="meal-options">{mealOrder.map(value => <option key={value} value={value} />)}</datalist></label>
    <label className="field"><span>Portion quantity</span><NumberInput min={0.01} step="0.01" value={form.quantity} onValueChange={changeQuantity} /></label>
    <label className="field"><span>Unit</span><input list="food-units" value={form.unit} onChange={event => { setScaleWithQuantity(false); set({ unit: event.target.value }) }} /><datalist id="food-units">{units.map(value => <option key={value} value={value} />)}</datalist></label>
    {source && <label className="toggle-field full"><input type="checkbox" checked={scaleWithQuantity} disabled={!(initialQuantity > 0)} onChange={event => { const checked = event.target.checked; setScaleWithQuantity(checked); if (checked && form.quantity !== undefined) set(scaledValues(sourceValues, initialQuantity, form.quantity)) }} /><span>Scale nutrition from the original {initialQuantity} {item?.unit ?? saved?.unit}</span></label>}
    <label className="field"><span>Calories (kcal)</span><NumberInput min={0} step="0.01" allowEmpty value={form.calories} onValueChange={value => setNutrition('calories', value)} /></label>
    {macroLabels.map(({ key, label }) => <label className="field" key={key}><span>{label} (g, optional)</span><NumberInput min={0} step="0.1" allowEmpty value={form[key]} onValueChange={value => setNutrition(key, value)} /></label>)}
    <label className="field full"><span>Notes</span><textarea rows={2} value={form.notes} onChange={event => set({ notes: event.target.value })} /></label>
    {!item && !saved && <label className="toggle-field full"><input type="checkbox" checked={saveToLibrary} onChange={event => setSaveToLibrary(event.target.checked)} /><span>Save as a new food in my library</span></label>}
    <div className="editor-actions full"><div /> <div><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={!valid} onClick={save}>{item ? 'Save diary entry' : 'Add to diary'}</button></div></div>
  </div></Modal>
}

function LibraryEditor({ item, onClose }: { item?: SavedFood; onClose: () => void }) {
  const { addItem, updateItem } = useAppStore()
  const [form, setForm] = useState({ name: item?.name ?? '', quantity: item?.quantity ?? 100 as number | undefined, unit: item?.unit ?? 'g', calories: item?.calories as number | undefined, protein: item?.protein, carbs: item?.carbs, fat: item?.fat, fiber: item?.fiber, favorite: item?.favorite ?? false })
  const set = (patch: Partial<typeof form>) => setForm(previous => ({ ...previous, ...patch }))
  const valid = form.name.trim() && form.quantity !== undefined && form.quantity > 0 && form.calories !== undefined && form.calories >= 0
  const save = () => {
    if (!valid) return
    const values = { ...form, name: form.name.trim(), quantity: form.quantity!, calories: form.calories!, unit: form.unit.trim() || 'serving' }
    if (item) updateItem('foods', item.id, values)
    else addItem('foods', { id: uid(), createdAt: now(), updatedAt: now(), ...values })
    onClose()
  }
  return <Modal open onClose={onClose} title={item ? 'Edit library reference' : 'New library food'} description="These values describe one reference amount. Diary portions are calculated from them without modifying this record." wide><div className="editor-form">
    <label className="field full"><span>Food name</span><input autoFocus value={form.name} onChange={event => set({ name: event.target.value })} placeholder="Chicken breast, cooked" /></label>
    <label className="field"><span>Reference quantity</span><NumberInput min={0.01} step="0.01" value={form.quantity} onValueChange={quantity => set({ quantity })} /></label>
    <label className="field"><span>Unit</span><input list="food-units" value={form.unit} onChange={event => set({ unit: event.target.value })} /><datalist id="food-units">{units.map(value => <option key={value} value={value} />)}</datalist></label>
    <label className="field"><span>Calories per reference (kcal)</span><NumberInput allowEmpty min={0} step="0.01" value={form.calories} onValueChange={calories => set({ calories })} /></label>
    {macroLabels.map(({ key, label }) => <label className="field" key={key}><span>{label} per reference (g, optional)</span><NumberInput allowEmpty min={0} step="0.1" value={form[key]} onValueChange={value => set({ [key]: value })} /></label>)}
    <label className="toggle-field full"><input type="checkbox" checked={form.favorite} onChange={event => set({ favorite: event.target.checked })} /><span>Show in favourite foods</span></label>
    <div className="editor-actions full"><div /><div><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={!valid} onClick={save}>Save library food</button></div></div>
  </div></Modal>
}

function WeightEditor({ date, item, onClose }: { date: string; item?: WeightEntry; onClose: () => void }) {
  const { state, addItem, updateItem, removeItem } = useAppStore()
  const [form, setForm] = useState({ date: item?.date ?? date, time: item?.time ?? new Date().toTimeString().slice(0, 5), weight: item?.weight as number | undefined, unit: item?.unit ?? state.preferences.weightUnit, note: item?.note ?? '' })
  const save = () => {
    if (form.weight === undefined || form.weight <= 0) return
    const values = { ...form, weight: form.weight }
    if (item) updateItem('weights', item.id, values)
    else addItem('weights', { id: uid(), createdAt: now(), updatedAt: now(), ...values, source: 'manual' })
    onClose()
  }
  return <Modal open onClose={onClose} title={item ? 'Edit weight' : 'Record weight'} description="One measurement is a point; the trend provides the context."><div className="editor-form"><label className="field"><span>Date</span><input type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} /></label><label className="field"><span>Time</span><input type="time" value={form.time} onChange={event => setForm({ ...form, time: event.target.value })} /></label><label className="field"><span>Weight</span><NumberInput autoFocus min={0.1} step="0.1" value={form.weight} onValueChange={weight => setForm({ ...form, weight })} /></label><label className="field"><span>Unit</span><select value={form.unit} onChange={event => setForm({ ...form, unit: event.target.value as 'kg' | 'lb' })}><option value="kg">kg</option><option value="lb">lb</option></select></label><label className="field full"><span>Note</span><textarea rows={2} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })} /></label><div className="editor-actions full"><div>{item && <button className="button ghost danger" onClick={() => { removeItem('weights', item.id); onClose() }}><Trash2 size={15} />Delete</button>}</div><div><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={form.weight === undefined || form.weight <= 0} onClick={save}>Save weight</button></div></div></div></Modal>
}
