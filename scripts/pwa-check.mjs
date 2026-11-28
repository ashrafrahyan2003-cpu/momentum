import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const root = new URL('..', import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1')
const port = Number(process.env.TEST_PORT ?? 7100)
const server = spawn(process.execPath, [`${root}/node_modules/vite/bin/vite.js`, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'pipe' })
let browser
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    try { const response = await fetch(`http://127.0.0.1:${port}/`); if (response.ok) { ready = true; break } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  if (!ready) throw new Error('Production preview did not start')
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]').href
    const response = await fetch(href)
    return response.json()
  })
  assert.equal(manifest.name, 'Momentum — Your life in motion')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.icons.length, 2)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  console.log('Cached before offline:', await page.evaluate(async () => {
    const names = await caches.keys()
    return Promise.all(names.map(async name => ({ name, urls: (await (await caches.open(name)).keys()).map(request => request.url) })))
  }))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('requestfailed', request => console.log('Failed request:', request.url(), request.failure()))
  server.kill('SIGTERM')
  await new Promise(resolve => server.once('exit', resolve))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  console.log('Offline page:', JSON.stringify({ title: await page.title(), body: (await page.locator('body').innerText()).slice(0, 1000), errors, controlled: await page.evaluate(() => !!navigator.serviceWorker.controller), cacheProbe: await page.evaluate(async () => { const src = document.querySelector('script[src]')?.src; const cached = await caches.match(src); let fetchStatus = ''; try { fetchStatus = String((await fetch(src)).status) } catch (error) { fetchStatus = String(error) } return { found: !!cached, status: cached?.status, type: cached?.type, headers: cached ? Array.from(cached.headers.entries()) : [], bytes: cached ? (await cached.arrayBuffer()).byteLength : 0, fetchStatus, src } }) }, null, 2))
  await page.screenshot({ path: `${root}/artifacts/offline.png`, fullPage: true })
  await page.getByRole('heading', { name: /Good / }).waitFor()
  assert.equal(await page.title(), 'Momentum — Your life in motion')
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ production: true, manifest: true, serviceWorker: true, offlineReload: true, browserErrors: errors }, null, 2))
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
