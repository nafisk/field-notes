// Coordinates are in CSS pixels. The player handles device pixel density.
const tau = Math.PI * 2
const clamp = (x) => Math.max(0, Math.min(1, x))
const mix = (a, b, t) => a + (b - a) * t
const ramp = (t, a, b) => clamp((t - a) / (b - a))
function smooth(t, a, b) {
  const v = ramp(t, a, b)
  return v * v * (3 - 2 * v)
}
function spring(t, a, b) {
  const p = ramp(t, a, b) * (inference.curve.length - 1),
    i = Math.floor(p)
  return mix(inference.curve[i], inference.curve[Math.min(i + 1, inference.curve.length - 1)], p - i)
}
const pct = (n) => (100 * n).toFixed(1) + '%'
const article = document.querySelector('article[data-inference]')
const inference = JSON.parse(article.dataset.inference)
const palette = getComputedStyle(article)
const [paper, panel, wire, dim, ink, gold] = ['canvas', 'panel', 'line', 'muted', 'ink', 'focus'].map((k) =>
  palette.getPropertyValue('--diagram-' + k).trim()
)
const shades = ['#94948E', '#BAB9B1', '#DBDAD2', '#A8A7A1', '#C9C8C1']
const outline = '#50504D',
  track = '#494945'
const mono = 'ui-monospace, Menlo, monospace'
function text(c, s, x, y, n, color, align = 'center', bold = 500, f = mono) {
  c.font = bold + ' ' + n + 'px ' + f
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.fillText(s, x, y)
}
function box(c, x, y, w, h, r, bg, outline = null) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  if (bg) {
    c.fillStyle = bg
    c.fill()
  }
  if (outline) {
    c.strokeStyle = outline
    c.lineWidth = 1
    c.stroke()
  }
}
function circle(c, x, y, r, col) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = col
  c.fill()
}
function glow(c, x, y, r, col, opacity) {
  if (opacity <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col)
  g.addColorStop(1, col + '00')
  c.save()
  c.globalAlpha *= opacity
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
  c.restore()
}
function arc(c, x, y, r, a, b, color, weight = 1) {
  c.beginPath()
  c.arc(x, y, r, a, b)
  c.lineWidth = weight
  c.strokeStyle = color
  c.stroke()
}

function path(c, q, color, width = 1) {
  c.beginPath()
  c.moveTo(q[0], q[1])
  c.bezierCurveTo(...q.slice(2))
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
// The same gold path guides both the quiet and ambient versions.
function connector(x, y, u, v, phone) {
  const h = (u - x) * 0.46,
    k = (v - y) * 0.52
  return phone ? [x, y, x, y + k, u, v - k, u, v] : [x, y, x + h, y, u - h, v, u, v]
}
const curvePath = (q) => 'M' + q.slice(0, 2) + ' C' + q.slice(2)
function segment(d, begin, finish) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  // Sample only the parts reached by the marker. The trail and later loops
  // reuse those points without measuring the whole route on page load.
  const length = path.getTotalLength()
  const n = Math.max(1, Math.ceil(length / 1.8))
  const points = new Array(n + 1)
  const point = (i) => (points[i] ??= path.getPointAtLength((i * length) / n))
  return { begin, finish, n, point }
}
function locationAt(route, t) {
  const leg = route.find((leg) => t <= leg.finish) || route[route.length - 1]
  const u = ramp(t, leg.begin, leg.finish)
  // Short acceleration and braking leave time to see the token cross the long return path.
  const a = 0.18
  const s = (u < a ? (u * u) / (2 * a) : u > 1 - a ? 1 - a - (1 - u) ** 2 / (2 * a) : u - a / 2) / (1 - a)
  const z = clamp(s) * leg.n
  const i = Math.min(leg.n - 1, Math.floor(z))
  const from = leg.point(i)
  const to = leg.point(i + 1)
  return [mix(from.x, to.x, z - i), mix(from.y, to.y, z - i)]
}

