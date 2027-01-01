const menu = document.querySelector('#menu')
const questions = [...document.querySelectorAll('#questions > section')]
const numbers = document.querySelector('#numbers')
const score = document.querySelector('#score')
const retry = document.querySelector('#retry')
const restart = document.querySelector('#restart')
const mobile = matchMedia('(max-width: 900px)')
const topic = document.querySelector('#topic').textContent
const course = score.dataset.course
const scope = JSON.stringify([course, topic])
const storageKey = 'nguides:practice:v3:' + scope
const ids = questions.map(q => q.dataset.id)
const emptyState = () => ({answers: {}, drafts: {}, current: 0})
let saved = true
let state = load()

function load() {
  try {
    // Read older progress once. Leave the old keys intact for rollback.
    const data = localStorage.getItem(storageKey)
      ?? localStorage.getItem('nguides:practice:v2:' + scope)
      ?? (course === 'Agentic System Design' ? localStorage.getItem('nguides:practice:v1:' + topic) : null)
    const prior = JSON.parse(data)
    if (!prior?.answers) return emptyState()
    const active = emptyState()
    for (const id of ids) {
      if (prior.answers[id]) active.answers[id] = prior.answers[id]
      if (prior.drafts?.[id]) active.drafts[id] = prior.drafts[id]
    }
    const review = prior.review?.filter(id => active.answers[id])
    if (review?.length) active.review = review
    if (prior.currentId) {
      active.current = Math.max(0, ids.indexOf(prior.currentId))
    } else if (course === 'Agentic System Design' && Number.isInteger(prior.current)) {
      // The first edition used a zero-based offset. Revisions retain the original
      // number for navigation only, e.g. 1.03r2 cannot inherit an answer to 1.03.
      const number = prior.current + 1
      const positions = ids.map(id => Number.parseInt(id.split('.')[1], 10))
      const next = Math.min(...positions.filter(n => n >= number))
      active.current = next === Infinity ? ids.length - 1 : positions.indexOf(next)
    } else if (questions[prior.current]) {
      active.current = prior.current
    }
    return active
  } catch {
    saved = false
    return emptyState()
  }
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)) }
  catch { saved = false }
}

function status(q) {
  const answer = state.answers[q.dataset.id]
  if (!['A', 'B', 'C', 'D'].includes(answer)) return ''
  return answer === q.dataset.answer ? 'right' : 'wrong'
}

function highlight(i) {
  if (numbers.children[i].hasAttribute('aria-current')) return
  numbers.querySelector('[aria-current]')?.removeAttribute('aria-current')
  numbers.children[i].setAttribute('aria-current', 'step')
}

function updateCurrent(i) {
  state.current = i
  state.currentId = ids[i]
  highlight(i)
  save()
}

function progress() {
  const right = questions.filter(q => status(q) === 'right').length
  const wrong = questions.filter(q => status(q) === 'wrong').length
  const total = questions.length
  score.replaceChildren()
  for (const label of [total + (total === 1 ? ' question' : ' questions'), right + ' correct',
      wrong + ' missed', ...(!saved ? ['Session only'] : [])]) {
    const item = document.createElement('span')
    item.textContent = label
    score.append(item)
  }
  retry.hidden = !wrong || Boolean(state.review)
  retry.textContent = 'Retry wrong answers (' + wrong + ')'
  restart.hidden = !right && !wrong && !state.review && !Object.keys(state.drafts).length
  restart.textContent = state.review ? 'End review' : 'Start over'
  questions.forEach((q, i) => {
    const b = numbers.children[i]
    b.className = status(q)
    b.title = 'Question ' + (i + 1) + ', ' + (status(q) || 'unanswered')
    b.setAttribute('aria-label', b.title)
  })
}

