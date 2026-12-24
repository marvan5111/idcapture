// Time one analysis pass (draw frame, read pixels, run quality checks) under CPU throttling in headless Chrome.
// This is desktop Chrome slowed down by Chrome DevTools; it approximates a slow phone, it is not one.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { launch } from './chrome.mjs'

const ROOT = path.resolve(new URL('..', import.meta.url).pathname)
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, req.url.split('?')[0])
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const p95 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)]

const rows = []
for (const aw of [320, 480]) for (const rate of [1, 4, 6]) {
  const b = await launch(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${ROOT}/fixtures/dark.y4m`])
  const page = await (await b.newContext()).newPage()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  // 'dark' never passes, so the loop keeps analysing without capturing: 5 fps for ~8 s gives about 40 samples
  await page.goto(`${BASE}/demo/index.html?aw=${aw}&fps=5`); await page.click('#start')
  await new Promise((r) => setTimeout(r, 8000))
  const ms = (await page.evaluate('window.__events')).map((e) => e.ms).filter((x) => x > 0).slice(3)
  rows.push({ aw, rate, n: ms.length, med: median(ms), p95: p95(ms) })
  await b.close()
}
server.close()
const out = ['| analysis width | CPU slowdown | samples | median ms | p95 ms |', '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.aw} px | ${r.rate}x | ${r.n} | ${r.med.toFixed(1)} | ${r.p95.toFixed(1)} |`)].join('\n')
fs.writeFileSync(`${ROOT}/results/perf.md`, out + '\n'); console.log(out)
