// File exchange: full snapshots, incremental merge. Live sessions never transfer.
// Everything here is local; imported text is validated and rendered as plain text by the UI.
import * as C from './timer.ts'
import type { AppState, ClockMode, Note, Phase, Plan, RecordEntry, Settings } from './types'

export type CollectionKey = 'records' | 'plans' | 'notes'

export interface Incoming {
  settings: Settings
  clock: ClockMode
  records: RecordEntry[]
  plans: Plan[]
  notes: Note[]
}

export interface MergeCount { key: CollectionKey; added: number; changed: number; deleted: number; kept: number }
export interface MergeChange { key: 'plans' | 'notes'; before: Plan | Note; after: Plan | Note }
export interface MergeResult { out: AppState; counts: MergeCount[]; changes: MergeChange[] }

export const MAX_FILE_BYTES = 12 * 1024 * 1024
export const MAX_ROWS = 50000

const uid = (): string => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)

function ok(b: unknown, msg = '文件格式有误，未更改本机数据。'): asserts b { if (!b) throw Error(msg) }
function int(v: unknown, max = 8640000000000000): v is number { return Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max }
function text(v: unknown, max: number): v is string { return typeof v === 'string' && v.length <= max }
function validID(v: unknown): v is string { return text(v, 120) && /^[A-Za-z0-9_-]+$/.test(v) }
function date(d: unknown): d is string { return text(d, 10) && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d }

function prefs(a: unknown): Settings {
  const b = C.fresh().settings as unknown as Record<string, unknown>
  const src = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>
  for (const k of Object.keys(b)) if (Object.hasOwn(src, k)) b[k] = src[k]
  for (const k of ['focus', 'short', 'long'] as const) ok(int(b[k], 99) && b[k] > 0)
  ok(int(b.goal, 1440) && b.goal > 0 && int(b.volume, 100) && b.volume > 0)
  ok((b.time === 'manual' || b.time === 'real') && text(b.manual, 5) && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.manual))
  ok((b.motion === 'normal' || b.motion === 'low' || b.motion === 'off') && (['cloud', 'rain', 'clear', 'storm', 'fog', 'snow', 'auto'] as unknown[]).includes(b.weather) && text(b.city, 40))
  return b as unknown as Settings
}

function clean(row: unknown, key: CollectionKey): RecordEntry | Plan | Note {
  ok(!!row && typeof row === 'object')
  const r = row as Record<string, unknown>
  ok(validID(r.id))
  if (key === 'records') {
    const { id, phase, task, startedAt, endedAt, plannedMs, actualMs, localDate, pauses, status, planId = null } = r
    ok((['focus', 'short', 'long'] as unknown[]).includes(phase) && (['completed', 'cancelled'] as unknown[]).includes(status) && text(task, 56) && date(localDate))
    ok(int(startedAt) && int(endedAt) && int(plannedMs, 5940000) && plannedMs > 0 && int(actualMs, plannedMs) && int(pauses) && (!planId || validID(planId)))
    const entry: RecordEntry = { id: id as string, phase: phase as Phase, task, startedAt, endedAt, plannedMs, actualMs, localDate, pauses, status: status as RecordEntry['status'], planId: (planId as string | null) || null }
    return entry
  }
  const { id, day, title, updatedAt, deleted = false } = r
  ok(date(day) && text(title, key === 'plans' ? 56 : 100) && int(updatedAt, 4102444800000) && typeof deleted === 'boolean')
  const meta = { id: id as string, day, title, updatedAt, deleted }
  if (key === 'plans') {
    ok(typeof r.done === 'boolean' && int(r.target, 99) && r.target > 0)
    return { ...meta, done: r.done as boolean, target: r.target as number }
  }
  ok(text(r.body, 12000) && typeof r.pin === 'boolean')
  return { ...meta, body: r.body as string, pin: r.pin as boolean }
}

