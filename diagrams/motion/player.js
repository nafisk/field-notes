import './motion.css'
import reply from './reply.js'
import embeddings from './embeddings.js'
import block from './block.js'
import mask from './mask.js'
import sampling from './sampling.js'
import cache from './cache.js'
import growth from './growth.js'
import decode from './decode.js'
import gpu from './gpu.js'
import reuse from './reuse.js'

const scenes = {
  'fig-1a': reply,
  'fig-2a': embeddings,
  'fig-3a': block,
  'fig-3b': mask,
  'fig-4a': sampling,
  'fig-5a': cache,
  'fig-5b': growth,
  'fig-6a': decode,
  'fig-7a': gpu,
  'fig-7b': reuse,
}
const calm = matchMedia('(prefers-reduced-motion: reduce)')

function mount(fig, story) {
  // All markup comes from the local scenes. The original picture and
  // figcaption remain intact for printing and the Diagram view.
  const number = fig.id.slice(4).toUpperCase()
  const title = 'Figure ' + number + '. ' + story.title
  const bar = document.createElement('div')
  bar.className = 'motion-heading'
  bar.innerHTML = `<span>Figure ${number}<b> · ${story.title}</b></span>
    <div role="group" aria-label="${title}">
      <button aria-pressed="true">Animation</button><button aria-pressed="false">Diagram</button>
    </div>`
  const [animation, diagram] = bar.querySelectorAll('button')
  const player = document.createElement('div')
  player.className = 'motion-body'
  player.setAttribute('role', 'group')
  player.setAttribute('aria-label', title)
  const top =
    story.top ||
    `<div class="io"><span class="label">${story.label}</span><b></b></div><span class="spacer"></span>`
  player.innerHTML = `<div class="viewer">
      <div class="top">
        ${top}
        <button class="effects" title="Toggle ambient effects" aria-label="Ambient effects">
          <svg aria-hidden="true" viewBox="0 0 24 24"><g class="stars"><path d="M9 4 Q10.5 11 17 12.5 Q10.5 14 9 21 Q7.5 14 1 12.5 Q7.5 11 9 4Z"/><path d="M18 1 V7 M15 4 H21 M20 15 V20 M17.5 17.5 H22.5"/></g><path class="slash" d="M2 2L22 22"/></svg>
          <span>Effects</span>
        </button>
        <button class="play"><svg viewBox="0 0 14 14" aria-hidden="true"><path/></svg><span>Pause</span></button>
      </div>
      <canvas role="img"></canvas>
      <div class="controls">${story.names.map((name, i) => `<button><b>0${i + 1}</b>${name}</button>`).join('')}</div>
      <div class="rails">
        ${'<span><i></i></span>'.repeat(3)}
        <input aria-label="Animation position" type="range" min="0" max="3000" step="1" value="0">
      </div>
    </div>
    <div class="explanation"><span class="pass"></span>
      <p class="msg">${story.desc.map((line) => `<span>${line}</span>`).join('')}</p>
    </div>`
  const canvas = player.querySelector('canvas')
  const c = canvas.getContext('2d')
  if (!c?.roundRect) return
  canvas.setAttribute('aria-label', story.alt)
  const play = player.querySelector('.play')
  const effects = player.querySelector('.effects')
  const controls = player.querySelectorAll('.controls button')
  const bars = player.querySelectorAll('.rails i')
  const slider = player.querySelector('input')
  const pass = player.querySelector('.pass')
  const copies = player.querySelectorAll('.msg span')
  const rest = (i) => story.rest?.[i] ?? 0.592
  const heights = story.height ?? [354, 392]
  let position = calm.matches ? rest(0) : 0
  let paused = calm.matches
  let ambient = !calm.matches
  let seen = false,
    active = -1,
    raf = 0,
    last,
    draw

  function paint() {
    const step = Math.min(2, Math.floor(position))
    const sec = (position - step) * story.seconds
    if (step !== active) {
      active = step
      pass.textContent = story.names[step]
      copies.forEach((s, i) => s.classList.toggle('now', i === step))
      controls.forEach((b, i) => b.setAttribute('aria-current', String(i === step)))
    }
    slider.value = String(Math.round(position * 1000))
    bars.forEach((bar, i) => (bar.style.transform = 'scaleX(' + Math.min(1, Math.max(0, position - i)) + ')'))
    slider.setAttribute('aria-valuetext', story.names[step] + ' ' + Math.round((position - step) * 100) + '%')
    c.clearRect(0, 0, canvas.width, canvas.height)
    draw(c, step, sec, ambient)
  }
  function resize() {
    const w = canvas.clientWidth
    if (!w) return
    const phone = w < 495
    const h = heights[phone ? 1 : 0]
    const ratio = Math.min(devicePixelRatio || 1, 2)
    if (draw && canvas.width === Math.round(w * ratio) && canvas.height === Math.round(h * ratio)) return
    canvas.style.height = h + 'px'
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    draw = story.draw(w, h, phone, player)
    paint()
  }
  function frame(now) {
    if (last !== undefined) position = (position + Math.min(70, now - last) / 1000 / story.seconds) % 3
    last = now
    paint()
    raf = requestAnimationFrame(frame)
  }
  function update() {
    cancelAnimationFrame(raf)
    last = undefined
    play.querySelector('path').setAttribute('d', paused ? 'M2 1L13 7 2 13Z' : 'M2 1H5.6V13H2Z M8.4 1H12V13H8.4Z')
    play.querySelector('span').textContent = paused ? 'Play' : 'Pause'
    effects.setAttribute('aria-pressed', String(ambient))
    if (!paused && seen && !document.hidden && !player.hidden) raf = requestAnimationFrame(frame)
  }
  function seek(next) {
    position = next
    paused = true
    paint()
    update()
  }
  function view(animated) {
    animation.setAttribute('aria-pressed', String(animated))
    diagram.setAttribute('aria-pressed', String(!animated))
    player.hidden = !animated
    if (animated) resize()
    update()
  }
  animation.onclick = () => view(true)
  diagram.onclick = () => view(false)
  play.onclick = () => {
    paused = !paused
    update()
  }
  effects.onclick = () => {
    ambient = !ambient
    paint()
    update()
  }
  controls.forEach((button, i) => (button.onclick = () => seek(i + rest(i))))
  slider.oninput = () => seek(+slider.value / 1000)
  slider.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      seek(Math.max(0, Math.min(3, position + (e.key === 'ArrowRight' ? 1 : -1) / story.seconds / 4)))
    }
  }
  fig.classList.add('motion')
  fig.prepend(bar, player)
  resize()
  update()
  new ResizeObserver(resize).observe(canvas)
  new IntersectionObserver(
    ([entry]) => {
      seen = entry.intersectionRatio >= 0.35
      update()
    },
    { threshold: 0.35 }
  ).observe(canvas)
  document.addEventListener('visibilitychange', update)
  calm.addEventListener('change', () => {
    if (calm.matches) {
      ambient = false
      seek(active + rest(active))
    }
  })
}

if (window.IntersectionObserver && window.ResizeObserver && window.Path2D) {
  for (const [id, scene] of Object.entries(scenes)) {
    const figure = document.getElementById(id)
    if (figure) mount(figure, scene)
  }
}
