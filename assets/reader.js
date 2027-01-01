const pages = 'field-notes-guides-v1'
const day = 86400000
const root = document.documentElement
const input = document.querySelector('input[type=search]')
const menu = document.querySelector('.layout > details')
if (input) {
  const rows = [...document.querySelectorAll('.row')]
  input.hidden = false
  function filter() {
    const query = input.value.trim().toLowerCase()
    for (const row of rows) {
      row.parentElement.hidden = !row.textContent.toLowerCase().includes(query)
    }
    document.querySelector('#empty').hidden = rows.some(row => !row.parentElement.hidden)
  }
  input.addEventListener('input', filter)
  window.addEventListener('pageshow', filter)
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === '/' && event.target !== input) {
      event.preventDefault()
      input.focus()
    } else if (event.target === input && event.key === 'Escape') {
      input.value = ''
      filter()
      input.blur()
    } else if (event.target === input && event.key === 'Enter') {
      rows.find(row => !row.parentElement.hidden)?.click()
    }
  })

  // Warm the HTTP cache without parsing the article or requesting its media.
  if (location.protocol.startsWith('http') && !navigator.connection?.saveData) {
    for (const row of rows) {
      let timer
      let requested = false
      async function prefetch() {
        if (requested || row.origin !== location.origin) return
        requested = true
        try {
          if (navigator.serviceWorker?.controller && await caches.match(row.href, {cacheName: pages})) return
          const response = await fetch(row.href, {mode: 'same-origin', priority: 'low'})
          if (response.ok) await response.arrayBuffer()
          else requested = false
        } catch {
          requested = false
        }
      }
      row.addEventListener('pointerenter', e => {
        if (e.pointerType === 'mouse') timer = setTimeout(prefetch, 55)
      })
      row.addEventListener('pointerleave', () => clearTimeout(timer))
      row.addEventListener('focus', prefetch)
      row.addEventListener('touchstart', prefetch, {passive:true})
    }
  }
} else if (menu) {
  menu.addEventListener('click', e => {
    if (e.target.closest('a')) menu.open = false
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false
      menu.querySelector('summary').focus()
    }
  })
  const links = [...document.querySelectorAll('.contents a')]
  const headings = links.map(link => document.getElementById(decodeURIComponent(link.hash.slice(1))))
  if (!navigator.connection?.saveData) {
    function warm(container) {
      for (const img of container.querySelectorAll('img[loading="lazy"][src^="/field-notes/assets/diagram."]')) {
        img.loading = 'eager'
      }
    }
    links.forEach((link, i) => {
      let timer
      function preload() {
        for (let el = headings[i].nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) {
          warm(el)
        }
      }
      link.addEventListener('pointerenter', e => {
        if (e.pointerType === 'mouse') timer = setTimeout(preload, 55)
      })
      link.addEventListener('pointerleave', () => clearTimeout(timer))
      link.addEventListener('focus', preload)
    })
    menu.addEventListener('toggle', () => {
      if (menu.open) warm(document.querySelector('article'))
    })
  }
  let current
  function trackSection() {
    const bottom = window.scrollY + window.innerHeight >= root.scrollHeight - 2
    const index = bottom ? links.length - 1 : Math.max(0, headings.findLastIndex(h => h.getBoundingClientRect().top <= 95))
    if (links[index] === current) return
    current?.removeAttribute('aria-current')
    current = links[index]
    current.setAttribute('aria-current', 'location')
    const nav = current.parentNode
    if (current.offsetTop < nav.scrollTop || current.offsetTop + current.offsetHeight > nav.scrollTop + nav.clientHeight) {
      nav.scrollTop = current.offsetTop - nav.clientHeight / 2
    }
  }
  document.querySelector('article').addEventListener('toggle', trackSection, true)
  window.addEventListener('scroll', trackSection, {passive:true})
  window.addEventListener('resize', trackSection)
  window.addEventListener('load', trackSection)
  trackSection()
}

const article = document.querySelector('article')
const positionKey = 'field-notes:position:' + location.pathname

