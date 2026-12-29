// Browser regression for the Vite build (web bridge). Uses the system Chrome via playwright-core.
// Usage: node scripts/check.mjs            (starts `vite preview` itself)
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const checks = path.join(root, 'checks')
fs.mkdirSync(checks, { recursive: true })
const PORT = 4173
const URL = `http://127.0.0.1:${PORT}/`
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const server = spawn(path.join(root, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' })
const stop = () => { try { server.kill() } catch { /* already gone */ } }
process.on('exit', stop)

async function waitServer() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(URL); if (r.ok) return } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 150))
  }
  throw new Error('vite preview did not start')
}

function fixtureTxt(records) {
  const settings = { focus: 25, short: 5, long: 15, time: 'real', manual: '16:00', weather: 'clear', city: '上海', motion: 'normal', volume: 20, goal: 100 }
  const payload = { version: 2, plans: [], notes: [], clock: 'timer', planId: null, settings, phase: 'focus', task: '', active: null, records, cache: null, exportedAt: Date.now(), remainingMs: 1500000, view: {} }
  const doc = ['此刻 与你 / Here With You   v2', new Date().toISOString(), '', '--- QUIET-DESK/2 ---', JSON.stringify(payload, null, 2)].join('\n')
  return '﻿' + doc.replace(/\r?\n/g, '\r\n')
}

