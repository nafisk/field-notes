const index = document.querySelector('#engineering')
const publishers = JSON.parse(index.dataset.publishers)
const month = new Intl.DateTimeFormat('en-US', {month: 'long', timeZone: 'UTC'})
const live = location.host === '127.0.0.1:4178' && location.pathname === '/field-notes/engineering/'
const cacheKey = 'field-notes:engineering'
let posts = JSON.parse(index.dataset.posts)
if (live) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey))
    if (Array.isArray(saved) && saved.length >= posts.length && saved.every(validPost)) posts = saved
  } catch {}
}

function validPost(post) {
  const source = publishers[post.source]
  return source?.articles && typeof post.title === 'string' && post.url.startsWith(source.articles) &&
    Number.isFinite(Date.parse(post.date))
}

index.innerHTML = `
  <div class="archive-status"><span role="status"></span><button class="refresh" hidden>↻ Refresh</button></div>
  <div class="archive-bar">
    <details class="picker">
      <summary><span></span><svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.6"/></svg></summary>
      <div class="choices">
        <input type="search" aria-label="Find a publisher" placeholder="Find a publisher" autocomplete="off">
        <button class="all">All publishers</button>
        <div class="options"></div>
        <div class="picker-foot"><span></span><button class="done">Done</button></div>
      </div>
    </details>
    <input class="query" type="search" aria-label="Search articles" placeholder="Search articles" autocomplete="off">
  </div>
  <div class="archive-meta"><span aria-live="polite"></span><button hidden>Reset</button><nav aria-label="Jump to year"></nav></div>
  <div class="stream"></div>`
const find = selector => index.querySelector(selector)
const search = find('.query')
const picker = find('.picker')
const lookup = find('.picker input')
const summary = find('summary')
const reset = find('.archive-meta button')
const refresh = find('.refresh')
const statusLine = find('[role=status]')
const stream = find('.stream')
const years = find('nav')
const selected = new Set()

function element(tag, cls, label) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (label !== undefined) el.textContent = label
  return el
}

function mark(el, source) {
  el.style.setProperty('--brand', publishers[source].color)
  el.prepend(element('span', 'dot'))
}

function closePicker() {
  picker.open = false
  summary.focus({preventScroll:true})
}

picker.ontoggle = () => {
  if (picker.open) lookup.focus({preventScroll:true})
  else {
    lookup.value = ''
    filterNames()
  }
}
picker.onkeydown = e => {
  if (e.key === 'Escape') {
    e.preventDefault()
    closePicker()
  }
}
document.addEventListener('pointerdown', e => {
  if (!picker.contains(e.target)) picker.open = false
})
picker.addEventListener('focusout', e => {
  if (e.relatedTarget && !picker.contains(e.relatedTarget)) picker.open = false
})
find('.done').onclick = closePicker
find('.all').onclick = () => {
  selected.clear()
  render()
  closePicker()
}
reset.onclick = () => {
  selected.clear()
  search.value = ''
  render()
  search.focus()
}
search.oninput = render
lookup.oninput = filterNames

function filterNames() {
  const q = lookup.value.trim().toLowerCase()
  for (const label of find('.options').children) {
    label.hidden = !label.querySelector('input').value.toLowerCase().includes(q)
  }
}

function setupPublishers() {
  const options = find('.options')
  const names = [...new Set(posts.map(p => p.source))].sort((a,b) => a.localeCompare(b))
  options.replaceChildren()
  for (const name of names) {
    const label = element('label')
    const box = element('input')
    box.type = 'checkbox'
    box.value = name
    box.onchange = () => {
      if (box.checked) selected.add(name)
      else selected.delete(name)
      render()
    }
    mark(label, name)
    label.append(element('span', 'name', name), element('small'), box)
    options.append(label)
  }
  filterNames()
}