function savePosition() {
  if (!window.scrollY) return
  const top = menu?.getBoundingClientRect().top <= 0 ? menu.offsetHeight : 0
  const blocks = [...article.children]
  const block = blocks.find(el => el.getBoundingClientRect().bottom > top)
  if (!block) return
  const section = blocks.slice(0, blocks.indexOf(block) + 1).findLast(el => el.matches('h2'))
  sessionStorage.setItem(positionKey, JSON.stringify({
    section: section?.id, offset: block.getBoundingClientRect().top,
    index: blocks.indexOf(block) - blocks.indexOf(section),
    text: block.textContent.trim().slice(0, 120),
    open: [...article.querySelectorAll('details')].map(el => el.open),
  }))
  history.scrollRestoration = 'manual'
}

function restorePosition() {
  const saved = sessionStorage.getItem(positionKey)
  if (!saved) return
  sessionStorage.removeItem(positionKey)
  const {section, offset, index, text, open} = JSON.parse(saved)
  article.querySelectorAll('details').forEach((el, i) => el.open = !!open[i])
  const blocks = [...article.children]
  const heading = document.getElementById(section)?.closest('h2')
  const block = blocks.find(el => text && el.textContent.trim().slice(0, 120) === text)
    || blocks[blocks.indexOf(heading) + index] || heading
  // Let native fragment scrolling and font layout finish before positioning.
  document.fonts.ready.then(() => requestAnimationFrame(() => {
    if (block) window.scrollBy(0, block.getBoundingClientRect().top - offset)
    history.scrollRestoration = 'auto'
  }))
}

function offerUpdate() {
  const notice = document.createElement('span')
  notice.className = 'guide-update'
  notice.innerHTML = '<button type="button">↻ Update guide</button><button type="button" aria-label="Dismiss update">×</button>'
  const targets = menu
    ? [menu.querySelector('summary'), document.querySelector('.contents strong')]
    : [article.parentElement]
  for (const target of targets) {
    const controls = notice.cloneNode(true)
    controls.firstChild.onclick = event => {
      event.preventDefault()
      try { savePosition() } catch {}
      location.reload()
    }
    controls.lastChild.onclick = event => {
      event.preventDefault()
      document.querySelectorAll('.guide-update').forEach(el => el.remove())
    }
    if (menu) target.append(controls)
    else article.before(controls)
  }
}

// The first page arrived before the worker took control. Copy it and
// its loaded assets from the HTTP cache without requesting lazy images.
async function seedPage() {
  const cache = await caches.open(pages)
  const assets = await caches.open('field-notes-assets-v1')
  const options = {cache: 'force-cache', mode: 'same-origin'}
  for (const {name} of performance.getEntriesByType('resource')) {
    if (name.startsWith(location.origin + '/field-notes/assets/') && /\.[a-f0-9]{12}\.(js|woff2|svg)$/.test(name)) {
      assets.add(new Request(name, options)).catch(() => {})
    }
  }
  await cache.add(new Request(location.href, options))
}

async function checkGuide() {
  const cache = await caches.open(pages)
  const url = location.pathname
  const cached = await cache.match(url)
  if (!cached) return
  const age = Date.now() - Date.parse(cached.headers.get('Date'))
  if (!(age >= day && age < 14 * day)) return

  const etag = cached.headers.get('ETag')
  const response = await fetch(url, {
    mode: 'same-origin', cache: 'no-cache',
    headers: etag ? {'If-None-Match': etag} : {},
  })
  if (response.status === 304) {
    // Cache Storage does not renew the saved response on a 304.
    const headers = new Headers(cached.headers)
    headers.set('Date', new Date().toUTCString())
    await cache.put(url, new Response(cached.body, {headers}))
    return
  }
  if (response.status === 404 || response.status === 410) await cache.delete(url)
  if (!response.ok || response.redirected) return
  const html = await response.clone().text()
  const revision = html.match(/<html data-revision="([a-f0-9]{16})"/)?.[1]
  if (!revision) return
  await cache.put(url, response)
  if (revision !== root.dataset.revision) offerUpdate()
}

if ('serviceWorker' in navigator && 'caches' in window && location.pathname.startsWith('/field-notes/')) {
  window.addEventListener('load', async () => {
    try {
      if (article) restorePosition()
      if (!navigator.serviceWorker.controller) {
        await navigator.serviceWorker.register('/field-notes/sw.js')
        if (!location.search && (input || root.dataset.revision)) await seedPage()
      } else if (article && !location.search && root.dataset.revision) {
        await checkGuide()
      }
    } catch {
      // Private browsing or offline. Static reading and navigation still work.
    }
  }, {once:true})
}
