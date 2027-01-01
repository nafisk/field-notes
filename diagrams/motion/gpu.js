import {
  smooth,
  shades,
  outline,
  text,
  box,
  glow,
  connector,
  curvePath,
  segment,
  locationAt,
  guide,
  wireBundle,
  card,
  halo,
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

// Figure 7A. Follow one schematic tile on a miss in L2.
function polygon(c, points, fill, border) {
  c.beginPath()
  c.moveTo(...points[0])
  for (const p of points.slice(1)) c.lineTo(...p)
  c.closePath()
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (border) {
    c.lineWidth = 0.9
    c.strokeStyle = border
    c.stroke()
  }
}
function memoryStack(c, x, y, size, depth, active) {
  const at = (i, j) => [x + ((i - j) * size) / 8, y + ((i + j - 8) * size) / 16]
  const corner = (z) => [
    [x - size, y + z],
    [x, y - size / 2 + z],
    [x + size, y + z],
    [x, y + size / 2 + z],
  ]
  for (let i = 3; i >= 0; i--) {
    const d = depth * i
    const [l, , r, b] = corner(d),
      [l2, , r2, b2] = corner(d + depth - 2)
    polygon(c, [l, b, b2, l2], '#302F2D', wire)
    polygon(c, [b, r, r2, b2], '#21211F', outline)
    polygon(c, corner(d), panel, wire)
  }
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      polygon(
        c,
        [at(i + 0.06, j + 0.06), at(i + 0.94, j + 0.06), at(i + 0.94, j + 0.94), at(i + 0.06, j + 0.94)],
        ['#343433', '#4F4E4A', '#292928', '#41413E'][(i * 3 + j * 5 + i * j) % 4],
        null
      )
    }
  if (active) {
    c.save()
    c.globalAlpha = active
    glow(c, ...at(6, 2), 27, gold, 0.4)
    polygon(c, [at(5, 1), at(7, 1), at(7, 3), at(5, 3)], gold + '55', gold)
    c.restore()
  }
  polygon(c, corner(0), null, dim)
}
function bank(c, x, y, w, h, n, m, active, index) {
  card(c, x, y, w, h, active)
  const dx = (w - 10) / n,
    dy = (h - 10) / m
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const pick = i === index && j === Math.floor(m / 2)
      const color =
        pick && active > 0.5 ? ink : ['#393936', '#4D4C47', '#565650', '#42423E'][(i + 3 * j + i * j) % 4]
      box(c, x + 6 + dx * i, y - h / 2 + 6 + dy * j, dx - 2, dy - 2, 1.25, color)
    }
}
function gpuStage(w, h, phone, fig) {
  const hx = phone ? w * 0.205 : w * 0.136,
    hy = phone ? 77 : 138
  const size = phone ? Math.min(60, w * 0.18) : w * 0.121
  const lx = phone ? w * 0.78 : w * 0.39,
    ly = hy,
    lw = phone ? w * 0.259 : w * 0.136,
    lh = phone ? 96 : 150
  const sx = phone ? 4 : w * 0.533,
    sw = w - sx - 4,
    top = phone ? 162 : 53,
    bottom = phone ? 381 : 282
  const coreX = sx + sw * 0.245,
    coreY = top + 149,
    r = phone ? 27 : Math.min(32, sw * 0.122)
  const memY = top + 56
  const regX = sx + sw * 0.54,
    regW = sw * 0.46 - 13
  const src = [hx + size / 2, hy],
    sramX = sx + 13,
    sramW = sw - 26
  const cell = 5 + (2.5 * (sramW - 10)) / 11,
    target = sramX + cell
  const bus = connector(hx + size, hy, lx - lw / 2, ly, false)
  const q = phone
    ? [lx, ly + lh / 2, lx, memY - 18, lx, memY - 18, lx, memY]
    : connector(lx + lw / 2, ly, sramX, memY, false)
  const toCore = connector(target, memY + 14, coreX, coreY - r, true)
  const toSum = connector(coreX + r, coreY, regX, coreY, false)
  const transfer1 = 'M' + src + ' L' + bus.slice(0, 2) + ' C' + bus.slice(2) + ' L' + lx + ' ' + ly
  const transfer2 = 'M' + lx + ' ' + ly + ' L' + q.slice(0, 2) + ' C' + q.slice(2) + ' H' + target
  const transfer3 = 'M' + target + ' ' + memY + ' L' + toCore.slice(0, 2) + ' C' + toCore.slice(2)
  const around = 'M' + toCore.slice(-2) + ' A' + r + ' ' + r + ' 0 0 1 ' + (coreX + r) + ' ' + coreY
  const route = [
    segment(transfer1, 2.45, 5.76),
    segment(transfer2, 7.52, 10.85),
    segment(transfer3, 11.86, 12.99),
    segment(around, 13.04, 14.18),
    segment(curvePath(toSum), 14.24, 15.62),
  ]
  return (c, step, t, effects) => {
    const time = step * 5.8 + t
    const hbm = 1 - smooth(time, 2.46, 3.62),
      l2 = pulse(time, 5.67, 7.61, 0.62)
    const shared = pulse(time, 10.67, 11.97, 0.69),
      computing = pulse(time, 12.88, 14.29, 0.45),
      saved = smooth(time, 15.26, 15.67)
    heading(fig, step === 0 ? 'Read a tile' : step === 1 ? 'Move the tile' : 'Update sums')
    if (effects) {
      if (hbm) halo(c, { x: hx, y: hy, r: size * 0.77 }, time, hbm * 0.81, hbm, true)
      if (l2) halo(c, { x: lx, y: ly, r: lw * 0.53 }, time, l2 * 0.83, l2, true)
    }
    if (phone) {
      text(c, 'HBM · 80 GB', hx, 10, 10.5, ink)
      text(c, 'L2 · 50 MB', lx, 10, 10.5, ink)
    } else {
      text(c, 'HBM', hx, 18, 13, ink, 'center', 650)
      text(c, 'L2 CACHE', lx, 18, 13, ink, 'center', 650)
      text(c, '80 GB', hx, 38, 11.5, dim)
      text(c, '50 MB', lx, 38, 11.5, dim)
      text(c, 'ONE OF 132 SMs', sx + sw / 2, 18, 12, ink, 'center', 650)
      text(c, 'On chip', sx + sw / 2, 38, 11.5, dim)
    }
    box(c, sx, top, sw, bottom - top, 12, '#1D1D1D', wire)
    for (let i = 0; i < 9; i++) {
      const yy = top + 18 + i * 21
      line(c, [sx + sw - 5, yy, sx + sw, yy], wire, 1.4)
    }
    const band = (curve, hot, vertical, index) => {
      wireBundle(c, curve, 0.62, vertical)
      if (effects) current(c, curve, 0.42, vertical, time, index, 0.1 + 0.58 * hot)
    }
    band(bus, pulse(time, 2.4, 5.74), false, 1)
    band(q, pulse(time, 7.58, 10.85), phone, 2)
    band(toCore, pulse(time, 11.65, 13), true, 3)
    band(toSum, pulse(time, 14.17, 15.62), false, 4)
    memoryStack(c, hx, hy, size, phone ? 7 : 10, hbm)
    bank(c, lx - lw / 2, ly, lw, lh, 5, phone ? 7 : 11, l2, 2)
    text(
      c,
      phone ? '1 of 132 SMs' : 'Shared memory',
      phone ? sx + 13 : sx + sw / 2,
      top + 18,
      phone ? 10.5 : 12,
      dim,
      phone ? 'left' : 'center',
      560
    )
    if (phone) text(c, 'SRAM', sx + sw / 2, top + 18, 10.5, dim)
    bank(c, sramX, memY, sramW, 28, 11, 1, shared, 2)
    ring(c, coreX, coreY, r, computing, 'QKᵀ', 'scores', time, effects && step === 2)
    const regY = coreY
    text(c, 'Registers', regX + regW / 2, regY - 56, 11, dim)
    card(c, regX, regY, regW, 91, saved)
    for (let i = 0; i < 3; i++) {
      const y = regY + (i - 1) * 27
      const updated = time >= 15.62 + i * 0.32
      text(c, ['max', 'Σw', 'ΣwV'][i], regX + 12, y, 11, updated ? ink : dim, 'left')
      const strip = (regW - 58) / 5
      for (let k = 0; k < 5; k++)
        box(c, regX + 51 + k * strip, y - 5, strip - 2.1, 10, 1, updated ? shades[(i + k) % 5] : track)
    }
    if (!phone) {
      text(c, 'K/V data', hx, 241, 12, dim)
      text(c, 'Shared L2', lx, 241, 12, dim)
      text(
        c,
        [
          'Fetch a small block of keys and values',
          'Load the tile into shared memory',
          'Keep the running totals on chip',
        ][step],
        w / 2,
        h - 29,
        12.5,
        ink
      )
    }
    if (time < 12.36) {
      const [a, b] = locationAt(route, time)
      const amount = smooth(time, 2.48, 2.98) * (1 - smooth(time, 11.83, 12.36))
      if (amount > 0) {
        c.save()
        c.globalAlpha = amount
        box(c, a - 11, b - 11, 22, 22, 4, '#352F25', gold)
        c.restore()
      }
    }
    guide(c, route, time, 0)
  }
}

export default {
  title: 'GPU memory',
  label: 'H100 SXM',
  draw: gpuStage,
  seconds: 5.8,
  rest: [0.32, 0.18, 0.87],
  names: ['HBM', 'L2 cache', 'Inside SM'],
  alt: 'A small key and value tile travels from high-bandwidth memory through the shared L2 cache into one streaming multiprocessor. FlashAttention keeps its scores and running sums on chip.',
  desc: [
    'When the tile is missing from L2, the GPU fetches <b>one small tile</b> of keys and values from high-bandwidth memory (HBM).',
    'The tile passes through <b>L2</b>, a cache shared by all 132 streaming multiprocessors (SMs). One SM loads the tile into shared memory.',
    'FlashAttention keeps a <b>maximum and two running sums</b> in registers. The GPU never needs to write the full attention matrix to HBM.',
  ],
}
