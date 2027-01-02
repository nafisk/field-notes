const index = document.querySelector('#engineering')
const publishers = JSON.parse(index.dataset.publishers)
const seed = JSON.parse(index.dataset.posts)
const notes = new Map(seed.filter(post => post.note).map(post => [post.url, post.note]))
const month = new Intl.DateTimeFormat('en-US', {month:'long', timeZone:'UTC'})
const defaults = Object.keys(publishers).filter(name => publishers[name].default)
const names = Object.keys(publishers).sort((a,b) => a.localeCompare(b))
const preference = 'field-notes:publishers'
let selected = new Set(defaults)
try {
  const saved = readSaved(preference)
  if (Array.isArray(saved) && saved.length && saved.every(name => names.includes(name))) selected = new Set(saved)
} catch {}
let draft
let selectedOnly = false
let posts, counts
let unavailable = new Set()

index.innerHTML = `
  <div class="archive-status" role="status"></div>
  <div class="archive-tools">
    <div class="filters">
      <div class="archive-bar">
        <button class="picker" aria-controls="directory" aria-expanded="false">
          <span class="swatches"></span><span class="caption"></span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.6"/></svg>
        </button>
        <label class="search"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="m13 13 5 5"/></svg>
          <input type="search" autocomplete="off" aria-label="Search articles" placeholder="Search articles">
        </label>
      </div>
      <div id="directory" hidden>
        <div class="directory-tools">
          <button class="browse" aria-pressed="true">All <span></span></button>
          <button class="chosen" aria-pressed="false">Selected <span></span></button>
          <button class="bulk"></button>
        </div>
        <div class="options" role="group" aria-label="Publishers"></div>
        <div class="picker-foot">
          <button class="defaults">Restore defaults</button>
          <button class="cancel">Cancel</button>
          <button class="apply">Apply</button>
        </div>
      </div>
    </div>
    <div class="archive-meta"><span aria-live="polite"></span><button hidden>Reset</button><nav aria-label="Jump to year"></nav></div>
  </div>
  <div class="stream" role="region" aria-label="Articles by month"></div>`

const find = selector => index.querySelector(selector)
const search = find('input')
const picker = find('.picker')
const filters = find('.filters')
const directory = find('#directory')
const options = find('.options')
const reset = find('.archive-meta button')
const statusLine = find('.archive-status')
const stream = find('.stream')
const years = find('nav')
const headings = stream.getElementsByClassName('year')
const tools = find('.archive-tools')
const root = document.documentElement
new ResizeObserver(() => {
  root.style.setProperty('--archive-tools-height', tools.offsetHeight + 'px')
  markYear()
}).observe(tools)
const number = new Intl.NumberFormat('en-US')
let query = ''
let expanded = {}
let browsingPublisher = false

function dot(name) {
  const el = element('span','dot')
  el.style.setProperty('--brand',publishers[name].color)
  return el
}

function edit(open) {
  directory.hidden = !open
  picker.setAttribute('aria-expanded', open)
  search.value = open ? '' : query
  search.placeholder = open ? 'Find a publisher' : 'Search articles'
  search.setAttribute('aria-label', search.placeholder)
  if (open) {
    draft = new Set(selected)
    selectedOnly = false
    showOptions()
    search.focus({preventScroll:true})
  } else {
    draft = null
    picker.focus({preventScroll:true})
  }
}

function updateCount() {
  find('.chosen span').textContent = draft.size
  find('.apply').disabled = !draft.size
  find('.bulk').textContent = draft.size ? 'Clear selection' : 'Select all'
}

function showOptions() {
  const term = search.value.trim().toLowerCase()
  const matches = names.filter(name => (!selectedOnly || draft.has(name)) && name.toLowerCase().includes(term))
  matches.sort((a,b) => Number(draft.has(b)) - Number(draft.has(a)))
  const rows = document.createDocumentFragment()
  for (const name of matches) {
    const row = element('label')
    const input = element('input')
    input.type = 'checkbox'
    input.value = name
    input.checked = draft.has(name)
    input.setAttribute('aria-label', name)
    input.onchange = () => {
      if (input.checked) draft.add(name)
      else draft.delete(name)
      updateCount()
      if (selectedOnly) showOptions()
    }
    const count = element('small','',counts.get(name) ? number.format(counts.get(name)) : 'No posts')
    if (unavailable.has(name)) count.title = 'Last refresh unavailable'
    row.append(input, dot(name), element('span','name',name), count)
    rows.append(row)
  }
  if (!matches.length) rows.append(emptyMessage(term ? 'No matching publishers.' : 'No publishers selected.'))
  options.replaceChildren(rows)
  options.scrollTop = 0
  find('.browse span').textContent = names.length
  find('.browse').setAttribute('aria-pressed',!selectedOnly)
  find('.chosen').setAttribute('aria-pressed',selectedOnly)
  updateCount()
}

