const key = 'nexus-2150.settings.v1'
export const ranges = {
  master: [0, 100, 1, 55],
  music: [0, 100, 1, 45],
  effects: [0, 100, 1, 75],
  sensitivity: [10, 200, 5, 85],
  fov: [50, 85, 1, 62],
  shake: [0, 100, 1, 30],
  resolution: [50, 200, 5, 125],
}
export type Slider = keyof typeof ranges
export type Settings = Record<Slider, number> & { reduced: boolean, high: boolean, steeringAssist: boolean }

export function parseSettings(raw: string | null, reduced = false): Settings {
  let saved: Partial<Settings> = {}
  try { saved = JSON.parse(raw || '{}') ?? {} } catch { /* Use defaults. */ }
  const result = {
    reduced: typeof saved.reduced === 'boolean' ? saved.reduced : reduced,
    high: typeof saved.high === 'boolean' ? saved.high : true,
    steeringAssist: saved.steeringAssist !== false,
  } as Settings
  for (const id of Object.keys(ranges) as Slider[]) {
    const [min, max, , initial] = ranges[id]
    const value = saved[id]
    result[id] = typeof value === 'number' && value >= min && value <= max ? value : initial
  }
  return result
}

export function loadSettings() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  try { return parseSettings(localStorage.getItem(key), reduced) }
  catch { return parseSettings(null, reduced) }
}

export function saveSettings(settings: Settings) {
  try { localStorage.setItem(key, JSON.stringify(settings)) }
  catch { /* Session settings still work when storage is disabled. */ }
}
