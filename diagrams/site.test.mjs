import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

test('new guide folders drive the index, routes, section links and per-guide diagrams', async t => {
  const site = resolve(import.meta.dirname, '..')
  const cwd = await mkdtemp(join(tmpdir(), 'field-notes-site-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const files = (await readdir(site)).filter(f => f.endsWith('.blood'))
  for (const f of [...files, 'package.lock', 'assets', 'check.py']) {
    await cp(join(site, f), join(cwd, f), { recursive: true })
  }
  await mkdir(join(cwd, 'practice'))
  await writeFile(join(cwd, 'practice/public.json'), '[]')
  async function guide(folder, markdown) {
    const dir = join(cwd, 'guides', folder)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'index.md'), markdown)
    await writeFile(join(dir, 'chart.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><title>${folder}</title></svg>`)
  }
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: 'pipe' })
  const readPage = path => readFile(join(cwd, 'dist', path, 'index.html'), 'utf8')
  const short = '# A short note\n\nDescription.\n\nBody without sections.'
  await guide('100-note', short)
  await guide('11-second', `# Second

Another description.

## Shared

![Other](chart.svg)

The values of [tokens](#shared) and \`token\` differ. Tokenization creates **tokens** and token IDs.

Value (V)
: A vector.

## Appendix

### Glossary

Token and token ID
: An item and its \`identifier\`. ([Shared](#shared), [Glossary](#glossary))

Value (V)
: An attention vector.
`)
  await guide('02-first', '# First & foremost\r\n\r\nFirst description.\r\n\r\n## Shared\r\n\r\n![One](chart.svg)\r\n\r\n[Next](../second/#shared)')
  await writeFile(join(cwd, 'guides/02-first/bookmarks.json'), '{"shared":["old-heading"]}')
  run('blood', 'run', '--frozen')
  run(process.execPath, join(site, 'diagrams/build.mjs'), cwd)
  run('python3', 'check.py')
  const home = await readPage('')
  assert.match(home, /<title>Field Notes<\/title>/)
  assert.deepEqual([...home.matchAll(/class="number">([0-9]+)</g)].map(m => m[1]), ['01', '02', '03', '04'])
  assert.match(home, /First &amp; foremost/)
  const first = await readPage('first')
  assert.match(first, /name="description" content="First description\."/)
  assert.equal(first.match(/href="#shared"/g).length, 2)
  assert.doesNotMatch(await readPage('note'), /<nav/)
  const image = html => html.match(/<img [^>]*src="([^"]+)"/)[1]
  const second = await readPage('second')
  assert.notEqual(image(first), image(second))
  assert.match(first, /id="old-heading"/)
  assert.doesNotMatch(second, /old-heading/)
  assert.match(first, /href="\.\.\/second\/#shared"/)
  await checkNavigation(t, cwd)
  await t.test('local question banks drive practice pages and leave published routes alone', async t => {
    await cp(join(site, 'practice'), join(cwd, 'practice'), {
      recursive: true, force: false
    })
    const course = join(cwd, 'Sample Course')
    await mkdir(join(course, 'Lessons'), { recursive: true })
    const url = 'https://www.hellointerview.com/learn/test/example'
    const text = 'A literal <tag> & other text.'
    await writeFile(join(course, 'Lessons/test.txt'), url + '\n\nFacts\n' + text)
    const items = ['Cats & Dogs', 'Fish'].map((concept, lesson) => ({
      concept, lesson, id: 'sample-' + lesson, stem: 'Which is smaller than 2?',
      options: ['2', '1', '3', '4'], answer: 'B', explanation: '**One** is smaller.'
    }))
    const passages = Object.fromEntries(items.map(({id}) =>
      [id, [{ heading: 'Facts', url: url + '#facts', paragraphs: [text] }]]))
    await writeFile(join(course, 'Questions.json'), JSON.stringify(items))
    await writeFile(join(course, 'Passages.json'), JSON.stringify(passages))
    const template = join(cwd, 'practice/example.json')
    const build = () => run('python3', 'practice/build.py', course, template)
    // Use the installed renderer with this isolated site's sources.
    await mkdir(join(cwd, 'diagrams'))
    await writeFile(join(cwd, 'diagrams/build.mjs'),
      'import ' + JSON.stringify(pathToFileURL(join(site, 'diagrams/build.mjs')).href))
    build()
    assert.equal(await readPage(''), home)
    assert.doesNotMatch(home, /Sample Course|cats-and-dogs.html|Databases Multiple Choice/)
    const local = join(cwd, 'target/practice')
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    t.after(() => browser.close())
    const page = await browser.newPage()
    page.setDefaultTimeout(3500)
    await page.goto(pathToFileURL(join(local, 'index.html')).href)
    assert.equal(await page.locator('.appearance, #appearance, header .back').count(), 0)
    assert.equal(await page.locator('h1').innerText(), 'Field Notes')
    await checkTitleAlignment(page)
    const courseTitle = 'Sample Course Multiple Choice'
    const secondRow = page.locator('.row').nth(1)
    assert.equal(await secondRow.locator('.number').innerText(), '02')
    assert.equal(await secondRow.locator('span').last().innerText(), courseTitle)
    await page.getByRole('searchbox').fill('multiple choice')
    assert.equal(await page.locator('.row:visible').count(), 2)
    assert(await secondRow.isVisible())
    const thirdRow = page.locator('.row').nth(2)
    assert.equal(await thirdRow.locator('.number').innerText(), '03')
    await thirdRow.click()
    assert(page.url().endsWith('/databases-indexes.html'))
    assert.equal(await page.locator('.back').innerText(), '← Field Notes')
    assert.equal(await page.title(), 'Indexes · Databases Multiple Choice · Field Notes')
    assert.equal(await page.locator('#concepts a').count(), 1)
    assert.equal(await page.locator('.reading,.next-concept').count(), 0)
    const first = page.locator('.choice').first()
    const check = page.locator('.action')
    await first.click()
    await page.reload()
    assert.equal(await first.getAttribute('aria-pressed'), 'true')
    assert(await check.isEnabled())
    assert(await page.locator('#restart').isVisible())
    await first.press('Space')
    await page.reload()
    assert(await check.isDisabled())
    assert.equal(await page.locator('.choice[aria-pressed=true]').count(), 0)
    await first.click()
    await check.click()
    assert(await page.locator('.try-again').isVisible())
    await first.click()
    assert(await check.isDisabled())
    assert(await page.locator('.explanation').isHidden())
    assert.match(await page.locator('#score').innerText(), /0 missed/)
    await page.reload()
    assert(await page.locator('.explanation').isHidden())
    await first.click()
    await check.click()
    await page.locator('.choice').nth(1).click()
    assert(await check.isEnabled())
    assert.equal(await page.locator('.choice[aria-pressed=true]').count(), 1)
    assert(await page.locator('.explanation').isHidden())
    await check.click()
    assert(await page.locator('.explanation.right').isVisible())
    assert(await page.locator('.try-again').isHidden())
    await page.locator('.back').click()
    await page.getByRole('searchbox').clear()
    await page.locator('.row').first().click()
    await page.getByText('Next', { exact: true }).click()
    assert(page.url().endsWith('/second/index.html#shared'))
    await page.locator('.back').click()
    await secondRow.click()
    assert.equal(await page.locator('h1').innerText(), courseTitle)
    assert.equal(await page.locator('#topic').innerText(), 'Cats & Dogs')
    assert(page.url().endsWith('/cats-and-dogs.html'))
    assert.equal(await page.locator('#concepts a').count(), 2)
    assert.equal(await page.locator('h2:focus').count(), 0)
    assert.equal(await page.locator('#concepts strong .number').innerText(), '1 of 2')
    const nextConcept = page.locator('article > .next-concept')
    assert.equal(await nextConcept.getAttribute('href'), 'fish.html')
    assert.equal(await page.locator('#jump .next-concept').getAttribute('href'), 'fish.html')
    assert.match(await nextConcept.innerText(), /Fish →/)
    assert(await page.locator('.explanation').isHidden())
    await page.locator('.choice').first().click()
    const scroll = await page.evaluate(() => scrollY)
    await page.locator('.action').click()
    assert.equal(await page.evaluate(() => scrollY), scroll)
    assert.equal(await page.locator('.reading blockquote').innerText(), text)
    assert.equal(await page.locator('.reason strong').innerText(), 'One')
    await page.reload()
    assert(await page.locator('.reading blockquote').isVisible())
    await page.locator('.try-again').click()
    assert(await check.isDisabled())
    assert(await page.locator('.reading blockquote').isHidden())
    await first.click()
    await check.click()
    assert.equal(await page.locator('#retry').innerText(), 'Retry wrong answers (1)')
    await page.locator('#retry').click()
    await page.locator('.choice').nth(1).click()
    await page.reload()
    assert.equal(await page.locator('#restart').innerText(), 'End review')
    assert(await check.isEnabled())
    await page.locator('#restart').click()
    assert(await page.locator('.explanation.wrong').isVisible())
    await page.locator('#retry').click()
    assert.equal(await page.locator('.choice').nth(1).getAttribute('aria-pressed'), 'true')
    await check.click()
    assert(await page.locator('.explanation.right').isVisible())
    assert(await page.locator('.reading blockquote').isHidden())
    await nextConcept.click()
    assert(page.url().endsWith('/fish.html'))
    assert.equal(await page.locator('.next-concept, h2:focus').count(), 0)
    assert.equal(await page.locator('h1').innerText(), courseTitle)
    assert.equal(await page.locator('#topic').innerText(), 'Fish')
    assert(await page.locator('.explanation').isHidden())
    await page.locator('#concepts a').first().click()
    assert.equal(await page.locator('h2:focus').count(), 0)
    assert(await page.locator('.explanation.right').isVisible())
    page.once('dialog', d => d.accept())
    await page.locator('#restart').click()
    await page.reload()
    assert(await page.locator('.explanation').isHidden())
    assert(await check.isDisabled())
    await page.locator('.back').click()
    await thirdRow.click()
    assert(await page.locator('.explanation.right').isVisible())
    await t.test('a revised bank restores only matching attempts and follows IDs across moves', async () => {
      const saved = {
        current: 11, answers: { '1.01': 'C', '1.03': 'B', '1.12': 'A', '1.24': 'A' },
        drafts: { '1.12': 'B', '1.03': 'A', '1.16': 'C' }, review: ['1.01', '1.03', '1.12']
      }
      const scope = JSON.stringify(['Agentic System Design', 'LLM Fundamentals'])
      const currentKey = 'nguides:practice:v3:' + scope
      const previousKey = 'nguides:practice:v2:' + scope
      const bank = JSON.parse(await readFile(join(site, 'practice/public.json'), 'utf8'))
      const questions = bank[0].topics[0].questions
      const exam = join(cwd, 'revised.json')
      const buildExam = async () => {
        await writeFile(exam, JSON.stringify({
          title: bank[0].title,
          topics: [{ title: 'LLM Fundamentals', questions: questions.map(({passages, ...q}) => q) }]
        }))
        run('python3', 'practice/build.py', exam)
      }
      await buildExam()
      await page.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify(state)), [previousKey, saved])
      await page.goto(pathToFileURL(join(local, 'agentic-system-design-llm-fundamentals.html')).href)
      const readState = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key)
      const state = await readState(currentKey)
      assert.deepEqual(state.answers, { '1.12': 'A', '1.24': 'A' })
      assert.deepEqual(state.drafts, { '1.12': 'B', '1.16': 'C' })
      assert.deepEqual(state.review, ['1.12'])
      assert.equal(state.currentId, '1.12')
      assert.equal(questions[state.current].id, '1.12')
      assert.equal(await page.locator('[data-id="1.03r2"] [aria-pressed=true]').count(), 0)
      assert(await page.locator('[data-id="1.24"] .explanation.right').isVisible())
      questions.reverse()
      await buildExam()
      await page.reload()
      assert.equal(questions[(await readState(currentKey)).current].id, '1.12')
      await page.locator('#restart').click()
      page.once('dialog', d => d.accept())
      await page.locator('#restart').click()
      await page.reload()
      assert.deepEqual((await readState(currentKey)).answers, {})
      assert.deepEqual(await readState(previousKey), saved)
    })
    items[1].concept = 'Cats and Dogs'
    await writeFile(join(course, 'Questions.json'), JSON.stringify(items))
    assert.throws(build, /distinct, nonempty concepts/)
  })
  await writeFile(join(cwd, 'dist/first/index.html'), first.replace('../second/#shared', '../second/#old-heading'))
  assert.throws(() => run('python3', 'check.py'), /old-heading/)

  for (const conflict of ['03-first', '02-other']) {
    await guide(conflict, short)
    assert.throws(() => run('blood', 'run', '--frozen'), /Duplicate guide number or URL/)
    await rm(join(cwd, 'guides', conflict), { recursive: true })
  }
  await t.test('the LLM guide animates every figure and keeps the original diagrams', async t => {
    const folder = (await readdir(join(site, 'guides'))).find(f => /^\d+-language-models$/.test(f))
    await cp(join(site, 'guides', folder), join(cwd, 'guides/01-language-models'), { recursive: true })
    execFileSync('blood', ['run', '--frozen', 'preview.main'], { cwd, input: '[]' })
    run(process.execPath, join(site, 'diagrams/build.mjs'), cwd, 'target/practice')
    const url = pathToFileURL(join(cwd, 'target/practice/language-models/index.html')).href
    const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    t.after(() => browser.close())
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url)
    const players = page.locator('article figure.motion')
    assert.deepEqual(await players.evaluateAll(fs => fs.map(f => f.id)),
      ['fig-1a', 'fig-2a', 'fig-3a', 'fig-3b', 'fig-4a', 'fig-5a', 'fig-5b', 'fig-6a', 'fig-7a', 'fig-7b'])
    assert.equal(await page.locator('.effects[aria-pressed=false]').count(), 10)
    assert.equal(await page.locator('figure picture img:visible').count(), 0)
    const stepValues = {
      'fig-1a': ['!', '!!', '!!'],
      'fig-2a': ['ID 0 → row 0', 'ID 1 → row 1', 'ID 2 → row 2'],
      'fig-3a': ['Input [3, 4]', 'Sum [3, 4]', 'Output [3, 4]'],
      'fig-5b': ['8,192', '65,536', '131,072'],
      'fig-7b': ['33.6B FLOPs', '33.6M FLOPs', '268.4M FLOPs'],
    }
    for (const width of [320, 1360]) {
      await page.setViewportSize({ width, height: 850 })
      await page.evaluate(() => document.fonts.ready)
      // Wait for the resized canvas buffers before comparing the three step heights.
      await page.waitForFunction(() => [...document.querySelectorAll('.motion canvas')].every(c => c.width === c.clientWidth))
      for (const fig of await players.all()) {
        const expected = stepValues[await fig.getAttribute('id')]
        const slider = fig.getByRole('slider')
        const play = fig.locator('.play')
        assert.equal(await play.innerText(), 'Play')
        if (width === 1360) await fig.locator('.effects').click()
        const height = await fig.evaluate(el => el.offsetHeight)
        for (const [i, step] of (await fig.locator('.controls button').all()).entries()) {
          await step.click()
          assert.equal(await step.getAttribute('aria-current'), 'true')
          if (expected) assert.equal(await fig.locator('.io b').textContent(), expected[i])
          assert.equal(Math.floor(Number(await slider.inputValue()) / 1000), i)
          assert.equal(await fig.locator('.msg span:visible').count(), 1)
          assert.equal(await fig.evaluate(el => el.offsetHeight), height)
        }
        const value = await slider.inputValue()
        await fig.getByRole('button', { name: 'Diagram' }).click()
        assert(await fig.locator('picture img').isVisible())
        assert(await fig.locator('figcaption').isVisible())
        assert(await fig.locator('canvas').isHidden())
        await fig.getByRole('button', { name: 'Animation', exact: true }).click()
        assert.equal(await slider.inputValue(), value)
        await slider.press('ArrowLeft')
        assert(Number(await slider.inputValue()) < Number(value))
        assert(await fig.locator('.top').evaluate(el => el.scrollWidth <= el.clientWidth))
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.equal(await page.locator('#fig-6a .out.finished').textContent(), '!!')
      await page.locator('#fig-4a .controls button').nth(1).click()
      assert.equal(await page.locator('#fig-4a .picked').textContent(), '!')
    }
    await page.emulateMedia({ media: 'print' })
    assert.equal(await page.locator('figure canvas:visible').count(), 0)
    assert.equal(await page.locator('figure picture img:visible').count(), 10)
    await page.emulateMedia({ media: 'screen', reducedMotion: 'no-preference' })
    await page.goto(url + '?play#fig-3b')
    await page.waitForFunction(() => Number(document.querySelector('#fig-3b input').value) > 0)
    assert.equal(await page.locator('#fig-7a input').inputValue(), '0')
    await page.locator('#fig-3b .play').click()
    assert.equal(await page.locator('#fig-3b .play').innerText(), 'Play')
    assert.deepEqual(errors, [])
    const staticPage = await browser.newPage({ javaScriptEnabled: false })
    await staticPage.goto(url)
    assert.equal(await staticPage.locator('figure picture img:visible').count(), 10)
  })
})