function updatePicker(matches) {
  const counts = new Map()
  for (const p of matches) counts.set(p.source, (counts.get(p.source) || 0) + 1)
  for (const label of find('.options').children) {
    const box = label.querySelector('input')
    box.checked = selected.has(box.value)
    label.querySelector('small').textContent = counts.get(box.value) || 0
  }
  find('.all').setAttribute('aria-pressed', !selected.size)
  find('.picker-foot span').textContent = selected.size ? selected.size + ' selected' : 'Showing all'
  const caption = summary.firstElementChild
  caption.textContent = selected.size === 1 ? [...selected][0] : selected.size ? selected.size + ' publishers' : 'All publishers'
  if (selected.size === 1) mark(caption, [...selected][0])
  summary.title = [...selected].join(', ') || 'All publishers'
  summary.setAttribute('aria-label', 'Filter by publisher, ' + summary.title)
}

function render() {
  const terms = search.value.trim().toLowerCase().split(/\s+/)
  const matches = posts.filter(p => {
    const text = [p.title, p.source, p.date, month.format(new Date(p.date))].join(' ').toLowerCase()
    return terms.every(term => text.includes(term))
  })
  updatePicker(matches)
  const visible = selected.size ? matches.filter(p => selected.has(p.source)) : matches
  reset.hidden = !selected.size && !search.value
  find('.archive-meta span').textContent = visible.length + (reset.hidden ? '' : ' of ' + posts.length) +
    (reset.hidden && visible.length === 1 ? ' article' : ' articles')
  stream.replaceChildren()
  years.replaceChildren()
  if (!visible.length) stream.append(element('p', 'empty', 'No articles match these filters.'))
  for (const [year, entries] of Object.entries(Object.groupBy(visible, p => p.date.slice(0,4))).reverse()) {
    const heading = element('h2', 'year', year)
    heading.tabIndex = -1
    heading.append(element('span', '', entries.length + (entries.length === 1 ? ' article' : ' articles')))
    stream.append(heading)
    const jump = element('button', '', year)
    jump.onclick = () => {
      heading.focus({preventScroll:true})
      heading.scrollIntoView({block:'start'})
    }
    years.append(jump)
    for (const [name, group] of Object.entries(Object.groupBy(entries, p => month.format(new Date(p.date))))) {
      const section = element('section', 'month')
      const title = element('h3', '', name)
      title.append(element('span', '', year + ' · ' + group.length))
      const items = element('ol')
      for (const post of group) {
        const row = element('li')
        const day = element('time', '', post.date.slice(-2))
        day.dateTime = post.date
        day.title = post.date
        const link = element('a', '', post.title)
        link.href = post.url
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        const source = element('button', 'source', post.source)
        mark(source, post.source)
        const only = selected.size === 1 && selected.has(post.source)
        source.title = only ? 'Show all publishers' : 'Show only ' + post.source
        source.onclick = () => {
          selected.clear()
          if (!only) selected.add(post.source)
          render()
          summary.focus({preventScroll:true})
          index.scrollIntoView({block:'start'})
        }
        row.append(day, link, source)
        items.append(row)
      }
      section.append(title,items)
      stream.append(section)
    }
  }
  years.hidden = years.childElementCount < 2
}

setupPublishers()
render()
statusLine.textContent = 'Saved Jan 2, 2027'
if (live) {
  refresh.hidden = false
  refresh.onclick = async () => {
    refresh.disabled = true
    statusLine.textContent = 'Checking publishers…'
    try {
      const response = await fetch('./posts.json', {cache:'no-store', signal:AbortSignal.timeout(35000)})
      if (!response.ok) throw Error()
      const data = await response.json()
      if (!data.posts.length || !data.posts.every(validPost)) throw Error()
      if (JSON.stringify(posts) !== JSON.stringify(data.posts)) {
        posts = data.posts
        try { localStorage.setItem(cacheKey, JSON.stringify(posts)) } catch {}
        setupPublishers()
        render()
      }
      statusLine.textContent = data.stale.length ? 'Saved results for ' + data.stale.join(', ') :
        'Checked ' + new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})
    } catch {
      statusLine.textContent = 'Refresh failed. Showing saved articles.'
    } finally {
      refresh.disabled = false
    }
  }
  refresh.onclick()
}