function guide(c, route, t, carry) {
  const [x, y] = locationAt(route, t)
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  let start = locationAt(route, t - 0.36)
  for (let i = 1; i <= 26; i++) {
    const f = i / 26,
      end = locationAt(route, t - 0.36 * (1 - f))
    c.globalAlpha = f * 0.94
    c.lineWidth = 0.9 + f * 2.7
    c.strokeStyle = gold
    c.beginPath()
    c.moveTo(...start)
    c.lineTo(...end)
    c.stroke()
    start = end
  }
  c.globalAlpha = 1
  const size = mix(5.9, 11.5, carry)
  glow(c, x, y, 25 + carry * 6, gold, 0.39)
  arc(c, x, y, size + 3.2, 0, tau, gold + '80', 1)
  circle(c, x, y, size + 1.45, paper)
  circle(c, x, y, size, gold)
  if (carry > 0.35) {
    c.globalAlpha = clamp((carry - 0.35) / 0.65)
    text(c, '!', x, y + 0.65, 16, paper, 'center', 800)
  }
  c.restore()
}
function wireBundle(c, q, weight, phone) {
  c.save()
  path(c, q, '#777770', 1.05)
  for (const sign of [-1, 1]) {
    const v = q.slice()
    v[phone ? 2 : 3] += sign * (2 + weight * 9)
    v[phone ? 4 : 5] += sign * (2 + weight * 9)
    path(c, v, '#85847E5C', 0.9)
  }
  path(c, q, '#AEADA42A', 1.5 + weight * 6)
  c.restore()
}
function card(c, x, y, w, h, amount, empty = false) {
  c.save()
  if (empty) c.setLineDash([3, 4])
  box(c, x, y - h / 2, w, h, 7, empty ? paper : panel, outline)
  c.setLineDash([])
  if (amount > 0) {
    c.globalAlpha = amount
    c.shadowBlur = 12
    c.shadowColor = gold + '26'
    box(c, x, y - h / 2, w, h, 7, '#393226', gold)
    c.lineWidth = 1.6
    c.stroke()
  }
  c.restore()
}
// The stars and streamlets use the same clock as the gold pointer.
// With no independent timers, a paused or scrubbed frame always looks the same.
const silver = '#E1E3E5'
function halo(c, g, clock, activity, bloom, phone) {
  const { x, y, r } = g
  const angle = (tau * clock) / 24
  c.save()
  c.translate(x, y)
  glow(c, 0, 0, r * 2.35, silver, activity * (0.065 + 0.08 * bloom))
  // A narrow band of orbiting dust, with a few distant flecks at lower opacity.
  const band = phone ? 39 : 71
  for (let i = 0; i < (phone ? 123 : 205); i++) {
    const depth = (i * 0.75487767) % 1
    const a = i * 2.39996 + angle * (depth < 0.42 ? 1 : 0.5)
    const radius = r + 14 + band * depth * depth + Math.sin(i * 81 + angle) * 2
    const px = Math.cos(a) * radius,
      py = Math.sin(a) * radius
    // Leave the query heading and the Block 1 label clear.
    const fade = phone
      ? smooth(Math.abs(py), 10, 21) + smooth(px, -r - 25, -r - 10)
      : smooth(Math.abs(px), 38, 53) + smooth(-py, -r - 25, -r - 12)
    const intensity = 0.65 + 0.35 * Math.cos(i * 53 + angle * 5)
    c.globalAlpha = clamp(fade) * activity * intensity * (0.48 + 0.26 * bloom) * (0.98 - 0.49 * depth)
    const size = i % 11 === 0 ? 1.2 : 0.48 + ((i * 0.193) % 1) * 0.45
    circle(c, px, py, size, silver)
    if (i % 23 === 0) {
      glow(c, px, py, 6, silver, 0.5)
      c.fillStyle = silver
      c.fillRect(px - 0.42, py - 2.8, 0.84, 5.6)
      c.fillRect(px - 2, py - 0.35, 4, 0.7)
    }
  }
  c.globalAlpha = activity
  for (let k = 0; k < 2; k++) {
    const edge = angle * 2 + Math.PI * k
    for (let j = 1; j <= 14; j++) {
      const a = edge + j * 0.068
      c.globalAlpha = activity * (0.13 + 0.42 * bloom) * (j / 14)
      arc(c, 0, 0, r + 15, a, a + 0.07, silver, 1.1)
    }
  }
  c.restore()
}