// Article shortcuts are temporary. Only explicit picker changes and Reset persist.
function restoreView(view) {
  if (draft) edit(false)
  selected = new Set(view.sources)
  search.value = query = view.query
  expanded = view.expanded || {}
  browsingPublisher = !!view.single
}

function browse(post) {
  if (browsingPublisher) return history.back()
  if (selected.size === 1) {
    picker.scrollIntoView({block:'nearest'})
    return edit(true)
  }
  const previous = {sources:[...selected], query, expanded, origin:post.url}
  const next = {sources:[post.source], query, single:true}
  history.replaceState({archive:previous}, '')
  history.pushState({archive:next}, '')
  restoreView(next)
  showResults()
  reset.focus()
}

window.addEventListener('popstate', event => {
  const view = event.state?.archive
  if (!view) return
  restoreView(view)
  render()
  const origin = [...stream.querySelectorAll('a')].find(link => link.href === view.origin)
  const target = origin?.nextElementSibling || (browsingPublisher ? reset : picker)
  target.focus({preventScroll:true})
})

// A fragment entry would take an extra Back press to leave a publisher.
document.querySelector('footer a[href="#top"]').onclick = event => {
  event.preventDefault()
  window.scrollTo(0, 0)
  document.querySelector('.back').focus({preventScroll:true})
}

function choose(sources) {
  browsingPublisher = false
  selected = new Set(sources)
  if (history.state?.archive) history.replaceState({archive:{sources:[...selected], query}}, '')
  writeSaved(preference, [...selected])
  showResults()
}

picker.onclick = () => edit(directory.hidden)
find('.cancel').onclick = () => edit(false)
find('.apply').onclick = () => { choose(draft); edit(false) }
find('.browse').onclick = () => { selectedOnly = false; showOptions() }
find('.chosen').onclick = () => { selectedOnly = true; showOptions() }
find('.bulk').onclick = () => {
  draft = new Set(draft.size ? [] : names)
  selectedOnly = false
  showOptions()
}
find('.defaults').onclick = () => {
  draft = new Set(defaults)
  selectedOnly = false
  search.value = ''
  showOptions()
}
filters.onkeydown = event => {
  if (draft && event.key === 'Escape') {
    event.preventDefault()
    edit(false)
  }
}
document.addEventListener('pointerdown', event => {
  if (draft && !filters.contains(event.target)) edit(false)
})
dismissOnBlur(filters, target => {
  if (draft) {
    edit(false)
    target.focus({preventScroll:true})
  }
})
reset.onclick = () => {
  if (browsingPublisher) return history.back()
  search.value = query = ''
  choose(defaults)
  search.focus()
}
bindSearch(search, () => {
  if (draft) return showOptions()
  query = search.value
  showResults()
})

function showResults() {
  expanded = {}
  if (stream.getBoundingClientRect().top < tools.offsetHeight) stream.scrollIntoView()
  render()
}

function setPosts(records) {
  counts = new Map()
  posts = records.map(p => {
    counts.set(p.source, (counts.get(p.source) || 0) + 1)
    const period = month.format(new Date(p.date))
    return {...p, period, text:[p.title,p.source,p.date,period].join(' ').toLowerCase()}
  })
  if (draft) showOptions()
  render()
}

