import {
  heading, text, card, box, connector, path, current, curvePath, segment, guide,
  smooth, pulse, line, dim, ink, gold, track, wire, paper,
} from './drawing.js'

function embeddingStage(w, h, phone, fig) {
  const left = Math.min(129, w * 0.22)
  const width = Math.min(179, w * 0.335)
  const table = (w + left - 2 * width) / 2
  const result = w - width
  const y = i => 52 + i * 42
  const pos = i => 65 + i * 74
  const rows = ['He', 'llo', ' world'].map((token, i) => {
    const read = connector(left, pos(i), table, y(i), false)
    const write = connector(table + width, y(i), result, pos(i), false)
    return { token, read, write, route: [
      segment(curvePath(read), 0.24, 1.38),
      segment(`M${table} ${y(i)} l6 13 h${width - 12} l6 -13`, 1.38, 2.48),
      segment(curvePath(write), 2.48, 3.8),
    ] }
  })
  function vector(c, x, cy, i, active, empty) {
    card(c, x, cy, width - 2, 34, active, empty)
    for (let j = 0; j < 4; j++) {
      const cx = x + 3 + ((width - 8) / 4) * (j + 0.5)
      if (empty) box(c, cx - 2, cy - 1, 4, 2, 1, track)
      else {
        if (i === j) box(c, cx - 8, cy - 11, 16, 22, 3, active ? gold : ink)
        text(c, i === j ? '2' : '0', cx, cy, phone ? 12 : 14, i === j ? paper : dim, 'center', 600)
      }
    }
  }
  return (c, step, t, effects) => {
    const clock = step * 5.6 + t
    const copied = step + Number(t >= 3.8)
    heading(fig, 'ID ' + step + ' → row ' + step)
    for (const [title, x] of [
      ['TOKEN ID', left / 2], ['TABLE', table + width / 2], ['BLOCK 1', result + width / 2],
    ]) text(c, title, x, 13, phone ? 10 : 11, dim)
    for (const [i, { token, read, write }] of rows.entries()) {
      const now = i === step
      for (const [q, a, b] of [[read, 0.24, 1.38], [write, 2.48, 3.8]]) {
        path(c, q, now ? wire : track)
        if (effects && now) current(c, q, 0.24, false, clock, i, pulse(t, a, b))
      }
      card(c, 2, pos(i), left - 2, 52, Number(now))
      text(c, token, left / 2, pos(i) - 10, phone ? 12 : 15, ink)
      text(c, i, left / 2, pos(i) + 11, 14, now ? gold : dim, 'center', 700)
      vector(c, table, y(i), i, now ? smooth(t, 1, 1.38) : 0, false)
      vector(c, result, pos(i), i, now ? smooth(t, 3.6, 3.8) : 0, i >= copied)
    }
    for (let i = 3; i < 6; i++) {
      card(c, table, y(i), width - 2, 34, 0, true)
      text(c, 'unread', table + width / 2, y(i), phone ? 11 : 12, dim)
    }
    if (t < 3.8) guide(c, rows[step].route, t, 0)
    text(c, '3 × int32', left / 2, 289, phone ? 10 : 12, dim)
    text(c, '6 × 4', table + width / 2, 289, phone ? 10 : 12, dim)
    text(c, copied + ' × 4', result + width / 2, 289, phone ? 10 : 12, ink)
    line(c, [2, 310, w - 2, 310], track)
    text(c, 'Llama 3.1 8B', 3, 333, phone ? 11 : 13, dim, 'left')
    text(c, copied * 8 + ' KiB read', w - 3, 333, phone ? 12 : 14, gold, 'right', 600)
  }
}

export default {
  title: 'Embedding lookup',
  label: 'Lookup',
  draw: embeddingStage,
  seconds: 5.6,
  height: [358, 358],
  rest: [0.8, 0.8, 0.8],
  names: ['He', 'llo', 'world'],
  alt: 'IDs 0, 1 and 2 copy three four-number rows from the frozen embedding table into the input matrix. Rows 3 through 5 stay unread.',
  desc: [
    '<code>He</code> has ID <b>0</b>. The GPU uses it as an address and copies row zero into the first position. The table stays fixed.',
    '<code>llo</code> has ID <b>1</b>. Its four values form the second row. The animation traces one lookup at a time, though the GPU can read all three together.',
    '<code> world</code> has ID <b>2</b>. Three rows now enter Block 1. With 4,096 BF16 values per row in Llama 3.1 8B, the same three lookups read <b>24 KiB</b>.',
  ],
}
