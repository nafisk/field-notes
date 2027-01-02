const index = document.querySelector('#engineering')
const publishers = JSON.parse(index.dataset.publishers)
const month = new Intl.DateTimeFormat('en-US', {month:'long', timeZone:'UTC'})
const defaults = Object.keys(publishers).filter(name => publishers[name].default)
const names = Object.keys(publishers).sort((a,b) => a.localeCompare(b))
const preference = 'field-notes:publishers'
let selected = new Set(defaults)
try {
  const saved = JSON.parse(localStorage.getItem(preference))
  if (Array.isArray(saved) && saved.length && saved.every(name => names.includes(name))) selected = new Set(saved)
} catch {}
let draft
let selectedOnly = false
let posts, counts
let unavailable = new Set()

index.innerHTML = `
  <div class="archive-status" role="status"></div>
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
  <div class="stream" role="region" aria-label="Articles by month" tabindex="0"></div>`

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
document.querySelector('footer a[href="#top"]')?.addEventListener('click', () => { stream.scrollTop = 0 })
const number = new Intl.NumberFormat('en-US')
let query = ''

function element(tag, cls, label) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (label !== undefined) el.textContent = label
  return el
}

function dot(name) {
  const el = element('span','dot')
  el.style.backgroundColor = publishers[name].color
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
  if (!matches.length) rows.append(element('p','empty',term ? 'No matching publishers.' : 'No publishers selected.'))
  options.replaceChildren(rows)
  options.scrollTop = 0
  find('.browse span').textContent = names.length
  find('.browse').setAttribute('aria-pressed',!selectedOnly)
  find('.chosen').setAttribute('aria-pressed',selectedOnly)
  updateCount()
}

function choose(sources) {
  selected = new Set(sources)
  try { localStorage.setItem(preference, JSON.stringify([...selected])) } catch {}
  render()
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
filters.addEventListener('focusout', event => {
  if (draft && event.relatedTarget && !filters.contains(event.relatedTarget)) {
    const target = event.relatedTarget
    edit(false)
    target.focus({preventScroll:true})
  }
})
reset.onclick = () => {
  search.value = query = ''
  choose(defaults)
  search.focus()
}
search.oninput = () => {
  if (draft) return showOptions()
  query = search.value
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
  reset.hidden = !query && selected.size === defaults.length && defaults.every(name => selected.has(name))
  find('.archive-meta span').textContent = number.format(visible.length) + (visible.length === 1 ? ' article' : ' articles')
  stream.scrollTop = 0
  stream.replaceChildren()
  years.replaceChildren()
  if (!visible.length) stream.append(element('p','empty',query ? 'No articles match these filters.' : 'No saved articles for these publishers yet.'))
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
      stream.scrollTop += heading.getBoundingClientRect().top - stream.getBoundingClientRect().top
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
          const total = entries.filter(p => p.period === post.period).length
          title.append(element('span','',year + ' · ' + number.format(total)))
          section.append(title,element('ol'))
          months.append(section)
        }
        const row = element('li')
        const day = element('time','',post.date.slice(-2))
        day.dateTime = post.date
        day.title = post.date
        const link = element('a','',post.title)
        link.href = post.url
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        const source = element('button','source',post.source)
        source.style.setProperty('--brand',publishers[post.source].color)
        source.prepend(dot(post.source))
        const only = selected.size === 1 && selected.has(post.source)
        source.title = only ? 'Restore default publishers' : 'Show only ' + post.source
        source.onclick = () => {
          choose(only ? defaults : [post.source])
          picker.focus({preventScroll:true})
        }
        row.append(day,link,source)
        months.lastElementChild.lastElementChild.append(row)
        shown++
      }
      more.textContent = 'Show more from ' + year + ' (' + number.format(entries.length - shown) + ' left)'
      more.hidden = shown === entries.length
    }
    append(Math.max(6, remaining))
    remaining -= shown
    more.onclick = () => append(120)
    stream.append(more)
  }
  years.hidden = years.childElementCount < 2
}

setPosts(JSON.parse(index.dataset.posts))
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
