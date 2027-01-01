import {
  smooth,
  pct,
  inference,
  shades,
  outline,
  text,
  box,
  glow,
  path,
  connector,
  curvePath,
  segment,
  locationAt,
  guide,
  card,
  current,
  heading,
  line,
  ring,
  pulse,
  wire,
  dim,
  ink,
  gold,
  track,
} from './drawing.js'

// Figure 3B. Read one row at a time. All three rows are available during prefill.
function maskStage(w, h, phone, fig) {
  const names = ['He', 'llo', 'world']
  const weights = [[1], [0.731, 0.269], inference.passes[0].attention]
  const x = phone ? 29 : 43,
    r = phone ? 23 : 32
  const left = phone ? Math.max(72, w * 0.215) : Math.max(118, w * 0.233)
  const pitch = (w - left - 9) / 3,
    gap = phone ? 5 : 10,
    cw = pitch - gap
  const ch = phone ? 56 : 58,
    rowY = (i) => (phone ? 77 : 72) + (phone ? 103 : 93) * i
  const cellX = (i) => left + i * pitch
  const sx = x + r
  const rows = weights.map((values, i) => {
    const y = rowY(i),
      rail = y + ch / 2,
      end = cellX(i + 1) - gap / 2
    const enter = connector(sx, y, left, rail, false)
    const gate = 'M' + left + ' ' + rail + ' H' + end
    const route = [segment(curvePath(enter), 0.74, 1.46)]
    if (i === 2) {
      const first = left + cw / 2
      route.push(
        segment('M' + left + ' ' + rail + ' H' + first, 1.46, 1.98),
        segment('M' + first + ' ' + rail + ' H' + end, 3.2, 5.98)
      )
    } else route.push(segment(gate, 1.46, 4.03))
    let link
    if (i < 2) {
      const bottom = rail + (phone ? 17 : 13),
        next = rowY(i + 1)
      link =
        'M' +
        end +
        ' ' +
        rail +
        ' Q' +
        end +
        ' ' +
        bottom +
        ' ' +
        (end - 17) +
        ' ' +
        bottom +
        ' H' +
        (sx + 23) +
        ' Q' +
        (sx + 6) +
        ' ' +
        bottom +
        ' ' +
        (sx + 6) +
        ' ' +
        (bottom + 15) +
        ' V' +
        (next - 6) +
        ' q0 6 -6 6'
      route.push(segment(link, 5.16, 6.6))
    }
    return { y, rail, end, enter, route, link: link ? new Path2D(link) : null }
  })
  return (c, step, t, effects) => {
    const clock = 6.6 * step + t
    const currentRow = rows[step]
    const { end, rail, route, link } = currentRow
    const [px] = locationAt(route, t)
    const gate = pulse(t, 4, 5.14, 0.32)
    heading(fig, names[step] + '   ·   ' + (step + 1) + ' of 3 keys')
    text(c, 'QUERY', x, 14, phone ? 10 : 11, dim)
    names.forEach((s, j) => {
      const mid = cellX(j) + cw / 2
      text(c, phone ? s : 'KEY  ·  ' + s, mid, 14, phone ? 12 : 11.5, j <= step ? ink : dim, 'center', 550)
    })
    for (const [i, row] of rows.entries()) {
      const active = step === i
      const powered = active ? 1 - smooth(t, 0.77, 1.19) : i === step + 1 ? smooth(t, 6.32, 6.6) : 0
      const { y, enter } = row
      path(c, enter, active ? wire : outline, 1.2)
      if (effects && active) current(c, enter, 0.65, phone, clock, i + 1, 0.14 + 0.62 * pulse(t, 0.5, 1.44))
      ring(c, x, y, r, powered, names[i], phone ? '' : 'Q' + (i + 1), clock, active && effects)
      for (let j = 0; j < 3; j++) {
        const u = cellX(j),
          cx = u + cw / 2,
          top = y - ch / 2
        if (j > i) {
          box(c, u, top, cw, ch, 7, '#1E1E1D', outline)
          c.save()
          c.clip()
          for (let k = -ch; k < cw + ch; k += 8) line(c, [u + k, top + ch, u + k + ch, top], '#FFFFFF0C', 1)
          c.restore()
          text(c, '−∞', cx, y - 7, phone ? 15 : 17, dim, 'center', 600)
          text(c, '0%', cx, y + 11, 11, dim)
          continue
        }
        const a = weights[i][j]
        const hot = active
          ? smooth(t, 1.21, 1.53) *
            (step === 2 ? 1 : 1 - smooth(t, 5.12, 5.4)) *
            smooth(px, u - 6, u + 6) *
            (j === i ? 1 : 1 - smooth(px, u + cw - 4, u + cw + 6))
          : 0
        card(c, u, y, cw, ch, hot)
        text(
          c,
          pct(a),
          cx,
          y - 6,
          phone ? (cw < 55 ? 10.8 : 12.5) : 15,
          hot > 0.48 ? gold : active ? ink : dim,
          'center',
          620
        )
        const bar = cw - (phone ? 12 : 24),
          bx = cx - bar / 2
        box(c, bx, y + 8, bar, 4, 2, track)
        box(c, bx, y + 8, bar * a, 4, 2, shades[j])
        if (j < i) line(c, [u + cw, row.rail, u + pitch, row.rail], wire, 1.2)
      }
    }
    if (link) {
      c.save()
      c.setLineDash([2, 5])
      c.strokeStyle = wire
      c.globalAlpha = 0.13 + 0.66 * smooth(t, 4.55, 5.35)
      c.stroke(link)
      c.restore()
    }
    if (effects) {
      for (let k = 0; k <= step; k++) {
        const a = cellX(k),
          q = [a, rail, a + cw * 0.28, rail + 2, a + cw * 0.65, rail + 2, a + cw, rail]
        current(c, q, weights[step][k], false, clock, k + 2, 0.05 + 0.43 * pulse(t, 1.6, 3.88))
      }
    }
    if (step < 2) {
      const top = currentRow.y - ch / 2 + 4
      line(c, [end, top, end, rail + 1], wire, 1.3)
      if (gate) {
        c.save()
        c.globalAlpha = gate
        glow(c, end, currentRow.y, 26, gold, 0.18)
        line(c, [end, top, end, rail], gold, 2.4)
        line(c, [end - 3, top, end + 3, top], gold, 1.5)
        c.restore()
      }
    }
    guide(c, route, t, 0)
    const foot = h - 26
    const info =
      step === 0
        ? '2 masked keys   ·   0% each'
        : step === 1
          ? '1 masked key   ·   0%'
          : 'He   ·   score 0   →   9.0%'
    text(c, info, w / 2, foot, phone ? 11.2 : 13, dim, 'center', 530)
  }
}

export default {
  title: 'Causal mask',
  label: 'Query',
  draw: maskStage,
  seconds: 6.6,
  rest: [0.69, 0.69, 0.386],
  names: ['He', 'llo', 'world'],
  alt: 'The three rows of the causal mask let He see one key, llo see two and world see all three. The cells above the diagonal have zero attention.',
  desc: [
    '<code>He</code> can see only itself. Both future keys score <b>−∞</b> and get zero attention. The three rows can run in parallel during prefill.',
    '<code>llo</code> can read <code>He</code> and itself. Its attention splits <b>73.1%</b> and <b>26.9%</b>. The gate still blocks <code>world</code>.',
    '<code>world</code> can read all three keys. Its score for <code>He</code> is <b>0</b>. Since e⁰ = 1, that key still gets <b>9.0%</b>.',
  ],
}
