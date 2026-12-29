import './style.css'
import { Clockwork } from './core/timer'
import type { AppState } from './core/types'
import { createBridge } from './platform/bridge'
import { startApp } from './ui/app'

const K = 'withyou-v2'

/** Accept v1 / v2 snapshots from SQLite or the old browser storage, filling in new defaults. */
function normalize(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null
  const old = raw as Partial<AppState> & { version?: number }
  if (![1, 2].includes(old.version ?? 0) || !old.settings || !Array.isArray(old.records)) return null
  const base = Clockwork.fresh()
  return { ...base, ...old, version: 2, settings: { ...base.settings, ...old.settings } }
}

async function boot(): Promise<void> {
  const bridge = await createBridge()
  document.body.classList.add('platform-' + bridge.kind)
  if (bridge.native) document.body.classList.add('native')
  if (bridge.desktop) document.body.classList.add('native-desktop')

  let initial: AppState | null = null
  let revision = 0
  let volatile = false
  try {
    const snap = await bridge.storeLoad()
    if (snap) { initial = normalize(snap.state); revision = snap.revision }
  } catch (err) {
    console.error('store_load failed', err)
    volatile = true
  }
  if (!initial) {
    // One-time migration from the browser reference build (localStorage).
    try {
      const raw = localStorage.getItem(K) || localStorage.getItem('quietdesk-v1')
      if (raw) initial = normalize(JSON.parse(raw))
    } catch { /* nothing to migrate */ }
  }
  startApp({ initial, revision, volatile, bridge })
}

void boot()
