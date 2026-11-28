import type { AppState, CalorieTarget, NutritionEntry, NutritionValues, Preferences, SavedFood, WeightEntry } from '@/types'
import { now, uid } from './utils'

export interface DietExportOptions {
  start?: string
  end?: string
  includeWeight: boolean
  includeTargets: boolean
  includeItemCalories: boolean
  ascending: boolean
}

export interface DietImportResult {
  nutrition: NutritionEntry[]
  weights: WeightEntry[]
  foods: SavedFood[]
  calorieTargetHistory?: CalorieTarget[]
  errors: string[]
}

export function calorieTargetOn(preferences: Preferences, day: string) {
  return [...preferences.calorieTargetHistory].filter(item => item.date <= day).sort((a, b) => b.date.localeCompare(a.date))[0]?.target ?? preferences.calorieTarget
}

export function caloriesOn(state: AppState, day: string) {
  return state.nutrition.filter(entry => !entry.deletedAt && entry.date === day).reduce((sum, entry) => sum + entry.calories, 0)
}

function inRange(date: string, options: DietExportOptions) {
  return (!options.start || date >= options.start) && (!options.end || date <= options.end)
}

function displayDate(date: string) {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

function textAmount(entry: NutritionEntry) {
  return `${entry.quantity} ${entry.unit}`.trim()
}

export function exportDietText(state: AppState, options: DietExportOptions) {
  const days = Array.from(new Set([
    ...state.nutrition.filter(entry => !entry.deletedAt && inRange(entry.date, options)).map(entry => entry.date),
    ...(options.includeWeight ? state.weights.filter(entry => !entry.deletedAt && inRange(entry.date, options)).map(entry => entry.date) : []),
  ])).sort((a, b) => options.ascending ? a.localeCompare(b) : b.localeCompare(a))
  return days.map(day => {
    const lines = [displayDate(day), '']
    const entries = state.nutrition.filter(entry => !entry.deletedAt && entry.date === day).sort((a, b) => a.time.localeCompare(b.time))
    const meals = Array.from(new Set(entries.map(entry => entry.meal)))
    for (const meal of meals) {
      lines.push(`Meal: ${meal}`)
      entries.filter(entry => entry.meal === meal).forEach(entry => {
        lines.push(`${entry.name} — ${textAmount(entry)}${options.includeItemCalories ? ` — ${Math.round(entry.calories * 100) / 100} kcal` : ''}`)
      })
      lines.push('')
    }
    if (entries.length) lines.push(`Total calories: ${Math.round(caloriesOn(state, day) * 100) / 100} kcal`)
    if (options.includeTargets) lines.push(`Daily target: ${calorieTargetOn(state.preferences, day)} kcal`)
    if (options.includeWeight) state.weights.filter(entry => !entry.deletedAt && entry.date === day).forEach(entry => lines.push(`Weight: ${entry.weight} ${entry.unit}`))
    return lines.join('\n').trim()
  }).join('\n\n') + '\n'
}

function csvCell(value: unknown) {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function exportDietCsv(state: AppState, options: DietExportOptions) {
  const rows: unknown[][] = [['type', 'id', 'date', 'time', 'meal', 'name', 'quantity', 'unit', 'calories', 'protein', 'carbs', 'fat', 'fiber', 'weight', 'weightUnit', 'notes', 'favorite', 'savedFoodId']]
  state.nutrition.filter(entry => !entry.deletedAt && inRange(entry.date, options)).forEach(entry => rows.push(['food', entry.id, entry.date, entry.time, entry.meal, entry.name, entry.quantity, entry.unit, entry.calories, entry.protein ?? '', entry.carbs ?? '', entry.fat ?? '', entry.fiber ?? '', '', '', entry.notes ?? '', '', entry.savedFoodId ?? '']))
  if (options.includeWeight) state.weights.filter(entry => !entry.deletedAt && inRange(entry.date, options)).forEach(entry => rows.push(['weight', entry.id, entry.date, entry.time, '', '', '', '', '', '', '', '', '', entry.weight, entry.unit, entry.note ?? '', '', '']))
  state.foods.filter(food => !food.deletedAt).forEach(food => rows.push(['library', food.id, '', '', '', food.name, food.quantity, food.unit, food.calories, food.protein ?? '', food.carbs ?? '', food.fat ?? '', food.fiber ?? '', '', '', '', food.favorite, '']))
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function exportDietJson(state: AppState, options: DietExportOptions) {
  return JSON.stringify({
    format: 'momentum-diet-v2',
    exportedAt: now(),
    nutrition: state.nutrition.filter(entry => !entry.deletedAt && inRange(entry.date, options)),
    weights: options.includeWeight ? state.weights.filter(entry => !entry.deletedAt && inRange(entry.date, options)) : [],
    foods: state.foods.filter(food => !food.deletedAt),
    calorieTargetHistory: options.includeTargets ? state.preferences.calorieTargetHistory : undefined,
  }, null, 2)
}

function entityBase(id?: string) {
  return { id: id || uid(), createdAt: now(), updatedAt: now(), revision: 1, syncedRevision: 0 }
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function optionalNumber(value: unknown) {
  if (value === '' || value === null || value === undefined) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function nutritionValues(value: any): NutritionValues {
  return {
    calories: Number(value.calories),
    protein: optionalNumber(value.protein),
    carbs: optionalNumber(value.carbs),
    fat: optionalNumber(value.fat),
    fiber: optionalNumber(value.fiber),
  }
}

function validNutrition(value: any) {
  return value && typeof value.name === 'string' && value.name.trim() && Number.isFinite(Number(value.calories)) && Number(value.calories) >= 0
}

function parseFood(value: any, index: number, errors: string[]): NutritionEntry | undefined {
  if (!validNutrition(value) || !validDate(value.date)) {
    errors.push(`Food row ${index + 1}: a valid date, name, and non-negative calories are required.`)
    return undefined
  }
  return {
    ...entityBase(typeof value.id === 'string' ? value.id : undefined),
    date: value.date,
    time: validTime(value.time) ? value.time : '12:00',
    meal: typeof value.meal === 'string' && value.meal.trim() ? value.meal.trim() : 'Meals',
    name: value.name.trim(),
    quantity: Math.max(0, Number.isFinite(Number(value.quantity)) ? Number(value.quantity) : 1),
    unit: typeof value.unit === 'string' && value.unit.trim() ? value.unit.trim() : 'serving',
    ...nutritionValues(value),
    notes: typeof value.notes === 'string' ? value.notes : undefined,
    savedFoodId: typeof value.savedFoodId === 'string' ? value.savedFoodId : undefined,
    source: 'import',
  }
}

function parseLibraryFood(value: any, index: number, errors: string[]): SavedFood | undefined {
  if (!validNutrition(value) || !Number.isFinite(Number(value.quantity)) || Number(value.quantity) <= 0) {
    errors.push(`Library row ${index + 1}: a name, positive reference quantity, and non-negative calories are required.`)
    return undefined
  }
  return {
    ...entityBase(typeof value.id === 'string' ? value.id : undefined),
    name: value.name.trim(),
    quantity: Number(value.quantity),
    unit: typeof value.unit === 'string' && value.unit.trim() ? value.unit.trim() : 'serving',
    ...nutritionValues(value),
    favorite: value.favorite === true || value.favorite === 'true',
  }
}

function parseWeight(value: any, index: number, errors: string[]): WeightEntry | undefined {
  if (!value || !validDate(value.date) || !Number.isFinite(Number(value.weight ?? value.value)) || Number(value.weight ?? value.value) <= 0) {
    errors.push(`Weight row ${index + 1}: a valid date and positive weight are required.`)
    return undefined
  }
  return {
    ...entityBase(typeof value.id === 'string' ? value.id : undefined),
    date: value.date,
    time: validTime(value.time) ? value.time : '07:00',
    weight: Number(value.weight ?? value.value),
    unit: value.unit === 'lb' || value.weightUnit === 'lb' ? 'lb' : 'kg',
    note: typeof (value.note ?? value.notes) === 'string' ? (value.note ?? value.notes) : undefined,
    source: 'import',
  }
}

function parseCsvRows(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted && char === '"' && text[index + 1] === '"') { cell += '"'; index++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index++
      row.push(cell); cell = ''
      if (row.some(value => value !== '')) rows.push(row)
      row = []
    } else cell += char
  }
  row.push(cell)
  if (row.some(value => value !== '')) rows.push(row)
  return rows
}

function parseCsv(text: string): DietImportResult {
  const errors: string[] = []
  const rows = parseCsvRows(text)
  const headers = rows[0]?.map(value => value.trim())
  if (!headers?.includes('date') || !headers.includes('type')) return { nutrition: [], weights: [], foods: [], errors: ['CSV must include the Momentum type and date columns.'] }
  const objects = rows.slice(1).map(row => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])))
  const nutrition = objects.filter(value => value.type === 'food').map((value, index) => parseFood(value, index, errors)).filter((value): value is NutritionEntry => !!value)
  const weights = objects.filter(value => value.type === 'weight').map((value, index) => parseWeight({ ...value, weight: value.weight, unit: value.weightUnit }, index, errors)).filter((value): value is WeightEntry => !!value)
  const foods = objects.filter(value => value.type === 'library').map((value, index) => parseLibraryFood(value, index, errors)).filter((value): value is SavedFood => !!value)
  return { nutrition, weights, foods, errors }
}

