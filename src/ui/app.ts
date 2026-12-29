// 此刻 与你 · Here With You — desk, calendar, planner, notebook and study log.
// All imported or user strings enter the DOM via textContent; nothing is interpreted as HTML.
import * as C from '../core/timer'
import { Exchange, MAX_FILE_BYTES, type Draft, type Incoming, type MergeChange } from '../core/exchange'
import { Ink, type RGB } from '../art/grid'
import { Studio, type Sheet } from '../art/studio'
import { Small } from '../art/small'
import type { AppState, Note, Plan, RecordEntry, SceneWeather, Settings, TimeOfDay } from '../core/types'
import type { Bridge, TrayCommand } from '../platform/bridge'

export interface BootOptions {
  initial: AppState | null
  revision: number
  /** Storage could not be read or written: warn the user before anything is lost. */
  volatile: boolean
  bridge: Bridge
}

type Page = 'desk' | 'calendar' | 'plans' | 'notes' | 'history'
type PanelId = 'transfer' | 'editor' | 'pickPlan' | 'prefs' | 'confirm'

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T
const K = 'withyou-v2'
const NOTIFY_KEY = 'hwy-notify'

const cities: Record<string, [number, number]> = {
  '上海': [31.23, 121.47], '北京': [39.9, 116.41], '广州': [23.13, 113.26], '深圳': [22.54, 114.06], '杭州': [30.27, 120.15], '南京': [32.06, 118.8], '苏州': [31.3, 120.6], '成都': [30.57, 104.07], '重庆': [29.56, 106.55], '武汉': [30.59, 114.31], '西安': [34.34, 108.94], '长沙': [28.23, 112.94], '青岛': [36.07, 120.38], '厦门': [24.48, 118.09], '哈尔滨': [45.8, 126.53], '大连': [38.91, 121.61], '香港': [22.32, 114.17], '台北': [25.03, 121.56], '东京': [35.68, 139.69], '大阪': [34.69, 135.5], '伦敦': [51.51, -.13], '纽约': [40.71, -74.01],
}
const labels: Record<SceneWeather, string> = { clear: '晴', cloud: '多云', rain: '雨', snow: '雪', fog: '雾', storm: '雷雨' }