function cubic(q, t) {
  const v = 1 - t,
    a = v * v * v,
    b = 3 * t * v * v,
    d = 3 * t * t * v,
    e = t * t * t
  return [a * q[0] + b * q[2] + d * q[4] + e * q[6], a * q[1] + b * q[3] + d * q[5] + e * q[7]]
}
function streak(c, q, u, energy, width) {
  const p = cubic(q, u),
    tail = cubic(q, Math.max(0, u - 0.16))
  c.globalAlpha = energy * Math.sin(Math.PI * u) ** 0.65
  const gradient = c.createLinearGradient(...tail, ...p)
  gradient.addColorStop(0, silver + '00')
  gradient.addColorStop(1, silver)
  c.strokeStyle = gradient
  c.lineWidth = width
  c.beginPath()
  c.moveTo(...tail)
  c.lineTo(...p)
  c.stroke()
  circle(c, ...p, width, silver)
  if (width > 1.25) glow(c, ...p, 6, silver, 0.28)
}
// Stage the input and output flows separately. The brighter gold trail stays on top.
function current(c, q, weight, phone, clock, index, energy) {
  if (energy <= 0) return
  c.save()
  const side = phone ? 2 : 3
  const spread = (phone ? 4 : 6) + Math.sqrt(weight) * (phone ? 6 : 12)
  for (let i = -2; i <= 2; i++) {
    const v = q.slice(),
      phase = index * 3.97 + i * 1.61
    const u = ((clock * (4 + ((i + 2) % 3))) / 12 + index * 0.277 + (i + 2) * 0.613) % 1
    const waviness = Math.sin(phase + clock * 1.57)
    v[side] += spread * (i * 0.48 + waviness * 0.24)
    v[side + 2] += spread * (i * 0.44 + Math.cos(phase + clock * 1.57) * 0.28)
    c.globalAlpha = energy * 0.32
    path(c, v, silver, 0.78)
    streak(c, v, u, energy * (i === 0 ? 1 : 0.73), i === 0 ? 1.7 : 1.08)
  }
  c.restore()
}

function heading(fig, value) {
  const target = fig.querySelector('.io b')
  if (target.textContent !== value) target.textContent = value
}
function line(c, points, color, width = 1, dash = []) {
  c.save()
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.setLineDash(dash)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
  c.restore()
}
function ring(c, x, y, r, active, label, sub, clock, effects) {
  if (effects) halo(c, { x, y, r }, clock, 0.25 + 0.75 * active, active, true)
  c.save()
  if (active) glow(c, x, y, r * 1.82, gold, active * 0.23)
  circle(c, x, y, r, paper)
  arc(c, x, y, r, 0, tau, outline, 1.2)
  arc(c, x, y, r - 5, 0, tau, track)
  for (let i = 0; i < 44; i++) {
    const a = (i * tau) / 44
    arc(c, x, y, r + 4, a, a + 0.022, i % 4 ? outline : wire, i % 4 ? 2.4 : 4.5)
  }
  if (active) {
    c.globalAlpha = active
    arc(c, x, y, r, 0, tau, gold, 1.8)
    c.globalAlpha = 1
  }
  text(c, label, x, y - (sub ? 6 : 0), r < 28 ? 11.5 : 14.5, active > 0.42 ? gold : ink, 'center', 630)
  if (sub) text(c, sub, x, y + 10, 10, dim)
  c.restore()
}
const pulse = (t, a, b, d = 0.42) => smooth(t, a - d, a) * (1 - smooth(t, b, b + d))

export {
  tau,
  mix,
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
  path,
  connector,
  curvePath,
  segment,
  locationAt,
  guide,
  wireBundle,
  card,
  silver,
  halo,
  streak,
  current,
  heading,
  line,
  ring,
  pulse,
  paper,
  panel,
  wire,
  dim,
  ink,
  gold,
  track,
}
