import { expect, test, type Page } from '@playwright/test'

const baseURL = process.env.WPW_TEST_ORIGIN
test.skip(!baseURL, 'Set WPW_TEST_ORIGIN to an isolated running app')
test.use({ baseURL, ignoreHTTPSErrors: true })
test.setTimeout(90000)

async function guest(page: Page, name: string) {
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByLabel('Display name').fill(name)
  await page.getByRole('button', { name: 'Start guest session' }).click()
}

async function create(page: Page, name: string) {
  await page.goto('/')
  await guest(page, 'Alice')
  await page.getByRole('button', { name: 'Create group' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Group name').fill(name)
  const names = dialog.getByLabel('Add people (optional)')
  await names.fill('Bob')
  await names.press('Enter')
  await names.fill('Chi')
  await dialog.getByRole('button', { name: 'Create group' }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '3 members' })).toBeVisible()
  return new URL(page.url()).pathname.split('/').at(-1)!
}

test('event lifecycle across creator and member sessions', async ({ page, browser }) => {
  const id = await create(page, 'Outing ' + Date.now())
  const home = baseURL + '/g/' + id
  const link = (p: Page, name: RegExp) => p.getByRole('link', { name })
  await link(page, /3 members/).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bob' })
    .getByRole('button', { name: 'Invite', exact: true })
    .click()
  const url = await page.getByLabel('Private link').inputValue()
  const bob = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 360, height: 800 },
  })
  try {
    await bob.goto(url)
    await bob.getByText('Sign in or continue as guest').click()
    await guest(bob, 'Bob')
    await bob.getByText('Join as Bob').click()
    await link(bob, /Add event/).click()
    await bob.getByLabel('Event name').fill('Coffee')
    await bob.getByLabel(/Total/).fill('100')
    const save = bob.getByRole('button', { name: 'Save event' })
    await expect(save).toBeEnabled()
    await expect(bob.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10000 })
    await expect(bob.getByText(/^34\s*₫$/)).toHaveCount(1)
    for (const width of [360, 1280]) {
      await bob.setViewportSize({ width, height: 850 })
      for (const lang of ['vi', 'en']) {
        await bob.locator('.gp-header select').selectOption(lang)
        await expect(bob.locator('html')).toHaveAttribute('lang', lang)
        expect(await bob.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
        await bob.screenshot({ path: 'dist/event-' + width + '-' + lang + '.png', fullPage: true })
      }
    }
    await save.click()
    await expect(bob).toHaveURL(home)
    await link(bob, /Coffee/).click()
    await link(bob, /^Edit$/).click()
    await bob.getByLabel('Event name').fill('Lunch')
    await bob.getByLabel('Split method').selectOption('Itemized')
    await bob.getByLabel('Original subtotal', { exact: true }).fill('90')
    await bob.getByRole('button', { name: 'Add item' }).click()
    await bob.getByLabel('Label (optional)').fill('Tea')
    await bob.getByLabel('Price per person').fill('30')
    await bob.getByRole('group', { name: 'Item 1' }).getByLabel('Alice').check()
    await bob.getByText('Advanced options').click()
    await bob
      .getByRole('combobox', { name: 'Chi', exact: true })
      .selectOption({ label: 'Covered by You' })
    await save.click()
    await expect(bob).toHaveURL(home)
    await page.goto(home)
    const check = page.getByRole('checkbox', { name: 'Lunch' })
    await check.click()
    await expect(check).toBeChecked()
    await bob.reload()
    await expect(bob.getByRole('checkbox')).toHaveCount(0)
    await link(bob, /Lunch/).click()
    await expect(link(bob, /Duplicate/)).toBeVisible()
    await expect(bob.getByText(/Chi is covered by You/)).toBeVisible()
    await expect(bob.getByText(/You · Tea/)).toBeVisible()
    await expect(bob.getByText(/Alice · Tea/)).toBeVisible()
    await expect(link(bob, /^Edit$/)).toHaveCount(0)
    await expect(bob.getByRole('button', { name: 'Delete' })).toHaveCount(0)
    await link(bob, /Duplicate/).click()
    await expect(bob.getByLabel('Price per person')).toHaveCount(2)
    await expect(bob.getByLabel('Price per person').first()).toHaveValue(/30/)
    await bob.getByLabel('Event name').fill('Rebate')
    await bob.getByText('Refund', { exact: true }).click()
    await save.click()
    await expect(bob).toHaveURL(home)
    await link(bob, /Rebate/).click()
    await bob.getByRole('button', { name: 'Delete', exact: true }).click()
    await bob.getByRole('dialog').getByRole('button', { name: 'Delete event' }).click()
    await expect(bob).toHaveURL(home)
    await expect(link(bob, /Lunch/)).toBeVisible()
    await expect(link(bob, /Rebate/)).toHaveCount(0)
  } finally {
    await bob.close()
  }
})