/** Parse an exported v1 / v2 TXT. Throws a user-readable message on invalid input. */
export function parse(raw: string): Incoming {
  const m = [...raw.matchAll(/(?:^|\n)--- QUIET-DESK\/([12]) ---\r?\n/g)].at(-1)
  ok(!!m, '找不到数据段，请选择本应用导出的 TXT。')
  let data: unknown
  try { data = JSON.parse(raw.slice(m.index! + m[0].length)) } catch { throw Error('数据段不完整，请重新导出。') }
  const d = data as { version?: unknown; settings?: unknown; clock?: unknown; records?: unknown; plans?: unknown; notes?: unknown } | null
  ok(!!d && typeof d === 'object' && d.version === Number(m[1]) && !!d.settings)
  const incoming: Incoming = { settings: prefs(d.settings), clock: d.clock === 'wall' ? 'wall' : 'timer', records: [], plans: [], notes: [] }
  const lists = { records: d.records, plans: d.plans, notes: d.notes } as Record<CollectionKey, unknown>
  for (const k of ['records', 'plans', 'notes'] as const) {
    const rows = d.version === 1 && k !== 'records' ? [] : lists[k]
    ok(Array.isArray(rows) && rows.length <= MAX_ROWS)
    const cleaned = rows.map(row => clean(row, k)) as never[]
    ok(new Set(cleaned.map((r: { id: string }) => r.id)).size === rows.length, '文件中有重复 ID，未执行合并。')
    incoming[k] = cleaned
  }
  return incoming
}

/** Merge a parsed file into local state. Plans and notes win by updatedAt, then by canonical JSON. */
export function merge(s: AppState, incoming: Incoming, settings = false, appendOnly = false): MergeResult {
  const out: AppState = { ...s }
  const counts: MergeCount[] = []
  const changes: MergeChange[] = []
  for (const k of ['records', 'plans', 'notes'] as const) {
    const local = s[k] as { id: string; updatedAt?: number; deleted?: boolean }[]
    const map = new Map(local.map(o => [o.id, o]))
    const n: MergeCount = { key: k, added: 0, changed: 0, deleted: 0, kept: 0 }
    for (const raw of incoming[k]) {
      const row = raw as { id: string; updatedAt?: number; deleted?: boolean }
      const prev = map.get(row.id)
      if (prev) {
        if (appendOnly || k === 'records' || (row.updatedAt as number) < (prev.updatedAt as number) ||
          (row.updatedAt === prev.updatedAt && JSON.stringify(row) <= JSON.stringify(clean(prev, k)))) { n.kept++; continue }
        if (row.deleted) n.deleted++
        else n.changed++
        changes.push({ key: k as 'plans' | 'notes', before: prev as Plan | Note, after: row as Plan | Note })
      } else if (row.deleted) n.deleted++
      else n.added++
      map.set(row.id, row)
    }
    ;(out as unknown as Record<CollectionKey, unknown[]>)[k] = [...map.values()]
    counts.push(n)
  }
  out.records.sort((a, b) => a.endedAt - b.endedAt || a.id.localeCompare(b.id))
  if (settings) { out.settings = { ...incoming.settings }; out.clock = incoming.clock }
  if (out.planId && !out.plans.some(p => p.id === out.planId && !p.deleted)) out.planId = null
  return { out, counts, changes }
}

export type Draft<T> = Omit<T, 'id' | 'updatedAt' | 'deleted'> & { id?: string; updatedAt?: number; deleted?: boolean }

/** Insert or update one plan / note, bumping updatedAt strictly forward so edits always win locally. */
export function change<T extends { id: string; updatedAt: number; deleted: boolean }>(rows: T[], data: Draft<T>): T {
  const i = rows.findIndex(r => r.id === data.id)
  const entry = { ...data, id: data.id || uid(), updatedAt: Math.max(Date.now(), (rows[i]?.updatedAt || 0) + 1), deleted: !!data.deleted } as unknown as T
  if (i < 0) rows.push(entry); else rows[i] = entry
  return entry
}

export const Exchange = { parse, merge, change, date, MAX_FILE_BYTES, MAX_ROWS }
export { uid }
