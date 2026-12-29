// Pure-logic regression tests. Run with: npm test  (Node ≥ 22.18 strips TypeScript itself.)
import test from 'node:test'
import assert from 'node:assert/strict'
import * as C from '../src/core/timer.ts'
import * as E from '../src/core/exchange.ts'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')

test('pause serialises remaining time; changing durations does not touch a running round', () => {
  let s = C.fresh(); let now = new Date(2026, 11, 30, 23, 50).getTime()
  C.toggle(s, now)
  C.toggle(s, now += 10000)
  s = JSON.parse(JSON.stringify(s))
  const rem = C.remaining(s, now + 3600000)
  assert.equal(rem, 1490000)
  s.settings.focus = 5; C.toggle(s, now += 10000); assert.equal(C.remaining(s, now), rem)
})

test('finish settles once at the deadline, across midnight, and picks short/long breaks', () => {
  let s = C.fresh(); let now = new Date(2026, 11, 30, 23, 50).getTime()
  C.toggle(s, now)
  const rem = C.remaining(s, now)
  const end = now + rem
  assert(C.finish(s, now = end + 1200000)); assert(!C.finish(s, now))
  assert.equal(s.records.length, 1)
  assert.equal(s.records[0]!.endedAt, end)
  assert.equal(s.records[0]!.localDate, '2026-12-31')
  assert.equal(s.phase, 'short')
  s.settings.focus = 5 // new rounds pick up the shorter duration; the settled one kept its plan
  for (let i = 1; i <= 3; i++) {
    s.phase = 'focus'; C.toggle(s, now); assert(C.finish(s, now += 300000))
    assert.equal(s.phase, i === 3 ? 'long' : 'short')
  }
  assert.equal(C.sum(s), 4)
})

test('cancelling keeps the focused time but never rewards the round', () => {
  const s = C.fresh(); let now = 1000
  C.toggle(s, now); C.finish(s, now += 7500, true)
  assert.equal(s.records.at(-1)!.actualMs, 7500)
  assert.equal(s.records.at(-1)!.status, 'cancelled')
  assert.equal(C.sum(s), 0)
  assert.equal(s.phase, 'focus')
})

test('WMO weather codes map to the six room weathers', () => {
  for (const [code, type] of [[0, 'clear'], [2, 'cloud'], [48, 'fog'], [65, 'rain'], [75, 'snow'], [86, 'snow'], [99, 'storm']] as const) assert.equal(C.weather(code), type)
})

test('export → parse → merge round trip, newer edits win, deletions and local timers are kept', () => {
  const a = C.fresh(), b = C.fresh()
  const now = new Date(2026, 11, 30, 12).getTime()
  const send = (from: typeof a, to: typeof a) => E.merge(to, E.parse(C.txt(from, now, {}))).out
  const note = E.change(a.notes, { day: '2026-01-10', title: '试题', body: 'a\n--- QUIET-DESK/2 ---\n\n📝', pin: false })
  E.change(b.plans, { day: '2026-01-11', title: '复习', target: 3, done: false })
  const two = send(a, b)
  assert.equal(two.notes[0]!.body, note.body)
  E.change(two.notes, { ...two.notes[0]!, body: '修订' })
  const one = send(two, a)
  assert.equal(one.notes[0]!.body, '修订'); assert.equal(one.plans.length, 1)
  assert.deepEqual(send(one, one).notes, one.notes)
  C.toggle(one, Date.now())
  E.change(one.notes, { ...one.notes[0]!, deleted: true, title: '', body: '' })
  const merged = send(one, two)
  assert(merged.notes[0]!.deleted); assert(!merged.active)
  assert(send(a, merged).notes[0]!.deleted)
  assert.equal(send(a, one).active!.id, one.active!.id)
})

test('malformed files and legacy v1 files', () => {
  const a = C.fresh(), now = Date.now()
  assert.throws(() => E.parse('hello'))
  assert.throws(() => E.parse(C.txt({ ...a, plans: [{ bad: true } as never] }, now, {})))
  const legacy = fs.readFileSync(path.join(root, 'checks/legacy-v1.txt'), 'utf8')
  assert.equal(E.parse(legacy).records.length, 1)
})
