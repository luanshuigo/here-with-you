// 此刻 与你 / Here With You · a 504 × 336 room. Colour 0 = no ink.
import { sheet, rgba, palette, type Sheet, type RGB } from './grid'
import { PORTRAIT } from './character'
import type { TimeOfDay, SceneWeather } from '../core/types'

const Studio = (() => {
 const girl = sheet(300, 300)
 girl.a.set([...PORTRAIT.replace(/(.)\((\d+)\)/g, (_m: string, c: string, n: string) => c.repeat(+n)).replaceAll('|', '')].map(k => parseInt(k, 16)))
 const pos=[173,23]
 const ramp='000000 291e3a 555188 7280b7 fff2e4 ffe5db ffc3ae f18279 c7bace fffbf2 494078 b46575 423055'
 const tint: Record<TimeOfDay, string> = {day: ramp,dawn:'000000 302141 63548c 7f83bc fff4dd ffe6d8 f9bda4 f88782 d7b9c7 fffbea 53447c b7657a 493461',night:'000000 19152f 383365 4b5794 fddcae ffdbbf faab92 fc7364 b49eb7 fff2cc 30285b a5546d 362249',dusk:'000000 311936 614375 856aa4 ffe7c5 ffd5b4 f8a990 ff806e cd9fa9 fff3d5 583564 c25d6a 502345'}
 function pal(time: TimeOfDay = 'day', w: SceneWeather = 'clear'): RGB[] {
  const colors = palette(time, w)
  const lead = tint[time].split(' ').map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as RGB)
  return [...colors, ...lead.slice(1)]
 }
 // Correct small contours that disappear on a square grid.
 girl.r(114,126,2,2,9);girl.r(155,117,2,2,9);girl.r(118,132,3,1,3)
 girl.r(162,120,2,1,3)
 // Plain ivory headphone shell. The exposed cuff under the pen is solid blue.
 girl.r(204,98,13,14,4)
 girl.g(3,59,218,66,215,72,221,81,244,76,247,64,234)
 girl.a.forEach((c,i)=>{if(c)girl.a[i]=c+39})
 function face(frame = 0): Sheet {
  const t=girl.crop(0,0,300,300),{r,p,g,path}=t
  const pose=frame
  if([5,6,7].includes(frame))frame=2
  if(frame===1||frame===2){
   const closed=frame===2
   g(44,145,114,151,111,161,110,164,109,172,109,171,117,168,124,154,125,147,120)
   g(44,102,124,109,121,119,121,123,122,126,127,125,134,114,134,105,129)
   if(!closed){
    g(43,110,127,123,124,123,131,117,132);r(114,126,9,5,40);r(116,129,6,2,42)
    g(43,151,119,166,113,166,120,161,122,155,122);r(153,117,11,5,40);r(155,120,7,2,42)
   }
   for(let z=0;z<2;z++){
    let y=closed?2:0
    path(40,104,125+y+z,110,126+y+z,118,126+y+z,124,124+y+z)
    path(40,146,119+y+z,151,119+y+z,163,116+y+z,169,113+y+z,172,111+y+z)
   }
   path(40,166,116,170,116);p(106,130,40)
  }
  if(pose===4 || pose===8){
   // Eyes track the cat, then glance toward the reader.
   for(const [x,y] of [[111,126],[154,116]]){
    const d=pose===4?-3:2
    g(43,x-4,y+1,x+11,y-2,x+11,y+4,x+5,y+7,x,y+6)
    g(40,x+d,y,x+8+d,y-2,x+9+d,y+3,x+6+d,y+6,x+2+d,y+6,x+d,y+4)
    r(x+2+d,y+3,6,2,42);r(x+2+d,y,2,2,48)
   }
  }
  if(pose===5||pose===6){
   // The far eye opens first on the wink.
   if(pose===6)t.paste(girl.crop(101,119,25,16),101,119)
   for(let [x,y] of [[116,140],[160,131]])for(let i=0;i<4;i++)t.l(x+i*3,y,x+i*3+2,y-3,46)
   g(44,140,147,151,146,151,154,140,154)
   g(40,140,148,145,149,150,146,149,151,146,154,143,154)
   g(46,142,150,148,149,147,152,144,153)
  }
  if(pose===7){
   t.e(145,150,4,5,40);t.e(145,151,3,3,50);r(143,153,4,1,46)
  }
  if(frame===3||pose===8){
   r(141,148,9,4,44);path(40,141,149,144,150,148,148)
   r(151,117,2,1,48);r(163,128,2,1,46)
  }
  t.paste(wrist(16))
  return t
 }
 // Fixed sleeve; redraw the grip, pen barrel and tip against the cuff and page.
 const poses=[[0,0,0],[1,-1,-1],[2,0,0],[3,1,0],[3,-1,1],[4,0,0],[6,0,-1],[7,-2,-1],[8,-1,0],[9,0,0],[10,0,0],[11,-1,1],[11,-3,2],[7,-4,3],[3,-3,2],[0,-1,1],[0,-4,5]]
 function wrist(f: number): Sheet {
  const t=sheet(300,300),{p,r,g,path,l}=t
  const [dx,dy,angle]=poses[f]
  g(42,55,212,81,212,86,235,82,249,75,248,60,229)
  for(let i=55;i<=81;i++)for(let j=212;j<=242;j++)t.p(i,j,girl.a[j*300+i])
  g(40,55,228,67,236,75,247,62,246)
  g(40,50,254,58,245,84,246,100,258,96,282,50,280)
  g(42,42,265,50,253,65,247,59,271,53,281,43,277)
  path(40,42,266,54,266,58,268);path(40,48,256,58,259);path(40,41,274,53,275)
  g(43,56,278,96,271,100,287,56,287);r(90,280,8,8,43)
  r(92,273,7,2,40);r(47,277,9,2,40)
  if(f<16)for(let i=0;i<dx;i++)p(91+i,285-i%2,40)
  // hand is a stepped, inked sprite; don't drag background pixels
  const mask=sheet(300,300)
  mask.g(1,46,274,50,263,53,254,62,245,74,245,87,252,95,257,91,271,84,278,72,284,55,284,46,280)
  for(let y=244;y<285;y++)for(let x=45;x<96;x++){
   let c=girl.a[y*300+x]
   if(mask.a[y*300+x]&&c!==43&&c!==48)p(x+dx,y+dy,c)
  }
  const x=91+dx,y=285+dy,top=63+dx-angle
  // Slim retractable gel pen. Flat click, silver pocket clip and steel nib.
  for(let i=-2;i<=2;i++)l(top+i,y-66,x+i-4,y-11,i===-1?41:40)
  l(top-1,y-69,top,y-66,40);l(top,y-69,top+1,y-66,40)
  l(top-2,y-66,top+2,y-66,40)
  path(47,top+1,y-64,top+3,y-64,top+8,y-53)
  path(40,top+2,y-65,top+4,y-65,top+9,y-53)
  g(40,x-7,y-15,x-3,y-16,x+1,y,x-1,y)
  l(x-3,y-8,x,y-2,47);l(x-2,y-8,x,y-3,43)
  p(x,y,40)
  g(40,x-23,y-30,x-15,y-32,x-5,y-22,x-2,y-14,x-7,y-11,x-24,y-25)
  g(44,x-26,y-32,x-17,y-32,x-7,y-22,x-4,y-15,x-7,y-13,x-25,y-28)
  g(44,x-28,y-30,x-23,y-32,x-7,y-16,x-7,y-13,x-13,y-16)
  path(40,x-26,y-30,x-18,y-24,x-7,y-13)
  return t
 }
 function room(time: TimeOfDay = 'day', weather: SceneWeather = 'clear'): Sheet {
  const t=sheet(504,336),{g,path,r,l,p,e}=t
  const dark=time==='night',clear=weather==='clear',snow=weather==='snow'
  // sky, a quiet stretch of the Seto coast
  r(0,0,504,336,39);r(0,0,293,218,33);r(0,77,293,88,34)
  if(dark){
   if(clear){e(152,46,15,15,11);e(157,42,13,13,33)}
   for(let i=1;i<52;i++)p((37*i)%250,(i*i*7)%124,i%4?8:11)
  }else{
   function cloud(x: number, y: number) {
    for(let [a,b,c,d] of [[-17,0,17,2],[2,-2,56,5],[10,-6,37,5],[14,-9,22,5],[22,-12,10,4],[53,1,24,3],[76,3,8,1],[28,5,31,2]])r(x+a,y+b,c,d,35)
   }
   if(clear){cloud(181,61);cloud(29,24);r(137,69,12,2,35);r(153,67,3,1,35)}
   else {r(0,0,282,38,37);cloud(125,70);cloud(14,61);cloud(196,38)}
   if(clear&&time!=='day'){e(148,97,15,15,11);r(122,101,35,2,35)}
  }
  g(37,0,117,33,110,54,116,70,113,83,114,119,129,139,127,179,111,199,111,230,101,268,94,291,98,291,148,0,148)
  g(36,0,123,36,119,54,125,86,135,128,143,149,137,185,128,201,121,213,122,233,116,270,119,280,148,0,148)
  r(0,143,285,56,32);r(0,143,285,2,31)
  for(let i=1;i<48;i++)r(5+i*19%233,146+(i*i*7+3*i)%31,2+i%8,1,i%4===0?35:33)
  if(clear&&!dark){g(11,151,154,157,143,157,154);g(10,159,148,162,154,159,154);r(150,156,14,1,31);r(153,157,9,1,31)}
  if(dark)for(let i=0;i<43;i++)r(3+i*53%250,137+i*i%5,i%4+1,1,i%2?19:18)
  const house = (x: number, y: number, w: number, c: number) => {
   r(x,y,w,45,10);r(x,y,w,5,39)
   for(let j=5;j<w-6;j+=12){r(x+j,y+10,8,13,dark?19:36);r(x+j+4,y+10,1,13,10);r(x+j,y+10,8,2,8)}
   g(c,x-6,y,x+6,y-9,x+w-9,y-9,x+w+3,y);r(x-6,y,w+10,2,5);r(x+6,y-9,w-14,2,snow?11:8)
   for(let k=0;k<4;k++)r(x+7+k*5,y-6,3,1,8)
  }
  house(0,173,48,7);house(51,185,53,36);house(120,191,34,5);house(164,180,59,38);house(228,174,62,5)
  for(let x of [33,42,58,100,111,140,148,207,220]){
   e(x,207,18,14,27);e(x,198-x%8,14,10,28);e(x-6,195-x%8,7,6,29)
   for(let i=0;i<6;i++)r(x-i*5%17,191-x%8+i*7%11,i%4+2,2,snow?11:30)
  }
  r(79,96,5,120,36);r(79,96,2,120,5);r(67,101,29,2,5);r(71,97,2,5,5);r(90,97,2,5,5)
  path(36,0,105,28,106,72,98,116,106,169,110,192,110,252,102)
  path(36,0,124,39,113,90,98,133,111,176,119,230,119,267,111)
  r(79,115,7,9,8);r(84,115,2,9,36)
  if(weather==='fog')for(let i=0;i<8;i++)r(9+i*29,105+i*7,60+i%2*25,3,35)
  r(278,0,226,242,39)
  if(!dark){
   g(10,289,0,394,0,289,91);g(10,413,0,503,0,503,60,307,232,287,232,287,108)
   g(39,299,170,503,29,503,42,308,177)
  }else{g(38,278,0,503,0,503,97,290,206)}
  r(268,0,19,218,22);r(269,0,12,218,24);r(268,0,2,215,11);r(283,0,2,215,23)
  r(0,211,284,6,11);r(0,217,288,7,22);r(0,224,276,13,38);r(0,226,260,6,39)
  r(0,0,277,4,22);r(0,4,269,2,24)
  // windless linen
  g(9,0,0,51,0,46,49,36,105,32,121,48,182,48,202,36,200,25,205,0,201)
  g(11,0,0,43,0,35,69,25,121,34,184,34,199,25,202,0,199)
  g(10,10,0,24,0,15,120,23,200,9,198)
  r(0,118,34,7,24);r(0,125,34,2,22)
  // Postcard, washi
  r(427,30,49,56,38);r(425,27,49,56,11);r(430,33,39,38,33);r(430,55,39,16,32)
  g(8,430,56,443,48,456,58,468,50,468,64,430,64);e(455,43,5,5,11);r(438,23,21,8,24)
  r(436,76,13,1,38);r(451,76,4,1,38)
  // Oak chair & desk
  g(21,374,212,382,198,476,198,483,205,475,290,382,290)
  g(22,378,214,384,200,476,200,481,205,473,285,384,285)
  r(384,203,94,7,23);r(380,218,98,3,21)
  r(0,250,504,86,23);r(0,250,504,2,21);r(0,252,504,3,24)
  g(24,0,256,210,256,109,332,0,332);g(24,238,256,305,256,203,332,143,332)
  for(let [x,y,n] of [[4,321,30],[63,310,26],[0,298,15],[131,258,23],[455,315,19],[488,276,21],[385,324,40],[102,305,17]])r(x,y,n,1,22)
  r(0,329,504,7,21);r(0,326,504,3,22)
  // Small herb
  g(21,31,188,60,188,56,211,35,211);g(17,32,188,57,188,54,210,36,210);r(29,184,33,6,18);r(29,183,33,2,21)
  path(27,44,185,42,155,47,137);l(43,168,24,153,27);l(44,174,65,152,27)
  for(let [x,y] of [[23,152],[50,138],[63,154],[34,142],[18,171],[65,171]]){
   e(x,y,9,5,28);r(x-6,y-5,10,2,29);r(x-6,y-3,5,2,30);p(x+9,y+3,27)
  }
  // volumes and cup
  r(0,273,100,5,22)
  function book(x: number, y: number, w: number, c: number) {
   r(x,y,w,13,c);r(x+5,y+2,w-8,9,10);r(x+5,y+5,w-16,1,39);r(x,y+12,w,1,20)
  }
  book(-3,262,81,5);book(3,249,83,28);book(-4,236,81,16)
  e(121,288,31,4,22);e(141,271,11,11,16);e(141,271,7,7,24)
  r(105,257,34,29,16);r(106,257,28,29,17);r(109,262,3,15,18)
  r(103,256,38,4,18);r(106,256,31,2,20);r(109,286,25,2,21)
  r(117,269,9,5,10);r(119,267,5,9,10);r(120,270,3,3,19)
  g(22,187,300,453,305,479,319,390,323,205,324,162,321)
  return t
 }
 function cat(frame: number): Sheet {
  const t=sheet(504,336),{p,r,g,path,e}=t
  e(39,233,30,4,20);e(45,220,23,14,21);e(45,221,22,13,10);e(44,221,21,13,11)
  g(21,6,231,7,207,18,215,29,215,40,207,38,233,12,234)
  g(11,8,230,8,210,17,217,29,217,38,210,36,233,12,233)
  g(13,10,214,14,218,10,218);g(13,36,214,32,218,36,218)
  r(20,216,5,4,23);r(44,208,4,6,23);r(51,209,4,5,23)
  path(20,11,225,14,226,17,225);path(20,26,225,29,226,32,225)
  r(20,227,3,2,14);r(36,231,25,4,39);r(41,228,21,5,10)
  for(let j=0;j<6;j++)path(j==0||j==5?21:23,50,229+j,65,228+j,71,222+j,76,218+j-frame*2,80,218+j-frame*2)
  r(78,219-frame*2,3,4,24)
  return t
 }
 function steam(frame: number): Sheet {
  const t=sheet(504,336)
  for(let j=0;j<2;j++){let a=(frame+j*8)%16
   if(a<14)for(let k=0;k<8;k++){
    let x=119+Math.round(Math.sin((k+a*2)/4)*3)+j*4,y=253-a*2+k
    if(y<256)t.r(x,y,k%5===0?1:2,1,11)
   }
  }
  return t
 }
 function air(frame: number, time: TimeOfDay, weather: SceneWeather): Sheet {
  const t=sheet(504,336),{p,r,l,path}=t,night=time==='night'
  if(weather==='clear'||weather==='cloud'){
   if(!night&&frame<80)for(let j=0;j<2;j++){
    let x=50+frame*2+j*20,y=80-Math.floor(frame/3)+11*j,d=[-3,-2,-1,0,1,1,0,-2][(frame+j*3)%8]
    if(x<223){path(5,x-6,y+d,x-2,y-1,x,y+1,x+2,y-1,x+6,y+d);r(x-1,y,3,2,5)}
   }
   if(night)for(let i=0;i<12;i++){
    let x=i*43%164+60,y=i*13%84+15;p(x,y,11)
    if((i*7+frame)%16<3){r(x-2,y,5,1,10);r(x,y-2,1,5,10)}
   }
   if(!night&&frame%16<8)r(123+frame%40,159,5,1,11)
   return t
  }
  const snow=weather==='snow',storm=weather==='storm'
  for(let i=0;i<(storm?165:92);i++){
   let x=(i*137+Math.floor(i*i/3)+768+Math.round(snow?7*Math.sin((i+frame)*Math.PI/12):-frame*2))%192+47
   let y=(i*83+frame*(snow?2:storm?12:8))%192+7
   if(weather==='fog'){if(i%18===0)r(x,112+y%61,29,3,35);continue}
   if(snow){p(x,y,11);if(i%3===0){r(x-1,y,4,2,11);r(x,y-1,2,4,11)}}
   else l(x,y,x-3,y+(storm?9:6),i%3?35:9)
  }
  return t
 }
 // Reactions are drawn separately from the face, anchored to the room.
 function reactions(n: number, action: string): Sheet {
  const t=sheet(504,336),{r,path,p,stamp}=t
  const k=n%16
  if(action==='wink'||action==='joy'){
   const y=99-Math.floor(k*1.7)
   if(k<13)stamp(420,y,['.rr..rr.','rrrrrrrr','rwwrrrrr','rrrrrrrr','.rrrrrr.','..rrrr..','...rr...'],{r:17,w:11})
   if(k>3&&k<12){r(437,y+5,1,7,18);r(434,y+8,7,1,18)}
  }
  if(action==='listen'){
   for(let j=0;j<2;j++){
    const h=(k+8*j)%16,x=419+12*j+Math.floor(h/4),y=123-h*2
    if(h<14){r(x,y,2,11,5);r(x,y,6,2,5);r(x-4,y+9,6,3,5);r(x-3,y+8,4,5,5);p(x-2,y+9,10)}
   }
  }
  if(action==='sleep'){
   const d=Math.floor(k/3)
   for(let j=0;j<2;j++){let x=218-8*j-d,y=132-11*j-d
    path(5,x,y,x+5,y,x,y+6,x+5,y+6)}
  }
  return t
 }
 function state(n: number, writing = true, smile: boolean | string = false): { action: string; blink: number; pen: number; tail: number; vapour: number } {
  const b=n%96
  const i=n%384
  let action=typeof smile==='string'?smile:smile?'joy':''
  if(!action){
   if(!writing && i>=38&&i<58)action='cat'
   if(!writing && i>=108&&i<130)action='sleep'
   if(i>=180&&i<202)action='listen'
   if(!writing&&i>=270&&i<286)action='look'
   if(i>=335&&i<348)action='grin'
  }
  let blink=b===29||b===31||b===76?1:b===30||b===75?2:0
  if(!blink)blink = ({ cat: 4, sleep: 7, listen: 2, look: 8, grin: 3, wink: 6, joy: 5 } as Record<string, number>)[action] || 0
  return {action,blink,pen:writing&&!action&&n%48<32?n%16:16,tail:[0,1,2,3,3,2,1,0][Math.floor(n/3)%8],vapour:Math.floor(n/2)%16}
 }
 const layers={room,cat,steam,air,girl:face,arm:wrist,reactions}
 function composer(time: TimeOfDay = 'day', weather: SceneWeather = 'clear'): (n: number, writing?: boolean, smile?: boolean | string) => Sheet {
  const base=room(time,weather)
  const faces=Array.from({length:9},(_,i)=>face(i)),hands=poses.map((_,i)=>wrist(i).crop(40,212,67,77))
  return (n,writing=true,smile=false)=>{
   let s=sheet(504,336);s.a.set(base.a)
   const {action,blink,pen,tail,vapour}=state(n,writing,smile)
   s.paste(air(n%96,time,weather));s.paste(cat(tail));s.paste(steam(vapour))
   s.paste(faces[blink],...pos);s.paste(hands[pen],pos[0]+40,pos[1]+212)
   if(action)s.paste(reactions(n,action))
   return s
  }
 }
 function scene(n: number, t: TimeOfDay, w: SceneWeather, writing = true): Sheet { return composer(t, w)(n, writing) }
 return { scene, palette: pal, sheet, rgba, composer, layers, state, pos }
})()

export { Studio }
export type { Sheet }