function isoFromDisplay(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return undefined
  const iso = `${match[3]}-${match[2]}-${match[1]}`
  return validDate(iso) ? iso : undefined
}

function parseText(text: string): DietImportResult {
  const nutrition: NutritionEntry[] = []
  const weights: WeightEntry[] = []
  const foods: SavedFood[] = []
  const errors: string[] = []
  let day = ''
  let meal = 'Meals'
  const lines = text.split(/\r?\n/)
  lines.forEach((raw, index) => {
    const line = raw.trim()
    if (!line) return
    const date = isoFromDisplay(line)
    if (date) { day = date; return }
    if (line.startsWith('Meal:')) { meal = line.slice(5).trim() || 'Meals'; return }
    if (/^(Total calories|Daily target):/i.test(line)) return
    const weight = line.match(/^Weight:\s*([\d.]+)\s*(kg|lb)$/i)
    if (weight && day) {
      const parsed = parseWeight({ date: day, weight: Number(weight[1]), unit: weight[2].toLowerCase() }, index, errors)
      if (parsed) weights.push(parsed)
      return
    }
    const food = line.match(/^(.+?)\s+—\s+([\d.]+)\s+([^—]+?)(?:\s+—\s+([\d.]+)\s+kcal)?$/)
    if (food && day) {
      if (food[4] === undefined) errors.push(`Text line ${index + 1}: per-item calories are missing, so this food will import as 0 kcal.`)
      const parsed = parseFood({ date: day, meal, name: food[1], quantity: Number(food[2]), unit: food[3].trim(), calories: food[4] === undefined ? 0 : Number(food[4]) }, index, errors)
      if (parsed) nutrition.push(parsed)
      return
    }
    errors.push(`Text line ${index + 1} was not recognized: ${line.slice(0, 80)}`)
  })
  if (!day) errors.push('No DD/MM/YYYY date heading was found.')
  return { nutrition, weights, foods, errors }
}

