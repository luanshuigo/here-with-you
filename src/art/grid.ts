// 窗边日课 · All artwork is specified in integer cells. 0 is transparent.
import type { TimeOfDay, SceneWeather } from '../core/types'

export type RGB = [number, number, number]

export interface Sprite {
  a: ArrayLike<number>
  w: number
  h: number
}

export interface Sheet extends Sprite {
  a: Uint8Array
  p(x: number, y: number, c: number): void
  r(x: number, y: number, b: number, d: number, c: number): void
  l(x: number, y: number, u: number, v: number, c: number): void
  path(c: number, ...q: number[]): void
  g(c: number, ...q: number[]): void
  e(x: number, y: number, rx: number, ry: number, c: number): void
  stamp(x: number, y: number, rows: string[], map: Record<string, number>): void
  paste(s: Sprite, x?: number, y?: number): void
  crop(x: number, y: number, b: number, d: number): Sheet
}

const hex = (s: string): number[] => s.split(/\s+/).map(x => parseInt(x, 16))
const day = hex('000000 222236 30324b 454863 626282 384776 5065a0 728cc1 9cbbd5 d3e0e2 f5ead2 fff9e7 ffdbb2 f6a48a c87763 874953 b94e3e e96743 ffab54 ffd774 614155 98604e c78a60 e8ad71 fbd698 bbb69c 929687 46615a 66936c 9db85f c9d879 3e8297 5eafbc 87cfd2 a9dfe1 d3eee4 7599ab a5c2c2 d1ab95 e4cbb0')
// 0 clear / 1-4 ink / 5-9 blue / 10-15 paper, skin / 16-19 citrus / 20-24 oak / 25-30 leaf / 31-37 bay / 38-39 sand
const dusk = hex('000000 251f3b 383051 554568 866486 474170 696098 9b80ac c59db2 e4c1ba ffe1b8 fff1cb ffc99d fa9077 ca6260 8b4059 af4149 f96246 ff9a50 ffe291 55364e 92525b c87960 ed9963 ffc588 b59892 988086 56435e 876269 b58260 f9b35f 75638d a67c9b f5aa89 ffc28e ffdcb0 b57b91 d39b96 cf8c84 e9aa8a')
const night = hex('000000 18172d 21223e 34365b 50557f 2c325c 3b467a 5a669a 8187ab a8a8bf e5be97 ffe5ae ffc487 eb8d64 ad5960 703e52 bf4447 f66b48 ffb952 ffe992 3c2840 6b4050 a96552 d08b58 f8bf75 726277 514966 233052 385169 557074 91a885 303267 36467a 222850 282e59 394175 41467c 4c5593 594669 796075')
const dawn = hex('000000 242338 36354f 50506b 736b88 464a79 626a9c 8d94bd b3c6d7 e2e1dd f8e8d5 fff7e6 ffdbbc f6a896 c77e79 905365 b15055 e26b55 fda365 ffdb8d 67445c 956263 cb9080 e9b08a f7d4a9 b9acac 918c99 4d5767 728e83 a2b17c d2cf82 5f849f 82aabf a5c6db f5ccb4 ffecce 9597af b1b4cb d3a9a6 e1c3b3')

const wet = hex('000000 202337 2d3449 414c63 606f83 3c4a6b 516c92 7899b3 9fbecd cddee0 ece2d3 fff3df ffd6b4 f6a390 bb786d 854857 b45244 ef7144 ffaf60 ffda81 584251 875e58 b58367 d6aa82 f4cfa1 aea99f 879093 3c5860 587e71 879f72 b6c986 537883 738e9c 97afba a9bec6 cad5d4 72869a 92a7b2 b89c98 cabbbb')

const palettes: Record<TimeOfDay | 'wet', number[]> = { day, dawn, dusk, night, wet }

const WETNESS: Record<SceneWeather, number> = { clear: 0, cloud: .43, rain: .90, snow: .64, fog: .72, storm: 1 }

/** Blend the time-of-day palette toward the overcast "wet" palette. */
export function palette(time: TimeOfDay = 'day', weather: SceneWeather = 'clear'): RGB[] {
  let amt = WETNESS[weather] || 0
  if (time === 'night') amt *= .13
  if (time === 'dusk') amt *= .67
  return palettes[time].map((v, i) => [16, 8, 0].map(k => Math.round(((v >> k) & 255) * (1 - amt) + ((wet[i]! >> k) & 255) * amt)) as RGB)
}

export function sheet(w = 192, h = 128): Sheet {
  const a = new Uint8Array(w * h)
  function p(x: number, y: number, c: number): void { if (x >= 0 && x < w && y >= 0 && y < h) a[y * w + x] = c }
  function r(x: number, y: number, b: number, d: number, c: number): void { for (let v = y; v < y + d; v++) for (let u = x; u < x + b; u++) p(u, v, c) }
  function l(x: number, y: number, u: number, v: number, c: number): void { const z = Math.max(1, Math.abs(u - x), Math.abs(v - y)); for (let i = 0; i <= z; i++) p(x + Math.round((u - x) * i / z), y + Math.round((v - y) * i / z), c) }
  function path(c: number, ...q: number[]): void { for (let i = 2; i < q.length; i += 2) l(q[i - 2]!, q[i - 1]!, q[i]!, q[i + 1]!, c) }
  function g(c: number, ...q: number[]): void {
    const ys = q.filter((_, i) => i % 2)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const pts: number[] = []
      for (let j = 0, k = q.length - 2; j < q.length; k = j, j += 2) {
        const y0 = q[j + 1]!, y1 = q[k + 1]!
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) pts.push(Math.round(q[j]! + (y - y0) * (q[k]! - q[j]!) / (y1 - y0)))
      }
      pts.sort((a, b) => a - b); for (let i = 0; i < pts.length; i += 2) l(pts[i]!, y, pts[i + 1]!, y, c)
    }
    path(c, ...q, q[0]!, q[1]!)
  }
  function e(x: number, y: number, rx: number, ry: number, c: number): void { for (let i = -ry; i <= ry; i++) { const b = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2)); r(x - b, y + i, 2 * b + 1, 1, c) } }
  function stamp(x: number, y: number, rows: string[], map: Record<string, number>): void { rows.forEach((s, b) => [...s].forEach((t, u) => { if (t in map) p(x + u, y + b, map[t]!) })) }
  function paste(s: Sprite, x = 0, y = 0): void { for (let j = 0; j < s.a.length; j++) { const i = s.a[j]!; if (i) p(j % s.w + x, Math.floor(j / s.w) + y, i) } }
  function crop(x: number, y: number, b: number, d: number): Sheet { const t = sheet(b, d); t.paste({ a, w, h }, -x, -y); return t }
  return { w, h, a, p, r, l, path, g, e, stamp, paste, crop }
}

/** Expand an indexed sheet to RGBA bytes. Colour 0 stays fully transparent. */
export function rgba(s: Sprite, pal: RGB[] = palette()): Uint8ClampedArray<ArrayBuffer> {
  const buf = new Uint8ClampedArray(new ArrayBuffer(s.a.length * 4))
  for (let i = 0; i < s.a.length; i++) {
    const c = s.a[i]!
    if (c) {
      const j = i * 4, rgb = pal[c]!
      buf[j] = rgb[0]; buf[j + 1] = rgb[1]; buf[j + 2] = rgb[2]; buf[j + 3] = 255
    }
  }
  return buf
}

export const Ink = { sheet, palette, rgba }
