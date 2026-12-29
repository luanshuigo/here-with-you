// The only module that knows about Tauri. Everything else talks to this Bridge.
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { save } from '@tauri-apps/plugin-dialog'
import { createChannel, isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { openUrl } from '@tauri-apps/plugin-opener'

export type PlatformKind = 'macos' | 'android' | 'ios' | 'windows' | 'linux' | 'web'
export type ExportOutcome = 'saved' | 'shared' | 'cancelled' | 'failed'
export type TrayCommand = 'show' | 'mini'

export interface StoreSnapshot { revision: number; state: unknown }

export interface Bridge {
  readonly kind: PlatformKind
  /** Running inside Tauri. */
  readonly native: boolean
  /** Desktop window can shrink into the always-on-top mini companion. */
  readonly desktop: boolean
  storeLoad(): Promise<StoreSnapshot | null>
  storeSave(revision: number, payload: string): Promise<number>
  exportText(filename: string, text: string): Promise<ExportOutcome>
  setMini(on: boolean): Promise<void>
  setPinned(pinned: boolean): Promise<void>
  openExternal(url: string): Promise<void>
  onTray(cb: (command: TrayCommand) => void): void
  /** Ask the OS for permission to post local notifications. Resolves false when refused. */
  requestNotifications(): Promise<boolean>
  notify(title: string, body: string): Promise<boolean>
}

const WEB_KEY = 'withyou-v2'
const WEB_LEGACY_KEY = 'quietdesk-v1'

function webBridge(): Bridge {
  let revision = 0
  return {
    kind: 'web',
    native: false,
    desktop: false,
    async storeLoad() {
      const raw = localStorage.getItem(WEB_KEY) || localStorage.getItem(WEB_LEGACY_KEY)
      if (!raw) return null
      return { revision, state: JSON.parse(raw) }
    },
    async storeSave(rev, payload) {
      if (rev !== revision) throw new Error('conflict')
      localStorage.setItem(WEB_KEY, payload)
      revision++
      return revision
    },
    async exportText(filename, text) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
      a.download = filename
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      return 'saved'
    },
    async setMini() { /* the web preview only toggles the compact CSS layout */ },
    async setPinned() { /* no window to pin */ },
    async openExternal(url) { window.open(url, '_blank', 'noopener') },
    onTray() { /* no tray in a browser tab */ },
    async requestNotifications() {
      try {
        if (!('Notification' in window)) return false
        if (Notification.permission === 'granted') return true
        if (Notification.permission === 'denied') return false
        return (await Notification.requestPermission()) === 'granted'
      } catch { return false }
    },
    async notify(title, body) {
      try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false
        new Notification(title, { body, silent: true })
        return true
      } catch { return false }
    },
  }
}

async function nativeBridge(): Promise<Bridge> {
  let kind: PlatformKind = 'linux'
  try {
    const reported = await invoke<string>('platform_info')
    if (reported === 'macos' || reported === 'android' || reported === 'ios' || reported === 'windows' || reported === 'linux') kind = reported
  } catch { /* older shell: fall through to linux semantics */ }
  const mobile = kind === 'android' || kind === 'ios'
  const desktop = !mobile
  let channelReady = false

  return {
    kind,
    native: true,
    desktop,
    async storeLoad() {
      const snap = await invoke<{ revision: number; payload: string } | null>('store_load')
      if (!snap) return null
      return { revision: snap.revision, state: JSON.parse(snap.payload) }
    },
    async storeSave(revision, payload) {
      return invoke<number>('store_save', { revision, payload })
    },
    async exportText(filename, text) {
      try {
        if (desktop) {
          const path = await save({ defaultPath: filename, filters: [{ name: '文本文件', extensions: ['txt'] }] })
          if (!path) return 'cancelled'
          await invoke('write_text_file', { path, content: text })
          return 'saved'
        }
        await invoke('share_text', { filename, content: text })
        return 'shared'
      } catch (err) {
        console.error('export failed', err)
        return 'failed'
      }
    },
    async setMini(on) { if (desktop) await invoke('set_mini', { mini: on }) },
    async setPinned(pinned) { if (desktop) await invoke('set_pinned', { pinned }) },
    async openExternal(url) { await openUrl(url) },
    onTray(cb) { void listen<TrayCommand>('tray://command', event => cb(event.payload)) },
    async requestNotifications() {
      try {
        let granted = await isPermissionGranted()
        if (!granted) granted = (await requestPermission()) === 'granted'
        if (granted && kind === 'android' && !channelReady) {
          await createChannel({ id: 'timer', name: '计时提醒', description: '专注或休息到点时的静默提醒', importance: 4, visibility: 1 })
          channelReady = true
        }
        return granted
      } catch (err) {
        console.warn('notification permission unavailable', err)
        return false
      }
    },
    async notify(title, body) {
      try {
        if (!(await isPermissionGranted())) return false
        sendNotification({ title, body, silent: true, ...(kind === 'android' ? { channelId: 'timer' } : {}) })
        return true
      } catch (err) {
        console.warn('notification unavailable', err)
        return false
      }
    },
  }
}

export async function createBridge(): Promise<Bridge> {
  if (!isTauri()) return webBridge()
  return nativeBridge()
}
