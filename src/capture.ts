import { CameraError, openCamera, stopStream } from './camera'
import { issueMessages } from './messages'
import { DEFAULTS, assess, defaultGuide, type Thresholds } from './quality'
import type { Assessment, CaptureResult, Mode, Rect } from './types'

/** Passes only after `needed` good frames in a row, so one lucky frame during hand shake does not trigger a capture. */
export class StabilityGate {
  private run = 0
  constructor(private needed: number) {}
  push(ok: boolean): boolean {
    this.run = ok ? this.run + 1 : 0
    return this.run >= this.needed
  }
  reset() { this.run = 0 }
}

export interface Feedback extends Assessment { message: string }

export interface CapturerOptions {
  video: HTMLVideoElement
  mode?: Mode
  /** frames are downscaled to this width before analysis; smaller is cheaper on weak phones (default 320) */
  analysisWidth?: number
  /** analysis rate (default 4 per second) */
  fps?: number
  /** consecutive good frames before the photo is taken (default 3) */
  stableFrames?: number
  thresholds?: Thresholds
  /** the saved photo is scaled down so its long edge is at most this (default 1920) */
  maxOutputEdge?: number
  jpegQuality?: number
  onFeedback?: (f: Feedback) => void
  onCapture: (r: CaptureResult) => void
  onError?: (e: CameraError) => void
}

export class Capturer {
  private stream: MediaStream | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private gate: StabilityGate
  private canvas = document.createElement('canvas')
  private running = false
  private lastAssessment: Assessment | null = null
  /** time the last analysis took, in ms (useful for tuning on slow devices) */
  lastAnalysisMs = 0

  constructor(private o: CapturerOptions) {
    this.gate = new StabilityGate(o.stableFrames ?? 3)
  }

  async start() {
    const mode = this.o.mode ?? 'id'
    try {
      this.stream = await openCamera({ facing: mode === 'selfie' ? 'user' : 'environment' })
    } catch (e) {
      const err = e instanceof CameraError ? e : new CameraError('unknown', e)
      this.o.onError?.(err)
      throw err
    }
    const v = this.o.video
    v.srcObject = this.stream
    v.muted = true
    v.setAttribute('playsinline', '') // iOS Safari plays inline only with this
    await v.play().catch(() => { /* autoplay can be refused; frames still arrive once the user taps */ })
    this.running = true
    this.gate.reset()
    this.tick()
  }

  stop() {
    this.running = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    stopStream(this.stream)
    this.stream = null
    this.o.video.srcObject = null
  }

  private tick = () => {
    if (!this.running) return
    this.step()
    this.timer = setTimeout(this.tick, 1000 / (this.o.fps ?? 4))
  }

  private step() {
    const v = this.o.video
    const mode = this.o.mode ?? 'id'
    if (document.hidden) return
    if (v.readyState < 2 || !v.videoWidth) {
      this.emit(assess({ width: 0, height: 0, data: new Uint8Array(0) }, { x: 0, y: 0, w: 1, h: 1 }, mode))
      return
    }
    const aw = this.o.analysisWidth ?? 320
    const ah = Math.max(1, Math.round((aw * v.videoHeight) / v.videoWidth))
    this.canvas.width = aw; this.canvas.height = ah
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
    const t0 = performance.now()
    ctx.drawImage(v, 0, 0, aw, ah)
    const img = ctx.getImageData(0, 0, aw, ah)
    const guide: Rect = defaultGuide(aw, ah, mode)
    const a = assess(img, guide, mode, this.o.thresholds ?? DEFAULTS)
    this.lastAnalysisMs = performance.now() - t0
    this.emit(a)
    if (this.gate.push(a.ok)) {
      this.running = false
      void this.captureNow().then((r) => this.o.onCapture(r))
    }
  }

  private emit(a: Assessment) {
    this.lastAssessment = a
    this.o.onFeedback?.({ ...a, message: a.ok ? 'Hold still...' : issueMessages[a.issues[0]] })
  }

  /** Takes the photo now, whatever the quality checks say. Use it for a "take photo" button when auto-capture is not firing. */
  captureNow(): Promise<CaptureResult> {
    const v = this.o.video
    const edge = this.o.maxOutputEdge ?? 1920
    const scale = Math.min(1, edge / Math.max(v.videoWidth, v.videoHeight))
    const w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale)
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    c.getContext('2d')!.drawImage(v, 0, 0, w, h)
    const metrics = this.lastAssessment?.metrics ?? { brightness: 0, sharpness: 0, glare: 0, edgeInside: 0, coverage: 0, edgeDensity: 0 }
    return new Promise((resolve, reject) =>
      c.toBlob((blob) => (blob ? resolve({ blob, width: w, height: h, metrics }) : reject(new Error('toBlob failed'))), 'image/jpeg', this.o.jpegQuality ?? 0.92))
  }
}