test('creator upgrades and a second browser claims a guest exactly once', async ({
  page,
  browser,
}) => {
  const id = Date.now()
  const name = 'Trip ' + id
  const groupId = await create(page, name)
  await page.goto('/account')
  await page.getByText('Secure my account with a password').click()
  await page.getByLabel('Username').fill('creator' + id)
  await page.getByLabel('New password').fill('a private test password ' + id)
  await page.getByText('Save login').click()
  await expect(page.getByText('Save login')).toHaveCount(0)
  await page.getByRole('link', { name: 'My groups' }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await page.getByRole('link', { name: '3 members' }).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bob' })
    .getByRole('button', { name: 'Invite', exact: true })
    .click()
  await expect(page.getByRole('img', { name: 'Private invitation for Bob' })).toBeVisible()
  const url = await page.getByLabel('Private link').inputValue()
  const bob = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    await bob.goto(url)
    await bob.getByText('Sign in or continue as guest').click()
    await guest(bob, 'Robert')
    await bob.getByText('Join as Bob').click()
    await expect(bob).toHaveURL(baseURL + '/g/' + groupId)
    await expect(bob.getByRole('heading', { name })).toBeVisible()
    await expect(bob.getByRole('link', { name: 'Group settings' })).toHaveCount(0)
    await bob.getByRole('link', { name: '3 members' }).click()
    await expect(bob.getByRole('button', { name: 'Invite' })).toHaveCount(0)
    await bob.getByRole('button', { name: 'Rename' }).click()
    await bob.getByLabel('Name in this group').fill('Bình')
    await bob.getByRole('button', { name: 'Save changes' }).click()
    await expect(bob.getByText('Bình', { exact: true })).toBeVisible()
    await bob.getByRole('button', { name: 'Add members' }).click()
    await bob.getByLabel('Member names').fill('Lan')
    await bob.getByRole('dialog').getByRole('button', { name: 'Add members' }).click()
    await expect(bob.getByText('Lan', { exact: true })).toBeVisible()
    await bob.goto(url)
    await expect(bob.getByRole('alert')).toContainText('unavailable')
  } finally {
    await bob.close()
  }
})

test('guest creator refreshes events, reopens a checked event, switches languages and deletes the group', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const name = 'Đà Nẵng ' + Date.now()
  const id = await create(page, name)
  const path = '/groups/' + id
  const members = await (await page.request.get(path + '/members')).json()
  const { token } = await (await page.request.get('/api/auth/csrf')).json()
  const headers = { 'X-CSRF-TOKEN': token }
  for (const [title, date, total] of [
    ['Lunch', '2026-12-24', 900000],
    ['Taxi', '2026-12-25', 300000],
  ]) {
    const response = await page.request.post(path + '/events', {
      headers,
      data: {
        title,
        date,
        total,
        split: 'Equal',
        payments: [{ memberId: members[0].id, amount: total }],
        participants: members.map((m: { id: number }) => ({ memberId: m.id })),
      },
    })
    expect(response.ok()).toBeTruthy()
  }
  const usd = await page.request.post('/groups', {
    headers,
    data: { name: 'USD ' + id, currency: 'USD', memberNames: ['Bob'] },
  })
  expect(usd.ok()).toBeTruthy()
  const second = await usd.json()
  const secondPath = '/groups/' + second.id
  const pair = await (await page.request.get(secondPath + '/members')).json()
  const refund = await page.request.post(secondPath + '/events', {
    headers,
    data: {
      title: 'Ticket refund',
      date: '2026-12-23',
      total: -60.5,
      split: 'Equal',
      payments: [{ memberId: second.myMembershipId, amount: -60.5 }],
      participants: pair.map((m: { id: number }) => ({ memberId: m.id })),
    },
  })
  expect(refund.ok()).toBeTruthy()
  await page.getByRole('button', { name: 'Refresh' }).click()
  const lunch = page.getByRole('checkbox', { name: 'Lunch' })
  await expect(page.getByRole('checkbox').first()).toHaveAccessibleName('Taxi')
  await page.screenshot({ path: 'dist/group-mobile.png', fullPage: true })
  await lunch.click()
  await expect(lunch).toBeChecked()
  await expect(page.getByText(/200\.000/)).toBeVisible()
  await lunch.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(lunch).toBeChecked()
  await lunch.click()
  await page.getByRole('button', { name: 'Include again' }).click()
  await expect(lunch).not.toBeChecked()
  await expect(page.getByText(/800\.000/)).toBeVisible()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.getByText('$0.00').first()).toBeVisible()
  await expect(page.getByText('$30.25')).toHaveCount(2)
  await expect(page.getByText(/800\.000/).first()).toBeVisible()
  await page.screenshot({ path: 'dist/dashboard-mobile.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('link', { name: 'Account', exact: true }).click()
  await page.getByLabel('Language').selectOption('vi')
  await page.goto('/g/' + id)
  await expect(page.getByRole('heading', { name: 'Sự kiện' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.setViewportSize({ width: 1280, height: 850 })
  await expect(page.getByRole('checkbox', { name: 'Lunch' })).toBeVisible()
  await page.screenshot({ path: 'dist/group-vi.png', fullPage: true })
  await page.goto('/account')
  await page.getByRole('combobox').selectOption('en')
  await page.goto('/g/' + id)
  await page.getByRole('link', { name: 'Group settings' }).click()
  await page.getByRole('button', { name: 'Delete group' }).click()
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: 'Delete group' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('Type the exact group name to confirm').fill(name)
  await confirm.click()
  await expect(page.getByRole('heading', { name: 'My groups' })).toBeVisible()
  expect((await page.request.get(path)).status()).toBe(404)
  await expect(page.getByText('USD ' + id, { exact: true })).toBeVisible()
})
