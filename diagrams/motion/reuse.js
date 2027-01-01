import {
  heading, text, card, box, connector, path, curvePath, segment, guide, current,
  smooth, pulse, line, glow, dim, ink, gold, track, wire, shades,
} from './drawing.js'

const rows = [1000, 1, 8]
const size = 4096
const flops = rows.map(n => {
  const ops = n * size * size * 2
  return ops >= 1e9 ? (ops / 1e9).toFixed(1) + 'B' : (ops / 1e6).toFixed(1) + 'M'
})

function reuseStage(w, h, phone, fig) {
  const side = Math.min(w * 0.37, 166)
  const x = 3 + side / 2, y = 134
  const start = w - side - 3
  const pitch = (side - 12) / 10
  const tile = x + pitch * 2.5
  // Group the prefill rows so both the small and large workloads remain legible.
  const groups = [10, 1, 8].map(count => Array.from({ length: count }, (_, i) => {
    const cy = y + (i - (count - 1) / 2) * 20
    const q = connector(tile, y - pitch * 0.5, start, cy, false)
    const begin = 0.6 + i * (2.8 / count)
    return { cy, q, begin, route: [segment(curvePath(q), begin, begin + 1.45)] }
  }))
  return (c, step, t, effects) => {
    const n = rows[step], lanes = groups[step]
    const clock = step * 6 + t
    heading(fig, flops[step] + ' FLOPs')
    text(c, 'W_Q  ·  BF16', x, 13, phone ? 11 : 12, dim)
    text(c, ['1,000 rows', '1 row', '8 rows'][step], start + side / 2, 13, phone ? 11 : 12, ink, 'center', 600)
    card(c, 3, y, side, side, 0)
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 10; j++) {
        const active = i === 7 && j === 4
        const color = ['#393936', '#4D4C47', '#565650', '#42423E'][(i + 3 * j + i * j) % 4]
        box(c, x + (i - 5) * pitch + 1, y + (j - 5) * pitch + 1, pitch - 2, pitch - 2, 1, active ? gold : color)
      }
    }
    glow(c, tile, y - pitch / 2, 23, gold, 0.45)
    for (const [i, { q, begin, cy }] of lanes.entries()) {
      const applied = smooth(t, begin + 1.35, begin + 1.75)
      const busy = pulse(t, begin, begin + 1.45)
      path(c, q, applied ? wire : track)
      if (effects) current(c, q, 0.13, false, clock, i, busy * 0.65)
      card(c, start, cy, side, 16, pulse(t, begin + 1.45, begin + 1.65))
      for (let j = 0; j < 10; j++) {
        box(c, start + 7 + j * pitch, cy - 4, pitch - 2, 8, 1, applied * 10 > j ? shades[(i + j) % 5] : track)
      }
    }
    for (const { route, begin } of lanes) {
      if (t >= begin && t < begin + 1.45) guide(c, route, t, 0)
    }
    text(c, '32 MiB', x, 256, 13, ink, 'center', 600)
    text(c, ['100 rows/strip', '1 request', '8 requests'][step], start + side / 2, 256, phone ? 11 : 13, dim)
    line(c, [3, 279, w - 3, 279], track)
    text(c, 'ROWS PER WEIGHT', 3, h - 24, 11, dim, 'left')
    text(c, n.toLocaleString('en-US') + '×', w - 3, h - 24, 16, gold, 'right', 650)
  }
}

export default {
  title: 'Weight reuse',
  label: 'Work',
  draw: reuseStage,
  seconds: 6,
  height: [330, 330],
  rest: [0.86, 0.64, 0.86],
  names: ['Prefill', 'Decode', 'Batch'],
  alt: 'One 32 MiB query projection serves 1,000 prompt rows, a single decode row, or eight rows in a batch. The amount of arithmetic scales with the row count.',
  desc: [
    'Follow one gold tile of the query matrix. Each strip represents <b>100 prompt rows</b>. The full projection does 33.6 billion operations across 1,000 rows.',
    'One new token needs the same weights for just <b>one row</b>. Arithmetic falls by a factor of 1,000, so reading weights can dominate the time between tokens.',
    'Batching <b>eight requests</b> lets eight new rows share weight reads. The projection does eight times the work of one decode row. Each request still reads its own KV cache.',
  ],
}