export function parseDietImport(text: string, filename: string): DietImportResult {
  if (filename.toLowerCase().endsWith('.csv')) return parseCsv(text)
  if (filename.toLowerCase().endsWith('.txt')) return parseText(text)
  try {
    const parsed = JSON.parse(text)
    if (!['momentum-diet-v1', 'momentum-diet-v2'].includes(parsed.format) || !Array.isArray(parsed.nutrition) || !Array.isArray(parsed.weights)) return { nutrition: [], weights: [], foods: [], errors: ['This is not a Momentum diet JSON export.'] }
    const errors: string[] = []
    const calorieTargetHistory = Array.isArray(parsed.calorieTargetHistory) ? parsed.calorieTargetHistory.filter((item: any) => validDate(item?.date) && Number.isFinite(Number(item?.target)) && Number(item.target) > 0).map((item: any) => ({ date: item.date, target: Number(item.target) })) : []
    return {
      nutrition: parsed.nutrition.map((value: unknown, index: number) => parseFood(value, index, errors)).filter((value: NutritionEntry | undefined): value is NutritionEntry => !!value),
      weights: parsed.weights.map((value: unknown, index: number) => parseWeight(value, index, errors)).filter((value: WeightEntry | undefined): value is WeightEntry => !!value),
      foods: (Array.isArray(parsed.foods) ? parsed.foods : []).map((value: unknown, index: number) => parseLibraryFood(value, index, errors)).filter((value: SavedFood | undefined): value is SavedFood => !!value),
      calorieTargetHistory,
      errors,
    }
  } catch {
    return { nutrition: [], weights: [], foods: [], errors: ['The file could not be read as Momentum JSON, CSV, or diary text.'] }
  }
}
