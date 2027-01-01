import {
  heading, text, card, path, connector, segment, guide, ring, current, line,
  circle, pulse, smooth, dim, ink, gold, wire,
} from './drawing.js'

// The same three positions run through both branches. Only attention crosses rows.
function blockStage(w, h, phone, fig) {
  const rail = w * 0.24
  const x = w * 0.697
  const width = Math.min(w * 0.57, 285)
  const pitch = Math.min(65, width * 0.275)
  const first = 31, stride = 159
  const routes = [first, first + stride].map((y, index) => {
    const end = y + stride
    const enter = `M${rail + (index ? 24 : 0)} ${y} H${x - 16} q16 0 16 16 v4`
    const exit = `M${x} ${end - 24} v8 q0 16 -16 16 H${rail + 24}`
    const skip = `M${rail} ${y + (index ? 24 : 4)} V${end - 24}`
    return {
      paths: [enter, exit, skip].map(d => new Path2D(d)),
      send: [segment(enter, index ? 0.1 : 0.3, index ? 1 : 1.6)],
      add: [segment(exit, index ? 2.55 : 0.25, index ? 3.8 : 1.75)],
      bypass: [segment(skip, index ? 2.55 : 0.25, index ? 3.8 : 1.75)],
    }
  })
  const pairs = []
  for (let i = 0; i < 3; i++) {
    for (let j = i; j < 3; j++) pairs.push([i, j])
  }
  return (c, step, t, effects) => {
    const clock = step * 5.8 + t
    const done = step === 2 && t >= 3.8
    heading(fig, done ? 'Output [3, 4]' : step ? 'Sum [3, 4]' : 'Input [3, 4]')
    text(c, 'INPUT', rail, 11, 11, dim)
    circle(c, rail, first, 4, ink)
    for (const [i, route] of routes.entries()) {
      const y = first + stride * i
      const end = y + stride
      const start = i ? 1 : 1.6
      const finish = i ? 3.8 : 1.75
      const entering = step === i * 2
      const adding = step === i + 1
      const norm = entering ? pulse(t, start, start + 0.4) : 0
      const work = entering ? smooth(t, start, start + 0.5) : 0
      const amount = adding ? smooth(t, finish - 0.25, finish) : 0
      const branch = i ? 'SwiGLU MLP' : 'Self-attention'
      for (const d of route.paths) {
        c.lineWidth = 1.3
        c.strokeStyle = wire
        c.stroke(d)
      }
      line(c, [x, y + 44, x, y + 51], wire)
      card(c, x - width / 2, y + 93, width, 84, work)
      text(c, branch, x, y + 115, phone ? 12 : 14, work ? gold : ink, 'center', 600)
      card(c, x - 48, y + 33, 96, 23, norm)
      text(c, 'RMSNorm ' + (i + 1), x, y + 34, 11, norm ? gold : ink)
      for (const [a, b] of pairs) {
        if (i && a !== b) continue
        const u = x + (a - 1) * pitch, v = x + (b - 1) * pitch
        const q = connector(u, y + 64, v, y + 94, true)
        path(c, q, work ? dim : wire, 1.15)
        if (effects && work) current(c, q, 0.1, true, clock, a + b, work * 0.6)
        if (i) {
          for (const side of [-1, 1]) {
            line(c, [u, y + 64, u + side * 11, y + 79, u, y + 94], wire)
            circle(c, u + side * 11, y + 79, 2, dim)
          }
        }
        if (work) {
          const p = smooth(t, start + 0.1, start + (i ? 1.45 : 2.3))
          circle(c, u + (v - u) * p * p * (3 - 2 * p), y + 64 + 30 * p, 2.7, gold)
        }
      }
      for (const offset of [-pitch, 0, pitch]) {
        for (const dy of [64, 94]) circle(c, x + offset, y + dy, 4, work ? gold : ink)
      }
      text(c, 'Residual', rail - 8, y + 78, phone ? 10 : 12, dim, 'right')
      ring(c, rail, end, 20, amount, '+', '', clock, effects && adding)
      if (entering && t <= start) guide(c, route.send, t, 0)
      if (adding && t >= route.add[0].begin && t <= finish) {
        guide(c, route.add, t, 0)
        guide(c, route.bypass, t, 0)
      }
      if (amount) {
        if (i) text(c, 'Output', rail, end + 38, 11, gold)
        else text(c, 'First sum', rail + 6, end + 37, 11, gold, 'left')
      }
    }
    text(c, '3 rows × 4 values', x, h - 18, phone ? 11 : 13, done ? gold : ink)
  }
}

export default {
  title: 'Inside one block',
  label: 'Shape',
  draw: blockStage,
  seconds: 5.8,
  height: [406, 406],
  rest: [0.78, 0.68, 0.84],
  names: ['Mix rows', 'First sum', 'MLP + add'],
  alt: 'Each branch starts from a normalized copy. Attention mixes earlier rows, then the MLP updates rows independently. Two additions preserve the three-by-four shape.',
  desc: [
    '<b>RMSNorm</b> rescales a copy of each row. Attention lets the third row use all three positions, while the first can use only itself.',
    'The original rows travel down the left path. Adding the attention update gives the <b>first sum</b>, still three rows of four values.',
    'The MLP processes each normalized row separately. It widens from 4 to 6 values, gates them, then projects back to 4. A <b>second addition</b> completes the block.',
  ],
}
