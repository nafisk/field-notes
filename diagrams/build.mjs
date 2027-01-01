import { createHash } from 'node:crypto'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { renderGuide } from './render.mjs'

const site = resolve(process.argv[2] ?? join(import.meta.dirname, '..'))
const dist = join(site, process.argv[3] ?? 'dist')
const manifest = join(dist, 'routes.tsv')
const [assetUrl, ...routes] = (await readFile(manifest, 'utf8')).trimEnd().split('\n')
const assets = join(dist, 'assets')
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
try {
  for (const line of routes) {
    const [folder, route] = line.split('\t')
    if (!/^[a-z0-9-]+$/.test(folder) || !/^\/[a-z0-9-]+\/$/.test(route)) {
      throw Error('Invalid guide route in build output: ' + line)
    }
    const source = join(site, 'guides', folder)
    const page = join(dist, route, 'index.html')
    const html = await readFile(page, 'utf8')
    try {
      const output = await renderGuide(browser, html, { source, assets, assetUrl })
      const revision = createHash('sha256').update(output.slice(output.indexOf('<main'))).digest('hex').slice(0, 16)
      await writeFile(page, output.replace('<html ', `<html data-revision="${revision}" `))
    } catch (error) {
      throw Error('Cannot build ' + folder, { cause: error })
    }
  }
  await unlink(manifest)
} finally {
  await browser.close()
}
