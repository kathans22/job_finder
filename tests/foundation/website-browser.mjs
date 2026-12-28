import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { createApp } from '../../backend/src/app.ts'
import { dependencies } from '../../backend/src/services/readiness.ts'

// Optional headless acceptance test. Supply playwright-core via NODE_PATH and a local Chrome binary.
export async function websiteBrowser({ runtimeUrl, redis }) {
  const { chromium } = createRequire(import.meta.url)('playwright-core')
  const origin = 'http://127.0.0.1:15173'
  const api = 'http://127.0.0.1:13001'
  const proof = randomUUID()
  const deps = dependencies(runtimeUrl, redis, true)
  const app = createApp(
    deps.ready,
    origin,
    true,
    13001,
    async (value) => value === proof,
    deps.status,
    deps.pool
  )
  const server = app.listen(13001, '127.0.0.1')
  const previous = process.env.VITE_API_URL
  let web,
    browser,
    blocked = 0
  try {
    await once(server, 'listening')
    process.env.VITE_API_URL = api
    web = await createServer({
      root: 'frontend',
      envDir: false,
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 15173, strictPort: true, hmr: false, ws: false }
    })
    await web.listen()
    browser = await chromium.launch({
      executablePath:
        process.env.JF_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true,
      args: [
        '--disable-background-networking',
        '--disable-sync',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'
      ]
    })
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 375, height: 812 }
    })
    context.setDefaultTimeout(9000)
    await context.route('**/*', (route) => {
      if ([origin, api].includes(new URL(route.request().url()).origin)) return route.continue()
      blocked++
      return route.abort()
    })
    const page = await context.newPage()
    const dialogs = []
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message())
      await dialog.accept()
    })
    const button = (name, root = page) => root.getByRole('button', { name, exact: true })
    const click = (name, root) => button(name, root).click()
    const label = (name, root = page) => root.getByLabel(name, { exact: true })
    const card = (name, root = page) => root.getByRole('article', { name, exact: true })
    const visible = (text) => page.getByText(text, { exact: false }).first().waitFor()
    const narrow = async () =>
      assert.ok(
        await page.locator('html').evaluate((root) => root.scrollWidth <= root.clientWidth),
        'narrow layout overflow'
      )
    const url = origin + '/websites'
    console.log('TEST-021 local owner and pagination')
    await page.goto(url)
    await label('Owner passcode').fill(proof)
    await label('Owner passcode').press('Enter')
    await visible('No eligible websites.')
    await narrow()
    await click('Next')
    await visible('Page 2')
    await click('Previous')
    await visible('Page 1')
    await button('Add website').press('Enter')
    await click('Save website')
    await visible('Check these fields')
    await click('Add prefix')
    await click('Remove prefix 2')
    await click('Add scope')
    await click('Remove scope 2')
    const name = 'Local sample'
    for (const [field, value] of Object.entries({
      'Website name': name,
      Key: 'sample_ui',
      'Sort order': '-101',
      'Prefix 1': 'example.com/jobs',
      'Host 1': 'example.com',
      'Path 1': '/jobs',
      'Job URL patterns': '/jobs/[0-9]+',
      'Example URLs': 'https://example.com/jobs/41\nhttps://other.com/jobs/41'
    }))
      await label(field).fill(value)
    await click('Test URLs')
    await visible('Example 1 · ACCEPTED')
    await visible('Example 2 · SCOPE')
    assert.equal(await page.locator('a[href*="example.com"]').count(), 0)
    await narrow()
    await click('Save website')
    await button('Enable', card(name)).waitFor()
    console.log('TEST-021 offline review and eligibility')
    await click('Review', card(name))
    await page.getByRole('combobox', { name: 'Website decision', exact: true }).selectOption('VERIFIED')
    await page.getByRole('combobox', { name: /Prefix · example/ }).selectOption('VERIFIED')
    await click('Save review')
    await click('Enable', card(name))
    await card(name).getByText('Eligible', { exact: true }).waitFor()
    await click('Disable', card(name))
    await visible('No eligible websites.')
    assert.match(dialogs[0], /no eligible websites/)
    console.log('TEST-021 concurrent editors')
    await click('Edit', card(name))
    await label('Website name').fill('My draft')
    const other = await context.newPage()
    await other.goto(url)
    await click('Edit', card(name, other))
    await label('Website name', other).fill('Another edit')
    await click('Save changes', other)
    await card('Another edit', other).waitFor()
    await other.close()
    await click('Save changes')
    await click('Reload for comparison')
    await visible('Another edit')
    await click('Reapply my draft to this revision')
    assert.equal(await label('Website name').inputValue(), 'My draft')
    await click('Save changes')
    await click('Archive', card('My draft'))
    await card('My draft').waitFor({ state: 'detached' })
    await label('Include archived').check()
    await label('Search websites').fill('sample_ui')
    await click('Apply filters')
    await click('Restore disabled', card('My draft'))
    await button('Enable', card('My draft')).waitFor()
    assert.equal(dialogs.length, 2)
    await click('Sign out')
    await label('Owner passcode').waitFor()
    assert.equal(await page.locator('article').count(), 0)
    assert.equal(blocked, 0, 'unexpected non-local request')
    console.log(
      'TEST-021 Chrome lifecycle, stale draft, disabled restore, logout and local-only page requests passed'
    )
  } finally {
    if (previous === undefined) delete process.env.VITE_API_URL
    else process.env.VITE_API_URL = previous
    server.close()
    server.closeAllConnections()
    await Promise.all([browser?.close(), web?.close(), deps.close()])
    assert.equal(blocked, 0, 'unexpected non-local request')
  }
}
