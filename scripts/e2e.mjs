// Real-browser tests: headless Chrome with a fake camera that plays fixtures/<name>.y4m.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { launch } from './chrome.mjs'

const ROOT = path.resolve(new URL('..', import.meta.url).pathname)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]))
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`   // 127.0.0.1 counts as a secure context

const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function session(fixture, { fakeUi = true, fakeDevice = true } = {}) {
  const args = []
  if (fakeDevice) args.push('--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${ROOT}/fixtures/${fixture}.y4m`)
  if (fakeUi) args.push('--use-fake-ui-for-media-stream')
  const b = await launch(args)
  const page = await (await b.newContext({ viewport: { width: 412, height: 900 } })).newPage()
  return { b, page }
}
async function waitFor(page, expr, ms) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return Date.now() - t0; await sleep(100) }
  return null
}

// 1. good card: captured automatically as a JPEG within the size cap
{
  const { b, page } = await session('good')
  await page.goto(`${BASE}/demo/index.html`); await page.click('#start')
  const t = await waitFor(page, '!!window.__result', 8000)
  const r = await page.evaluate('window.__result')
  check('good card is captured automatically', t !== null, t !== null ? `after ${t} ms` : '')
  check('capture is a JPEG no larger than 1920 px', !!r && r.type === 'image/jpeg' && Math.max(r.width, r.height) <= 1920, JSON.stringify(r))
  const ev = await page.evaluate('window.__events')
  check('the camera was released after capture', await page.evaluate(`document.getElementById('v').srcObject === null`))
  check('feedback was reported while waiting', ev.length >= 3)
  await b.close()
}

// 2. bad scenes: never auto-captured, and the user is told the right thing
const expected = {
  blurry: 'Hold still. The image is blurry.', dark: 'Too dark. Move to a brighter place.',
  glare: 'Reduce the glare. Tilt the ID slightly.', far: 'Move closer so the ID fills the frame.',
  offframe: 'Place the ID inside the frame.', nocard: 'Place the ID inside the frame.',
}
for (const [fx, msg] of Object.entries(expected)) {
  const { b, page } = await session(fx)
  await page.goto(`${BASE}/demo/index.html`); await page.click('#start')
  await sleep(3500)
  check(`${fx}: not captured`, (await page.evaluate('window.__result')) === null)
  check(`${fx}: shows "${msg}"`, (await page.textContent('#msg')) === msg, `got "${await page.textContent('#msg')}"`)
  await b.close()
}

// 2b. selfie mode checks lighting, focus and glare only
{
  const { b, page } = await session('good')
  await page.goto(`${BASE}/demo/index.html?mode=selfie`); await page.click('#start')
  const t = await waitFor(page, '!!window.__result', 8000)
  check('selfie mode captures a sharp, well-lit frame', t !== null)
  await b.close()
}
{
  const { b, page } = await session('dark')
  await page.goto(`${BASE}/demo/index.html?mode=selfie`); await page.click('#start'); await sleep(3000)
  check('selfie mode refuses a dark frame and says so', (await page.evaluate('window.__result')) === null && (await page.textContent('#msg')).startsWith('Too dark'))
  await b.close()
}

// 3. manual capture works on a scene that never passes
{
  const { b, page } = await session('blurry')
  await page.goto(`${BASE}/demo/index.html`); await page.click('#start'); await sleep(1500)
  await page.evaluate('window.__manual()'); await waitFor(page, '!!window.__result', 3000)
  const r = await page.evaluate('window.__result')
  check('manual capture works when auto-capture never fires', !!r && r.manual && r.size > 1000, JSON.stringify(r))
  await b.close()
}

// 4. camera failures (real Chrome behaviour, not stubs)
{
  const { b, page } = await session('good', { fakeDevice: false })
  await page.goto(`${BASE}/demo/index.html`); await page.click('#start'); await sleep(1500)
  const e = await page.evaluate('window.__error')
  check('no camera device -> "no_camera" with a readable message', e === 'no_camera', `got ${e}: ${await page.textContent('#msg')}`)
  await b.close()
}
{
  const { b, page } = await session('good', { fakeUi: false })
  await page.goto(`${BASE}/demo/index.html`); await page.click('#start'); await sleep(1500)
  const e = await page.evaluate('window.__error')
  check('permission not granted -> "permission_denied"', e === 'permission_denied', `got ${e}`)
  await b.close()
}

// 5. React component: message shown, capture callback fires, manual button appears
{
  const { b, page } = await session('good')
  await page.goto(`${BASE}/demo/react.html`)
  const t = await waitFor(page, '!!window.__captured', 8000)
  check('React <IdCapture> captures a good card and calls onCapture', t !== null, JSON.stringify(await page.evaluate('window.__captured')))
  await b.close()
}
{
  const { b, page } = await session('dark')
  await page.goto(`${BASE}/demo/react.html`); await sleep(3000)
  check('React <IdCapture> shows the lighting message', (await page.textContent('[data-testid=idcapture-message]')).startsWith('Too dark'))
  await sleep(1500)
  check('React <IdCapture> offers "Take photo" after the timeout', (await page.locator('text=Take photo').count()) === 1)
  await page.click('text=Take photo'); const t = await waitFor(page, '!!window.__captured', 3000)
  check('"Take photo" fires onCapture', t !== null)
  await b.close()
}
{
  const { b, page } = await session('good', { fakeDevice: false })
  await page.goto(`${BASE}/demo/react.html`); await sleep(1500)
  check('React <IdCapture> shows the error text and a retry button', (await page.textContent('[data-testid=idcapture-message]')).includes('No camera was found') && (await page.locator('text=Try again').count()) === 1)
  await b.close()
}

server.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
