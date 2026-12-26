import { expect, test } from '@playwright/test'

const baseURL = process.env.WPW_PWA_TEST_ORIGIN
test.skip(!baseURL, 'Run with the two-release production fixture')
test.use({ baseURL, serviceWorkers: 'allow' })
test.setTimeout(90000)

test('keeps dirty tabs and active saves safe until both tabs consent to an update', async ({
  page,
  context,
  request,
}) => {
  await context.addInitScript(() => {
    const visits = Number(sessionStorage.getItem('wpw-test-documents'))
    sessionStorage.setItem('wpw-test-documents', String(visits + 1))
  })
  const documents = () => sessionStorage.getItem('wpw-test-documents')
  const release = (tab: typeof page) => tab.locator('meta[name="wpw-test-release"]')
  await page.goto('/account')
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect(release(page)).toHaveAttribute('content', 'a')
  expect(await page.evaluate(documents)).toBe('1')
  const indexCacheKeys = () =>
    page.evaluate(async () => {
      const requests = await Promise.all(
        (await caches.keys()).map(async (key) => {
          return (await (await caches.open(key)).keys()).map((request) => request.url)
        }),
      )
      return requests
        .flat()
        .filter((url) => new URL(url).pathname === '/index.html')
        .sort()
    })
  const oldIndex = await indexCacheKeys()
  expect(oldIndex).toHaveLength(1)

  const other = await context.newPage()
  await other.goto('/g/42/events/new')
  const title = other.getByLabel('Event name')
  await title.fill('Draft dinner')
  await other.getByLabel(/Total/).fill('100')
  const save = other.getByRole('button', { name: 'Save event' })
  await expect(save).toBeEnabled()

  const checkForUpdate = () =>
    page.evaluate(async () => {
      try {
        await (await navigator.serviceWorker.ready).update()
        return true
      } catch {
        return false
      }
    })
  await request.post('/_test/fail-worker')
  await request.post('/_test/release')
  expect(await checkForUpdate()).toBe(false)
  await expect(release(page)).toHaveAttribute('content', 'a')
  await expect(title).toHaveValue('Draft dinner')

  await request.post('/_test/fail-worker')
  expect(await checkForUpdate()).toBe(true)
  const later = page.getByRole('button', { name: 'Later', exact: true })
  await expect(later).toBeVisible()
  await later.click()
  await expect(later).toBeHidden()
  const update = page.getByRole('button', { name: 'Update', exact: true })
  const blocked = page.getByRole('status').filter({ hasText: /could not confirm it was ready/ })
  await update.click()
  await expect(blocked).toBeVisible()
  await expect(release(page)).toHaveAttribute('content', 'a')
  await expect(title).toHaveValue('Draft dinner')
  await expect.poll(indexCacheKeys).toEqual(expect.arrayContaining(oldIndex))

  await request.post('/_test/hold-save')
  await save.click()
  const writes = async () => (await (await request.get('/_test/state')).json()).writes
  await expect.poll(writes).toBe(1)
  await update.click()
  await expect(blocked).toBeVisible()
  await expect(release(page)).toHaveAttribute('content', 'a')
  await expect(title).toHaveValue('Draft dinner')
  expect(await other.evaluate(documents)).toBe('1')
  await request.post('/_test/hold-save')
  await expect(other).toHaveURL(baseURL + '/g/42')

  await update.click()
  await expect(release(page)).toHaveAttribute('content', 'b')
  await expect(release(other)).toHaveAttribute('content', 'b')
  await expect(page).toHaveURL(baseURL + '/account')
  await expect(other).toHaveURL(baseURL + '/g/42')
  expect(await page.evaluate(documents)).toBe('2')
  expect(await other.evaluate(documents)).toBe('2')
  expect(await writes()).toBe(1)
  const activeIndex = await indexCacheKeys()
  expect(activeIndex).toHaveLength(1)
  expect(activeIndex).not.toEqual(oldIndex)

  await context.setOffline(true)
  await other.reload()
  await expect(release(other)).toHaveAttribute('content', 'b')
  await expect(other.getByRole('button', { name: 'Try again' })).toBeVisible()
})
