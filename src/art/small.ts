// Tiny companion sprite, editor icons and pixel numerals. Same indexed ink as the scene.
import { sheet, type Sheet } from './grid'

const icons: Record<string, string> = {
  desk: '....xxx/...x...x/..xxxxxxx/.....x/..xxxxxxx/.........../xxxxxxxxxxx/.x.......x/.x.......x/.x.......x',
  list: 'xxx..xxxxxx/x.x......../xxx......../.........../xxx..xxxxxx/x.x......../xxx......../.........../xxx..xxxxxx/x.x......../xxx',
  calendar: '..x.....x/xxxxxxxxxxx/x.x.....x.x/xxxxxxxxxxx/x.........x/x.xx.xx...x/x.........x/x.xx.xx...x/x.........x/xxxxxxxxxxx',
  graph: '.........xx/.........xx/.....xx..xx/.....xx..xx/.....xx..xx/.xx..xx..xx/.xx..xx..xx/.xx..xx..xx/.........../xxxxxxxxxxxx',
  sync: '.......x/..xxxxxxxx/.x.....x../x.........x/x.........x/..........x/x.........x/.x..x....x/..xxxxxxxx/....x',

  play: '...x/...xxx/...xxxxx/...xxxxxxx/...xxxxxxxx/...xxxxxxx/...xxxxx/...xxx/...x',
  pause: '..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx/..xxx..xxx',
  reset: '....xxxxx/..xx.....x/.xx.......x/xxx.......x/xxxx......./.........../..........x/.x........x/..x......x/...xxxxxx',
  mini: 'xxxxxxxxxxxx/x..........x/x..........x/x..........x/x.....xxxx.x/x.....xxxx.x/x.....xxxx.x/x..........x/xxxxxxxxxxxx',
  book: '.xxxx.xxxx/x....x....x/x....x....x/x....x....x/x....x....x/x....x....x/x....x....x/x....x....x/xxxxx.xxxxx/.....x',
  tune: '..xx/xxxxxxxxxxx/..xx/.......xx/xxxxxxxxxxx/.......xx/...xx/xxxxxxxxxxx/...xx',
  mute: '....x/...xx/..xxx....x.x/xxxxx.....x/xxxxx....x.x/xxxxx/..xxx/...xx/....x',
  sound: '....x.....x/...xx..x...x/..xxx...x..x/xxxxx...x..x/xxxxx...x..x/xxxxx...x..x/..xxx...x..x/...xx..x...x/....x.....x',
  close: 'x.......x/.x.....x/..x...x/...x.x/....x/...x.x/..x...x/.x.....x/x.......x',
  save: '.....x/.....x/.....x/..x..x..x/...x.x.x/....xxx/.....x/x.........x/x.........x/xxxxxxxxxxx',
  clear: '.....x/.x...x...x/..x.....x/....xxx/...x...x/xx.x...x.xx/...x...x/....xxx/..x.....x/.x...x...x/.....x',
  moon: '....xxx/...xxx/..xxx/.xxxx/.xxxx/.xxxxx/.xxxxxx...x/..xxxxxxxx/...xxxxxx/....xxxx',
  cloud: '....xxx/...x...x/..x....xxx/.x........x/x.........x/x.........x/.xxxxxxxxx',
  rain: '....xxx/...x...x/..x....xxx/.x........x/x.........x/.xxxxxxxxx//..x..x..x/.x..x..x',
  snow: '.....x/...x.x.x/.x..xxx..x/..x..x..x/...xxxxx/xx...x...xx/...xxxxx/..x..x..x/.x..xxx..x/...x.x.x/.....x',
  fog: '..xxxxxx/........./...xxxxxxx./........./xxxxxxxx./........./..xxxxxxxx',
  storm: '....xxx/...x...x/..x....xxx/.x........x/x.........x/.xxxxxxxxx/.....xx/....xx/...xxxx/....xx/....x',
  pen: '........xx/.......x.xx/......x..x/.....x..x/....x..x/...x..x/..x..x/.x..x/.xxx/xxx',
  back: '....x/...x/..x/.x/xxxxxxxxxxx/.x/..x/...x/....x',
  pin: '.....xx...../....xxxx..../...xxxxxx.../..xxxxxxxx../.....xx...../.....xx...../.....xx...../.....xx...../.....xx...../.....xx.....',
}

export function icon(k: keyof typeof icons | string, c = 1): Sheet {
  const t = sheet(12, 12), rows = icons[k]!.split('/')
  t.stamp(Math.floor((12 - Math.max(...rows.map(s => s.length))) / 2), Math.floor((12 - rows.length) / 2), rows, { x: c })
  return t
}

const nums: string[] = ['0111110/1100011/1100011/1100011/1100011/1100011/1100011/1100011/1100011/1100011/0111110', '0001100/0011100/0111100/0001100/0001100/0001100/0001100/0001100/0001100/0001100/0111111', '0111110/1100011/0000011/0000011/0000110/0001100/0011000/0110000/1100000/1100000/1111111', '1111110/0000011/0000011/0000011/0000110/0011100/0000110/0000011/0000011/1100011/0111110', '0000110/0001110/0011110/0110110/1100110/1100110/1111111/0000110/0000110/0000110/0000110', '1111111/1100000/1100000/1100000/1111110/0000011/0000011/0000011/0000011/1100011/0111110', '0011110/0110000/1100000/1100000/1111110/1100011/1100011/1100011/1100011/1100011/0111110', '1111111/0000011/0000011/0000110/0000110/0001100/0001100/0011000/0011000/0011000/0011000', '0111110/1100011/1100011/1100011/1100011/0111110/1100011/1100011/1100011/1100011/0111110', '0111110/1100011/1100011/1100011/1100011/0111111/0000011/0000011/0000011/0000110/0111100']

/** Render "25:00" style numerals into a 36 × 11 sheet. The colon is two warm-orange squares. */
export function digits(text: string): Sheet {
  const t = sheet(36, 11)
  let x = 0
  for (const v of text) {
    if (v === ':') { t.r(x, 3, 2, 2, 17); t.r(x, 7, 2, 2, 17); x += 4 }
    else { t.stamp(x, 0, nums[+v]!.split('/'), { 1: 1 }); x += 8 }
  }
  return t
}

export function logo(): Sheet {
  const t = sheet(20, 20)
  t.stamp(0, 0, [
    '.....ll....ll', '......ll..ll', '.......llll', '...lll.llll.lll', '.....llllllll', '....rrrllrrrro',
    '...rrrooooroorr', '..rroooooooooorr', '..roowwoooooooor', '..rowwooooooooor', '..rowoooooooooor',
    '..roooooooooooor', '..roooooooooooor', '..rroooooooooorr', '...rroooooooorr', '....rrrrrrrrrr', '......rrrrrr'],
    { l: 27, r: 16, o: 17, w: 11 })
  return t
}

export const Small = { icon, icons, digits, logo, nums }
