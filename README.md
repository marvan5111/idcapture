# idcapture

A small TypeScript library for capturing an ID card or a selfie in a **mobile browser**, with a React component on top. It opens the camera, checks each live frame (too dark, card not in frame, too far, blurry, glare), tells the user what to fix in plain words, and takes the photo by itself once several frames in a row are good.

I built it to practise the unglamorous parts of a KYC onboarding flow: camera permissions and failures, browsers that behave differently, low-end phones, and feedback that helps instead of a vague "try again".

**Scope, plainly:** this is quality guidance for the user, not identity verification. It does **not** read the document, check that it is real, detect faces, or do liveness. Selfie mode only checks light, focus and glare.

## Use it

```ts
import { Capturer } from 'idcapture'

const cap = new Capturer({
  video: document.querySelector('video')!,
  mode: 'id',                       // or 'selfie' (front camera, no card check)
  onFeedback: (f) => (msg.textContent = f.message),   // "Too dark. Move to a brighter place."
  onCapture: ({ blob }) => upload(blob),              // JPEG, long edge <= 1920 px
  onError: (e) => (msg.textContent = cameraMessages[e.code]),
})
await cap.start()      // cap.stop() releases the camera; cap.captureNow() is the manual fallback
```

React:

```tsx
<IdCapture mode="id" onCapture={({ blob }) => upload(blob)} />
```
It renders the camera, a guide frame, the live message, a **Try again** button on errors, and a **Take photo** button if auto-capture has not fired after 12 s (some devices and lighting will never pass the checks; the user must not get stuck). Demo page: `demo/index.html` (serve over https or localhost, open on a phone).

## What it handles

| Situation | Behaviour |
|---|---|
| Page not on https | `insecure_context`, camera is never requested |
| No `mediaDevices` | `unsupported` |
| Permission refused | `permission_denied`, message says to allow it in settings |
| Refused inside Facebook, Instagram, WeChat, Line, Snapchat, LinkedIn or Twitter in-app browsers | `in_app_browser`: tells the user to open Chrome or Safari |
| No camera / camera used by another app | `no_camera` / `camera_in_use` |
| Phone rejects the ideal constraints (facing mode, 1280x720) | Retries once with no constraints instead of failing |
| iOS Safari | `playsinline` and `muted` are set so the video plays inline |
| Tab in the background | Analysis pauses |
| Photo size | Scaled so the long edge is at most 1920 px before JPEG encoding, to keep uploads small on slow networks |

## How the checks work

Each frame is drawn to a 320 px wide canvas, read back, and measured inside a card-shaped guide (85.6:54, 80% of the width):

- **Brightness:** mean luma in the guide.
- **Blur:** variance of the Laplacian in the guide.
- **Glare:** share of nearly white pixels.
- **Not in frame / move closer:** Sobel edges. The card must hold most of the frame's edges and the box around them must fill most of the guide.

Only the first problem is shown (lighting, then framing, then focus), and the photo is taken after 3 good frames in a row.

## Tests

- **31 unit tests** (vitest) on the checks, error classification, the retry logic and the stability gate.
- **26 browser tests** (`npm run e2e`): headless Chrome with Chrome's fake camera playing a video of each test scene. They check that a good card is captured as a JPEG, that each bad scene is refused with the right message, that the manual button works, that a missing camera and a refused permission give the right error (real Chrome behaviour, not stubs), that the camera is released after capture, and the React component.
- Checked by breaking the code: turning off the blur check, the constraint retry, the stability gate and the camera release each made tests fail.

```
npm ci
npm run typecheck
npm test          # generates fixtures with Chrome + ffmpeg, then unit tests
npm run e2e
```
It needs Chrome (`CHROME_PATH`, default `/usr/bin/google-chrome`) and `ffmpeg`.

## Speed (measured)

One analysis pass (draw, read pixels, all checks), headless Chrome with CPU throttling from DevTools, 5 passes per second, about 30 samples each:

| analysis width | CPU slowdown | median ms | p95 ms |
|---|---|---|---|
| 320 px | 1x | 7.9 | 10.4 |
| 320 px | 4x | 35.0 | 48.0 |
| 320 px | 6x | 51.1 | 67.6 |
| 480 px | 1x | 12.3 | 16.4 |
| 480 px | 4x | 45.5 | 62.2 |
| 480 px | 6x | 61.6 | 93.6 |

At the default 4 passes per second, 6x slowdown is about 51 ms of each 250 ms. Throttled desktop Chrome is **not** a real low-end phone; reproduce with `npm run perf`. The library bundles to about 7 KB minified (`dist/idcapture.iife.js`), without React.

## Limits (read before trusting the thresholds)

- **The test scenes are synthetic.** They are an invented card drawn in Chrome, not photos. The default thresholds separate those scenes by wide margins, but they are **not tuned on real phone cameras, real IDs, or real lighting**. Pass your own `thresholds` and tune on your own data.
- **Mild blur is not caught at the default width.** A 2 px blur on a 1280 px frame still passes at 320 px analysis (there is a test that documents this). Only heavy blur is rejected. A higher `analysisWidth` and a higher `minSharpness` catch more, at more CPU cost. Whether mild blur matters depends on the document reader behind it, which this project does not have.
- Sharpness values depend on the analysis width, so thresholds must be set for the width you use.
- Card detection is edge-based: a busy background full of edges (a patterned table) can look like a card, and a card in the same colour as its background can look like nothing.
- No face detection, no liveness, no document reading, no tamper checks.
- Tested in Chrome only. iOS Safari, Firefox and real in-app browsers are handled by code paths and unit tests, not by device tests.
- Not an npm package yet, and no Flutter or React Native wrapper.
