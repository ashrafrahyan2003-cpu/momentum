export const DEFAULT_COLOR_PALETTE = ['#d97757', '#758e69', '#5f8f8b', '#a77c9c', '#6f7fa6', '#d5b976']

export function normalizeHexColor(value: unknown) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : undefined
}

export function normalizePalette(value: unknown) {
  const colors = Array.isArray(value) ? value.map(normalizeHexColor).filter((color): color is string => !!color) : []
  const unique = Array.from(new Map(colors.map(color => [color.toLowerCase(), color])).values())
  return unique.length ? unique : [...DEFAULT_COLOR_PALETTE]
}
