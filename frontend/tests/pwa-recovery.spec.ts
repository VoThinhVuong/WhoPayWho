import { expect, test } from '@playwright/test'

const baseURL = process.env.WPW_TEST_ORIGIN
test.skip(!baseURL, 'Run against the isolated API and the production build')
test.use({ baseURL, serviceWorkers: 'allow' })
test.setTimeout(90000)

test('retains an itemized draft through recovery and reloads only the public shell offline', async ({
  browser,
  context,
  page,
}) => {
  const cold = await browser.newContext({ baseURL, offline: true, serviceWorkers: 'allow' })
  try {
    await expect((await cold.newPage()).goto('/')).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/)
  } finally {
    await cold.close()
  }

  const alice = 'M7 Private Alice'
  const bob = 'M7 Private Bob'
  const outing = 'M7 Private Outing'
  const dinner = 'M7 Private Dinner'
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByLabel('Display name').fill(alice)
  await page.getByRole('button', { name: 'Start guest session' }).click()
  await page.getByRole('button', { name: 'Create group' }).click()
  const create = page.getByRole('dialog')
  await create.getByLabel('Group name').fill(outing)
  await create.getByLabel('Add people (optional)').fill(bob)
  await create.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('heading', { name: outing, exact: true })).toBeVisible()
  const home = page.url()
  const groupId = new URL(home).pathname.split('/').at(-1)
  await page.getByRole('link', { name: '2 members' }).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: bob })
    .getByRole('button', { name: 'Invite', exact: true })
    .click()
  const invite = new URL(await page.getByLabel('Private link').inputValue())
  const inviteToken = new URLSearchParams(invite.hash.slice(1)).get('t')
  expect(inviteToken).toBeTruthy()
  await page.goto(home + '/events/new')

  const title = page.getByLabel('Event name')
  const total = page.getByLabel(/^(Total|Final total) ·/)
  const split = page.getByLabel('Split method')
  const subtotal = page.getByLabel('Original subtotal', { exact: true })
  const item = page.getByLabel('Label (optional)')
  const price = page.getByLabel('Item price')
  const participant = page.getByRole('group', { name: 'Item 1' }).getByLabel(bob)
  const save = page.getByRole('button', { name: 'Save event' })
  await title.fill(dinner)
  await total.fill('100')
  await split.selectOption('Itemized')
  await subtotal.fill('100')
  await page.getByRole('button', { name: 'Add item' }).click()
  await item.fill('Tea')
  await price.fill('50')
  await participant.check()
  await expect(save).toBeEnabled()

  const writes: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/groups/' + groupId + '/events'
    ) {
      writes.push(request.postData() ?? '')
    }
  })
  await context.setOffline(true)
  await expect(save).toBeDisabled()
  await expect(
    page.getByRole('status').filter({ hasText: /connection is unavailable/i }),
  ).toBeVisible()
  await title.fill(dinner + ' revised')
  await title.press('Enter')
  expect(writes).toHaveLength(0)

  const recoveryReads: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path === '/api/auth/me' || path.startsWith('/groups/')) recoveryReads.push(path)
  })
  await context.setOffline(false)
  await expect(save).toBeEnabled()
  expect(recoveryReads[0]).toBe('/api/auth/me')
  expect(recoveryReads).toContain('/groups/' + groupId)
  await expect(title).toHaveValue(dinner + ' revised')
  await expect(total).toHaveValue(/^100\s\u20ab$/)
  await expect(split).toHaveValue('Itemized')
  await expect(subtotal).toHaveValue(/^100\s\u20ab$/)
  await expect(item).toHaveValue('Tea')
  await expect(price).toHaveValue(/^50\s\u20ab$/)
  await expect(participant).toBeChecked()
  expect(writes).toHaveLength(0)
  await save.click()
  await expect(page).toHaveURL(home)
  expect(writes).toHaveLength(1)
  const event = page.getByRole('link', { name: new RegExp(dinner) })
  await expect(event).toBeVisible()
  await event.click()
  const eventUrl = page.url()

  const entries = await page.evaluate(async () => {
    const cached = await Promise.all(
      (await caches.keys()).map(async (key) => {
        const cache = await caches.open(key)
        return Promise.all(
          (await cache.keys()).map(async (request) => ({
            url: request.url,
            body: await (await cache.match(request))?.text(),
          })),
        )
      }),
    )
    return cached.flat()
  })
  expect(entries.length).toBeGreaterThan(4)
  for (const entry of entries) {
    const url = new URL(entry.url)
    expect(url.origin).toBe(new URL(home).origin)
    expect(url.pathname).toMatch(
      /^\/(?:index\.html|assets\/[\w.-]+\.(?:js|css|woff2?|png|svg)|icons\/[\w.-]+\.(?:png|ico|svg)|manifest\.webmanifest)$/,
    )
    expect([...url.searchParams.keys()].every((key) => key === '__WB_REVISION__')).toBe(true)
    for (const secret of [alice, bob, outing, dinner, inviteToken!]) {
      expect(entry.url).not.toContain(secret)
      expect(entry.body?.includes(secret)).toBe(false)
    }
  }

  const missing = await page.evaluate(async () => {
    return (
      await fetch('/assets/milestone-7-missing.js', {
        headers: { Accept: 'application/javascript' },
      })
    ).status
  })
  expect(missing).toBe(404)
  await context.setOffline(true)
  for (const path of [baseURL + '/', eventUrl]) {
    await page.goto(path)
    await expect(page).toHaveURL(path)
    const retry = page.getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()
    await retry.focus()
    await expect(retry).toBeFocused()
    await retry.press('Enter')
    await expect(retry).toBeVisible()
    await expect(page.getByText(outing, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Continue as guest' })).toHaveCount(0)
  }
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    for (const language of ['vi', 'en']) {
      await page.getByRole('combobox').selectOption(language)
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('alert')).toContainText(
        language === 'vi' ? 'Bạn đang ngoại tuyến' : 'You’re offline',
      )
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    }
  }
  await context.setOffline(false)
  await expect(page.getByRole('heading', { name: dinner + ' revised' })).toBeVisible()
  expect(writes).toHaveLength(1)
})
