import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const root = new URL('..', import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1')
const artifacts = `${root}/artifacts`
await mkdir(artifacts, { recursive: true })
const server = spawn(process.execPath, [`${root}/node_modules/vite/bin/vite.js`, '--host', '127.0.0.1', '--port', '7101', '--strictPort'], { cwd: root, stdio: 'pipe' })
let browser
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    try { const response = await fetch('http://127.0.0.1:7101/'); if (response.ok) { ready = true; break } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  if (!ready) throw new Error('Vite did not start')
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:7101/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(350)
  await page.screenshot({ path: `${artifacts}/momentum-updated-today.png`, fullPage: true })
  await page.getByRole('button', { name: /Quick add/ }).click()
  await page.locator('.quick-grid button').filter({ has: page.getByText('Task', { exact: true }) }).click()
  assert.ok(await page.locator('.color-swatch').count() >= 6)
  await page.getByLabel('Counts toward habit').waitFor()
  await page.getByLabel('Reminder', { exact: true }).waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({ path: `${artifacts}/momentum-task-editor.png` })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await page.getByRole('heading', { name: 'Notifications & reminders' }).waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({ path: `${artifacts}/momentum-notification-settings.png`, fullPage: true })
  assert.deepEqual(errors, [])
  console.log('Visual checks passed with no browser errors.')
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
