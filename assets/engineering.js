const index = document.querySelector('#engineering')
const publishers = ['Anthropic', 'OpenAI', 'Baseten']
const dateFormat = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'})
const live = location.host === '127.0.0.1:4178' && location.pathname === '/field-notes/engineering/'
let posts = JSON.parse(index.dataset.posts)
let grouped = true
const expanded = new Set()
const cacheKey = 'field-notes:engineering'
if (live) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey))
    if (saved?.length >= posts.length) posts = saved
  } catch {}
}
index.innerHTML = `
  <div class="status"><span role="status"></span><button class="refresh" hidden>↻ Refresh</button></div>
  <div class="bar">
    <button aria-pressed="true">By publisher</button>
    <button aria-pressed="false">Latest first</button>
    <input type="search" aria-label="Search articles" placeholder="Search articles" autocomplete="off">
  </div>
  <div class="results"></div>`
const search = index.querySelector('input')
const [bySource, latest] = index.querySelectorAll('.bar button')
const results = index.querySelector('.results')
const refresh = index.querySelector('.refresh')
const statusLine = index.querySelector('[role=status]')
function render() {
  bySource.setAttribute('aria-pressed', grouped)
  latest.setAttribute('aria-pressed', !grouped)
  results.replaceChildren()
  const query = search.value.trim().toLowerCase()
  const matches = posts.filter(p => (p.source + ' ' + p.title).toLowerCase().includes(query))
  if (!matches.length) results.innerHTML = '<p class="empty">No articles found. Try a different search.</p>'
  for (const name of grouped ? publishers : ['All publishers']) {
    const group = grouped ? matches.filter(p => p.source === name) : matches
    if (!group.length) continue
    const heading = document.createElement('h2')
    heading.textContent = name
    const table = document.createElement('table')
    table.setAttribute('aria-label', name)
    const limit = grouped && !query && !expanded.has(name) ? 3 : group.length
    if (grouped && !query && group.length > 3) {
      const toggle = document.createElement('button')
      toggle.textContent = expanded.has(name) ? 'Show fewer ↑' : 'View all ' + group.length + ' ↓'
      toggle.setAttribute('aria-expanded', expanded.has(name))
      toggle.onclick = () => {
        if (expanded.has(name)) expanded.delete(name)
        else expanded.add(name)
        render()
        results.querySelector('table[aria-label="' + name + '"]').previousElementSibling.querySelector('button').focus({preventScroll:true})
      }
      heading.append(toggle)
    }
    for (const post of group.slice(0, limit)) {
      const row = table.insertRow()
      row.insertCell().textContent = dateFormat.format(new Date(post.date))
      if (!grouped) {
        const cell = row.insertCell()
        cell.className = 'publisher'
        cell.textContent = post.source
      }
      const link = document.createElement('a')
      link.href = post.url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = post.title
      row.insertCell().append(link)
    }
    results.append(heading, table)
  }
}
search.oninput = render
bySource.onclick = () => { grouped = true; render() }
latest.onclick = () => { grouped = false; render() }
render()
statusLine.textContent = posts.length + ' articles · Saved Jan 2, 2027'
if (live) {
  refresh.hidden = false
  refresh.onclick = async () => {
    refresh.disabled = true
    statusLine.textContent = posts.length + ' articles · Checking publishers…'
    try {
      const response = await fetch('./posts.json', {cache: 'no-store', signal: AbortSignal.timeout(35000)})
      if (!response.ok) throw Error()
      const data = await response.json()
      posts = data.posts
      try { localStorage.setItem(cacheKey, JSON.stringify(posts)) } catch {}
      render()
      const label = data.stale.length ? 'Saved results for ' + data.stale.join(', ') :
        'Checked ' + new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})
      statusLine.textContent = posts.length + ' articles · ' + label
    } catch {
      statusLine.textContent = 'Refresh failed. Showing ' + posts.length + ' saved articles.'
    } finally {
      refresh.disabled = false
    }
  }
  refresh.onclick()
}