async function main() {
  await waitServer()
  const browser = await chromium.launch({ executablePath: CHROME, headless: true })
  try {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 844 }, acceptDownloads: true })
    const p = await ctx.newPage()
    const errors = []
    p.on('pageerror', err => { console.error('pageerror', err); errors.push(err) })
    p.setDefaultTimeout(5000)
    await p.goto(URL); await p.evaluate(() => document.fonts.ready)
    const click = id => p.click('#' + id)
    const sel = (id, val) => p.selectOption('#' + id, val)
    const shot = async name => p.screenshot({ path: path.join(checks, name + '.png'), fullPage: true })
    const goto = name => p.click('nav [data-page=' + name + ']')

    await click('settings'); await sel('time', 'manual'); await p.fill('#manual', '15:40'); await click('save')
    await shot('desktop')
    assert.equal(await p.getAttribute('#count', 'aria-label'), '25:00')

    // focus → pause → reload restores paused remaining
    await p.fill('#task', '写三页 · 明日的海'); await click('start'); await p.waitForTimeout(1100); await click('start')
    assert.equal(await p.getAttribute('#count', 'aria-label'), '24:59')
    await p.reload(); await p.waitForSelector('#start'); assert.equal(await p.getAttribute('#count', 'aria-label'), '24:59')
    assert.equal(await p.inputValue('#task'), '写三页 · 明日的海')
    await click('start'); await click('reset'); await click('stop')

    // mobile night snow
    await click('settings'); await sel('weather', 'snow'); await p.fill('#manual', '21:10'); await click('save')
    await p.setViewportSize({ width: 390, height: 844 }); await shot('mobile')
    await p.setViewportSize({ width: 844, height: 390 }); await shot('landscape')
    await p.click('[data-clock=wall]'); await shot('clock'); await p.click('[data-clock=timer]')
    await p.setViewportSize({ width: 390, height: 844 })

    // plans → choose for focus
    await goto('plans'); await p.click('.sectionHead .dark'); await p.fill('#entryTitle', '下周的读书报告'); await p.click('#editor .solid')
    await p.click('.item .textbtn'); assert.equal(await p.inputValue('#task'), '下周的读书报告')

    // calendar → add a note on the chosen day
    await goto('calendar'); await p.click('.day > .flow .textbtn >> nth=1'); await p.fill('#entryTitle', '潮汐'); await p.fill('#body', '海浪受风影响，潮汐则与月球和太阳的引力有关。'); await p.click('#editor .solid')
    await p.screenshot({ path: path.join(checks, 'calendar.png') })

    // notes search + pin
    await goto('notes'); await p.fill('.search', '海浪'); await p.click('.note .quiet')
    await click('history'); await shot('journal')

    // export
    await click('sync')
    const dl = p.waitForEvent('download'); await click('export'); const download = await dl
    const doc = fs.readFileSync(await download.path(), 'utf8')
    assert(doc.includes('写三页 · 明日的海'))
    const json = JSON.parse(doc.split('--- QUIET-DESK/2 ---' + String.fromCharCode(13, 10)).at(-1))
    assert.equal(json.records[0].status, 'cancelled'); assert.equal(json.settings.weather, 'snow'); assert.equal(json.settings.manual, '21:10')
    assert.equal(json.notes.length, 1); assert.equal(json.plans.length, 1)
    fs.writeFileSync(path.join(checks, 'export-example.txt'), doc)

    // second device: incremental merge, idempotent re-import
    const ctx2 = await browser.newContext({ viewport: { width: 1120, height: 780 }, acceptDownloads: true })
    const second = await ctx2.newPage(); second.on('pageerror', e => errors.push(e)); second.setDefaultTimeout(5000)
    await second.goto(URL)
    await second.click('nav [data-page=plans]'); await second.click('.sectionHead .dark'); await second.fill('#entryTitle', '本机独立计划'); await second.click('#editor .solid')
    await second.click('#sync')
    for (let i = 0; i < 2; i++) {
      await second.setInputFiles('#file', path.join(checks, 'export-example.txt')); await second.waitForSelector('#accept')
      if (!i) await second.screenshot({ path: path.join(checks, 'transfer.png') })
      await second.click('#accept')
      assert((await second.textContent('#mergeMsg')).includes('新增 ' + (i ? 0 : 3) + ' 条'), await second.textContent('#mergeMsg'))
    }
    // legacy v1 file still imports its records
    const legacy = ['此刻 与你 / Here With You   v1', '', '--- QUIET-DESK/1 ---', JSON.stringify({ version: 1, exportedAt: 1767000000000, settings: { focus: 25, short: 5, long: 15, time: 'real', manual: '16:00', weather: 'clear', city: '上海', motion: 'normal', volume: 20, goal: 100 }, records: [{ id: 'legacy-1', phase: 'focus', task: '旧版记录', startedAt: 1766998500000, endedAt: 1767000000000, plannedMs: 1500000, actualMs: 1500000, localDate: '2025-12-29', pauses: 0, status: 'completed' }] })].join('\n')
    fs.writeFileSync(path.join(checks, 'legacy-v1.txt'), '﻿' + legacy.replace(/\n/g, '\r\n'))
    await second.setInputFiles('#file', path.join(checks, 'legacy-v1.txt')); await second.waitForSelector('#accept'); await second.click('#accept'); await second.click('#close')
    await second.click('nav [data-page=history]'); await second.waitForSelector('.log')
    assert.equal(await second.locator('.log').count(), 2)
    await ctx2.close()

    // mini (compact) + audio + mocked weather
    await click('close'); await click('mini'); await shot('mini'); await click('exit')
    await click('audio'); await p.waitForTimeout(200); assert((await p.textContent('#audiotext')).includes('开')); await click('audio')
    await p.route('https://api.open-meteo.com/**', route => route.fulfill({ status: 200, json: { current: { weather_code: 61 } }, headers: { 'access-control-allow-origin': '*' } }))
    await click('settings'); await sel('weather', 'auto'); await shot('prefs'); await click('save')
    await p.waitForFunction(() => document.querySelector('#skytext').textContent.includes('雨'))

    // no horizontal overflow across widths
    for (const width of [320, 375, 430, 768, 822, 1024, 1550]) {
      await p.setViewportSize({ width, height: 700 })
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + width)
    }

    // synthetic study log: import a fixture through the real merge path
    await p.setViewportSize({ width: 1240, height: 850 })
    const records = []
    for (let i = 0; i < 28; i++) {
      if (i === 3 || i === 8) continue
      const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i)
      const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
      for (let j = 0; j < 1 + (i * 5 + 3) % 6; j++) {
        const endedAt = d.getTime() + j * 7200000
        records.push({ id: 'example-' + i + '-' + j, actualMs: 1500000, plannedMs: 1500000, localDate: day, endedAt, startedAt: endedAt - 1500000, phase: 'focus', pauses: 0, status: 'completed', task: ['读书报告', '英语听力', '线性代数'][j % 3] })
      }
    }
    const fixPath = path.join(checks, 'fixture-report.txt'); fs.writeFileSync(fixPath, fixtureTxt(records))
    await goto('history'); await click('sync'); await p.setInputFiles('#file', fixPath); await p.waitForSelector('#accept'); await click('accept'); await click('close')
    await goto('history'); await p.screenshot({ path: path.join(checks, 'report-example.png'), fullPage: true })
    await p.click('.options button:last-child')

    for (const [width, height] of [[320, 680], [390, 844], [568, 320], [844, 390], [1024, 768]]) {
      await p.setViewportSize({ width, height })
      for (const n of ['history', 'calendar', 'plans', 'notes', 'desk']) {
        await goto(n)
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' overflow ' + width)
      }
    }
    assert.deepEqual(errors, [])
    console.log('layout, persistence, pause, cancellation, download, merge, v1 import, sound, mocked weather: PASS')
  } finally {
    await browser.close(); stop()
  }
}

main().catch(err => { console.error(err); stop(); process.exit(1) })
