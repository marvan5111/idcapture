import fs from 'node:fs'
import { PNG } from 'pngjs'
import type { Frame } from '../src/types'

/** Loads a PNG and box-downscales it to the given width (like the browser does before analysis). */
export function loadFixture(name: string, width = 320): Frame {
  const png = PNG.sync.read(fs.readFileSync(new URL(`../fixtures/${name}.png`, import.meta.url)))
  const f = png.width / width
  const h = Math.round(png.height / f)
  const out = new Uint8ClampedArray(width * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < width; x++) {
    let r = 0, g = 0, b = 0, n = 0
    for (let yy = Math.floor(y * f); yy < Math.min(png.height, Math.floor((y + 1) * f)); yy++)
      for (let xx = Math.floor(x * f); xx < Math.min(png.width, Math.floor((x + 1) * f)); xx++) {
        const i = (yy * png.width + xx) * 4
        r += png.data[i]; g += png.data[i + 1]; b += png.data[i + 2]; n++
      }
    const o = (y * width + x) * 4
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255
  }
  return { width, height: h, data: out }
}
