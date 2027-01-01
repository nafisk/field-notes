import {
  tau,
  ramp,
  smooth,
  spring,
  pct,
  inference,
  shades,
  outline,
  text,
  box,
  circle,
  glow,
  arc,
  connector,
  curvePath,
  segment,
  locationAt,
  guide,
  wireBundle,
  card,
  silver,
  halo,
  current,
  paper,
  wire,
  dim,
  ink,
  gold,
  track,
} from './drawing.js'

const timing = {
  depart: 0.9,
  read: 1.94,
  turn: 2.08,
  score: 3.12,
  choose: 3.28,
  emit: 4.2,
  leave: 5.32,
  send: 5.95,
  land: 8,
}
function layout(w, phone) {
  const sw = phone ? (w - 16) / 5 : Math.max(140, Math.round(w * 0.234))
  const x = phone ? w / 2 : w * 0.49,
    y = phone ? 186 : 160,
    r = phone ? 43 : Math.min(62, w * 0.093),
    radius = r + 5
  const rw = phone ? (w - 52) / 3 : Math.max(114, w * 0.207),
    sh = phone ? 54 : 37,
    rh = 52
  const slots = Array.from({ length: 5 }, (_, i) => (phone ? [i * (sw + 4), 59] : [2, 65 + i * 48]))
  const choices = Array.from({ length: 3 }, (_, i) =>
    phone ? [2 + i * (rw + 7), 303] : [w - rw - 40, 87 + 73 * i]
  )
  const inputs = slots.map(([left, cy], i) => {
    const angle = phone ? -Math.PI * 0.5 + (i - 2) * 0.4 : Math.PI - (i - 2) * 0.41
    const q = connector(
      left + (phone ? sw / 2 : sw),
      cy + (phone ? sh / 2 : 0),
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * radius,
      phone
    )
    return { q, angle }
  })
  const outputs = choices.map(([left, cy], i) => {
    const angle = phone ? Math.PI * 0.5 - (i - 1) * 0.57 : (i - 1) * 0.52
    const q = connector(
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * radius,
      left + (phone ? rw / 2 : 0),
      cy - (phone ? rh / 2 : 0),
      phone
    )
    return { q, angle }
  })
  const tm = timing
  const passes = inference.passes.map((data, index) => {
    const source = inputs[index + 2],
      target = outputs[data.winner - 3]
    const ccw = (index === 2) !== phone
    const arcD =
      'M' +
      source.q.slice(-2) +
      ' A' +
      radius +
      ',' +
      radius +
      ' 0 0 ' +
      (ccw ? 0 : 1) +
      ' ' +
      target.q.slice(0, 2)
    const route = [
      segment(curvePath(source.q), tm.depart, tm.read),
      segment(arcD, tm.turn, tm.score),
      segment(curvePath(target.q), tm.choose, tm.emit),
    ]
    if (data.winner === 5) return { route }
    // Continue around the card edge, leaving both the label and percentage readable.
    const [left, cy] = choices[0],
      top = cy - rh / 2,
      bottom = cy + rh / 2,
      right = left + rw,
      mid = left + rw / 2
    const border = phone
      ? 'M' + mid + ' ' + top + ' H' + (right - 7) + ' q7 0 7 7 V' + (bottom - 7) + ' q0 7 -7 7 H' + mid
      : 'M' + left + ' ' + cy + ' V' + (top + 7) + ' q0 -7 7 -7 H' + (right - 7) + ' q7 0 7 7 V' + cy
    const [u, v] = inputs[index + 3].q
    const back = phone
      ? 'M' +
        mid +
        ' ' +
        bottom +
        ' V337 q0 15 15 15 H' +
        (w - 34) +
        ' q15 0 15 -15 V131 C' +
        (w - 19) +
        ' 104 ' +
        u +
        ' 125 ' +
        u +
        ' ' +
        v
      : 'M' +
        right +
        ' ' +
        cy +
        ' q21 0 21 21 V294 q0 22 -22 22 H' +
        (u + 47) +
        ' q-22 0 -22 -22 V' +
        (v + 19) +
        ' q0 -19 -19 -19 H' +
        u
    route.push(segment(border, tm.leave, tm.send), segment(back, tm.send, tm.land))
    return { route, back: new Path2D(back) }
  })
  return { sw, sh, rw, rh, x, y, r, slots, choices, inputs, outputs, passes }
}
function wake(c, route, t) {
  // Flecks drift only a few pixels from the trail, then disappear at the handoff.
  const amount = smooth(t, timing.send, timing.send + 0.25) * (1 - smooth(t, timing.land - 0.3, timing.land))
  if (!amount) return
  c.save()
  for (let i = 0; i < 34; i++) {
    const life = (t * 2.8 + i * 0.618) % 1
    const [x, y] = locationAt(route, t - life * 0.36)
    const a = i * 2.4,
      d = (3 + (i % 9)) * Math.sqrt(life)
    c.globalAlpha = amount * 0.6 * Math.sin(life * Math.PI) * (1 - life * 0.8)
    circle(c, x + d * Math.cos(a), y + d * Math.sin(a), 0.65 + (i % 4) * 0.21, ink)
  }
  c.restore()
}
function query(c, g, values, step, active, phone) {
  const { x, y, r } = g
  c.save()
  if (active) glow(c, x, y, r * 1.64, gold, active * 0.18)
  circle(c, x, y, r + 4, paper)
  for (let i = 0; i < 80; i++) {
    const a = (i * tau) / 80
    arc(c, x, y, r + 10, a, a + 0.012, i % 5 === 0 ? wire : outline, i % 5 === 0 ? 5 : 3)
  }
  c.globalAlpha = 0.61 + 0.39 * active
  let a = -Math.PI / 2
  values.forEach((v, i) => {
    const end = a + tau * v
    if (end - a > 0.025) arc(c, x, y, r - 3, a + 0.012, end - 0.012, shades[i], phone ? 4 : 5)
    a = end
  })
  c.globalAlpha = 1
  arc(c, x, y, r - 12, 0, tau, track)
  arc(c, x, y, r + 5, 0, tau, outline)
  if (active) {
    c.globalAlpha = active
    arc(c, x, y, r + 5, 0, tau, gold + 'A6', 1.45)
    c.globalAlpha = 1
  }
  text(c, step ? '!' : 'world', x, y - 6, phone ? 15 : 19, active > 0.5 ? gold : ink, 'center', 650)
  text(c, 'pos ' + (step + 3), x, y + (phone ? 10 : 14), phone ? 10 : 11, dim)
  c.restore()
}
function decodeStage(w, h, phone, fig) {
  const out = fig.querySelector('.out')
  const g = layout(w, phone)
  const { sw, sh, rw, rh, x, y, r, slots, choices, inputs, outputs, passes } = g
  const labels = ['He', 'llo', 'world', '!', '!'],
    picks = ['!', '.', 'STOP']
  const tm = timing
  return (c, step, t, effects) => {
    const data = inference.passes[step],
      { route, back } = passes[step]
    const ready = t >= tm.emit,
      finished = !back && ready
    const reply = '!'.repeat(step + Number(ready && !!back))
    if (out.textContent !== reply) out.textContent = reply
    out.classList.toggle('finished', finished)
    const read = 1 - smooth(t, tm.depart, tm.depart + 0.31)
    const mixFocus = smooth(t, tm.read - 0.32, tm.read) * (1 - smooth(t, tm.choose, tm.choose + 0.29))
    const winFocus =
      smooth(t, tm.emit - 0.29, tm.emit) * (back ? 1 - smooth(t, tm.send - 0.08, tm.send + 0.19) : 1)
    const returning = back ? smooth(t, tm.send, tm.send + 0.21) * (1 - smooth(t, tm.land - 0.31, tm.land)) : 0
    const arrive = back ? smooth(t, tm.land - 0.26, tm.land) : 0
    const rank = spring(t, tm.score - 0.48, tm.choose)
    const count = data.attention.length
    const clock = step * tm.land + t
    const quiet =
      smooth(t, tm.emit - 0.18, tm.leave + 0.24) * (back ? 1 - smooth(t, tm.land - 0.66, tm.land) : 1)
    const level = effects ? 1 - quiet * (back ? 0.72 : 0.96) : 0
    const reading = smooth(t, 0.1, tm.depart) * (1 - smooth(t, tm.read - 0.2, tm.score))
    const scoring = smooth(t, tm.turn + 0.15, tm.score) * (1 - smooth(t, tm.emit - 0.2, tm.leave))
    if (effects) halo(c, g, clock, level, mixFocus, phone)
    if (phone) {
      text(c, 'CACHE  /  ATTENTION', 1, 12, 10.5, dim, 'left')
      text(c, count + ' SLOTS', w, 12, 10.5, dim, 'right')
      text(c, 'QUERY', x - r - 23, y, 10, dim, 'right')
      text(c, 'TOP 3', 2, 258, 10, dim, 'left')
    } else {
      text(c, 'KV CACHE', 3, 17, 11, dim, 'left')
      text(c, 'SHARE', sw, 17, 11, dim, 'right')
      text(c, 'CURRENT QUERY', x, 17, 11, dim)
      text(c, 'FINAL TOP 3', choices[0][0] + rw / 2, 17, 11, dim)
    }
    if (back) {
      c.save()
      c.strokeStyle = wire
      c.setLineDash([2, 5])
      c.lineWidth = 1.3
      c.globalAlpha = 0.22 + 0.65 * smooth(t, tm.emit + 0.45, tm.leave)
      c.stroke(back)
      c.restore()
    }
    data.attention.forEach((v, i) => wireBundle(c, inputs[i].q, v, phone))
    outputs.forEach((o) => wireBundle(c, o.q, 0.15, phone))
    if (effects) {
      data.attention.forEach((v, i) =>
        current(
          c,
          inputs[i].q,
          v,
          phone,
          clock,
          i + 1,
          level * (0.41 + 0.43 * reading) * (0.76 + 0.24 * Math.sqrt(v))
        )
      )
      outputs.forEach((o, i) => current(c, o.q, 0.15, phone, clock, i + 7, level * (0.23 + 0.56 * scoring)))
      const wave = ramp(t, tm.read, tm.read + 0.82)
      if (wave > 0 && wave < 1) {
        c.save()
        c.globalAlpha = 0.25 * (1 - wave) ** 2
        arc(c, x, y, r + 6 + wave * (phone ? 23 : 37), 0, tau, silver, 1.4)
        c.restore()
      }
    }
    for (const [i, [sx, sy]] of slots.entries()) {
      const live = i < count
      const hot = i === count - 1 ? read : i === count ? arrive : 0
      card(c, sx, sy, sw, sh, hot, !live)
      const color = hot > 0.5 ? gold : ink
      if (!live) {
        text(c, '0' + (i + 1), sx + (phone ? sw / 2 : 10), sy, 11, dim, phone ? 'center' : 'left')
        if (!phone) text(c, 'empty', sx + sw - 11, sy, 12, dim, 'right')
        continue
      }
      const amt = pct(data.attention[i])
      if (phone) {
        text(c, labels[i], sx + sw / 2, sy - 9, w < 305 ? 11 : 13, color, 'center', 640)
        text(c, amt, sx + sw / 2, sy + 10, w < 305 ? 10 : 11.5, dim)
      } else {
        text(c, '0' + (i + 1), sx + 10, sy, 10.5, dim, 'left')
        text(c, labels[i], sx + 33, sy, 14.5, color, 'left', 620)
        text(c, amt, sx + sw - 11, sy, 13, dim, 'right', 550)
      }
      box(c, sx + 6, sy + sh / 2 - 3, (sw - 12) * data.attention[i], 2, 1, shades[i])
      circle(c, ...inputs[i].q.slice(0, 2), 2.4, shades[i])
    }
    query(c, g, data.attention, step, mixFocus, phone)
    for (const [i, [ox, oy]] of choices.entries()) {
      const win = data.winner === i + 3,
        hot = win ? winFocus : 0
      const value = rank > 0.8 ? pct(data.output[i + 3]) : '···'
      const label = hot > 0.5 ? gold : ink
      card(c, ox, oy, rw, rh, hot)
      if (phone) {
        text(c, picks[i], ox + rw / 2, oy - 10, 14, label, 'center', 660)
        text(c, value, ox + rw / 2, oy + 7, 12.5, label)
      } else {
        text(c, picks[i], ox + 12, oy - 5, i === 2 ? 13 : 18, label, 'left', 640)
        text(c, value, ox + rw - 12, oy - 5, 14, label, 'right')
      }
      box(c, ox + 10, oy + rh / 2 - 10, rw - 20, 3.5, 2, track)
      box(c, ox + 10, oy + rh / 2 - 10, (rw - 20) * data.output[i + 3] * rank, 3.5, 2, dim)
      if (win && ready) {
        const gx = ox + rw - 10,
          gy = oy - rh / 2 + 7
        c.save()
        c.strokeStyle = label
        c.lineWidth = 1.5
        c.lineCap = 'round'
        c.lineJoin = 'round'
        c.beginPath()
        c.moveTo(gx - 4, gy)
        c.lineTo(gx - 1, gy + 2.5)
        c.lineTo(gx + 3, gy - 2.5)
        c.stroke()
        c.restore()
      }
    }
    if (!phone) {
      text(c, 'Block 1', x, y + r + 32, 12, dim)
      text(c, 'attention', x, y + r + 48, 12, dim)
    }
    if (back && !phone) {
      text(c, 'NEXT INPUT  ·  SLOT 0' + (count + 1), (w + sw + 22) / 2, 293, 10.5, dim)
    } else if (finished) {
      text(c, 'REPLY COMPLETE   ·   !!', w / 2, phone ? 351 : 309, 11.5, ink, 'center', 600)
    }
    if (effects && back) wake(c, route, t)
    guide(c, route, t, returning)
  }
}

export default {
  title: 'Token by token',
  top: '<div class="io"><span class="label">Prompt</span><b>Hello world</b></div><svg class="chevron" width="27" height="12" viewBox="0 0 27 12" aria-hidden="true"><path d="M0 6H25M20 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg><div class="io"><span class="label">Reply</span><span class="out"></span></div><span class="spacer"></span>',
  alt: 'The query for world reads three cached positions. The model chooses an exclamation mark twice. Each becomes the next input, adding a key and value in slots 4 and 5. STOP ends the reply.',
  height: [340, 373],
  draw: decodeStage,
  names: ['Prefill', 'Decode 1', 'Decode 2'],
  seconds: 8,
  desc: [
    'The query for <code>world</code> reads all three slots. The cache bars show attention in Block 1. Greedy decoding picks <code>!</code> as the next input.',
    'The first <code>!</code> adds its key and value to <b>slot 4</b>. A second <code>!</code> wins with <b>38.6%</b>, just ahead of STOP at 31.6%.',
    'At <b>position 5</b>, RoPE rotates the query for the second <code>!</code> differently. <b>STOP</b> ends the reply at <code>!!</code> without adding a sixth slot.',
  ],
}
