// Pure timer state machine. No DOM, no storage: every function takes the state and a timestamp.
import type { ActiveTimer, AppState, ExportView, Phase, RecordEntry, SceneWeather, Settings } from './types'

export const defaults: Settings = { focus: 25, short: 5, long: 15, time: 'real', manual: '16:00', weather: 'clear', city: '上海', motion: 'normal', volume: 20, goal: 100 }

export const fresh = (): AppState => ({ version: 2, plans: [], notes: [], clock: 'timer', planId: null, settings: { ...defaults }, phase: 'focus', task: '', active: null, records: [], cache: null })

export const sum = (s: AppState): number => s.records.filter(r => r.phase === 'focus' && r.status === 'completed').length

/** Milliseconds left in the current phase. Paused timers keep `remainingMs`; running ones count down to `deadlineMs`. */
export const remaining = (s: AppState, now: number): number => !s.active ? s.settings[s.phase] * 60000 : Math.max(0, Math.min(s.active.plannedMs, s.active.deadlineMs === null ? s.active.remainingMs : s.active.deadlineMs - now))

/** Settle a due (or cancelled) timer exactly once. `endedAt` is the deadline, not the wake-up time. */
export function finish(s: AppState, now: number, cancel = false): boolean {
  const a = s.active
  if (!a) return false
  const left = remaining(s, now)
  if (left > 0 && !cancel) return false
  const endedAt = left ? now : a.deadlineMs ?? now
  const entry: RecordEntry = { planId: a.planId || null, id: a.id, task: a.task, phase: s.phase, startedAt: a.startedAt, endedAt, plannedMs: a.plannedMs, actualMs: a.plannedMs - left, localDate: day(endedAt), pauses: a.pauses, status: left ? 'cancelled' : 'completed' }
  if (!s.records.some(x => x.id === entry.id)) s.records.push(entry)
  if (!left) s.phase = s.phase === 'focus' ? (sum(s) % 4 === 0 ? 'long' : 'short') : 'focus'
  s.active = null
  return true
}

/** Start, pause or resume. Pausing settles a due timer first; resuming mints a new deadline. */
export function toggle(s: AppState, now: number): void {
  if (finish(s, now)) return
  const a = s.active
  if (!a) {
    const plannedMs = remaining(s, now)
    const active: ActiveTimer = { planId: s.phase === 'focus' ? s.planId : null, startedAt: now, id: now + '-' + Math.random().toString(36).slice(2), task: s.phase === 'focus' ? s.task : '', plannedMs, remainingMs: plannedMs, deadlineMs: now + plannedMs, pauses: 0 }
    s.active = active
  } else if (a.deadlineMs !== null) {
    a.remainingMs = remaining(s, now); a.deadlineMs = null; a.pauses++
  } else a.deadlineMs = now + a.remainingMs
}

export const pad = (n: number): string => ('0' + n).slice(-2)

/** Local calendar day, YYYY-MM-DD. */
export const day = (n: number): string => {
  const d = new Date(n)
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}

/** WMO weather interpretation code → one of the six room weathers. */
export function weather(c: number): SceneWeather {
  return c === 0 ? 'clear' : c <= 3 ? 'cloud' : c === 45 || c === 48 ? 'fog' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c >= 95 ? 'storm' : c >= 51 && c <= 82 ? 'rain' : 'cloud'
}

export const phaseName: Record<Phase, string> = { focus: '专注', short: '短休息', long: '长休息' }

/** Export contract: UTF-8 BOM, CRLF, readable half first, then `--- QUIET-DESK/2 ---` and JSON. */
export function txt(s: AppState, now: number, view: ExportView): string {
  const lines = ['此刻 与你 / Here With You   v2', new Date(now).toISOString(), '完成专注 ' + sum(s) + ' 次', '历史记录（含暂停、中止与休息）']
  for (const r of s.records) lines.push([new Date(r.endedAt).toLocaleString('zh-CN'), phaseName[r.phase], r.status === 'completed' ? '完成' : '中止', Math.floor(r.actualMs / 1000) + '秒', r.task].join('    '))
  lines.push('', '计划')
  for (const p of s.plans.filter(v => !v.deleted)) lines.push(p.day + '  ' + (p.done ? '[完成] ' : '[待办] ') + p.title + ' · ' + p.target + '轮')
  lines.push('', '笔记')
  for (const n of s.notes.filter(v => !v.deleted)) lines.push(n.day + '  ' + n.title, n.body)
  lines.push('', '--- QUIET-DESK/2 ---', JSON.stringify({ ...s, exportedAt: now, remainingMs: remaining(s, now), view }, null, 2))
  return '﻿' + lines.join('\n').replace(/\r?\n/g, '\r\n')
}

export const Clockwork = { fresh, defaults, remaining, finish, toggle, pad, day, sum, weather, txt, phaseName }
