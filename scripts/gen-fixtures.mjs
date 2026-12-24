// Draws a synthetic ID card scene in Chrome and writes PNGs, then y4m clips for Chrome's fake camera.
// The card is invented (no real person or document). Variants: good, soft, blurry, dark, glare, far, offframe, nocard.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { launch } from './chrome.mjs'

const OUT = new URL('../fixtures/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const W = 1280, H = 720

const page_js = `
(variant, W, H) => {
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  // table: mid-grey with fine grain
  ctx.fillStyle = '#6b6f76'; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 6000; i++) { ctx.fillStyle = 'rgba(' + (90 + rnd()*40|0) + ',' + (90 + rnd()*40|0) + ',' + (95 + rnd()*40|0) + ',.5)'; ctx.fillRect(rnd()*W, rnd()*H, 2, 2) }
  const drawCard = (cx, cy, cw) => {
    const ch = cw / 1.586, x = cx - cw/2, y = cy - ch/2, s = cw / 800
    ctx.save()
    ctx.fillStyle = '#f4efe2'; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 24*s); ctx.fill()
    ctx.fillStyle = '#1d4e89'; ctx.fillRect(x, y, cw, 80*s)
    ctx.fillStyle = '#fff'; ctx.font = 'bold ' + 38*s + 'px Arial'; ctx.fillText('SAMPLE ID CARD', x + 24*s, y + 54*s)
    ctx.fillStyle = '#b9c3cf'; ctx.fillRect(x + 28*s, y + 120*s, 190*s, 240*s)      // photo box
    ctx.fillStyle = '#7d8896'; ctx.beginPath(); ctx.arc(x + 123*s, y + 205*s, 48*s, 0, 7); ctx.fill(); ctx.fillRect(x + 63*s, y + 262*s, 120*s, 98*s)
    ctx.fillStyle = '#111'; ctx.font = 'bold ' + 30*s + 'px Arial'
    ctx.fillText('NAME: JANE Q SAMPLE', x + 250*s, y + 160*s)
    ctx.font = 26*s + 'px Arial'
    ctx.fillText('DOB: 01 JAN 1990', x + 250*s, y + 215*s)
    ctx.fillText('ID NO: X1234567', x + 250*s, y + 265*s)
    ctx.fillText('ISSUED: 2024  EXP: 2034', x + 250*s, y + 315*s)
    ctx.fillText('ADDRESS: 1 EXAMPLE STREET', x + 250*s, y + 365*s)
    for (let i = 0; i < 40; i++) { ctx.fillStyle = '#111'; ctx.fillRect(x + (30 + i*17)*s, y + 400*s, (i%3+1)*5*s, 60*s) }   // barcode
    ctx.restore()
  }
  if (variant === 'far') drawCard(W/2, H/2, W*0.28)
  else if (variant === 'offframe') drawCard(W*0.92, H*0.88, W*0.7)
  else if (variant !== 'nocard') drawCard(W/2, H/2, W*0.72)
  if (variant === 'glare') {
    const g = ctx.createRadialGradient(W*0.52, H*0.45, 10, W*0.52, H*0.45, 330)
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,.98)'); g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  }
  if (variant === 'dark') { ctx.fillStyle = 'rgba(0,0,0,.82)'; ctx.fillRect(0, 0, W, H) }
  if (variant === 'blurry' || variant === 'soft') {
    const t = document.createElement('canvas'); t.width = W; t.height = H
    const tc = t.getContext('2d'); tc.filter = variant === 'soft' ? 'blur(2px)' : 'blur(9px)'; tc.drawImage(c, 0, 0)
    return t.toDataURL('image/png')
  }
  return c.toDataURL('image/png')
}`

const b = await launch()
const p = await b.newPage()
const variants = ['good', 'blurry', 'dark', 'glare', 'far', 'offframe', 'nocard', 'soft']
for (const v of variants) {
  const url = await p.evaluate(`(${page_js})('${v}', ${W}, ${H})`)
  const png = Buffer.from(url.split(',')[1], 'base64')
  fs.writeFileSync(`${OUT}${v}.png`, png)
  // 1 second clip; Chrome loops the file for the fake camera
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', `${OUT}${v}.png`, '-t', '1', '-r', '10', '-pix_fmt', 'yuv420p', `${OUT}${v}.y4m`])
}
await b.close()
console.log('fixtures:', variants.join(', '))
