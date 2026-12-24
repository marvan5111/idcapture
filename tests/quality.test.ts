import { describe, expect, it } from 'vitest'
import { DEFAULTS, assess, defaultGuide, measure } from '../src/quality'
import type { Frame } from '../src/types'
import { loadFixture } from './helpers'

const guideOf = (f: Frame) => defaultGuide(f.width, f.height, 'id')
const issues = (name: string) => { const f = loadFixture(name); return assess(f, guideOf(f)).issues }

describe('quality checks on the fixture scenes', () => {
  it('accepts a sharp, well-lit, well-framed card', () => expect(issues('good')).toEqual([]))
  it('flags a heavily blurred card', () => expect(issues('blurry')).toEqual(['blurry']))
  it('flags a dark scene as too dark and says nothing about focus', () => expect(issues('dark')).toEqual(['too_dark']))
  it('flags glare', () => expect(issues('glare')).toEqual(['glare']))
  it('tells the user to move closer when the card is small but inside the guide', () => expect(issues('far')).toEqual(['move_closer']))
  it('says the card is not in frame when it is mostly outside the guide', () => expect(issues('offframe')).toEqual(['not_in_frame']))
  it('says not in frame (not blurry) when there is no card at all', () => expect(issues('nocard')).toEqual(['not_in_frame']))
  it('documents a known limit: a 2 px blur at 1280 px is not caught at 320 px analysis width', () => expect(issues('soft')).toEqual([]))
})

describe('metrics', () => {
  it('sharpness drops as blur grows', () => {
    const s = (n: string) => { const f = loadFixture(n); return measure(f, guideOf(f)).sharpness }
    expect(s('good')).toBeGreaterThan(s('soft'))
    expect(s('soft')).toBeGreaterThan(s('blurry'))
  })
  it('measures the guide only: brightness of a half-black frame depends on where the guide is', () => {
    const w = 100, h = 100, data = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = 0; y < h; y++) for (let x = 0; x < 50; x++) { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0 }
    const f = { width: w, height: h, data }
    expect(measure(f, { x: 0, y: 0, w: 40, h: 100 }).brightness).toBeLessThan(5)
    expect(measure(f, { x: 60, y: 0, w: 40, h: 100 }).brightness).toBeGreaterThan(250)
  })
  it('a flat white frame is reported as glare', () => {
    const f = { width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4).fill(255) }
    expect(assess(f, defaultGuide(64, 64, 'selfie'), 'selfie').issues).toContain('glare')
  })
  it('reports no_frame for an empty frame instead of throwing', () => {
    expect(assess({ width: 0, height: 0, data: new Uint8Array(0) }, { x: 0, y: 0, w: 1, h: 1 }).issues).toEqual(['no_frame'])
  })
})

describe('guide', () => {
  it('has ID-1 card proportions and is centred', () => {
    const g = defaultGuide(320, 180, 'id')
    expect(g.w / g.h).toBeCloseTo(85.6 / 54, 1)
    expect(g.x + g.w / 2).toBeCloseTo(160, 0)
    expect(g.y + g.h / 2).toBeCloseTo(90, 0)
  })
  it('fits inside a portrait frame', () => {
    const g = defaultGuide(180, 320, 'id')
    expect(g.x).toBeGreaterThanOrEqual(0)
    expect(g.x + g.w).toBeLessThanOrEqual(180)
  })
  it('selfie mode does not require a card: only lighting, focus and glare are checked', () => {
    const f = loadFixture('nocard')
    expect(assess(f, defaultGuide(f.width, f.height, 'selfie'), 'selfie').issues).not.toContain('not_in_frame')
  })
})

describe('thresholds are configurable', () => {
  it('a stricter minimum sharpness rejects the mild blur the defaults accept', () => {
    const f = loadFixture('soft')
    expect(assess(f, guideOf(f), 'id', { ...DEFAULTS, minSharpness: 3000 }).issues).toContain('blurry')
  })
})
