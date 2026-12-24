import type { Assessment, Frame, IssueCode, Metrics, Mode, Rect } from './types'

export interface Thresholds {
  minBrightness: number
  minSharpness: number
  maxGlare: number
  minEdgeInside: number
  minCoverage: number
  minEdgeDensity: number
}

/**
 * Defaults calibrated on the synthetic fixtures in scripts/gen-fixtures.mjs (analysis width 320 px).
 * They have NOT been tuned on real phone cameras, so treat them as a starting point and pass your own.
 */
export const DEFAULTS: Thresholds = {
  minBrightness: 60,
  minSharpness: 60,
  maxGlare: 0.08,
  minEdgeInside: 0.7,
  minCoverage: 0.55,
  minEdgeDensity: 0.02,
}

/** ID-1 card (85.6 x 54 mm) shape, centred, 80% of the frame width (or less if the frame is wide and short). */
export function defaultGuide(width: number, height: number, mode: Mode): Rect {
  if (mode === 'selfie') {
    const w = Math.round(Math.min(width, height * 0.75) * 0.8)
    const h = Math.round(w * 1.25)
    return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h }
  }
  const ratio = 85.6 / 54
  let w = Math.round(width * 0.8)
  let h = Math.round(w / ratio)
  if (h > height * 0.8) { h = Math.round(height * 0.8); w = Math.round(h * ratio) }
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h }
}

function gray(frame: Frame): Float32Array {
  const { width, height, data } = frame
  const g = new Float32Array(width * height)
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    g[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
  }
  return g
}

function clampRect(r: Rect, w: number, h: number): Rect {
  const x = Math.max(0, Math.min(w - 1, r.x))
  const y = Math.max(0, Math.min(h - 1, r.y))
  return { x, y, w: Math.max(1, Math.min(w - x, r.w)), h: Math.max(1, Math.min(h - y, r.h)) }
}

export function measure(frame: Frame, guideIn: Rect): Metrics {
  const { width: W, height: H } = frame
  const g = gray(frame)
  const guide = clampRect(guideIn, W, H)
  const EDGE = 40 // Sobel magnitude that counts as a strong edge

  let sum = 0, n = 0, bright = 0
  let lapSum = 0, lapSq = 0, lapN = 0
  let edgesIn = 0, edgesAll = 0
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  const colHist = new Uint32Array(W), rowHist = new Uint32Array(H)

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      const gx = -g[i - W - 1] - 2 * g[i - 1] - g[i + W - 1] + g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1]
      const gy = -g[i - W - 1] - 2 * g[i - W] - g[i - W + 1] + g[i + W - 1] + 2 * g[i + W] + g[i + W + 1]
      const strong = Math.sqrt(gx * gx + gy * gy) > EDGE
      const inside = x >= guide.x && x < guide.x + guide.w && y >= guide.y && y < guide.y + guide.h
      if (strong) {
        edgesAll++
        if (inside) { edgesIn++; colHist[x]++; rowHist[y]++ }
      }
      if (inside) {
        const lap = g[i - 1] + g[i + 1] + g[i - W] + g[i + W] - 4 * g[i]
        lapSum += lap; lapSq += lap * lap; lapN++
        sum += g[i]; n++
        if (g[i] >= 245) bright++
      }
    }
  }

  // Box around the edges inside the guide, ignoring the 2% most extreme on each side so a few stray pixels do not count.
  const trim = (hist: Uint32Array, from: number, to: number, total: number) => {
    const cut = total * 0.02
    let lo = from, hi = to - 1, acc = 0
    for (let k = from; k < to; k++) { acc += hist[k]; if (acc > cut) { lo = k; break } }
    acc = 0
    for (let k = to - 1; k >= from; k--) { acc += hist[k]; if (acc > cut) { hi = k; break } }
    return [lo, hi] as const
  }
  if (edgesIn > 0) {
    ;[minX, maxX] = trim(colHist, guide.x, guide.x + guide.w, edgesIn)
    ;[minY, maxY] = trim(rowHist, guide.y, guide.y + guide.h, edgesIn)
  }
  const box = edgesIn > 0 ? (maxX - minX + 1) * (maxY - minY + 1) : 0

  const lapMean = lapN ? lapSum / lapN : 0
  return {
    brightness: n ? sum / n : 0,
    sharpness: lapN ? lapSq / lapN - lapMean * lapMean : 0,
    glare: n ? bright / n : 0,
    edgeInside: edgesAll ? edgesIn / edgesAll : 0,
    coverage: box / (guide.w * guide.h),
    edgeDensity: n ? edgesIn / n : 0,
  }
}

/** First issue in the list is the one to show the user: fix lighting before framing, framing before focus. */
export function assess(frame: Frame, guide: Rect, mode: Mode = 'id', t: Thresholds = DEFAULTS): Assessment {
  if (frame.width < 8 || frame.height < 8) {
    return { ok: false, issues: ['no_frame'], metrics: { brightness: 0, sharpness: 0, glare: 0, edgeInside: 0, coverage: 0, edgeDensity: 0 } }
  }
  const m = measure(frame, guide)
  const issues: IssueCode[] = []
  if (m.brightness < t.minBrightness) issues.push('too_dark')
  if (mode === 'id' && m.brightness >= t.minBrightness) {
    if (m.edgeDensity < t.minEdgeDensity || m.edgeInside < t.minEdgeInside) issues.push('not_in_frame')
    else if (m.coverage < t.minCoverage) issues.push('move_closer')
  }
  if (m.brightness >= t.minBrightness && m.sharpness < t.minSharpness && !issues.includes('not_in_frame')) issues.push('blurry')
  if (m.glare > t.maxGlare) issues.push('glare')
  return { ok: issues.length === 0, issues, metrics: m }
}
