import {
  mix,
  smooth,
  pct,
  inference,
  shades,
  text,
  box,
  circle,
  glow,
  path,
  streak,
  paper,
  panel,
  wire,
  dim,
  ink,
  gold,
} from './drawing.js'

function samplingStage(w, h, phone, fig) {
  const colors = [shades[0], shades[1], shades[3], shades[2], shades[0], shades[4]]
  const titles = ['He', 'llo', 'world', '!', '.', 'STOP']
  const logits = [0, 0, 0, 3, 2, 1]
  const spacing = w / 6,
    margin = 3,
    bandY = phone ? 153 : 154
  const span = w - 2 * margin
  const marker = margin + span * 0.8
  const display = fig.querySelector('.temperature'),
    picked = fig.querySelector('.picked')
  return (c, state, sec, effects) => {
    const goals = [10, 0, 20]
    const tt = state === 0 ? 10 : mix(goals[state - 1], goals[state], smooth(sec, 0.16, 2.65))
    const index = Math.floor(tt),
      frac = tt - index
    const p = inference.samples[index].map((v, i) => mix(v, inference.samples[Math.min(index + 1, 20)][i], frac))
    const temp = ((tt + 10) / 20).toFixed(2)
    if (display.textContent !== temp) display.textContent = temp
    let edge = 0,
      win
    for (let i = 0; i < 6; i++) {
      const u = spacing * (i + 0.5),
        left = u - spacing * 0.34,
        right = u + spacing * 0.34
      const lo = margin + span * edge,
        hi = margin + span * (edge + p[i]),
        lane = hi - lo
      const color = colors[i]
      if (lo <= marker && hi > marker) win = i
      edge += p[i]
      text(c, titles[i], u, phone ? 15 : 14, phone ? 12 : 14, color, 'center', 600)
      text(c, logits[i].toFixed(1), u, 37, phone ? 11 : 12.5, dim)
      const q = [left, 51, left, 100, lo, 89, lo, bandY]
      c.beginPath()
      c.moveTo(left, 51)
      c.bezierCurveTo(...q.slice(2))
      c.lineTo(hi, bandY)
      c.bezierCurveTo(hi, 89, right, 100, right, 51)
      c.closePath()
      const fill = c.createLinearGradient(0, 50, 0, bandY)
      fill.addColorStop(0, color + '14')
      fill.addColorStop(1, color + '46')
      c.fillStyle = fill
      c.fill()
      path(c, q, color + '55')
      path(c, [right, 51, right, 100, hi, 89, hi, bandY], color + '55')
      if (effects) {
        c.save()
        const clock = state * 5.6 + sec
        const density = phone ? 5 : 8
        for (let k = 0; k < density; k++) {
          const f = (k + 0.5) / density,
            x = mix(left, right, f),
            end = mix(lo, hi, f)
          const u = (clock * (0.32 + 0.042 * (k % 4)) + k * 0.383 + i * 0.171) % 1
          streak(c, [x, 51, x, 100, end, 89, end, bandY], u, 0.19 + 0.24 * Math.sqrt(p[i]), k % 4 ? 0.88 : 1.3)
        }
        c.restore()
      }
      box(c, lo, bandY, Math.max(0.01, lane - (lane > 2 ? 1 : 0.2)), 39, Math.min(3, lane / 4), color)
      if (i === 3 || (i === 5 && lane > 38))
        text(c, titles[i], lo + lane / 2, bandY + 19, i === 5 ? 11 : 18, paper, 'center', 740)
      if (i === 4 && lane > 15) {
        const place = marker - lo > hi - marker ? lo + 0.28 * lane : hi - 0.28 * lane
        circle(c, place, bandY + 23, 2.6, paper)
      }
    }
    const word = win === 3 ? '!' : 'Period'
    if (picked.textContent !== word) picked.textContent = word
    const badgeW = phone ? 82 : 91,
      badgeY = bandY - 41
    box(c, marker - badgeW / 2, badgeY, badgeW, 24, 5, panel, gold)
    text(c, 'u = 0.80', marker, badgeY + 12, 12, gold)
    box(c, marker - 2.5, bandY - 17, 5, 64, 1, paper)
    box(c, marker - 1, bandY - 18, 2, 65, 1, gold)
    const y = bandY + 19
    glow(c, marker, y, 24, gold, 0.46)
    circle(c, marker, y, 7.1, panel)
    circle(c, marker, y, 5.5, gold)
    const ix = ['!', 'Period', 'STOP']
    for (let i = 0; i < 3; i++) {
      const tx = (w * (i + 0.5)) / 3
      const tone = win === i + 3 ? ink : dim
      if (win === i + 3) box(c, (w * i) / 3 + 1, 204, w / 3 - 2, 52, 7, panel, wire)
      text(c, ix[i], tx, 218, 13, tone, 'center', 550)
      text(c, pct(p[i + 3]), tx, 239, 15, tone, 'center', 620)
    }
  }
}

export default {
  title: 'Sampling',
  top: '<div class="io"><span class="label">Temperature</span><b class="temperature">1.00</b></div><span class="spacer"></span><div class="io"><span class="label">Picked</span><b class="picked">Period</b></div>',
  alt: 'A fixed draw selects the period at temperature 1.00. Lowering temperature to 0.50 expands the exclamation mark’s share over the draw.',
  height: [261, 266],
  draw: samplingStage,
  names: ['Baseline', 'Cooler', 'Warmer'],
  seconds: 5.6,
  desc: [
    'At <b>T = 1.00</b>, <code>!</code> has the largest share. Its interval ends at 0.695, so the draw at 0.80 picks <b>a period</b>.',
    'As temperature drops to <b>0.50</b>, the interval for <code>!</code> grows to 86.1%. It crosses 0.80, changing the pick to <b>an exclamation mark</b>.',
    'As temperature rises to <b>1.50</b>, the interval for <code>!</code> shrinks. The same draw picks <b>a period</b> again. The original scores stay fixed.',
  ],
}
