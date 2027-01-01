import {
  tau,
  inference,
  shades,
  outline,
  text,
  box,
  circle,
  glow,
  arc,
  path,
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
  panel,
  wire,
  dim,
  ink,
  gold,
  track,
} from './drawing.js'

// Figures 5A and 6A. The same columns persist in both layers through each pass.
function cacheStage(w, h, phone, fig) {
  const x = phone ? 37 : 50,
    r = phone ? 20 : 30,
    left = phone ? 66 : 108
  const gap = phone ? 4 : 9,
    pitch = (w - left - 10) / 5,
    cw = pitch - gap,
    ch = phone ? 55 : 53
  const cx = (i) => left + pitch * (i + 0.5)
  const ys = phone ? [84, 246] : [77, 222]
  const tokens = ['He', 'llo', 'world', '!', '!']
  const values = [
    ['0, 0, 3, 0', '0, 0, 0, 3', '0, 0, 0, 3'],
    ['−1.132, 1.722, 0.826, 0.991', '−0.640, 0.679, 0.092, 0.840', '−0.771, 0.640, 0.218, 0.631'],
  ]
  const blocks = ys.map((y, b) => {
    const top = y - ch / 2,
      bottom = y + ch / 2
    const writes = tokens.map((_, i) => [x + r, y, cx(0) - pitch * 0.5, top - 17, cx(i), top - 22, cx(i), top])
    const reads = tokens.map((_, i) => [
      cx(i),
      bottom,
      cx(i),
      bottom + 29,
      x + r + 18,
      bottom + 17,
      x + 0.8 * r,
      y + 0.6 * r,
    ])
    return { y, top, bottom, writes, reads, offset: b * 4.6 }
  })
  const transfer =
    'M' + x + ' ' + (ys[0] + r) + ' V' + (ys[1] - r) + ' a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r
  const passes = inference.passes.map((data, step) => {
    const i = data.attention.length - 1
    const route = []
    for (const [b, { y, top, writes, reads, offset: o }] of blocks.entries()) {
      const corner = 5,
        half = cw / 2 - corner
      const rim = 'M' + cx(i) + ' ' + top + ' h' + half + ' q5 0 5 5 v' + (ch - 10) + ' q0 5 -5 5 h-' + half
      route.push(segment(curvePath(writes[i]), o + 0.36, o + 1.45))
      route.push(segment(rim, o + 1.62, o + 2.51))
      route.push(
        segment(curvePath(reads[i]) + ' A' + r + ' ' + r + ' 0 0 1 ' + x + ' ' + (y + r), o + 2.56, o + 3.74)
      )
      if (b === 0) route.push(segment(transfer, 3.83, 4.6))
    }
    if (step < 2)
      route.push(
        segment(
          'M' +
            x +
            ' ' +
            (ys[1] + r) +
            ' a' +
            r +
            ' ' +
            r +
            ' 0 0 1 -' +
            r +
            ' -' +
            r +
            ' V' +
            ys[0] +
            ' a' +
            r +
            ' ' +
            r +
            ' 0 0 1 ' +
            2 * r +
            ' 0',
          8.62,
          9.6
        )
      )
    return route
  })
  return (c, step, t, effects) => {
    const count = step + 3,
      old = step ? count - 1 : 0,
      total = 2 * count,
      clock = step * 9.6 + t
    const commit = t >= blocks[1].offset + 1.45,
      done = t >= 8.34
    const returning = step === 2 ? 0 : pulse(t, 8.8, 9.37, 0.18)
    const label = step === 0 ? 'Hello world' : '!  ·  position ' + count
    heading(fig, label)
    text(c, 'BLOCK', x, 15, phone ? 9.5 : 11, dim)
    for (let i = 0; i < 5; i++) {
      const isInput = i >= old && i < count
      const name = i < count ? tokens[i] : '0' + (i + 1)
      text(c, name, cx(i), 15, phone ? (pitch < 43 ? 9.8 : 12) : 14, isInput ? ink : dim, 'center', 600)
    }
    line(c, [x, ys[0] + r, x, ys[1] - r], wire, 1, [2, 4])
    if (step < 2 && t >= 8.22) {
      c.save()
      c.globalAlpha = 0.64 * pulse(t, 8.62, 9.27, 0.32)
      line(c, [x - r, ys[1], x - r, ys[0]], wire, 1.2, [2, 4])
      c.restore()
    }
    for (const [b, block] of blocks.entries()) {
      const { y, writes, reads, offset } = block
      const local = t - offset
      const writing = pulse(local, 0.4, 1.5, 0.35)
      const reading = pulse(local, 2.35, 3.65, 0.42)
      const latch = pulse(local, 1.48, 2.54, 0.29)
      const live = local >= 1.45 ? count : old
      const active = pulse(local, 0, 0.36, 0.34) + pulse(local, 3.52, 3.77, 0.32)
      for (let i = 0; i < count; i++) {
        if (i >= old) {
          path(c, writes[i], writing > 0.1 ? wire : outline, 1.1)
          if (effects) current(c, writes[i], 0.12, false, clock, i + 1, 0.06 + 0.47 * writing)
        }
        if (i < live) {
          path(c, reads[i], reading > 0.12 ? wire : outline, 1)
          if (effects) current(c, reads[i], 0.16, false, clock, i + 1, 0.045 + 0.53 * reading)
        }
      }
      ring(
        c,
        x,
        y,
        r,
        active,
        'B' + (b + 1),
        phone ? '' : reading > 0.18 ? 'read' : writing > 0.15 ? 'write' : '',
        clock,
        effects && local >= -0.5 && local < 4.2
      )
      for (let i = 0; i < 5; i++) {
        const center = cx(i),
          u = center - cw / 2,
          liveSlot = i < live,
          hot = i === count - 1 ? latch : 0
        card(c, u, y, cw, ch, hot, !liveSlot)
        if (!liveSlot) {
          text(c, '0' + (i + 1), center, y, 11, dim)
          continue
        }
        const col = hot > 0.5 ? gold : i < old ? dim : ink
        line(c, [u + 5, y, u + cw - 5, y], outline)
        for (let k = 0; k < 2; k++) {
          const yy = y + ((k ? 1 : -1) * ch) / 4
          text(
            c,
            k ? 'V' : 'K',
            phone ? center : u + 11,
            yy,
            phone ? 12 : 13,
            col,
            phone ? 'center' : 'left',
            600
          )
          if (!phone) {
            for (let m = 0; m < 4; m++)
              box(
                c,
                u + 28 + (m * (cw - 36)) / 4,
                yy - 4,
                (cw - 36) / 4 - 2,
                8,
                1,
                i < old ? track : latch > 0.3 ? dim : wire
              )
          }
        }
        if (i < old) {
          // A lock marks the vectors that carry over unchanged from the previous pass.
          box(c, center - 7, y - ch / 2 - 6, 14, 12, 3, panel)
          arc(c, center, y - ch / 2 - 1, 2.7, Math.PI, tau, dim, 1.2)
          box(c, center - 4, y - ch / 2 - 1, 8, 5.5, 1, dim)
        }
        circle(c, center, y + ch / 2, 2.5, shades[i])
      }
      const value =
        live === count
          ? 'V' + ['₃', '₄', '₅'][step] + '  [' + values[b][step] + ']'
          : old
            ? old + ' pairs retained'
            : 'Waiting for input'
      const needRoom = phone && w < 300
      text(
        c,
        value,
        needRoom ? w / 2 + 9 : (w + x + r) / 2,
        block.bottom + 37,
        needRoom ? 10 : phone ? 11.5 : 12.5,
        live === count ? ink : dim
      )
    }
    const written = old * 2 + (t >= 1.45 ? count - old : 0) + (commit ? count - old : 0)
    let recap = old
      ? 2 * old + ' kept  +  ' + (written - 2 * old) + ' new  =  ' + written + ' pairs'
      : written + ' pairs saved'
    if (done) recap = total + ' pairs saved  ·  ' + (step === 2 ? 'STOP' : 'next token !')
    text(c, recap, w / 2, h - 22, phone ? 11.5 : 13, dim, 'center', 570)
    if (effects && returning) glow(c, ...locationAt(passes[step], t), 21, gold, 0.14 * returning)
    guide(c, passes[step], t, returning)
  }
}

export default {
  title: 'KV cache',
  label: 'Input',
  draw: cacheStage,
  seconds: 9.6,
  rest: [0.864, 0.864, 0.91],
  names: ['Prefill', 'Decode 1', 'Decode 2'],
  alt: 'Two blocks cache their own key and value pairs. Each block fills three slots during prefill and appends one pair for each exclamation mark. Past slots stay fixed.',
  desc: [
    'Each block stores a key <b>K</b> and a value <b>V</b> for all three prompt tokens. That makes <b>six pairs</b>. Compare the two values for <code>world</code> below the rows.',
    'The first <code>!</code> adds <b>slot 4</b> to each block. The locks mark earlier pairs that the new query reads without recomputing them.',
    'The second <code>!</code> adds <b>slot 5</b>. Each block reuses four saved pairs. The model picks <b>STOP</b>, so no sixth slot is needed.',
  ],
}