function render() {
  const sources = [...selected]
  find('.swatches').replaceChildren(...sources.slice(0,3).map(dot))
  const caption = selected.size === 1 ? sources[0] : selected.size === names.length ? 'All publishers' : selected.size + ' publishers'
  find('.caption').textContent = caption
  picker.title = sources.length <= 8 ? sources.join(', ') : caption
  picker.setAttribute('aria-label', 'Choose publishers, ' + caption)
  const terms = query.toLowerCase().trim().split(/\s+/)
  const seen = new Set()
  const visible = posts.filter(p => {
    if (!selected.has(p.source) || seen.has(p.url) || !terms.every(term => p.text.includes(term))) return false
    seen.add(p.url)
    return true
  })
  reset.textContent = browsingPublisher ? '← Back to filters' : 'Reset'
  reset.hidden = !browsingPublisher && !query && selected.size === defaults.length && defaults.every(name => selected.has(name))
  find('.archive-meta span').textContent = number.format(visible.length) + (visible.length === 1 ? ' article' : ' articles')
  stream.replaceChildren()
  years.replaceChildren()
  if (!visible.length) stream.append(emptyMessage(query ? 'No articles match these filters.' : 'No saved articles for these publishers yet.'))
  // Keep small selections complete and preview older years on broad searches.
  let remaining = visible.length <= 240 ? visible.length : 120
  for (const [year, entries] of Object.entries(Object.groupBy(visible, p => p.date.slice(0,4))).reverse()) {
    const heading = element('h2','year',year)
    heading.tabIndex = -1
    heading.append(element('span','',number.format(entries.length) + (entries.length === 1 ? ' article' : ' articles')))
    stream.append(heading)
    const jump = element('button','',year)
    jump.onclick = () => {
      heading.focus({preventScroll:true})
      heading.scrollIntoView()
    }
    years.append(jump)
    const months = element('div')
    stream.append(months)
    let shown = 0
    const more = element('button','more')
    function append(limit) {
      for (const post of entries.slice(shown, shown + limit)) {
        if (!shown || post.period !== entries[shown - 1].period) {
          const section = element('section','month')
          const title = element('h3','',post.period)
          title.append(element('span','',year))
          section.append(title,element('ol'))
          months.append(section)
        }
        const row = element('li')
        const link = element('a','',post.title)
        link.href = post.url
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        const source = element('button','source',post.source)
        source.style.setProperty('--brand',publishers[post.source].color)
        source.prepend(element('span','dot'))
        source.title = browsingPublisher ? 'Back to filters' : selected.size === 1 ? 'Choose publishers' : 'Show only ' + post.source
        source.onclick = () => browse(post)
        row.append(link,source)
        if (notes.has(post.url)) {
          const note = element('div','reading-note')
          note.id = 'note-' + year + '-' + shown
          note.append(element('span','',notes.get(post.url)))
          link.setAttribute('aria-describedby',note.id)
          row.append(note)
        }
        months.lastElementChild.lastElementChild.append(row)
        shown++
      }
      more.textContent = 'Show more from ' + year + ' (' + number.format(entries.length - shown) + ' left)'
      more.hidden = shown === entries.length
    }
    append(Math.max(6, remaining, expanded[year] || 0))
    remaining -= shown
    more.onclick = () => {
      append(120)
      expanded[year] = shown
    }
    stream.append(more)
  }
  years.hidden = years.childElementCount < 2
  markYear()
}

function markYear() {
  if (years.hidden) return
  const top = Math.max(0, tools.getBoundingClientRect().bottom) + 20
  const end = scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 1
  let current = headings.length - 1
  while (!end && current > 0 && headings[current].getBoundingClientRect().top > top) current--
  const button = years.children[current]
  if (button.hasAttribute('aria-current')) return
  years.querySelector('[aria-current]')?.removeAttribute('aria-current')
  button.setAttribute('aria-current', 'location')
}
window.addEventListener('scroll', markYear, {passive:true})

if (history.state?.archive) restoreView(history.state.archive)
setPosts(seed)
statusLine.textContent = 'Saved archive'
if (location.protocol.startsWith('http') && location.pathname === '/field-notes/engineering/') {
  fetch('./posts.json', {cache:'no-cache', mode:'same-origin'}).then(async response => {
    if (!response.ok) throw Error()
    const data = await response.json()
    const records = data.posts.filter(p => {
      const source = publishers[p.source]
      if (!source || typeof p.title !== 'string' || !Number.isFinite(Date.parse(p.date))) return false
      const link = URL.parse(p.url)
      return link?.protocol === 'https:' && !link.username && !link.password &&
        (link.href.startsWith(source.articles) || source.also?.includes(link.hostname))
    })
    if (!records.length) throw Error()
    unavailable = new Set(data.stale)
    setPosts(records)
    const updated = new Date(data.updated)
    statusLine.textContent = ['127.0.0.1','localhost'].includes(location.hostname)
      ? 'Local archive · ' + updated.toLocaleDateString('en-US', {dateStyle:'long'})
      : 'Updated ' + updated.toLocaleString('en-US', {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  }).catch(() => { statusLine.textContent = 'Archive unavailable. Showing saved articles.' })
}