function showResult(section) {
  const {id, answer} = section.dataset
  const result = state.review?.includes(id) ? '' : status(section)
  const selected = result ? state.answers[id] : state.drafts[id]
  for (const choice of section.querySelectorAll('.choice')) {
    const correct = choice.value === answer
    const marked = result && (correct || choice.value === selected)
    choice.disabled = result === 'right'
    choice.className = marked ? 'choice ' + (correct ? 'right' : 'wrong') : 'choice'
    choice.setAttribute('aria-pressed', String(choice.value === selected))
    const label = choice.querySelector('small')
    label.hidden = !marked
    label.textContent = marked ? (correct ? 'Correct' : 'Your answer') : ''
  }
  section.querySelector('.controls').hidden = Boolean(result)
  section.querySelector('.action').disabled = Boolean(result) || !selected
  const feedback = section.querySelector('.explanation')
  feedback.hidden = !result
  feedback.className = result ? 'explanation ' + result : 'explanation'
  feedback.querySelector('strong').textContent = result === 'right' ? 'Correct' : 'Incorrect'
  feedback.querySelector('.try-again').hidden = result !== 'wrong'
  const reading = feedback.querySelector('.reading')
  if (reading) reading.open = result === 'wrong'
}

function bindQuestion(section, i) {
  const {id} = section.dataset
  const action = section.querySelector('.action')
  const choices = section.querySelectorAll('.choice')
  const feedback = section.querySelector('.explanation')

  function select(choice) {
    // In review, keep the previous grade until the replacement is checked.
    if (!feedback.hidden) delete state.answers[id]
    if (choice) state.drafts[id] = choice.value
    else delete state.drafts[id]
    updateCurrent(i)
    showResult(section)
    progress()
  }

  for (const choice of choices) {
    choice.onclick = () => select(choice.getAttribute('aria-pressed') === 'true' ? null : choice)
  }
  feedback.querySelector('.try-again').onclick = () => {
    select(null)
    choices[0].focus()
  }
  action.onclick = () => {
    state.answers[id] = state.drafts[id]
    delete state.drafts[id]
    if (state.review) {
      state.review = state.review.filter(key => key !== id)
      if (!state.review.length) delete state.review
    }
    updateCurrent(i)
    progress()
    showResult(section)
    feedback.focus({preventScroll: true})
  }
  numbers.children[i].onclick = () => go(i)
}

function go(i, {focus = true} = {}) {
  updateCurrent(i)
  if (mobile.matches) menu.open = false
  const section = questions[i]
  if (focus) section.querySelector('h2').focus({preventScroll: true})
  if (i !== 0) section.scrollIntoView({block: 'start'})
  else window.scrollTo(0, 0)
}

function render(options) {
  questions.forEach(showResult)
  go(state.current, options)
  progress()
}

// A second tab or the back button can bring an older copy of this page into view.
function syncProgress() {
  if (!saved) return
  state = load()
  questions.forEach(showResult)
  progress()
}

window.addEventListener('storage', event => {
  if (event.key === storageKey) syncProgress()
})
window.addEventListener('pageshow', event => {
  if (event.persisted) syncProgress()
})

function retryMissed() {
  const first = questions.findIndex(q => status(q) === 'wrong')
  if (first < 0) return
  state.review = questions.filter(q => status(q) === 'wrong').map(q => q.dataset.id)
  state.current = first
  render()
}

retry.onclick = retryMissed
restart.onclick = () => {
  if (state.review) {
    delete state.review
    render()
    return
  }
  if (!confirm('Clear all selections and checked answers for ' + topic + '?')) return
  state = emptyState()
  render()
}

questions.forEach(bindQuestion)
// Follow the visible question without overwriting the last question attempted.
window.addEventListener('scroll', () => {
  const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2
  const index = bottom ? questions.length - 1 : questions
    .findLastIndex(section => section.getBoundingClientRect().top <= 92)
  highlight(Math.max(0, index))
}, {passive: true})
mobile.addEventListener('change', () => { menu.open = !mobile.matches })
menu.open = !mobile.matches
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && mobile.matches && menu.open) {
    menu.open = false
    menu.querySelector('summary').focus()
  }
})
// Restoring a saved position should leave keyboard focus with the browser.
render({focus: false})
