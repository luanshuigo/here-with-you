/** Shared domain types for 此刻 与你 · Here With You. */

export type Phase = 'focus' | 'short' | 'long'
export type ClockMode = 'timer' | 'wall'
export type TimeOfDay = 'day' | 'dawn' | 'dusk' | 'night'
export type SceneWeather = 'clear' | 'cloud' | 'rain' | 'snow' | 'fog' | 'storm'
export type WeatherSetting = SceneWeather | 'auto'
export type MotionSetting = 'normal' | 'low' | 'off'
export type RecordStatus = 'completed' | 'cancelled'

export interface Settings {
  focus: number
  short: number
  long: number
  time: 'real' | 'manual'
  manual: string
  weather: WeatherSetting
  city: string
  motion: MotionSetting
  volume: number
  goal: number
}

export interface Plan {
  id: string
  day: string
  title: string
  target: number
  done: boolean
  updatedAt: number
  deleted: boolean
}

export interface Note {
  id: string
  day: string
  title: string
  body: string
  pin: boolean
  updatedAt: number
  deleted: boolean
}

export interface RecordEntry {
  id: string
  phase: Phase
  task: string
  startedAt: number
  endedAt: number
  localDate: string
  plannedMs: number
  actualMs: number
  pauses: number
  status: RecordStatus
  planId: string | null
}

export interface ActiveTimer {
  planId: string | null
  id: string
  startedAt: number
  task: string
  plannedMs: number
  remainingMs: number
  deadlineMs: number | null
  pauses: number
}

export interface WeatherCache {
  city: string
  at: number
  code: number
  weather: SceneWeather
}

export interface AppState {
  version: 2
  plans: Plan[]
  notes: Note[]
  clock: ClockMode
  planId: string | null
  settings: Settings
  phase: Phase
  task: string
  active: ActiveTimer | null
  records: RecordEntry[]
  cache: WeatherCache | null
}

/** Snapshot of the transient view flags written into an export. */
export interface ExportView {
  soundEnabled?: boolean
  compact?: boolean
  sceneKey?: string
}
