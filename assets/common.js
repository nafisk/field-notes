// Bundled with each page so file previews and the published site run the same code.
function readSaved(...keys) {
  for (const key of keys) {
    if (!key) continue
    const value = localStorage.getItem(key)
    if (value !== null) return JSON.parse(value)
  }
  return null
}

function writeSaved(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) }
  catch { return false }
  return true
}

function bindSearch(input, filter, enter) {
  input.addEventListener('input', filter)
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
    if (event.key === '/' && event.target !== input && !event.target.closest('input,textarea,[contenteditable]')) {
      event.preventDefault()
      input.focus()
    } else if (event.target === input && event.key === 'Escape') {
      event.preventDefault()
      input.value = ''
      filter()
      input.blur()
    } else if (event.target === input && event.key === 'Enter') {
      enter?.()
    }
  })
}

function dismissOnBlur(panel, close) {
  panel.addEventListener('focusout', event => {
    if (event.relatedTarget && !panel.contains(event.relatedTarget)) close(event.relatedTarget)
  })
}

function element(tag, cls, label) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (label !== undefined) el.textContent = label
  return el
}

function emptyMessage(text) {
  const el = element('p','empty',text)
  el.setAttribute('role','status')
  return el
}
