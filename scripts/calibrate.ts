import { loadFixture } from '../tests/helpers'
import { defaultGuide, measure, assess } from '../src/quality'
for (const n of ['good', 'blurry', 'dark', 'glare', 'far', 'offframe', 'nocard', 'soft']) {
  const f = loadFixture(n)
  const g = defaultGuide(f.width, f.height, 'id')
  const m = measure(f, g)
  console.log(n.padEnd(9), Object.entries(m).map(([k, v]) => `${k}=${(+v).toFixed(3)}`).join(' '), assess(f, g).issues.join(',') || 'OK')
}