export function startApp(opts: BootOptions): void {
  const bridge = opts.bridge
  let s: AppState = opts.initial ?? C.fresh()
  let revision = opts.revision
  let volatile = opts.volatile
  if (!opts.initial && matchMedia('(prefers-reduced-motion: reduce)').matches) s.settings.motion = 'off'
  let page: Page = 'desk'

  /* ───────────────────────── storage ───────────────────────── */

  function notice(msg: string): void { $('notice').textContent = msg }

  function persist(): boolean {
    if (!bridge.native) {
      try { localStorage.setItem(K, JSON.stringify(s)); volatile = false; notice(''); return true }
      catch { volatile = true; notice('无法保存到本机，请在关闭前导出 TXT。'); return false }
    }
    if (!flushing) { flushing = true; queueMicrotask(() => { void flush() }) }
    return true
  }
  let flushing = false
  let lastSaved: string | null = null
  async function flush(): Promise<void> {
    try {
      for (;;) {
        const payload = JSON.stringify(s)
        if (payload === lastSaved) break
        try {
          revision = await bridge.storeSave(revision, payload)
          lastSaved = payload
          if (volatile) { volatile = false; notice('') }
        } catch (err) {
          console.error('store_save failed', err)
          notice('无法保存到本机，请在关闭前导出 TXT。')
          break
        }
      }
    } finally { flushing = false }
  }
  // Keep an already-loaded SQLite snapshot from being written back unchanged.
  if (bridge.native && opts.initial) lastSaved = JSON.stringify(s)

  /* ───────────────────────── art helpers ───────────────────────── */

  function draw(canvas: HTMLCanvasElement, img: Sheet, palette: RGB[] = Ink.palette()): void {
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.putImageData(new ImageData(Ink.rgba(img, palette), img.w, img.h), 0, 0)
  }
  function tile(sprite: Sheet): HTMLCanvasElement {
    const el = document.createElement('canvas'); el.width = sprite.w; el.height = sprite.h
    el.setAttribute('aria-hidden', 'true'); draw(el, sprite); return el
  }
  function icon(el: Element | null, name: string): void { (el as HTMLElement).replaceChildren(tile(Small.icon(name))) }

  let speechTimer: ReturnType<typeof setTimeout> | undefined
  let smiling: boolean | string = false
  function say(msg: string, smile: boolean | string = false): void {
    clearTimeout(speechTimer); smiling = smile; $('speech').textContent = msg; $('speech').hidden = false
    speechTimer = setTimeout(() => { $('speech').hidden = true; smiling = false; paint() }, 2300)
  }

  const exit = document.createElement('button')
  exit.id = 'exit'; exit.setAttribute('aria-label', '退出小窗'); exit.innerHTML = '<i data-art="back"></i>'
  $('acts').append(exit)
  document.querySelectorAll<HTMLElement>('i[data-art]').forEach(i => icon(i, i.dataset.art!))
  draw($<HTMLCanvasElement>('logo'), Small.logo())
  for (const c in cities) $<HTMLSelectElement>('city').append(new Option(c, c))

  /* ───────────────────────── desk & scene ───────────────────────── */

  let audio: AudioContext | null = null
  let volumeNode: GainNode | null = null
  let animate: ReturnType<typeof setInterval> | undefined
  let frame = 0
  let composer: ((n: number, writing?: boolean, smile?: boolean | string) => Sheet) | undefined
  let pal: RGB[] = Ink.palette()
  let sceneKey = ''
  let lastDigits = '', lastDay = '', networkStatus = '', nextFetch = 0, fetching = false
  let weatherRequest: AbortController | undefined
  const running = (): boolean => !!s.active && s.active.deadlineMs !== null

  function outdoors(now: number): void {
    const a = s.settings, date = new Date(now), hm = a.time === 'manual' ? a.manual : C.pad(date.getHours()) + ':' + C.pad(date.getMinutes())
    const hr = +hm.slice(0, 2)
    const time: TimeOfDay = hr < 5 || hr >= 19 ? 'night' : hr < 8 ? 'dawn' : hr < 17 ? 'day' : 'dusk'
    const cached = s.cache?.city === a.city ? s.cache : null
    const w: SceneWeather = a.weather === 'auto' ? cached?.weather || 'clear' : a.weather
    const info = a.weather === 'auto' ? a.city + (networkStatus ? ' · ' + networkStatus : '') + ' · ' : ''
    const desc = info + labels[w] + '  ' + hm
    if ($('skytext').textContent !== desc) {
      $('skytext').textContent = desc; icon($('sky').firstElementChild, time === 'night' && w === 'clear' ? 'moon' : w)
    }
    if (sceneKey !== time + w) {
      sceneKey = time + w; composer = Studio.composer(time, w); pal = Studio.palette(time, w); paint()
    }
    if (a.weather === 'auto' && !document.hidden && !fetching && now >= nextFetch && (!cached || now - cached.at >= 1800000)) void live(a.city)
  }

  async function live(city: string): Promise<void> {
    if (fetching) return
    fetching = true; networkStatus = '更新中'; $('network').textContent = '更新中'
    const req = new AbortController(); weatherRequest = req
    const stop = setTimeout(() => req.abort(), 8000)
    try {
      const [lat, lon] = cities[city]!
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current=weather_code'
      const r = await fetch(url, { signal: req.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!r.ok) throw Error('offline')
      const json = await r.json() as { current?: { weather_code?: unknown } }
      const code = json.current?.weather_code
      if (!Number.isInteger(code)) throw Error('bad code')
      const c = code as number
      s.cache = { city, at: Date.now(), code: c, weather: C.weather(c) }; networkStatus = ''; persist()
    } catch { networkStatus = s.cache?.city === city ? '缓存' : '离线' }
    finally {
      clearTimeout(stop); fetching = false; nextFetch = Date.now() + 300000
      if (s.settings.city !== city || s.settings.weather !== 'auto') { nextFetch = 0; networkStatus = '' }
      $('network').textContent = netText(); outdoors(Date.now())
    }
  }
  function netText(): string {
    return networkStatus || (s.cache ? '上次更新 · ' + s.cache.city + ' ' + new Date(s.cache.at).toLocaleString('zh-CN') : '尚未联网')
  }

  function paint(): void {
    if (!composer || document.hidden || page !== 'desk') return
    const still = s.settings.motion === 'off'
    draw($<HTMLCanvasElement>('scene'), composer(still ? 0 : frame, running() && s.phase === 'focus', still ? false : smiling), pal)
  }
  function motion(): void {
    clearInterval(animate); paint()
    if (page !== 'desk' || document.hidden || s.settings.motion === 'off') return
    const step = s.settings.motion === 'low' ? 2 : 1
    animate = setInterval(() => { frame = (frame + step) % 384; paint() }, 125 * step)
  }

  function stats(now: number): void {
    lastDay = C.day(now)
    const d = new Date(now)
    $('date').textContent = lastDay.slice(5).replace('-', ' / ') + ' 周' + '日一二三四五六'[d.getDay()]
    const todayRows = s.records.filter(r => r.localDate === lastDay && r.phase === 'focus')
    $('summary').textContent = '今日 ' + todayRows.filter(r => r.status === 'completed').length + ' 轮 · ' + Math.floor(todayRows.reduce((acc, r) => acc + r.actualMs, 0) / 60000) + ' 分钟'
    const n = C.sum(s) % 4
    $('seeds').replaceChildren(...[0, 1, 2, 3].map(k => { const t = tile(Small.logo()); if (k >= n) t.className = 'unripe'; return t }))
    $('round').textContent = '再专注 ' + (4 - n) + ' 轮长休息'
  }

  function clockUI(): void {
    const wall = s.clock === 'wall'
    document.body.classList.toggle('wall', wall)
    document.querySelectorAll<HTMLElement>('[data-clock]').forEach(el => el.setAttribute('aria-pressed', String(s.clock === el.dataset.clock)))
    $('wallPlan').textContent = s.plans.find(p => p.day === C.day(Date.now()) && !p.done && !p.deleted)?.title || '查看今天的计划  →'
  }
  document.querySelectorAll<HTMLElement>('[data-clock]').forEach(el => { el.onclick = () => { s.clock = el.dataset.clock as 'timer' | 'wall'; clockUI(); persist(); tick() } })

  function timerUI(): void {
    clockUI()
    for (const el of document.querySelectorAll<HTMLElement>('[data-phase]')) el.setAttribute('aria-pressed', String(el.dataset.phase === s.phase))
    const task = $<HTMLInputElement>('task')
    task.readOnly = !!s.active || s.phase !== 'focus'
    task.value = s.phase === 'focus' ? s.task : ''
    task.placeholder = s.phase === 'focus' ? '写下这一轮的小目标' : '放松眼睛，看看窗外'
    $('start').lastElementChild!.textContent = running() ? '暂停' : (s.active ? '继续' : '开始') + C.phaseName[s.phase]
    icon($('start').firstElementChild, running() ? 'pause' : 'play')
    stats(Date.now()); paint()
  }

  /* ───────────────────────── notifications (device-local opt-in) ───────────────────────── */

  let notifyEnabled = false
  try { notifyEnabled = localStorage.getItem(NOTIFY_KEY) === '1' } catch { /* storage may be unavailable */ }
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined
  let deadlineKey = ''

  function scheduleDeadline(): void {
    const a = s.active
    if (!notifyEnabled || !a || a.deadlineMs === null) { clearTimeout(deadlineTimer); deadlineKey = ''; return }
    const key = a.id + ':' + a.deadlineMs
    if (deadlineKey === key) return
    clearTimeout(deadlineTimer); deadlineKey = key
    const delay = Math.max(0, a.deadlineMs - Date.now()) + 30
    if (delay > 2147483000) return
    deadlineTimer = setTimeout(() => { deadlineKey = ''; tick() }, delay)
  }
  async function announceDone(r: RecordEntry): Promise<void> {
    if (!notifyEnabled) return
    const title = r.phase === 'focus' ? '专注完成' : C.phaseName[r.phase] + '结束'
    const body = r.phase === 'focus' ? (r.task ? '《' + r.task + '》这一轮结束了，休息一下吧。' : '这一轮结束了，休息一下吧。') : '准备好后，回到书桌开始下一轮专注。'
    const sent = await bridge.notify(title, body)
    if (!sent) console.info('notification permission not granted; in-app notice only')
  }
  async function setNotify(on: boolean): Promise<void> {
    if (on) {
      const granted = await bridge.requestNotifications()
      if (!granted) { notifyEnabled = false; $<HTMLInputElement>('notify').checked = false; notice('系统未授予通知权限，到点时仍在应用内提示。') }
      else notifyEnabled = true
    } else notifyEnabled = false
    try { localStorage.setItem(NOTIFY_KEY, notifyEnabled ? '1' : '0') } catch { /* non-fatal */ }
    scheduleDeadline()
  }

  /* ───────────────────────── ticking ───────────────────────── */

  function tick(): void {
    const now = Date.now()
    const activeBefore = s.active
    if (C.finish(s, now)) {
      const entry = activeBefore ? s.records.find(r => r.id === activeBefore.id) : undefined
      persist(); timerUI(); say(s.phase === 'focus' ? '休息好了，下一轮见。' : '这段时间，辛苦啦。', 'joy')
      if (!$('confirm').hidden) $<HTMLDialogElement>('modal').close()
      if (page !== 'desk') { renderPage(); notice('计时已结束。回到书桌即可开始下一段。') }
      if (s.settings.motion === 'off') paint()
      if (entry?.status === 'completed') void announceDone(entry)
    }
    const left = Math.ceil(C.remaining(s, now) / 1000), text = C.pad(Math.floor(left / 60)) + ':' + C.pad(left % 60)
    const d = new Date(now), wall = s.clock === 'wall', digits = wall ? C.pad(d.getHours()) + ':' + C.pad(d.getMinutes()) : text
    if (wall) {
      $('wallDate').textContent = d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日   星期' + '日一二三四五六'[d.getDay()]
      $('ongoing').textContent = s.active ? C.phaseName[s.phase] + (running() ? ' 进行中  ' : ' 已暂停  ') + text : '本地时间  ·  ' + C.pad(d.getSeconds()) + ' 秒'
    }
    if (digits !== lastDigits) { draw($<HTMLCanvasElement>('count'), Small.digits(digits)); $('count').setAttribute('aria-label', digits); lastDigits = digits }
    if (C.day(now) !== lastDay) { stats(now); clockUI(); if (page !== 'desk') renderPage() }
    outdoors(now)
    scheduleDeadline()
  }
  function changed(): void { persist(); timerUI(); tick() }

  /* ───────────────────────── desk controls ───────────────────────── */

  $('start').onclick = () => { C.toggle(s, Date.now()); changed() }
  $<HTMLInputElement>('task').oninput = e => { s.task = (e.target as HTMLInputElement).value; s.planId = null; persist() }
  document.querySelectorAll<HTMLElement>('[data-phase]').forEach(b => {
    b.onclick = () => {
      tick(); if (s.active) return say('先结束这一轮，再换模式。')
      s.phase = b.dataset.phase as AppState['phase']; changed()
    }
  })

  function panel(id: PanelId | '', title: string): void {
    for (const k of ['transfer', 'editor', 'pickPlan', 'prefs', 'confirm'] as const) $(k).hidden = k !== id
    $('title').textContent = title
    const modal = $<HTMLDialogElement>('modal')
    if (!modal.open) modal.showModal()
    modal.scrollTop = 0
  }
  $('reset').onclick = () => { tick(); if (s.active) panel('confirm', '结束这一轮？'); else say('已经准备好了。') }
  $('stop').onclick = () => { C.finish(s, Date.now(), true); $<HTMLDialogElement>('modal').close(); changed() }
  $('close').onclick = () => $<HTMLDialogElement>('modal').close()

  function fields(): void {
    $<HTMLInputElement>('manual').hidden = $<HTMLSelectElement>('time').value === 'real'
    $('net').hidden = $<HTMLSelectElement>('weather').value !== 'auto'
    $('network').textContent = netText()
    $<HTMLButtonElement>('refresh').disabled = $<HTMLSelectElement>('city').value !== s.settings.city || s.settings.weather !== 'auto'
  }
  for (const k of ['time', 'weather', 'city']) $(k).onchange = fields
  $('refresh').onclick = () => { void live(s.settings.city) }
  $('settings').onclick = $('sky').onclick = () => {
    for (const [k, v] of Object.entries(s.settings)) ($(k) as HTMLInputElement).value = String(v)
    $<HTMLInputElement>('notify').checked = notifyEnabled
    fields(); panel('prefs', '偏好设置')
  }
  $('save').onclick = () => {
    const a: Settings = { ...s.settings }
    for (const k of Object.keys(a) as (keyof Settings)[]) {
      const field = $(k) as HTMLInputElement | HTMLSelectElement
      if (!field.value && k === 'manual' && $<HTMLSelectElement>('time').value === 'real') continue
      if (!field.value || !field.reportValidity()) { field.focus(); return }
      const cur = a[k]
      ;(a as unknown as Record<string, unknown>)[k] = typeof cur === 'number' ? Number(field.value) : field.value
    }
    if (a.weather !== s.settings.weather || a.city !== s.settings.city) { weatherRequest?.abort(); nextFetch = 0; networkStatus = '' }
    s.settings = a; if (volumeNode && audio) volumeNode.gain.value = a.volume * .001
    const wantNotify = $<HTMLInputElement>('notify').checked
    $<HTMLDialogElement>('modal').close(); changed(); motion()
    if (wantNotify !== notifyEnabled) void setNotify(wantNotify)
  }

  let hello = 0
  $('picture').onclick = (e: MouseEvent) => {
    const rect = $('picture').getBoundingClientRect()
    const cat = !!e.detail && e.clientX - rect.left < rect.width * .21 && e.clientY - rect.top > rect.height * .50
    const phrases: [string, string][] = [['再写一行就好。', 'wink'], ['听到窗外的声音了吗？', 'listen'], ['嗯，今天也有进步。', 'joy'], ['让我偷看一下时间。', 'look']]
    const [msg, action] = cat ? ['嘘，它刚睡着。', 'cat'] : phrases[hello++ % phrases.length]!
    say(msg, action); paint()
  }

  /* ───────────────────────── mini companion window ───────────────────────── */

  let pinned = false
  function syncPin(): void {
    const btn = $('pin'), label = pinned ? '取消置顶' : '小窗置顶'
    btn.setAttribute('aria-pressed', String(pinned)); btn.title = label; btn.setAttribute('aria-label', label)
  }
  function compact(on: boolean): void {
    if (on) go('desk')
    document.body.classList.toggle('compact', on)
    document.body.classList.toggle('native-mini', on && bridge.desktop)
    if (bridge.desktop) {
      if (!on) { pinned = false; syncPin() }
      void bridge.setMini(on).catch(err => console.error('set_mini failed', err))
    }
  }
  $('mini').onclick = () => compact(true)
  exit.onclick = () => compact(false)
  $('pin').onclick = () => { pinned = !pinned; syncPin(); void bridge.setPinned(pinned).catch(err => console.error('set_pinned failed', err)) }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$<HTMLDialogElement>('modal').open) compact(false) })
  bridge.onTray((command: TrayCommand) => { compact(command === 'mini') })

  /* ───────────────────────── export / import ───────────────────────── */

  $('export').onclick = async () => {
    tick()
    const now = Date.now()
    const text = C.txt(s, now, { soundEnabled: !!audio, compact: document.body.classList.contains('compact'), sceneKey })
    const filename = '此刻 与你-' + C.day(now) + '-' + now + '.txt'
    const outcome = await bridge.exportText(filename, text)
    if (outcome === 'failed') $('mergeMsg').textContent = '导出失败，请检查存储权限或剩余空间。'
    else if (outcome === 'cancelled') $('mergeMsg').textContent = '已取消导出。'
    else if (outcome === 'shared') $('mergeMsg').textContent = '已打开系统分享，请选择保存位置。'
    else $('mergeMsg').textContent = '已导出：' + filename
  }

  function silence(): void {
    const old = audio
    if (old && volumeNode) { volumeNode.gain.linearRampToValueAtTime(0, old.currentTime + .12); setTimeout(() => { void old.close() }, 160) }
    audio = null; volumeNode = null
    $('audiotext').textContent = '白噪音 · 关'; icon($('audio').firstElementChild, 'mute')
  }
  $('audio').onclick = async () => {
    if (audio) { silence(); return }
    try {
      const ctx = new AudioContext(); audio = ctx
      const clip = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), samples = clip.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      const sound = ctx.createBufferSource(); sound.buffer = clip; sound.loop = true
      const gain = ctx.createGain(); gain.gain.value = 0; sound.connect(gain).connect(ctx.destination); volumeNode = gain
      await ctx.resume(); if (ctx !== audio) return
      sound.start(); gain.gain.linearRampToValueAtTime(s.settings.volume * .001, ctx.currentTime + .3)
      $('audiotext').textContent = '白噪音 · 开'; icon($('audio').firstElementChild, 'sound')
    } catch { silence(); say('本设备暂时无法播放声音。') }
  }

  let ticker: ReturnType<typeof setInterval> | undefined
  function visibility(): void {
    clearInterval(ticker)
    if (document.hidden) silence()
    else { tick(); ticker = setInterval(tick, 500) }
    motion()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', () => { silence(); clearInterval(animate); clearInterval(ticker) })
  window.addEventListener('pageshow', visibility)

  /* ═════════════════════════ pages ═════════════════════════ */

  const todayDate = (): string => C.day(Date.now())
  let chosen = todayDate(), filter: 'open' | 'today' | 'done' | 'all' = 'open', query = '', span: 7 | 30 = 7
  let editing: { key: 'plans' | 'notes'; entry: Plan | Note | null } | null = null
  let inbox: Incoming | null = null
  let limit = 12

  const D = (d: string): Date => new Date(d + 'T12:00:00')
  function step(d: string, n: number): string { const a = D(d); a.setDate(a.getDate() + n); return C.day(a.getTime()) }
  function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag)
    if (cls) el.className = cls
    if (text !== undefined) el.textContent = text
    return el
  }
  function b(label: string, click: (e: MouseEvent) => void, cls = ''): HTMLButtonElement { const el = node('button', cls, label); el.onclick = click; return el }
  function row(...parts: (Node | string)[]): HTMLDivElement { const el = node('div', 'flow'); el.append(...parts); return el }
  const show = (d: string): string => d.slice(5).replace('-', ' / ')
  const duration = (ms: number): string => ms >= 60000 ? Math.floor(ms / 60000) + ' 分钟' : Math.floor(ms / 1000) + ' 秒'
  const total = (rs: RecordEntry[]): number => rs.reduce((a, r) => a + r.actualMs, 0)
  const focused = (rs: RecordEntry[]): RecordEntry[] => rs.filter(r => r.phase === 'focus')
  const complete = (rs: RecordEntry[]): number => rs.filter(r => r.status === 'completed').length
  const currentPlans = (): Plan[] => s.plans.filter(e => !e.deleted)
  const currentNotes = (): Note[] => s.notes.filter(e => !e.deleted)
  const planned = (): Plan[] => currentPlans().sort((a, b) => a.day.localeCompare(b.day) || Number(a.done) - Number(b.done) || b.updatedAt - a.updatedAt)

  function go(next: Page): void {
    page = next; limit = 12
    if (next === 'calendar') chosen = todayDate()
    $('sheet').hidden = page !== 'desk'; $('pages').hidden = page === 'desk'
    document.querySelectorAll<HTMLElement>('nav button').forEach(el => el.setAttribute('aria-current', el.dataset.page === page ? 'page' : 'false'))
    window.scrollTo(0, 0); timerUI(); motion(); renderPage()
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-page]')) button.onclick = () => go(button.dataset.page as Page)
  $('wallPlan').onclick = () => go('calendar')

  function renderPage(): void {
    const root = $('pages'); root.replaceChildren()
    if (page === 'desk') return
    const info: Record<Exclude<Page, 'desk'>, [string, string]> = { calendar: ['日历', 'MONTHLY'], plans: ['学习计划', 'PLANNER'], notes: ['笔记', 'NOTEBOOK'], history: ['学习记录', 'STUDY LOG'] }
    const heading = node('div', 'sectionHead'), head = row(node('h1', '', info[page][0]), node('small', '', info[page][1]))
    heading.append(head); root.append(heading)
    if (page === 'calendar') calendar(root, heading)
    else if (page === 'plans') plans(root, heading)
    else if (page === 'notes') notes(root, heading)
    else historyPage(root, heading)
  }

  function change(key: 'plans' | 'notes', data: Draft<Plan> | Draft<Note>): boolean {
    const last = s[key].slice()
    Exchange.change<Plan & Note>(s[key] as unknown as (Plan & Note)[], data as unknown as Draft<Plan & Note>)
    if (!persist()) {
      ;(s as unknown as Record<string, unknown[]>)[key] = last
      alert('存储空间不足。请先备份，清理空间后再保存。'); return false
    }
    if (key === 'plans' && data.id && data.id === s.planId && !s.active) {
      if (data.deleted) s.planId = null
      else s.task = data.title ?? s.task
      persist()
    }
    timerUI(); renderPage(); return true
  }

  function edit(key: 'plans' | 'notes', entry: Plan | Note | null = null, day = todayDate()): void {
    editing = { key, entry }
    const plan = key === 'plans'
    const dayInput = $<HTMLInputElement>('entryDay')
    dayInput.value = entry?.day || day
    $<HTMLInputElement>('entryTitle').value = entry?.title || ''; $<HTMLInputElement>('entryTitle').maxLength = plan ? 56 : 100
    $('entryLabel').textContent = plan ? '计划内容' : '标题'
    $<HTMLInputElement>('entryTitle').placeholder = plan ? '例：整理物理错题' : '给笔记起个名字'
    $<HTMLInputElement>('entryTitle').setCustomValidity('')
    $('goalField').hidden = !plan; $<HTMLInputElement>('target').disabled = !plan; $<HTMLInputElement>('target').value = String((entry as Plan | null)?.target || 1)
    $('bodyField').hidden = plan; $<HTMLTextAreaElement>('body').value = (entry as Note | null)?.body || ''
    $('remove').hidden = !entry
    panel('editor', (entry ? '编辑' : '新建') + (plan ? '计划' : '笔记'))
    $<HTMLInputElement>('entryTitle').focus()
  }
  $<HTMLInputElement>('entryTitle').oninput = () => $<HTMLInputElement>('entryTitle').setCustomValidity('')
  $<HTMLFormElement>('editor').onsubmit = e => {
    e.preventDefault()
    if (!editing) return
    const { key, entry } = editing, title = $<HTMLInputElement>('entryTitle').value.trim()
    if (!title) { $<HTMLInputElement>('entryTitle').setCustomValidity('请输入内容'); $<HTMLInputElement>('entryTitle').reportValidity(); return }
    const day = $<HTMLInputElement>('entryDay').value
    let item: Draft<Plan> | Draft<Note>
    if (key === 'plans') {
      const prev = entry as Plan | null
      item = { ...(prev ?? {}), title, day, done: !!prev?.done, target: +$<HTMLInputElement>('target').value }
      filter = 'all'
    } else {
      const prev = entry as Note | null
      item = { ...(prev ?? {}), title, day, body: $<HTMLTextAreaElement>('body').value, pin: !!prev?.pin }
      query = ''
    }
    if (page === 'calendar') chosen = day
    if (change(key, item)) $<HTMLDialogElement>('modal').close()
  }
  $('remove').onclick = () => {
    if (confirm('确认删除这条内容？下一次合并 TXT 时也会带上删除标记。')) {
      const { key, entry } = editing!
      const removed: Draft<Plan> | Draft<Note> = key === 'plans'
        ? { ...(entry as Plan), deleted: true, title: '' }
        : { ...(entry as Note), deleted: true, title: '', body: '' }
      if (change(key, removed)) $<HTMLDialogElement>('modal').close()
    }
  }

  function choosePlan(p: Plan): void {
    tick()
    if (s.active) { $<HTMLDialogElement>('modal').close(); go('desk'); say('本轮结束后再选计划吧。'); return }
    s.planId = p.id; s.task = p.title; s.phase = 'focus'; s.clock = 'timer'
    $<HTMLDialogElement>('modal').close(); go('desk'); changed()
  }
  $('pick').onclick = () => {
    if (s.active) return say('本轮的任务已固定。')
    const list = $('pickPlan'); list.replaceChildren()
    for (const p of planned().filter(p => !p.done)) list.append(b(p.day + '  ' + p.title, () => choosePlan(p), 'pickRow'))
    list.append(b('新建计划', () => edit('plans'), 'bordered'))
    panel('pickPlan', '选择本轮计划')
  }

  function planLine(p: Plan): HTMLDivElement {
    const n = complete(focused(s.records).filter(r => r.planId === p.id))
    const el = node('div', 'item' + (p.done ? ' checked' : '')), title = b(p.title, () => edit('plans', p), 'itemTitle')
    const box = b(p.done ? '✓' : '', () => { change('plans', { ...p, done: !p.done }) }, 'tick')
    box.setAttribute('aria-label', (p.done ? '重新打开 ' : '标记完成 ') + p.title)
    const text = node('div', 'info'), status = !p.done && p.day < todayDate() ? '已过期 · ' : ''
    text.append(title, node('small', '', status + p.day + '  /  ' + n + ' / ' + p.target + ' 轮'))
    el.append(box, text)
    if (!p.done) el.append(b('去专注', () => choosePlan(p), 'textbtn'))
    el.append(b('编辑', () => edit('plans', p), 'quiet'))
    return el
  }

  function options<T extends string | number>(choices: [T, string][], value: T, action: (v: T) => void): HTMLDivElement {
    const opt = node('div', 'options')
    for (const [v, label] of choices) { const button = b(label, () => action(v)); button.setAttribute('aria-pressed', String(v === value)); opt.append(button) }
    return opt
  }
  function empty(root: HTMLElement, msg: string): void { root.append(node('p', 'empty', msg)) }

  function plans(root: HTMLElement, heading: HTMLElement): void {
    heading.append(b('＋ 新计划', () => edit('plans'), 'dark'))
    const all = planned(), list = all.filter(p => filter === 'all' || (filter === 'open' ? !p.done : filter === 'today' ? p.day === todayDate() : p.done))
    root.append(options<string>([['open', '待办 ' + all.filter(p => !p.done).length], ['today', '今天'], ['done', '已完成'], ['all', '全部']], filter, x => { filter = x as typeof filter; renderPage() }))
    if (!list.length) empty(root, filter === 'open' ? '今天想从哪件事开始？写一条计划，估一估需要几轮专注。' : '还没有符合条件的计划。')
    else for (const p of list) root.append(planLine(p))
  }

  function noteLine(n: Note): HTMLElement {
    const box = node('article', 'note')
    const open = (): void => edit('notes', n)
    box.append(row(node('small', '', n.day), b(n.pin ? '取消置顶' : '置顶', () => { change('notes', { ...n, pin: !n.pin }) }, n.pin ? 'textbtn' : 'quiet')), b(n.title, open, 'itemTitle'), node('p', 'excerpt', n.body || '…'))
    return box
  }

  function notes(root: HTMLElement, heading: HTMLElement): void {
    heading.append(b('＋ 新笔记', () => edit('notes'), 'dark'))
    const input = node('input', 'search'); input.type = 'search'; input.placeholder = '搜索标题和正文'; input.value = query; input.setAttribute('aria-label', '搜索笔记')
    const grid = node('div', 'noteGrid')
    function update(): void {
      grid.replaceChildren()
      const rows = currentNotes().filter(n => (n.title + ' ' + n.body).toLowerCase().includes(query.toLowerCase())).sort((a, b) => Number(b.pin) - Number(a.pin) || b.updatedAt - a.updatedAt)
      if (!rows.length) empty(grid, query ? '没找到匹配的笔记。' : '把今天的发现写下来。')
      for (const n of rows) grid.append(noteLine(n))
    }
    input.oninput = () => { query = input.value; update() }; root.append(input, grid); update()
  }

  function calendar(root: HTMLElement, heading: HTMLElement): void {
    const first = chosen.slice(0, 7) + '-01', month = D(first)
    function move(n: number): void { const a = D(first); a.setMonth(a.getMonth() + n); chosen = C.day(a.getTime()); renderPage() }
    const prev = b('←', () => move(-1)), next = b('→', () => move(1))
    prev.setAttribute('aria-label', '上个月'); next.setAttribute('aria-label', '下个月')
    heading.append(b('回到今天', () => { chosen = todayDate(); renderPage() }, 'bordered'))
    const spread = node('div', 'spread'), left = node('div', 'month'), day = node('div', 'day')
    const bar = row(prev, node('strong', '', month.getFullYear() + ' 年 ' + (month.getMonth() + 1) + ' 月'), next)
    left.append(bar)
    const g = node('div', 'calendar')
    for (const c of '一二三四五六日') g.append(node('small', '', c))
    const start = step(first, -((month.getDay() + 6) % 7))
    const planRows = currentPlans(), noteRows = currentNotes(), records = focused(s.records)
    const ms = new Map<string, number>()
    for (const r of records) ms.set(r.localDate, (ms.get(r.localDate) || 0) + r.actualMs)
    for (let i = 0; i < 42; i++) {
      const d = step(start, i), pn = planRows.filter(p => p.day === d), nn = noteRows.filter(n => n.day === d)
      const el = b(String(+d.slice(8)), () => { chosen = d; renderPage() }, 'dayNum' + (d === todayDate() ? ' today' : '') + (d.slice(0, 7) !== first.slice(0, 7) ? ' outside' : ''))
      el.setAttribute('aria-pressed', String(d === chosen))
      el.setAttribute('aria-label', d + ' 专注 ' + duration(ms.get(d) || 0) + ' 计划 ' + pn.length + ' 笔记 ' + nn.length)
      const dots = node('span', 'dots')
      for (const [on, cl] of [[ms.get(d), 'focusDot'], [pn.length, 'planDot'], [nn.length, 'noteDot']] as [unknown, string][]) if (on) dots.append(node('i', cl))
      el.append(dots); g.append(el)
    }
    left.append(g)
    const legend = row()
    for (const [cls, t] of [['focusDot', '专注'], ['planDot', '计划'], ['noteDot', '笔记']]) legend.append(row(node('i', cls), node('small', '', t)))
    legend.classList.add('legend'); left.append(legend)
    const selected = records.filter(r => r.localDate === chosen)
    day.append(node('h2', '', show(chosen) + '  周' + '日一二三四五六'[D(chosen).getDay()]), node('p', '', duration(total(selected)) + ' · 完成 ' + complete(selected) + ' 轮'))
    for (const [k, name, rows] of [['plans', '计划', planRows], ['notes', '笔记', noteRows]] as const) {
      day.append(row(node('h3', '', name), b('＋ ' + name, () => edit(k, null, chosen), 'textbtn')))
      const list = rows.filter(x => x.day === chosen)
      if (!list.length) empty(day, '这一天没有' + name + '。')
      list.forEach(x => day.append(k === 'plans' ? planLine(x as Plan) : noteLine(x as Note)))
    }
    if (selected.length) { day.append(node('h3', '', '专注明细')); selected.slice().reverse().forEach(x => day.append(record(x))) }
    spread.append(left, day); root.append(spread)
  }

  function record(r: RecordEntry): HTMLDivElement {
    const el = node('div', 'log'), d = new Date(r.endedAt)
    el.append(row(node('strong', '', r.task || C.phaseName[r.phase]), node('span', '', duration(r.actualMs))), node('small', '', r.localDate + '  ' + C.pad(d.getHours()) + ':' + C.pad(d.getMinutes()) + '  ·  ' + C.phaseName[r.phase] + ' · ' + (r.status === 'completed' ? '完成' : '中止') + ' · 暂停 ' + r.pauses + ' 次'))
    return el
  }

  function historyPage(root: HTMLElement, heading: HTMLElement): void {
    heading.append(b('导入 / 导出', transfer, 'bordered'))
    const all = focused(s.records), now = todayDate(), days = Array.from({ length: span }, (_, i) => step(now, i - span + 1))
    const list = all.filter(r => r.localDate >= days[0]! && r.localDate <= now)
    const sums = days.map(d => total(list.filter(r => r.localDate === d))), goal = s.settings.goal
    const main = node('div', 'report'), overview = node('div', 'overview')
    const picture = node('canvas'); picture.width = 238; picture.height = 178; draw(picture, Studio.layers.girl(5).crop(37, 0, 238, 178), Studio.palette())
    let streak = 0
    const active = new Set(all.filter(x => x.actualMs > 0).map(x => x.localDate))
    for (let d = active.has(now) ? now : step(now, -1); active.has(d); d = step(d, -1)) streak++
    const headline = node('div', 'headline')
    const todayMs = sums[sums.length - 1] ?? 0
    headline.append(node('small', '', '今日专注  /  目标 ' + goal + ' 分钟'), node('h2', '', duration(todayMs)))
    const line = node('div', 'goalBar')
    const progress = node('div'); progress.style.width = Math.min(todayMs / 600 / goal, 100) + '%'; line.append(progress)
    headline.append(line, node('small', '', '连续学习 ' + streak + ' 天  ·  累计 ' + duration(total(all))))
    overview.append(picture, headline); main.append(overview)
    const statsBox = node('div', 'numbers')
    for (const [a, z] of [['近 ' + span + ' 天专注', duration(total(list))], ['完成番茄', complete(list) + ' 轮'], ['学习天数', sums.filter(Boolean).length + ' 天'], ['达标天数', sums.filter(t => t >= goal * 60000).length + ' 天']] as [string, string][]) {
      const el = node('div'); el.append(node('small', '', a), node('strong', '', z)); statsBox.append(el)
    }
    main.append(statsBox); root.append(main)
    const split = node('div', 'report trend'), plot = node('div'), side = node('div')
    plot.append(row(node('h2', '', '专注趋势'), options<number>([[7, '7 天'], [30, '30 天']], span, v => { span = v === 30 ? 30 : 7; renderPage() })))
    const graph = node('div', 'bars'), max = Math.max(60000, ...sums), detail = node('p', 'barCaption', show(now) + '  ·  ' + duration(todayMs))
    days.forEach((d, i) => {
      const mark = b('', () => { go('calendar'); chosen = d; renderPage() })
      const legend = show(d) + '  ·  ' + duration(sums[i] ?? 0)
      mark.onfocus = mark.onmouseenter = () => { detail.textContent = legend }; mark.setAttribute('aria-label', legend + ' 查看当日')
      const fill = node('span', i === days.length - 1 ? 'endbar' : '')
      fill.style.height = Math.max(sums[i] ? 4 : 1, (sums[i] ?? 0) / max * 100) + '%'
      mark.append(fill, node('small', '', span === 7 || i % 6 === 0 || i === 29 ? d.slice(8) : ''))
      graph.append(mark)
    })
    plot.append(graph, detail)
    const bins = [0, 0, 0, 0], binLabels = ['凌晨', '上午', '下午', '晚上']
    for (const r of list) bins[Math.floor(new Date(r.startedAt).getHours() / 6)]! += r.actualMs
    side.append(node('h2', '', '学习时段'))
    bins.forEach((ms, i) => {
      const bar = node('div', 'goalBar'), fill = node('div')
      fill.style.width = ms / Math.max(total(list), 1) * 100 + '%'; bar.append(fill)
      side.append(row(node('small', '', binLabels[i]!), bar, node('small', '', duration(ms))))
    })
    split.append(plot, side); root.append(split)
    const tasks = new Map<string, number>()
    for (const r of list) tasks.set(r.task || '未命名专注', (tasks.get(r.task || '未命名专注') || 0) + r.actualMs)
    const entries = [...tasks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    if (entries.length) {
      root.append(node('h3', '', '任务用时 · 前五项'))
      for (const [name, ms] of entries) root.append(row(node('strong', '', name), node('span', '', duration(ms))))
    }
    root.append(node('h3', '', '全部记录'))
    if (!s.records.length) { empty(root, '完成第一轮专注后，这里就会留下记录。'); root.append(b('回到书桌', () => go('desk'), 'bordered')) }
    const history = s.records.slice().sort((a, b) => b.endedAt - a.endedAt)
    history.slice(0, limit).forEach(r => root.append(record(r)))
    if (history.length > limit) root.append(b('再看 12 笔', () => { limit += 12; renderPage() }, 'textbtn'))
  }

  /* ───────────────────────── TXT transfer panel ───────────────────────── */

  function transfer(): void {
    inbox = null; $<HTMLInputElement>('file').value = ''; $<HTMLInputElement>('overwrite').checked = false; $<HTMLInputElement>('appendOnly').checked = false
    $('preview').hidden = true; $('mergeMsg').textContent = ''
    panel('transfer', 'TXT 数据合并')
  }
  $('sync').onclick = transfer
  $('load').onclick = () => $<HTMLInputElement>('file').click()
  $<HTMLInputElement>('file').onchange = async () => {
    const input = $<HTMLInputElement>('file')
    const file = input.files?.[0]; if (!file) return
    $('preview').hidden = true; $('mergeMsg').textContent = '正在读取…'; inbox = null
    try {
      if (file.size > MAX_FILE_BYTES) throw Error('文件超过 12 MB，无法导入。')
      const data = Exchange.parse(await file.text())
      if (!Object.hasOwn(cities, data.settings.city)) throw Error('不支持的天气城市。')
      const m = Exchange.merge(s, data)
      const appendOnly = $<HTMLInputElement>('appendOnly')
      appendOnly.checked = false; (appendOnly.parentElement as HTMLElement).hidden = !m.changes.length
      const diff = $('diff'); diff.replaceChildren()
      for (const n of m.counts) diff.append(node('p', '', ({ records: '计时', plans: '计划', notes: '笔记' } as Record<string, string>)[n.key] + '  ＋' + n.added + '  · 更新 ' + n.changed + '  · 删除标记 ' + n.deleted + '  · 跳过 ' + n.kept))
      if (m.changes.length) {
        const details = node('details')
        details.append(node('summary', '', '查看将替换的 ' + m.changes.length + ' 条本机内容'))
        for (const { before, after } of m.changes as MergeChange[]) details.append(node('p', '', before.day + ' ' + (before.title || '已删除') + ' → ' + (after.deleted ? '删除' : after.title)))
        diff.append(details)
      }
      inbox = data; $('mergeMsg').textContent = ''; $('preview').hidden = false
    } catch (e) { $('mergeMsg').textContent = (e as Error).message }
  }
  $('accept').onclick = () => {
    if (!inbox) return
    tick()
    const overwrite = $<HTMLInputElement>('overwrite').checked
    const m = Exchange.merge(s, inbox, overwrite, $<HTMLInputElement>('appendOnly').checked), prev = s
    s = m.out
    if (!s.active && s.planId) s.task = s.plans.find(p => p.id === s.planId)?.title || s.task
    if (!persist()) { s = prev; $('mergeMsg').textContent = '存储空间不足，已放弃本次合并。'; return }
    if (overwrite) { silence(); weatherRequest?.abort(); nextFetch = 0; networkStatus = '' }
    $('preview').hidden = true; inbox = null; $<HTMLInputElement>('file').value = ''
    $('mergeMsg').textContent = '合并完成。新增 ' + m.counts.reduce((n, r) => n + r.added, 0) + ' 条，更新 ' + m.changes.length + ' 条。'
    timerUI(); tick(); motion(); renderPage()
  }

  timerUI(); visibility(); go('desk')
}
