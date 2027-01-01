import {
  inference, heading, card, connector, curvePath, segment, path, guide, current,
  ring, text, line, pulse, smooth, dim, ink, gold, wire, track,
} from './drawing.js'

function replyStage(w, h, phone, fig) {
  const left = phone ? w * 0.27 : w * 0.22
  const right = w - left
  const x = w / 2, y = 149
  const radius = Math.min(phone ? 42 : 55, w * 0.135)
  const row = i => 49 + 50 * i
  const inputs = Array.from({ length: 5 }, (_, i) => {
    const angle = (i - 2) * 0.42
    return connector(left, row(i), x - radius * Math.cos(angle), y + radius * Math.sin(angle), false)
  })
  const output = connector(x + radius, y, right, y, false)
  const reads = inputs.map(q => [segment(curvePath(q), 0.25, 1.65)])
  const send = [segment(curvePath(output), 2.2, 3.35)]
  const turns = inference.passes.map(({ winner }, i) => {
    const back = winner === 3
      ? `M${right + left / 2} ${y + 27} V268 Q${right + left / 2} 289 ${right + left / 2 - 21} 289 H${left + 36} Q${left + 16} 289 ${left + 16} 269 V${row(i + 3) + 16} Q${left + 16} ${row(i + 3)} ${left} ${row(i + 3)}`
      : null
    return {
      back: back && new Path2D(back),
      reads: i ? [reads[2 + i]] : reads.slice(0, 3),
      loop: back && [segment(back, 4.2, 6.45)],
    }
  })
  return (c, step, t, effects) => {
    const { reads: activeReads, back, loop } = turns[step]
    const clock = step * 7 + t
    const picked = t >= 3.35
    const emitted = step + Number(picked && !!loop)
    const end = picked && !loop
    const color = picked ? gold : dim
    heading(fig, emitted ? '!'.repeat(emitted) : '…')
    text(c, step ? 'GPU INPUT' : 'CPU → GPU', left / 2, 13, phone ? 10 : 11, dim)
    text(c, 'NEXT TOKEN', right + left / 2, 13, phone ? 10 : 11, dim)
    text(c, 'Hello world', x, 49, phone ? 12 : 16, ink, 'center', 620)
    text(c, 'Same weights', x, y + radius + 27, phone ? 10 : 12, dim)
    if (back) {
      c.strokeStyle = wire
      c.lineWidth = 1
      c.stroke(back)
      line(c, [x + 5, 284, x, 289, x + 5, 294], wire)
    }
    for (const [i, q] of inputs.entries()) {
      const active = step ? i === 2 + step : i < 3
      const filled = i <= 2 + step || (i === 3 + step && t >= 6.45)
      const level = active ? pulse(t, 0.15, 1.65) : Number(i === 3 + step) * smooth(t, 6.35, 6.55)
      if (active || filled) path(c, q, active ? wire : track)
      if (effects && level && active) current(c, q, 0.5, false, clock, i, level)
      card(c, 2, row(i), left - 2, 39, level, !filled)
      const token = ['He', 'llo', ' world', '!', '!'][i]
      text(c, filled ? token : '···', left / 2, row(i) - (filled ? 7 : 0), phone ? 12 : 14, level > 0.5 ? gold : ink, 'center', 600)
      if (filled) text(c, 'ID ' + Math.min(i, 3), left / 2, row(i) + 9, 10, dim)
    }
    path(c, output, wire)
    if (effects) current(c, output, 0.7, false, clock, 3, pulse(t, 2.25, 3.35))
    ring(c, x, y, radius, pulse(t, 1.65, 2.2), 'GPU', '2 blocks', clock, effects)
    card(c, right, y, left - 2, 54, smooth(t, 3.25, 3.55), !picked)
    text(c, picked ? (loop ? '!' : 'STOP') : '···', right + left / 2, y, end ? 16 : 21, color, 'center', 700)
    if (t < 1.65) {
      for (const route of activeReads) guide(c, route, t, step ? 1 : 0)
    } else if (t >= 2.2 && !picked) guide(c, send, t, 0)
    else if (loop && t >= 4.2 && t < 6.45) guide(c, loop, t, 1)
    text(c, end ? 'Reply complete  ·  !!' : picked ? 'Feed ! back as ID 3' : step ? 'Read one new token' : 'Read three IDs in parallel',
      x, h - 17, phone ? 11.5 : 13, end ? gold : dim)
  }
}

export default {
  title: 'One request, three passes',
  label: 'Reply',
  draw: replyStage,
  seconds: 7,
  height: [338, 338],
  rest: [0.94, 0.94, 0.75],
  names: ['Prefill', 'Decode 1', 'Decode 2'],
  alt: 'The CPU splits Hello world into IDs 0, 1 and 2. The GPU predicts two exclamation marks on successive passes, then a hidden stop token.',
  desc: [
    'The CPU sends three IDs to the GPU. <b>Prefill</b> reads them together and predicts the first <code>!</code>. The wait for that first token is <b>TTFT</b>.',
    'The first <code>!</code> becomes the next input. With the prompt already cached, the same weights predict another <code>!</code>. The interval between them is <b>ITL</b>.',
    'The second <code>!</code> goes back through the model. This time it selects <b>STOP</b>. The user sees <code>!!</code> and the server ends the request.',
  ],
}
