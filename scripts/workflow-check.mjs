import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const root = new URL('..', import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1')
const artifacts = `${root}/artifacts`
await mkdir(artifacts, { recursive: true })
const server = spawn(process.execPath, [`${root}/node_modules/vite/bin/vite.js`, '--host', '127.0.0.1', '--port', '7100', '--strictPort'], { cwd: root, stdio: 'pipe' })
let browser
const passed = []
const step = async (name, action) => { await action(); passed.push(name); console.log(`PASS ${name}`) }
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    try { const response = await fetch('http://127.0.0.1:7100/'); if (response.ok) { ready = true; break } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  if (!ready) throw new Error('Vite did not start')
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.__momentumNotifications = []
    class TestNotification {
      static permission = localStorage.getItem('momentum-test-notification-permission') ?? 'default'
      static async requestPermission() { TestNotification.permission = 'granted'; localStorage.setItem('momentum-test-notification-permission', 'granted'); return 'granted' }
      constructor(title, options = {}) { window.__momentumNotifications.push({ title, body: options.body, tag: options.tag }) }
    }
    Object.defineProperty(window, 'Notification', { configurable: true, value: TestNotification })
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  const getState = () => page.evaluate(() => JSON.parse(localStorage.getItem('momentum-workspace-v1')))
  const quickAdd = async type => {
    await page.getByRole('button', { name: /Quick capture/ }).first().click()
    await page.locator('.quick-grid button').filter({ has: page.getByText(type, { exact: true }) }).click()
  }
  const photoDigest = () => page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('momentum-originals', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    const blobs = await new Promise((resolve, reject) => { const request = db.transaction('photos').objectStore('photos').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    db.close()
    return Promise.all(blobs.map(async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))).map(byte => byte.toString(16).padStart(2, '0')).join('')))
  })
  await page.goto('http://127.0.0.1:7100/', { waitUntil: 'networkidle' })

  await step('capture an inbox item and convert it into a task', async () => {
    await page.getByRole('button', { name: /Quick capture/ }).first().click()
    await page.locator('.quick-capture-box textarea').fill('Captured launch thought')
    await page.getByRole('button', { name: /Save to inbox/ }).click()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('button', { name: /^Inbox/ }).first().click()
    const item = page.locator('.inbox-item').filter({ hasText: 'Captured launch thought' })
    await item.getByRole('button', { name: 'Task', exact: true }).click()
    const state = await getState()
    assert.ok(state.tasks.some(task => task.title === 'Captured launch thought'))
    assert.ok(state.inbox.find(item => item.text === 'Captured launch thought').processedAt)
  })

  await step('create, edit, complete, and reopen a task with reusable colors', async () => {
    await quickAdd('Task')
    await page.getByLabel('Task', { exact: true }).fill('Test launch checklist')
    await page.getByLabel('Smallest next action').fill('Verify the final checklist')
    const estimate = page.getByLabel('Estimate (minutes)')
    await estimate.click()
    await page.keyboard.type('30')
    assert.equal(await estimate.inputValue(), '30')
    await estimate.fill('')
    assert.equal(await estimate.inputValue(), '')
    await estimate.press('Tab')
    assert.equal(await estimate.inputValue(), '30')
    await page.getByLabel('Remaining (minutes)').fill('30')
    await page.getByLabel('Custom color', { exact: true }).evaluate(input => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '#123abc')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.getByRole('button', { name: 'Save color', exact: true }).click()
    await page.getByRole('button', { name: 'Save color', exact: true }).click()
    await page.getByRole('button', { name: 'Use color #758e69', exact: true }).click()
    await page.getByRole('button', { name: 'Use color #123abc', exact: true }).click()
    await page.getByRole('button', { name: 'Create task' }).click()
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.getByText('Test launch checklist', { exact: true }).waitFor()
    let state = await getState()
    const task = state.tasks.find(item => item.title === 'Test launch checklist')
    assert.equal(task.remaining, 30)
    assert.equal(task.color, '#123abc')
    assert.equal(state.preferences.colorPalette.filter(color => color === '#123abc').length, 1)
    await page.getByRole('button', { name: 'Complete Test launch checklist' }).click()
    state = await getState()
    assert.ok(state.tasks.find(item => item.id === task.id).completedAt)
    await page.locator('.completed-tasks > summary').click()
    await page.getByRole('button', { name: 'Reopen Test launch checklist' }).click()
    state = await getState()
    assert.equal(state.tasks.find(item => item.id === task.id).completedAt, undefined)
    const row = page.locator('.task-row').filter({ hasText: 'Test launch checklist' })
    await row.locator('.task-main').click()
    await page.getByLabel('Notes', { exact: true }).fill('Edited and verified')
    await page.getByRole('button', { name: 'Save changes' }).click()
    state = await getState()
    assert.equal(state.tasks.find(item => item.id === task.id).notes, 'Edited and verified')
  })

  await step('create and log a flexible habit', async () => {
    await quickAdd('Habit')
    await page.getByLabel('Habit', { exact: true }).fill('Test evening walk')
    await page.getByLabel('Schedule / measure').selectOption('duration')
    await page.getByLabel('Target', { exact: true }).fill('10')
    await page.getByLabel('Unit', { exact: true }).fill('min')
    await page.getByRole('button', { name: 'Create habit' }).click()
    await page.getByRole('button', { name: 'Habits', exact: true }).first().click()
    await page.getByRole('button', { name: 'Increase Test evening walk' }).click()
    const state = await getState()
    const habit = state.habits.find(item => item.title === 'Test evening walk')
    assert.equal(Object.values(state.logs[habit.id])[0].value, 5)
  })

  await step('link a task and habit without double counting actual focus', async () => {
    await quickAdd('Habit')
    await page.getByLabel('Habit', { exact: true }).fill('Test linked Duolingo')
    await page.getByLabel('Schedule / measure').selectOption('duration')
    await page.getByLabel('Target', { exact: true }).fill('15')
    await page.getByLabel('Unit', { exact: true }).fill('min')
    await page.getByRole('button', { name: 'Create habit' }).click()
    let state = await getState()
    const habit = state.habits.find(item => item.title === 'Test linked Duolingo')
    await quickAdd('Task')
    await page.getByLabel('Task', { exact: true }).fill('Practice Chinese in Duo')
    await page.getByLabel('Estimate (minutes)').fill('15')
    await page.getByLabel('Remaining (minutes)').fill('15')
    await page.getByLabel('Counts toward habit').selectOption(habit.id)
    await page.getByRole('button', { name: 'Create task' }).click()
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.getByRole('button', { name: 'Complete Practice Chinese in Duo' }).click()
    state = await getState()
    const task = state.tasks.find(item => item.title === 'Practice Chinese in Duo')
    const day = task.scheduledDate
    assert.equal(state.logs[habit.id][day].value, 15)
    assert.equal(task.habitContribution, 15)
    const completed = page.locator('.completed-tasks')
    if (!await completed.evaluate(element => element.open)) await completed.locator('summary').click()
    await page.getByRole('button', { name: 'Reopen Practice Chinese in Duo' }).click()
    const row = page.locator('.task-row').filter({ hasText: 'Practice Chinese in Duo' })
    await row.locator('button[title="Start focus session"]').click()
    await page.waitForTimeout(1400)
    await page.getByRole('button', { name: 'Finish & save' }).click()
    await page.getByRole('button', { name: 'Save actual time' }).click()
    state = await getState()
    const session = state.sessions.find(session => session.taskId === task.id)
    assert.ok(session && session.seconds >= 1)
    assert.ok(Math.abs(state.logs[habit.id][day].value - session.minutes) < 0.001)
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.getByRole('button', { name: 'Complete Practice Chinese in Duo' }).click()
    state = await getState()
    assert.ok(Math.abs(state.logs[habit.id][day].value - 15) < 0.001)
    if (!await completed.evaluate(element => element.open)) await completed.locator('summary').click()
    await page.getByRole('button', { name: 'Reopen Practice Chinese in Duo' }).click()
    state = await getState()
    assert.ok(Math.abs(state.logs[habit.id][day].value - session.minutes) < 0.001)
  })

  await step('create and move one recurring calendar occurrence', async () => {
    await quickAdd('Calendar block')
    await page.getByLabel('Title', { exact: true }).fill('Test recurring review')
    await page.getByLabel('Starts').fill('15:00')
    await page.getByLabel('Ends').fill('15:30')
    await page.getByLabel('Repeats').selectOption('weekly')
    await page.getByRole('button', { name: 'Add block', exact: true }).click()
    await page.getByRole('button', { name: 'Calendar', exact: true }).first().click()
    const source = page.locator('.week-event').filter({ hasText: 'Test recurring review' })
    assert.equal(await source.evaluate(element => element.draggable), true)
    // Week columns start Monday (seeded weekStartsOn: 1), so a fixed column
    // index lands on today's own column one weekday per week (nth(2) = every
    // Wednesday) and the move assertion below fails. Drag three columns away
    // from today's column instead — always a different day in the same week.
    const todayColumn = (new Date().getDay() + 6) % 7
    const target = page.locator('.week-day').nth((todayColumn + 3) % 7)
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer())
    await source.dispatchEvent('dragstart', { dataTransfer })
    await target.dispatchEvent('dragover', { dataTransfer })
    await target.dispatchEvent('drop', { dataTransfer, clientY: 140 })
    await dataTransfer.dispose()
    await page.waitForTimeout(250)
    const state = await getState()
    const original = state.events.find(item => item.title === 'Test recurring review' && item.recurrence === 'weekly')
    const moved = state.events.find(item => item.title === 'Test recurring review' && item.recurrence === 'none')
    assert.ok(original.excludedDates.length === 1)
    assert.ok(moved)
    assert.notEqual(moved.date, original.date)
    assert.equal(moved.recurrenceId, original.id)
    assert.equal(moved.originalOccurrenceDate, original.date)
  })

  await step('edit this, future, and all occurrences of a series', async () => {
    await quickAdd('Calendar block')
    await page.getByLabel('Title', { exact: true }).fill('Test scoped series')
    await page.getByLabel('Repeats').selectOption('daily')
    await page.getByRole('dialog', { name: 'Add to calendar' }).getByRole('button', { name: 'Add block', exact: true }).click()
    await page.locator('.week-event').filter({ hasText: 'Test scoped series' }).first().click()
    await page.getByRole('button', { name: 'This occurrence', exact: true }).click()
    await page.getByLabel('Title', { exact: true }).fill('Test scoped exception')
    await page.getByRole('button', { name: 'Save block' }).click()
    let state = await getState()
    const master = state.events.find(item => item.title === 'Test scoped series')
    const exception = state.events.find(item => item.title === 'Test scoped exception')
    assert.ok(master.excludedDates.includes(master.date))
    assert.equal(exception.recurrenceId, master.id)
    assert.equal(exception.originalOccurrenceDate, master.date)
    await page.getByRole('button', { name: 'Next period' }).click()
    await page.locator('.week-event').filter({ hasText: 'Test scoped series' }).first().click()
    await page.getByRole('button', { name: 'This and future', exact: true }).click()
    await page.getByLabel('Title', { exact: true }).fill('Test scoped future')
    await page.getByRole('button', { name: 'Save block' }).click()
    state = await getState()
    const future = state.events.find(item => item.title === 'Test scoped future')
    assert.ok(future && future.recurrence === 'daily')
    assert.equal(future.recurrenceId, master.id)
    assert.equal(state.events.find(item => item.id === master.id).recurrenceRule.until < future.date, true)
    await page.locator('.week-event').filter({ hasText: 'Test scoped future' }).first().click()
    await page.getByLabel('Title', { exact: true }).fill('Test scoped entire')
    await page.getByRole('button', { name: 'Save block' }).click()
    state = await getState()
    assert.ok(state.events.some(item => item.id === future.id && item.title === 'Test scoped entire'))
  })

  await step('configure a custom repeat rule in the calendar editor', async () => {
    await quickAdd('Calendar block')
    await page.getByLabel('Title', { exact: true }).fill('Test custom editor')
    await page.getByLabel('Series start / date').fill('2026-01-05')
    await page.getByLabel('Repeats').selectOption('daily')
    await page.getByLabel('Recurrence frequency').selectOption('weekly')
    await page.getByLabel('Recurrence interval').fill('2')
    await page.getByRole('button', { name: 'Wed', exact: true }).click()
    await page.getByLabel('Recurrence end').selectOption('after')
    await page.getByLabel('Recurrence count').fill('4')
    await page.getByRole('dialog', { name: 'Add to calendar' }).getByRole('button', { name: 'Add block', exact: true }).click()
    const state = await getState()
    const event = state.events.find(item => item.title === 'Test custom editor')
    assert.equal(event.recurrence, 'custom')
    assert.equal(event.recurrenceRule.frequency, 'weekly')
    assert.equal(event.recurrenceRule.interval, 2)
    assert.deepEqual(event.recurrenceRule.weekdays, [1, 3])
    assert.equal(event.recurrenceRule.count, 4)
  })

  await step('calculate custom recurrence and round-trip Google rules', async () => {
    const result = await page.evaluate(async () => {
      const { eventMatchesRecurrence, recurrenceFromGoogle, recurrenceToGoogle } = await import('/src/lib/recurrence.ts')
      const biweekly = { date: '2026-01-05', recurrence: 'custom', recurrenceRule: { frequency: 'weekly', interval: 2, weekdays: [1, 3], monthlyMode: 'date', monthlyOrdinal: 1, monthlyWeekday: 1, end: 'after', count: 4 }, excludedDates: [] }
      const monthly = { date: '2026-01-30', recurrence: 'custom', recurrenceRule: { frequency: 'monthly', interval: 1, weekdays: [5], monthlyMode: 'weekday', monthlyOrdinal: -1, monthlyWeekday: 5, end: 'never' } }
      const lines = recurrenceToGoogle({ ...biweekly, startTime: '09:00', excludedDates: ['2026-01-07'] }, 'Asia/Hong_Kong')
      const parsed = recurrenceFromGoogle(lines, biweekly.date)
      return {
        occurrences: ['2026-01-05', '2026-01-07', '2026-01-12', '2026-01-19', '2026-01-21', '2026-02-02'].map(day => eventMatchesRecurrence(biweekly, day)),
        excluded: eventMatchesRecurrence({ ...biweekly, excludedDates: ['2026-01-07'] }, '2026-01-07'),
        monthly: ['2026-01-30', '2026-02-27', '2026-03-27', '2026-04-23'].map(day => eventMatchesRecurrence(monthly, day)),
        lines,
        parsed,
      }
    })
    assert.deepEqual(result.occurrences, [true, true, false, true, true, false])
    assert.equal(result.excluded, false)
    assert.deepEqual(result.monthly, [true, true, true, false])
    assert.ok(result.lines.some(line => line === 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=4'))
    assert.ok(result.lines.some(line => line.startsWith('EXDATE;TZID=Asia/Hong_Kong:') && line.includes('20260107T090000')))
    assert.equal(result.parsed.recurrenceRule.interval, 2)
    assert.deepEqual(result.parsed.recurrenceRule.weekdays, [1, 3])
    assert.equal(result.parsed.recurrenceRule.count, 4)
    assert.deepEqual(result.parsed.excludedDates, ['2026-01-07'])
  })

  await step('create a project and linked task', async () => {
    await quickAdd('Project')
    await page.getByLabel('Project name').fill('Test project summit')
    await page.getByLabel('Description / definition of done').fill('A verified project outcome')
    await page.getByRole('button', { name: 'Create project' }).click()
    await page.getByRole('button', { name: 'Projects', exact: true }).first().click()
    await page.locator('.project-card').filter({ hasText: 'Test project summit' }).click()
    await page.getByRole('button', { name: 'Add task', exact: true }).click()
    await page.getByLabel('Task', { exact: true }).fill('Test linked project action')
    await page.getByRole('button', { name: 'Create task' }).click()
    const state = await getState()
    const project = state.projects.find(item => item.title === 'Test project summit')
    assert.equal(state.tasks.find(item => item.title === 'Test linked project action').projectId, project.id)
  })

  const originalHash = createHash('sha256').update(await readFile(`${root}/public/icons/icon-192.png`)).digest('hex')
  await step('save a memory photo with exact original bytes', async () => {
    await quickAdd('Memory')
    await page.getByLabel('Title', { exact: true }).fill('Test original memory')
    await page.getByLabel('Your note').fill('The original photo must survive unchanged.')
    await page.getByLabel('Tags (comma separated, optional)').fill('test, original')
    await page.locator('.photo-drop input').setInputFiles(`${root}/public/icons/icon-192.png`)
    await page.locator('.photo-edit-grid img').waitFor()
    await page.getByRole('button', { name: 'Save entry' }).click()
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Memories', exact: true }).first().click()
    await page.getByRole('heading', { name: 'Test original memory', exact: true }).waitFor()
    assert.ok((await photoDigest()).includes(originalHash))
  })

  await step('minimize, hide, reload, pause, resume, and finish a focus timer', async () => {
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    const row = page.locator('.task-row').filter({ hasText: 'Test launch checklist' })
    await row.locator('button[title="Start focus session"]').click()
    await page.getByRole('button', { name: 'Minimize timer' }).click()
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.locator('.timer-dock').waitFor()
    await page.locator('.timer-controls button[title="Pause"]').click()
    await page.locator('.timer-controls button[title="Resume"]').click()
    await page.locator('.timer-controls button[title="Hide timer"]').click()
    await page.reload({ waitUntil: 'networkidle' })
    await page.locator('.hidden-timer-restore').waitFor()
    await page.locator('.hidden-timer-restore').click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'Finish & save' }).click()
    await page.getByLabel('Session note (optional)').fill('Early finish verified')
    await page.getByRole('button', { name: 'Save actual time' }).click()
    const state = await getState()
    assert.equal(state.timer, undefined)
    assert.ok(state.sessions.some(session => session.note === 'Early finish verified' && session.seconds >= 1))
  })

  await step('persist overtime and count down a break without adding focus time', async () => {
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('momentum-workspace-v1'))
      state.timer = { id: 'overtime-test', title: 'Overtime verification', duration: 1, startedAt: new Date().toISOString(), elapsedSeconds: 65, running: false, view: 'full', targetNotified: true }
      localStorage.setItem('momentum-workspace-v1', JSON.stringify(state))
    })
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByText(/overtime · target 1 min/).waitFor()
    await page.getByRole('button', { name: /5 min break/ }).click()
    const before = await getState()
    await page.waitForTimeout(1200)
    const after = await getState()
    assert.ok(after.timer.breakRemainingSeconds < before.timer.breakRemainingSeconds)
    assert.equal(after.timer.elapsedSeconds, 65)
    await page.getByRole('button', { name: 'Finish & save' }).click()
    await page.getByRole('button', { name: 'Save actual time' }).click()
    const state = await getState()
    assert.equal(state.sessions.find(session => session.plannedMinutes === 1 && session.title !== 'none')?.overtimeSeconds, 5)
  })

  await step('add, edit, and delete a manual focus session', async () => {
    await page.getByRole('button', { name: 'Focus', exact: true }).first().click()
    await page.getByRole('button', { name: 'Add past session' }).click()
    await page.getByLabel('Actual minutes').fill('12')
    await page.getByLabel('Note', { exact: true }).fill('Manual verification')
    await page.getByRole('button', { name: 'Save session' }).click()
    let state = await getState()
    const session = state.sessions.find(item => item.note === 'Manual verification')
    assert.equal(session.minutes, 12)
    await page.locator('.session-row').filter({ hasText: 'Manual verification' }).locator('button').first().click()
    await page.getByLabel('Actual minutes').fill('14')
    await page.getByRole('button', { name: 'Save session' }).click()
    state = await getState()
    assert.equal(state.sessions.find(item => item.id === session.id).minutes, 14)
    await page.locator('.session-row').filter({ hasText: 'Manual verification' }).locator('button[title="Delete session"]').click()
    state = await getState()
    assert.ok(state.sessions.find(item => item.id === session.id).deletedAt)
  })

  await step('use a food library, scale portions, and adjust copied entries', async () => {
    await page.getByRole('button', { name: 'Nutrition', exact: true }).first().click()
    await page.getByRole('button', { name: 'Add food', exact: true }).click()
    assert.equal(await page.getByLabel('Calories (kcal)', { exact: true }).inputValue(), '')
    await page.getByLabel('Food or meal').fill('Test shawarma bowl')
    await page.getByLabel('Portion quantity').fill('300')
    await page.getByLabel('Unit', { exact: true }).fill('g')
    await page.getByLabel('Calories (kcal)', { exact: true }).fill('500')
    await page.getByRole('dialog', { name: 'Add food' }).getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Add to diary' }).click()
    await page.locator('.food-diary').getByRole('button', { name: 'Add weight', exact: true }).click()
    await page.getByLabel('Weight', { exact: true }).fill('72.5')
    await page.getByRole('button', { name: 'Save weight' }).click()
    let state = await getState()
    assert.ok(state.nutrition.some(item => item.name === 'Test shawarma bowl' && item.calories === 500))
    assert.ok(state.weights.some(item => item.weight === 72.5))
    const shawarma = state.foods.find(item => item.name === 'Test shawarma bowl')
    assert.ok(shawarma.favorite)
    await page.locator('.saved-foods button').filter({ hasText: 'Test shawarma bowl' }).click()
    await page.getByLabel('Portion quantity').fill('600')
    await page.getByRole('button', { name: 'Add to diary' }).click()
    state = await getState()
    assert.ok(state.nutrition.some(item => item.name === 'Test shawarma bowl' && item.quantity === 600 && item.calories === 1000))
    assert.equal(state.foods.find(item => item.id === shawarma.id).quantity, 300)
    assert.equal(state.foods.find(item => item.id === shawarma.id).calories, 500)
    await page.locator('.nutrition-section-switch').getByRole('button', { name: /^Food library/ }).click()
    await page.getByRole('button', { name: 'New food', exact: true }).click()
    await page.getByLabel('Food name').fill('Test chicken reference')
    await page.getByLabel('Reference quantity').fill('100')
    await page.getByLabel('Calories per reference (kcal)').fill('200')
    await page.getByLabel('Protein per reference (g, optional)').fill('31.5')
    await page.getByLabel('Carbs per reference (g, optional)').fill('2')
    await page.getByRole('button', { name: 'Save library food' }).click()
    const chickenCard = page.locator('.library-food-card').filter({ hasText: 'Test chicken reference' })
    await chickenCard.getByRole('button', { name: 'Log portion' }).click()
    await page.getByLabel('Portion quantity').fill('135')
    assert.equal(await page.getByLabel('Calories (kcal)', { exact: true }).inputValue(), '270')
    assert.equal(await page.getByLabel('Protein (g, optional)').inputValue(), '42.53')
    await page.getByRole('button', { name: 'Add to diary' }).click()
    state = await getState()
    const chicken = state.foods.find(item => item.name === 'Test chicken reference')
    assert.equal(chicken.quantity, 100)
    assert.equal(chicken.calories, 200)
    assert.ok(state.nutrition.some(item => item.name === 'Test chicken reference' && item.quantity === 135 && item.calories === 270 && item.protein === 42.53 && item.carbs === 2.7))
    await page.locator('.nutrition-section-switch').getByRole('button', { name: 'Food diary' }).click()
    await page.getByLabel('Nutrition date').fill('2026-01-02')
    await page.getByRole('button', { name: 'Add food', exact: true }).click()
    await page.getByLabel('Food or meal').fill('Previous day soup')
    await page.getByLabel('Calories (kcal)', { exact: true }).fill('250')
    await page.getByRole('button', { name: 'Add to diary' }).click()
    await page.getByLabel('Nutrition date').fill('2026-01-03')
    await page.getByRole('button', { name: 'Copy previous day' }).click()
    await page.locator('.food-row').filter({ hasText: 'Previous day soup' }).locator('button').first().click()
    await page.getByLabel('Portion quantity').fill('2')
    await page.getByRole('button', { name: 'Save diary entry' }).click()
    state = await getState()
    assert.ok(state.nutrition.some(item => item.date === '2026-01-03' && item.name === 'Previous day soup' && item.quantity === 2 && item.calories === 500))
  })

  await step('export and duplicate-safely reimport diet records', async () => {
    await page.getByRole('button', { name: 'Import & export' }).click()
    const textEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Readable TXT' }).click()
    await (await textEvent).saveAs(`${artifacts}/workflow-diet.txt`)
    const csvEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'CSV', exact: true }).click()
    await (await csvEvent).saveAs(`${artifacts}/workflow-diet.csv`)
    const jsonEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'JSON', exact: true }).click()
    await (await jsonEvent).saveAs(`${artifacts}/workflow-diet.json`)
    const before = await getState()
    await page.locator('.settings-section input[type="file"][accept*="txt"]').setInputFiles(`${artifacts}/workflow-diet.json`)
    await page.locator('.diet-import-preview').waitFor()
    await page.getByRole('button', { name: 'Import valid entries' }).click()
    const after = await getState()
    assert.equal(after.nutrition.filter(item => !item.deletedAt).length, before.nutrition.filter(item => !item.deletedAt).length)
    assert.equal(after.weights.filter(item => !item.deletedAt).length, before.weights.filter(item => !item.deletedAt).length)
    assert.equal(after.foods.filter(item => !item.deletedAt).length, before.foods.filter(item => !item.deletedAt).length)
  })

  await step('round-trip food libraries and accept legacy diet files', async () => {
    const json = await readFile(`${artifacts}/workflow-diet.json`, 'utf8')
    const csv = await readFile(`${artifacts}/workflow-diet.csv`, 'utf8')
    const result = await page.evaluate(async ({ json, csv }) => {
      const { parseDietImport } = await import('/src/lib/nutrition.ts')
      const fromJson = parseDietImport(json, 'diet.json')
      const fromCsv = parseDietImport(csv, 'diet.csv')
      const legacy = JSON.parse(json)
      legacy.format = 'momentum-diet-v1'
      delete legacy.foods
      const fromLegacy = parseDietImport(JSON.stringify(legacy), 'legacy.json')
      const chicken = fromJson.foods.find(food => food.name === 'Test chicken reference')
      return { jsonFoods: fromJson.foods.length, csvFoods: fromCsv.foods.length, legacyFoods: fromLegacy.foods.length, chicken, errors: [...fromJson.errors, ...fromCsv.errors, ...fromLegacy.errors] }
    }, { json, csv })
    assert.ok(result.jsonFoods >= 2)
    assert.equal(result.csvFoods, result.jsonFoods)
    assert.equal(result.legacyFoods, 0)
    assert.equal(result.chicken.quantity, 100)
    assert.equal(result.chicken.calories, 200)
    assert.equal(result.chicken.protein, 31.5)
    assert.deepEqual(result.errors, [])
  })

  await step('save weekly and monthly reflections without AI', async () => {
    await page.getByRole('button', { name: 'Reviews', exact: true }).first().click()
    await page.getByLabel('What went well?').fill('A verified weekly win')
    await page.getByLabel('What matters next?').fill('Keep the next plan realistic')
    await page.getByRole('button', { name: 'Save reflection' }).click()
    let state = await getState()
    assert.ok(state.reviews.some(item => item.wins === 'A verified weekly win'))
    await page.getByRole('button', { name: 'Monthly', exact: true }).click()
    await page.getByLabel('What went well?').fill('A verified monthly win')
    await page.getByRole('button', { name: 'Save reflection' }).click()
    state = await getState()
    assert.ok(state.reviews.some(item => item.period === 'monthly' && item.wins === 'A verified monthly win'))
  })

  await step('open a unified chronological day history', async () => {
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.getByRole('button', { name: 'Open day history' }).click()
    await page.locator('.history-timeline').waitFor()
    assert.ok(await page.locator('.history-item').count() > 0)
  })

  await step('merge remote edits, tombstones, new collections, and true conflicts safely', async () => {
    const result = await page.evaluate(async () => {
      const { mergeStates } = await import('/src/lib/google.ts')
      const { createSeed } = await import('/src/lib/seed.ts')
      const base = createSeed()
      const clone = value => JSON.parse(JSON.stringify(value))
      const local = clone(base)
      const remote = clone(base)
      local.deviceId = 'local'
      remote.deviceId = 'remote'
      remote.tasks[0] = { ...remote.tasks[0], title: 'Remote newer edit', revision: 2, syncedRevision: 2 }
      const pulled = mergeStates(local, remote)
      const localConflict = clone(base)
      const remoteConflict = clone(base)
      localConflict.deviceId = 'local'
      localConflict.tasks[0] = { ...localConflict.tasks[0], title: 'Local simultaneous edit', revision: 2, syncedRevision: 1 }
      remoteConflict.tasks[0] = { ...remoteConflict.tasks[0], title: 'Remote simultaneous edit', revision: 2, syncedRevision: 2 }
      const conflicted = mergeStates(localConflict, remoteConflict)
      const deleted = clone(base)
      const outdated = clone(base)
      deleted.tasks[0] = { ...deleted.tasks[0], deletedAt: new Date().toISOString(), revision: 2, syncedRevision: 2 }
      const tombstoned = mergeStates(outdated, deleted)
      const empty = clone(base)
      empty.tasks = []
      const notErased = mergeStates(empty, remote)
      return {
        pulled: pulled.tasks[0].title,
        conflicts: conflicted.conflicts.length,
        conflictLocal: conflicted.conflicts[0]?.localValue?.title,
        conflictRemote: conflicted.conflicts[0]?.remoteValue?.title,
        deleted: !!tombstoned.tasks[0].deletedAt,
        remoteSurvivesEmpty: notErased.tasks.some(task => task.title === 'Remote newer edit'),
        nutritionSurvives: pulled.nutrition.length === base.nutrition.length,
      }
    })
    assert.deepEqual(result, { pulled: 'Remote newer edit', conflicts: 1, conflictLocal: 'Local simultaneous edit', conflictRemote: 'Remote simultaneous edit', deleted: true, remoteSurvivesEmpty: true, nutritionSurvives: true })
  })

  await step('enable, deliver, and deduplicate browser reminders', async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    const quietHoursToggle = page.getByRole('button', { name: 'Turn off', exact: true })
    if (await quietHoursToggle.count()) await quietHoursToggle.click()
    await page.getByRole('button', { name: 'Enable notifications', exact: true }).click()
    let state = await getState()
    assert.equal(state.preferences.notificationsEnabled, true)
    await page.getByRole('button', { name: 'Send test', exact: true }).click()
    assert.ok(await page.evaluate(() => window.__momentumNotifications.some(item => item.title === 'Momentum test reminder')))
    await page.getByLabel('Daily habit reminder time').fill('18:45')
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await quickAdd('Task')
    await page.getByLabel('Task', { exact: true }).fill('Test notification reminder')
    const startTime = new Date().toTimeString().slice(0, 5)
    await page.getByLabel('Start', { exact: true }).fill(startTime)
    await page.getByLabel('Reminder', { exact: true }).selectOption('0')
    await page.getByRole('button', { name: 'Create task' }).click()
    await page.waitForFunction(() => window.__momentumNotifications.some(item => item.title === 'Task reminder' && item.body === 'Test notification reminder'))
    await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('momentum-workspace-v1')).notificationLog).some(key => key.startsWith('task-')))
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(350)
    assert.deepEqual(await page.evaluate(() => window.__momentumNotifications), [])
    state = await getState()
    assert.equal(state.preferences.habitReminderTime, '18:45')
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    await page.getByRole('button', { name: 'Disable', exact: true }).click()
  })

  await step('recover empty, invalid, and duplicate saved colors safely', async () => {
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('momentum-workspace-v1'))
      state.preferences.colorPalette = []
      localStorage.setItem('momentum-workspace-v1', JSON.stringify(state))
    })
    await page.reload({ waitUntil: 'networkidle' })
    let state = await getState()
    assert.ok(state.preferences.colorPalette.length >= 6)
    assert.ok(state.preferences.colorPalette.every(color => /^#[0-9a-f]{6}$/.test(color)))
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('momentum-workspace-v1'))
      state.preferences.colorPalette = ['not-a-color', '#123ABC', '#123abc', null]
      localStorage.setItem('momentum-workspace-v1', JSON.stringify(state))
    })
    await page.reload({ waitUntil: 'networkidle' })
    state = await getState()
    assert.deepEqual(state.preferences.colorPalette, ['#123abc'])
  })

  await step('search and open a workspace item', async () => {
    await page.keyboard.press('Control+k')
    await page.locator('.search-input-large input').fill('Test original memory')
    await page.locator('.search-results button').filter({ hasText: 'Test original memory' }).click()
    await page.getByRole('dialog', { name: 'Edit memory' }).waitFor()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
  })

  await step('customize themes, density, and dashboard visibility', async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    await page.getByRole('button', { name: 'Ocean', exact: true }).click()
    await page.getByRole('button', { name: 'Dark', exact: true }).click()
    await page.getByRole('button', { name: 'Compact', exact: true }).click()
    const memoryRow = page.locator('.dashboard-order > div').filter({ hasText: 'Memory prompt' })
    await memoryRow.getByRole('button', { name: 'Hide' }).click()
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    assert.equal(await page.locator('.memory-prompt').count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')))
    assert.equal(await page.evaluate(() => document.documentElement.dataset.colorTheme), 'ocean')
    assert.equal(await page.evaluate(() => document.documentElement.dataset.density), 'compact')
  })

  await step('export full portable archives and progress image', async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    const backupEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: /Full backup/ }).click()
    await (await backupEvent).saveAs(`${artifacts}/workflow-backup.json`)
    const journalEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: /HTML memories/ }).click()
    await (await journalEvent).saveAs(`${artifacts}/workflow-memories.html`)
    await page.getByRole('button', { name: 'Progress', exact: true }).first().click()
    const imageEvent = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Share image' }).click()
    await (await imageEvent).saveAs(`${artifacts}/workflow-progress.png`)
  })

  await step('soft-delete and restore from trash', async () => {
    await page.keyboard.press('Control+k')
    await page.locator('.search-input-large input').fill('Test launch checklist')
    await page.locator('.search-results button').filter({ hasText: 'Test launch checklist' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
    const trash = page.locator('.trash-list > div').filter({ hasText: 'Test launch checklist' })
    await trash.locator('button[title="Restore"]').click()
    const state = await getState()
    assert.equal(state.tasks.find(item => item.title === 'Test launch checklist').deletedAt, undefined)
  })

  await step('clear with confirmation and restore the full backup', async () => {
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Clear workspace' }).click()
    let state = await getState()
    assert.equal(state.tasks.length, 0)
    assert.equal(state.journal.length, 0)
    page.once('dialog', dialog => dialog.accept())
    await page.locator('.backup-grid input[type="file"]').setInputFiles(`${artifacts}/workflow-backup.json`)
    await page.getByText(/Backup restored, including original photos/).waitFor()
    state = await getState()
    assert.ok(state.tasks.some(item => item.title === 'Test launch checklist'))
    assert.ok(state.journal.some(item => item.title === 'Test original memory'))
    assert.ok(state.nutrition.some(item => item.name === 'Test shawarma bowl'))
    assert.equal(state.photos, undefined)
    assert.ok((await photoDigest()).includes(originalHash))
    await page.reload({ waitUntil: 'networkidle' })
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('dark')))
  })

  await step('verify desktop and narrow mobile layouts', async () => {
    await page.getByRole('button', { name: 'Today', exact: true }).first().click()
    await page.screenshot({ animations: 'disabled', path: `${artifacts}/workflow-desktop.png`, fullPage: true })
    for (const [name, filename] of [['Focus', 'focus'], ['Calendar', 'calendar'], ['Nutrition', 'nutrition'], ['Settings', 'settings']]) {
      await page.getByRole('button', { name, exact: true }).first().click()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      await page.screenshot({ animations: 'disabled', path: `${artifacts}/workflow-desktop-${filename}.png`, fullPage: true })
    }
    await page.setViewportSize({ width: 390, height: 844 })
    const mobileNavigate = async name => {
      await page.locator('.menu-button').click()
      await page.getByRole('button', { name, exact: true }).first().click()
    }
    await mobileNavigate('Today')
    await page.screenshot({ animations: 'disabled', path: `${artifacts}/workflow-mobile.png`, fullPage: true })
    const mobileOverflow = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth, elements: [...document.querySelectorAll('body *')].map(element => ({ element, rect: element.getBoundingClientRect() })).filter(item => item.rect.right > window.innerWidth + 1 && item.rect.width > 0).slice(0, 20).map(item => ({ tag: item.element.tagName, className: item.element.className, text: item.element.textContent?.slice(0, 60), left: item.rect.left, right: item.rect.right, width: item.rect.width })) }))
    assert.ok(mobileOverflow.width <= 391, JSON.stringify(mobileOverflow))
    for (const [name, filename] of [['Nutrition', 'nutrition'], ['Focus', 'focus'], ['Calendar', 'calendar'], ['Settings', 'settings']]) {
      await mobileNavigate(name)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      await page.screenshot({ animations: 'disabled', path: `${artifacts}/workflow-mobile-${filename}.png`, fullPage: true })
    }
  })

  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ passed, browserErrors: errors }, null, 2))
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
