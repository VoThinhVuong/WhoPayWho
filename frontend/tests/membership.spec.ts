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

test('optimal settlement explains mixed exchanges in live and saved views', async ({
  page,
  browser,
}) => {
  const groupId = await create(page, 'Optimal settlement ' + Date.now())
  const home = baseURL + '/g/' + groupId
  const api = '/groups/' + groupId
  await page.getByRole('link', { name: '3 members' }).click()
  await page.getByRole('button', { name: 'Add members' }).click()
  const add = page.getByRole('dialog')
  await add.getByLabel('Member names').fill('Dana')
  await add.getByRole('button', { name: 'Add members' }).click()
  await expect(page.getByText('Dana', { exact: true })).toBeVisible()
  const members: { id: number; name: string }[] = await (
    await page.request.get(api + '/members')
  ).json()
  const id = (name: string) => members.find((member) => member.name === name)!.id
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bob' })
    .getByRole('button', { name: 'Invite', exact: true })
    .click()
  const invite = await page.getByLabel('Private link').inputValue()
  const { token } = await (await page.request.get('/api/auth/csrf')).json()
  const headers = { 'X-CSRF-TOKEN': token }
  async function obligation(from: string, to: string, total: number, title: string) {
    const response = await page.request.post(api + '/events', {
      headers,
      data: {
        title,
        date: '2026-12-24',
        total,
        split: 'Equal',
        payments: [{ memberId: id(to), amount: total }],
        participants: [{ memberId: id(from) }],
      },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).id as number
  }
  async function finalise() {
    await page.getByRole('button', { name: 'Finalise', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save settlement' }).click()
    await expect(page).toHaveURL(home + '/settle/latest')
  }

  const bob = await browser.newPage({ ignoreHTTPSErrors: true })
  try {
    await bob.goto(invite)
    await bob.getByText('Sign in or continue as guest').click()
    await guest(bob, 'Bob')
    await bob.getByText('Join as Bob').click()
    await expect(bob).toHaveURL(home)
    await obligation('Alice', 'Chi', 6, 'Dinner')
    const taxi = await obligation('Alice', 'Dana', 4, 'Taxi')
    await obligation('Bob', 'Chi', 4, 'Coffee')
    await obligation('Bob', 'Dana', 6, 'Tickets')
    const current = home + '/settle/current/Simplified'
    await page.goto(current)
    const disclosures = page.locator('.payment-evidence > summary')
    await expect(disclosures).toHaveCount(2)
    await expect(page.locator('.payment-evidence[open]')).toHaveCount(0)
    await disclosures.first().focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Suggested payments', { exact: true })).toBeVisible()
    await expect(page.getByText(/You owe Dana/)).toBeVisible()
    await expect(page.getByText('Already owed to the same recipient')).toHaveCount(0)

    const breakdown = home + '/breakdown/current/Simplified/' + id('Bob')
    await bob.goto(breakdown)
    const why = bob.locator('.payment-evidence > summary')
    await expect(why).toHaveCount(1)
    await why.focus()
    await bob.keyboard.press('Enter')
    await expect(bob.getByText(/You owe Chi/)).toBeVisible()
    await bob.getByRole('link', { name: 'Taxi', exact: true }).click()
    await expect(bob).toHaveURL(home + '/events/' + taxi)
    await expect(bob.getByRole('heading', { name: 'Balance change for Alice' })).toBeVisible()
    await bob.getByRole('link', { name: 'Back' }).click()
    await expect(bob).toHaveURL(breakdown)
    await expect(why.locator('..')).toHaveAttribute('open', '')
    for (const width of [360, 1280]) {
      await bob.setViewportSize({ width, height: 850 })
      for (const lang of ['vi', 'en']) {
        await bob.locator('.gp-header select').selectOption(lang)
        await expect(why).toHaveText(
          lang === 'vi' ? 'Vì sao có khoản thanh toán này?' : 'Why this payment?',
        )
        expect(await bob.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
      }
    }

    await finalise()
    expect(
      (
        await page.request.patch(api + '/members/' + id('Alice'), {
          headers,
          data: { name: 'Alice renamed' },
        })
      ).ok(),
    ).toBeTruthy()
    await bob.goto(home + '/breakdown/latest/' + id('Bob'))
    await why.click()
    await expect(bob.getByText(/Alice owes Dana/)).toBeVisible()
    await bob.getByRole('link', { name: 'Taxi', exact: true }).click()
    await expect(bob).toHaveURL(home + '/breakdown/latest/' + id('Alice') + '/events/' + taxi)
    await expect(bob.getByRole('heading', { name: 'Balance change for Alice' })).toBeVisible()

    await obligation('Bob', 'Chi', 5, 'Replacement')
    await page.goto(current)
    await finalise()
    await bob.reload()
    await expect(bob.getByRole('alert')).toContainText(/replaced/)
  } finally {
    await bob.close()
  }
})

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
    await bob.getByLabel('Item price').fill('30')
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
    await expect(bob.getByLabel('Item price')).toHaveCount(2)
    await expect(bob.getByLabel('Item price').first()).toHaveValue(/30/)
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
    await expect(bob.getByRole('link', { name: 'Group settings' })).toBeVisible()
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

test('settlement review and replacement across creator and member sessions', async ({
  page,
  browser,
}) => {
  const groupId = await create(page, 'Settlement ' + Date.now())
  const home = baseURL + '/g/' + groupId
  const settlement = home + '/settle'
  const api = '/groups/' + groupId
  const setUp = (p: Page) => p.getByRole('link', { name: 'Settle up', exact: true })
  const finalise = page.getByRole('button', { name: 'Finalise', exact: true })
  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: 'Save settlement' })
  const members: { id: number; name: string }[] = await (
    await page.request.get(api + '/members')
  ).json()
  const aliceId = members.find((m) => m.name === 'Alice')!.id
  const bobId = members.find((m) => m.name === 'Bob')!.id
  const chiId = members.find((m) => m.name === 'Chi')!.id
  async function addEvent(session: Page, title: string, total: number, payer: number) {
    const { token } = await (await session.request.get('/api/auth/csrf')).json()
    const response = await session.request.post(api + '/events', {
      headers: { 'X-CSRF-TOKEN': token },
      data: {
        title,
        date: '2026-12-24',
        total,
        split: 'Equal',
        payments: [{ memberId: payer, amount: total }],
        participants: members.map(({ id }) => ({ memberId: id })),
      },
    })
    expect(response.ok()).toBeTruthy()
  }

  await setUp(page).click()
  await expect(page).toHaveURL(settlement + '/current/Simplified')
  await expect(finalise).toBeDisabled()
  await page.getByRole('link', { name: 'Latest saved' }).click()
  await expect(page).toHaveURL(settlement + '/latest')
  expect((await page.request.get(api + '/settlements/latest')).status()).toBe(204)
  await page.goto(home)
  await page.getByRole('link', { name: '3 members' }).click()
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
    await expect(bob).toHaveURL(home)

    await addEvent(page, 'Lunch', 900000, aliceId)
    await addEvent(bob, 'Coffee', 120000, bobId)
    await page.goto(home)
    await setUp(page).click()
    await expect(page).toHaveURL(settlement + '/current/Simplified')
    await expect(page.getByText(/220\.000/)).toBeVisible()
    await expect(page.getByText(/340\.000/)).toBeVisible()
    await page.getByText('Included events (2)', { exact: true }).click()
    await expect(page.getByText('Lunch', { exact: true })).toBeVisible()
    await expect(page.getByText('Coffee', { exact: true })).toBeVisible()

    await setUp(bob).click()
    await expect(bob.getByRole('link', { name: /Bob \(You\)/ })).toBeVisible()
    await expect(bob.getByRole('button', { name: 'Finalise', exact: true })).toHaveCount(0)
    await bob.getByLabel('Mode').selectOption('Direct')
    await expect(bob).toHaveURL(settlement + '/current/Direct')
    await expect(bob.getByText(/300\.000/)).toBeVisible()
    await expect(bob.getByText(/40\.000/)).toBeVisible()
    await expect(page.getByLabel('Mode')).toHaveValue('Simplified')
    await bob.getByRole('link', { name: 'Latest saved' }).click()
    await expect(bob).toHaveURL(settlement + '/latest')
    await bob.goBack()
    await expect(bob.getByLabel('Mode')).toHaveValue('Direct')
    await bob.locator('.gp-header select').selectOption('vi')
    await expect(bob.getByRole('link', { name: 'Hiện tại' })).toBeVisible()
    expect(await bob.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

    await page.getByLabel('Mode').selectOption('Direct')
    await page.getByRole('link', { name: 'Manage events' }).click()
    await expect(page).toHaveURL(home)
    await setUp(page).click()
    await expect(page).toHaveURL(settlement + '/current/Direct')
    await page.getByLabel('Mode').selectOption('Simplified')
    await finalise.click()
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    expect((await page.request.get(api + '/settlements/latest')).status()).toBe(204)

    await finalise.click()
    await addEvent(bob, 'Taxi', 300000, chiId)
    const conflict = page.waitForResponse((response) =>
      response.url().endsWith(api + '/settlements/finalise'),
    )
    await save.click()
    expect((await conflict).status()).toBe(409)
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Included events (3)', { exact: true })).toBeVisible()
    expect((await page.request.get(api + '/settlements/latest')).status()).toBe(204)

    await finalise.click()
    await save.click()
    await expect(page).toHaveURL(settlement + '/latest')
    const saved = await (await page.request.get(api + '/settlements/latest')).json()
    expect(saved.preview.mode).toBe('Simplified')
    expect(saved.preview.includedEventIds).toHaveLength(3)
    await page.goto(home)
    for (const title of ['Lunch', 'Coffee', 'Taxi'])
      await expect(page.getByRole('checkbox', { name: title })).toBeChecked()
    await setUp(page).click()
    await expect(page).toHaveURL(settlement + '/latest')
    await page.getByRole('link', { name: 'Current' }).click()
    await expect(finalise).toBeDisabled()

    await addEvent(bob, 'Train', 300000, chiId)
    await page.goto(home)
    await setUp(page).click()
    await expect(page).toHaveURL(settlement + '/current/Simplified')
    await expect(page.getByText(/100\.000/)).toHaveCount(2)
    await page.getByRole('link', { name: 'Latest saved' }).click()
    await expect(page.getByText('Included events (3)', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Current' }).click()
    await page.getByLabel('Mode').selectOption('Direct')
    await finalise.click()
    await expect(dialog).toContainText(/replace/i)
    await save.click()
    await expect(page).toHaveURL(settlement + '/latest')
    const replacement = await (await page.request.get(api + '/settlements/latest')).json()
    expect(replacement.preview.mode).toBe('Direct')
    expect(replacement.events.map((event: { title: string }) => event.title)).toEqual(['Train'])
    await expect(page.getByText('Included events (1)', { exact: true })).toBeVisible()
  } finally {
    await bob.close()
  }
})

test('balance breakdown preserves live and saved member context across sessions', async ({
  page,
  browser,
}) => {
  const groupId = await create(page, 'Breakdown ' + Date.now())
  const home = baseURL + '/g/' + groupId
  const api = '/groups/' + groupId
  const members: { id: number; name: string }[] = await (
    await page.request.get(api + '/members')
  ).json()
  const aliceId = members.find((member) => member.name === 'Alice')!.id
  const bobId = members.find((member) => member.name === 'Bob')!.id
  const { token } = await (await page.request.get('/api/auth/csrf')).json()
  const headers = { 'X-CSRF-TOKEN': token }

  async function addEvent(title: string, date: string, total: number, payer: number) {
    const response = await page.request.post(api + '/events', {
      headers,
      data: {
        title,
        date,
        total,
        split: 'Equal',
        payments: [{ memberId: payer, amount: total }],
        participants: members.map(({ id }) => ({ memberId: id })),
      },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).id as number
  }

  async function saveResult() {
    const { mode, previewVersion } = await (await page.request.get(api + '/settlements')).json()
    const response = await page.request.post(api + '/settlements/finalise', {
      headers,
      data: { mode, previewVersion },
    })
    expect(response.ok()).toBeTruthy()
  }

  await addEvent('Dinner', '2026-12-10', 900000, aliceId)
  const tickets = await addEvent('Tickets', '2026-12-09', 120000, bobId)
  await page.getByRole('link', { name: '3 members' }).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Bob' })
    .getByRole('button', { name: 'Invite', exact: true })
    .click()
  const invitation = await page.getByLabel('Private link').inputValue()
  const bob = await browser.newPage({ ignoreHTTPSErrors: true })

  try {
    await bob.goto(invitation)
    await bob.getByText('Sign in or continue as guest').click()
    await guest(bob, 'Bob')
    await bob.getByText('Join as Bob').click()
    await expect(bob).toHaveURL(home)
    const openBreakdown = bob.getByRole('link', { name: 'See breakdown' })
    await openBreakdown.focus()
    await bob.keyboard.press('Enter')
    const current = home + '/breakdown/current/Simplified/' + bobId
    await expect(bob).toHaveURL(current)
    const rows = bob.getByRole('link', { name: /Tickets|Dinner/ })
    await expect(rows).toHaveText([/Tickets.*80[.,]000/s, /Dinner.*300[.,]000/s])
    await expect(rows.first()).toHaveAccessibleName(/Positive 80[.,]000/)
    await expect(rows.last()).toHaveAccessibleName(/Negative 300[.,]000/)
    await expect(rows.last()).toContainText(/220[.,]000/)
    await rows.first().click()
    await expect(bob).toHaveURL(home + '/events/' + tickets)
    await expect(bob.getByRole('heading', { name: 'Balance change for Bob' })).toBeVisible()
    await expect(bob.getByText(/40[.,]000/).first()).toBeVisible()
    await bob.goBack()
    await expect(bob).toHaveURL(current)
    await bob.getByRole('link', { name: 'See transfers' }).click()
    await expect(bob).toHaveURL(home + '/settle/current/Simplified')

    await saveResult()
    await bob.goto(current)
    await expect(bob.getByText('No events affect this member.', { exact: true })).toBeVisible()
    await expect(rows).toHaveCount(0)
    await bob.goto(home + '/settle/latest')
    await bob.getByRole('link', { name: 'My breakdown', exact: true }).click()
    const saved = home + '/breakdown/latest/' + bobId
    await expect(bob).toHaveURL(saved)
    await expect(rows.last()).toContainText(/220[.,]000/)

    const reopen = await page.request.patch(api + '/events/' + tickets + '/accounting', {
      headers,
      data: { isAccountedFor: false },
    })
    expect(reopen.ok()).toBeTruthy()
    expect((await page.request.delete(api + '/events/' + tickets, { headers })).ok()).toBeTruthy()
    const rename = await page.request.patch(api + '/members/' + aliceId, {
      headers,
      data: { name: 'Alice renamed' },
    })
    expect(rename.ok()).toBeTruthy()
    const liveDetailRequests: string[] = []
    bob.on('request', (request) => {
      if (request.url().endsWith(api + '/events/' + tickets)) liveDetailRequests.push(request.url())
    })
    await rows.first().click()
    await expect(bob).toHaveURL(saved + '/events/' + tickets)
    await expect(bob.getByRole('heading', { name: 'Tickets', exact: true })).toBeVisible()
    await expect(bob.getByRole('heading', { name: 'Balance change for Bob' })).toBeVisible()
    await expect(bob.getByText(/120[.,]000/).first()).toBeVisible()
    await expect(bob.getByText('Alice', { exact: true }).first()).toBeVisible()
    await expect(bob.getByText('Alice renamed', { exact: true })).toHaveCount(0)
    await expect(bob.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0)
    expect(liveDetailRequests).toEqual([])
    for (const width of [360, 1280]) {
      await bob.setViewportSize({ width, height: 850 })
      for (const lang of ['vi', 'en']) {
        await bob.locator('.gp-header select').selectOption(lang)
        await expect(bob.locator('html')).toHaveAttribute('lang', lang)
        await expect(bob.getByRole('heading', { name: 'Tickets', exact: true })).toBeVisible()
        expect(await bob.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
      }
    }

    await addEvent('Taxi', '2026-12-11', 300000, aliceId)
    await saveResult()
    await bob.reload()
    await expect(bob.getByRole('alert')).toContainText(/replac|newer/i)
    await bob.getByRole('link', { name: /Open (the )?latest/ }).click()
    await expect(bob).toHaveURL(saved)
    await expect(bob.getByRole('link', { name: /Taxi/ })).toBeVisible()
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
    data: { name: 'USD ' + id, currency: 'VND', memberNames: ['Bob'] },
  })
  expect(usd.ok()).toBeTruthy()
  const second = await usd.json()
  const secondPath = '/groups/' + second.id
  const pair = await (await page.request.get(secondPath + '/members')).json()
  const rate = {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    decimalPlaces: 2,
    quantity: 1,
    vndRate: 26000,
  }
  expect(
    (
      await page.request.put(secondPath + '/currencies/USD', {
        headers,
        data: { replacement: rate },
      })
    ).ok(),
  ).toBeTruthy()
  const refund = await page.request.post(secondPath + '/events', {
    headers,
    data: {
      rate,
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
  await expect(page.getByText(/786\.500/)).toHaveCount(2)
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

test('foreign expense retains the saved rate after removal', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const id = await create(page, 'Rate test ' + Date.now())
  const home = '/g/' + id
  await page.getByRole('link', { name: 'Group settings' }).click()
  await page.getByRole('button', { name: /Add currency/ }).click()
  await page.getByLabel('Search currencies').fill('THB')
  await page.getByLabel('Standard currencies').selectOption('THB')
  await page.getByLabel('Value in VND').fill('750.5')
  await page.getByRole('button', { name: 'Save rate' }).click()
  await expect(page.getByRole('button', { name: 'Edit THB' })).toBeVisible()
  await page.goto(home + '/events/new')
  await page.getByLabel('Expense currency').selectOption('THB')
  await page.getByLabel('Event name').fill('Noodles')
  await page.getByLabel('Total · THB').fill('100')
  await expect(page.getByText(/≈ 75\.050/)).toBeVisible()
  await page.getByLabel('Add discount or extra charges').check()
  await page.getByLabel('Original subtotal', { exact: true }).fill('125')
  await page.getByRole('button', { name: 'Save event' }).click()
  await expect(page.getByText('100.00 THB')).toBeVisible()
  await page.getByRole('link', { name: 'Group settings' }).click()
  await page.getByRole('button', { name: 'Remove THB' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByRole('button', { name: /Add currency/ })).toBeVisible()
  await page.goto(home)
  await page.getByText('Noodles').click()
  await expect(page.getByText(/1 THB = 750,5/)).toBeVisible()
  await page.getByRole('link', { name: /Edit/ }).click()
  await expect(page.getByLabel('Expense currency')).toBeDisabled()
  await expect(page.getByLabel('Final total · THB')).toHaveValue('100.00 THB')
  await expect(page.getByRole('button', { name: 'Save event' })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
