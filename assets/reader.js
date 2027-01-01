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
