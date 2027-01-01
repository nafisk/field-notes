import {
  heading, text, box, line, circle, glow, smooth, mix, streak, dim, ink, gold,
  wire, track, paper, panel,
} from './drawing.js'

// 128 KiB per token, so each 8,192 tokens add one GiB for this sequence.
const milestones = [0, 8192, 65536, 131072]
const format = new Intl.NumberFormat('en-US').format

function growthStage(w, h, phone, fig) {
  const left = phone ? 28 : 41, right = w - 15
  const bottom = h - 61, top = 52
  const x = gib => mix(left, right, gib / 16)
  const y = gib => mix(bottom, top, gib / 16)
  const weight = 14.96
  return (c, step, t, effects) => {
    const count = Math.round(mix(milestones[step], milestones[step + 1], smooth(t, 0.18, 4.05)))
    const size = count / 8192
    const cx = x(size), cy = y(size)
    const clock = step * 6 + t
    heading(fig, format(count))
    text(c, 'KV CACHE  ·  GiB', 2, 14, 11, dim, 'left')
    text(c, '128 KiB / token', w - 2, 14, 11, dim, 'right')
    for (const n of [0, 4, 8, 12, 16]) {
      line(c, [left, y(n), right, y(n)], track, 1, n ? [2, 4] : [])
      line(c, [x(n), top, x(n), bottom], track, 1, [2, 4])
      text(c, n, left - 8, y(n), 11, dim, 'right')
      if (!phone || n % 8 === 0) {
        text(c, format(n * 8192), x(n), bottom + 19, 11, dim, n === 16 ? 'right' : 'center')
      }
    }
    text(c, 'TOKENS PER SEQUENCE', w / 2, h - 13, 10.5, dim)
    const fade = c.createLinearGradient(0, top, 0, bottom)
    fade.addColorStop(0, gold + '45')
    fade.addColorStop(1, gold + '04')
    c.fillStyle = fade
    c.beginPath()
    c.moveTo(left, bottom)
    c.lineTo(cx, cy)
    c.lineTo(cx, bottom)
    c.fill()
    line(c, [left, y(weight), right, y(weight)], size >= weight ? ink : dim, 1.25, [5, 5])
    text(c, 'Weights  14.96 GiB', left + 6, y(weight) + 15, phone ? 11 : 12, ink, 'left', 550)
    line(c, [left, bottom, right, top], wire, 1.1, [3, 5])
    line(c, [left, bottom, cx, cy], gold, 2.1)
    if (effects) {
      c.save()
      for (let i = 0; i < 6; i++) {
        const p = (clock * 0.37 + i / 6) % 1
        const offset = 4 + (i % 3) * 4
        streak(c, [left, bottom, x(size / 3), y(size / 3) + offset, x(size * 2 / 3), y(size * 2 / 3) + offset, cx, cy], p, 0.6, 1.1)
      }
      c.restore()
    }
    for (const n of [1, 4, 8, 16]) {
      circle(c, x(n), y(n), 3.5, n <= size ? gold : wire)
    }
    line(c, [cx, cy, cx, bottom], gold + '88', 1, [3, 4])
    glow(c, cx, cy, 25, gold, 0.45)
    circle(c, cx, cy, 7, paper)
    circle(c, cx, cy, 5, gold)
    const label = size < 1 ? +(count / 8).toFixed(1) + ' MiB' : +size.toFixed(2) + ' GiB'
    const width = 100
    const bx = Math.min(right - width, cx + 16)
    // Keep the readout below the line, including when it reaches the right edge.
    const by = Math.min(bottom - 20, cy + 29 + Math.max(0, cx - bx) * (bottom - top) / (right - left))
    box(c, bx, by - 15, width, 30, 6, panel, gold)
    text(c, label, bx + width / 2, by, 13, gold, 'center', 650)
  }
}

export default {
  title: 'KV cache growth',
  label: 'Tokens',
  draw: growthStage,
  seconds: 6,
  height: [346, 334],
  rest: [0.81, 0.81, 0.81],
  names: ['8K', '64K', '128K'],
  alt: 'At 128 KiB per token, one sequence grows from 1 GiB at 8,192 tokens to 8 GiB at 65,536 and 16 GiB at 131,072, overtaking the fixed 14.96 GiB of weights.',
  desc: [
    'Each token adds <b>128 KiB</b> across 32 blocks of Llama 3.1 8B. At 8,192 tokens, one sequence needs <b>1 GiB</b> for keys and values.',
    'Eight times as many tokens take eight times the space. At 65,536 tokens the cache takes <b>8 GiB</b>. The dashed line marks the fixed weight size.',
    'At 131,072 tokens, the cache for <b>one sequence</b> takes 16 GiB. It now occupies more memory than the 14.96 GiB of BF16 weights.',
  ],
}