async function checkTitleAlignment(page) {
  const viewport = page.viewportSize()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const starts = await page.locator('.row span:last-child').evaluateAll(
      spans => spans.map(span => span.getBoundingClientRect().left))
    assert.equal(new Set(starts).size, 1, 'Titles share one column at ' + width + 'px')
  }
  await page.setViewportSize(viewport)
}

async function checkNavigation(t, cwd) {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors = []
  const fetched = []
  page.on('pageerror', error => errors.push(error.message))
  const seed = JSON.parse(await readFile(join(cwd, 'assets/engineering.json'), 'utf8'))
  const extra = {source:'Cloudflare', date:'2026-12-28', title:'Fixture post', url:'https://blog.cloudflare.com/example/'}
  const serve = route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().resourceType() === 'fetch') fetched.push(path)
    if (path.endsWith('/engineering/posts.json')) {
      return route.fulfill({json:{posts:[extra,...seed], stale:[], updated:'2027-01-02T12:00:00Z'}})
    }
    const file = path.slice('/field-notes/'.length) + (path.endsWith('/') ? 'index.html' : '')
    return route.fulfill({ path: join(cwd, 'dist', file) })
  }
  await page.route('https://example.test/field-notes/**', serve)
  await page.goto('https://example.test/field-notes/')
  await checkTitleAlignment(page)
  const engineering = page.getByRole('link', {name:/Engineering articles/})
  assert.equal(await engineering.getAttribute('href'), '/field-notes/engineering/')
  await engineering.click()
  const loaded = () => page.locator('.archive-status').filter({hasText:'Updated'}).waitFor()
  await loaded()
  const articleLinks = page.locator('.stream a')
  assert.equal(await page.locator('.stream li > a:first-child').count(), seed.length)
  const monthYears = await page.locator('.month h3 span').allTextContents()
  assert(monthYears.length && monthYears.every(year => /^\d{4}$/.test(year)))
  assert.deepEqual(await articleLinks.evaluateAll(nodes => nodes.map(a => a.href)), seed.map(p => p.url))
  const picker = page.locator('.picker')
  const directory = page.locator('#directory')
  const field = page.getByRole('searchbox')
  const stream = page.getByRole('region', {name:'Articles by month'})
  const note = stream.locator('.reading-note').first()
  const annotated = articleLinks.and(page.locator('[aria-describedby]')).first()
  assert.equal(await note.innerText(), seed.find(p => p.note).note)
  assert.equal(await note.evaluate(el => el.offsetHeight), 0)
  await annotated.hover()
  await page.waitForFunction(() => document.querySelector('.reading-note').offsetHeight > 0)
  assert.equal(await annotated.evaluate(el => getComputedStyle(el).color), 'rgb(54, 230, 139)')
  assert.equal(await stream.locator('li button:not(.source)').count(), 0)
  const column = page.locator('main')
  const width = (await column.boundingBox()).width
  await column.evaluate(el => el.style.setProperty('--page-width', '800px'))
  assert.equal((await column.boundingBox()).width, 800)
  await column.evaluate(el => el.style.removeProperty('--page-width'))
  assert.equal((await column.boundingBox()).width, width)
  for (const x of [8, page.viewportSize().width - 20, page.viewportSize().width / 2]) {
    const before = await page.evaluate(() => scrollY)
    await page.mouse.move(x, 400)
    await page.mouse.wheel(0, 350)
    await page.waitForFunction(y => scrollY > y, before, {timeout: 3000})
    assert.equal(await stream.evaluate(el => el.scrollTop), 0)
  }
  const tools = page.locator('.archive-tools')
  const lastYear = page.getByRole('navigation', {name:'Jump to year'}).getByRole('button').last()
  await lastYear.click()
  await page.waitForFunction(() => document.querySelector('#engineering nav button:last-child').hasAttribute('aria-current'), null, {timeout: 3000})
  assert.equal((await tools.boundingBox()).y, 0)
  assert((await page.locator('.year').last().boundingBox()).y >= (await tools.boundingBox()).height)
  await page.keyboard.press('/')
  assert(await field.evaluate(el => el === document.activeElement))
  await field.fill('codex')
  const bar = await tools.boundingBox()
  assert((await articleLinks.first().boundingBox()).y >= bar.y + bar.height - 1)
  await picker.click()
  assert.equal(await field.count(), 1)
  assert.equal(await field.getAttribute('placeholder'), 'Find a publisher')
  assert.deepEqual(await directory.locator(':checked').evaluateAll(boxes => boxes.map(b => b.value)), ['Anthropic','Baseten','OpenAI'])
  const publishers = JSON.parse(await readFile(join(cwd, 'assets/publishers.json'), 'utf8'))
  assert.equal(await directory.getByRole('checkbox').count(), Object.keys(publishers).length)
  const openai = page.locator('.source').filter({hasText:'OpenAI'}).first()
  const labelColor = await openai.evaluate(el => getComputedStyle(el).color)
  const pickerDot = directory.locator('label').filter({hasText:'OpenAI'}).locator('.dot').first()
  for (const dot of [openai.locator('.dot'), pickerDot]) {
    assert.equal(await dot.evaluate(el => getComputedStyle(el).backgroundColor), labelColor)
  }
  await field.fill('cloudflare')
  await directory.getByRole('checkbox',{name:'Cloudflare'}).check()
  await page.keyboard.press('Escape')
  assert(await directory.isHidden())
  assert.equal(await field.inputValue(),'codex')
  await field.fill('')
  await picker.click()
  await directory.getByRole('button',{name:'Clear selection'}).click()
  assert(await directory.getByRole('button',{name:'Apply'}).isDisabled())
  await field.fill('cloudflare')
  await directory.getByRole('checkbox',{name:'Cloudflare'}).check()
  await directory.getByRole('button',{name:'Apply'}).click()
  assert.equal(await articleLinks.count(),1)
  assert.equal(await articleLinks.first().getAttribute('href'),extra.url)
  await page.reload()
  await loaded()
  assert.equal(await articleLinks.count(),1)
  await picker.click()
  await directory.getByRole('button',{name:'Restore defaults'}).click()
  await directory.getByRole('button',{name:'Apply'}).click()
  assert.equal(await articleLinks.count(),seed.length)
  await field.fill('no matches anywhere')
  assert(await page.locator('.stream .empty').isVisible())
  await page.getByRole('button', {name:'Reset'}).click()
  await openai.click()
  assert.equal(await articleLinks.count(), seed.filter(p => p.source === 'OpenAI').length)
  await page.getByRole('button', {name:'Reset'}).click()
  await page.setViewportSize({width:390,height:800})
  await page.getByRole('navigation', {name:'Jump to year'}).getByRole('button').last().click()
  assert((await picker.boundingBox()).y < 0)
  assert.equal(await stream.evaluate(el => el.scrollTop), 0)
  assert(await page.locator('.year').last().evaluate(el => { const {top} = el.getBoundingClientRect(); return top >= 0 && top < innerHeight }))
  const footer = page.locator('footer')
  const footerBox = await footer.boundingBox()
  assert(footerBox.height <= 35)
  assert.equal(Math.round(footerBox.y + footerBox.height), 800)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  assert(Math.abs((await footer.boundingBox()).y - footerBox.y) < 1)
  assert(await articleLinks.last().evaluate((el, top) => el.getBoundingClientRect().bottom <= top, footerBox.y))
  await footer.getByRole('link', {name:/Back to top/}).click()
  assert.equal(await page.evaluate(() => scrollY), 0)
  for (const width of [320, 1440]) {
    await page.setViewportSize({width,height:800})
    await picker.click()
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await directory.getByRole('button',{name:'Cancel'}).click()
  }
  await page.locator('.back').click()
  fetched.length = 0
  const search = page.getByRole('searchbox')
  await search.fill('missing')
  assert(await page.locator('#empty').isVisible())
  await search.fill('short')
  assert.equal(await page.locator('.row:visible').count(), 1)
  const done = page.waitForEvent('requestfinished', req => req.resourceType() === 'fetch', { timeout: 5000 })
  await page.getByRole('link', { name: /short/ }).focus()
  await done
  assert.deepEqual(fetched, ['/field-notes/note/'])
  await search.press('Enter')
  await page.waitForURL('https://example.test/field-notes/note/')
  await page.goto('https://example.test/field-notes/second/')
  const brand = page.locator('footer .blood')
  assert.deepEqual(await brand.evaluate(el => [
    getComputedStyle(el).color, getComputedStyle(el.querySelector('path')).fill
  ]), ['rgb(220, 31, 58)', 'rgb(220, 31, 58)'])
  const links = page.locator('.glossary-link')
  assert.deepEqual(await links.allTextContents(), ['tokens', 'token IDs', 'Value'])
  const definition = page.locator('#glossary-token')
  assert.equal(await definition.isVisible(), false)
  const card = page.getByRole('dialog')
  const term = links.nth(1)
  const top = await page.evaluate(() => scrollY)
  await term.hover()
  await card.waitFor({ state: 'visible', timeout: 3000 })
  await card.hover()
  assert.equal(await card.locator('strong').innerText(), 'Token and token ID')
  assert.equal(await card.locator('code').textContent(), 'identifier')
  assert.equal(await card.locator('a').count(), 1)
  assert.equal(await card.locator('a').getAttribute('href'), '#glossary-token')
  await term.click()
  assert.equal(await term.getAttribute('aria-expanded'), 'true')
  assert.equal(await definition.isVisible(), false)
  assert.equal(await page.evaluate(() => scrollY), top)
  assert.equal(new URL(page.url()).hash, '')
  await page.keyboard.press('Escape')
  assert(await card.isHidden())
  assert.equal(await term.getAttribute('aria-expanded'), 'false')
  assert(await term.evaluate(el => document.activeElement === el))
  await links.last().press('Enter')
  assert.equal(await card.locator('#definition-text').innerText(), 'An attention vector.')
  await card.getByRole('button', { name: 'Close definition' }).click()
  assert(await card.isHidden())
  await term.press('Enter')
  await page.keyboard.press('Tab')
  assert(await card.locator('.definition-link').evaluate(el => document.activeElement === el))
  await page.keyboard.press('Tab')
  assert(await card.isHidden())
  await term.press('Enter')
  await card.getByRole('link', { name: 'View in glossary' }).click()
  assert(await card.isHidden())
  await definition.waitFor({ state: 'visible', timeout: 3000 })
  assert.equal(await page.locator(':target').textContent(), 'Token and token ID')
  await page.goBack()
  assert.equal(new URL(page.url()).hash, '')

  const phone = await browser.newPage({ hasTouch: true, viewport: {width: 320, height: 568} })
  await phone.route('https://example.test/field-notes/**', serve)
  await phone.goto('https://example.test/field-notes/second/')
  const trigger = phone.locator('.glossary-link').first()
  await trigger.tap()
  const bounds = await phone.getByRole('dialog').boundingBox()
  assert(bounds.x >= 0 && bounds.x + bounds.width <= 320)
  assert(bounds.y >= 0 && bounds.y + bounds.height <= (await phone.locator('footer').boundingBox()).y)
  await trigger.tap()
  assert(await phone.getByRole('dialog').isHidden())
  assert.deepEqual(errors, [])
}
