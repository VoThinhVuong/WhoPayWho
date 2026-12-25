import { expect, test, type Page } from '@playwright/test'

const baseURL = process.env.WPW_TEST_ORIGIN
test.skip(!baseURL, 'Set WPW_TEST_ORIGIN to an isolated running app')
test.use({ baseURL, ignoreHTTPSErrors: true })

async function guest(page: Page, name: string) {
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByLabel('Display name').fill(name)
  await page.getByRole('button', { name: 'Start guest session' }).click()
}

test('creator upgrades and a second browser claims a guest exactly once', async ({
  page,
  browser,
}) => {
  const id = Date.now()
  await page.goto('/')
  await guest(page, 'Alice')
  await page.getByText('My groups and invitations').click()
  await page.getByLabel('Group name').fill('Trip ' + id)
  await page.getByText('Create group').click()
  await page.getByLabel('Guest name').fill('Bob')
  await page.getByText('Add guest').click()
  await expect(page.getByRole('button', { name: 'Invite', exact: true })).toBeVisible()
  await page.getByText('Back to account').click()
  await page.getByText('Secure my account with a password').click()
  await page.getByLabel('Username').fill('alice' + id)
  await page.getByLabel('New password').fill('browser test password')
  await page.getByText('Save login').click()
  await expect(page.getByText('Save login')).toHaveCount(0)
  await page.getByText('My groups and invitations').click()
  await page.getByText('Manage invitations').click()
  await page.getByRole('button', { name: 'Invite', exact: true }).click()
  await expect(page.locator('.invite-qr svg')).toBeVisible()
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
    await expect(bob.getByText(/You joined as Bob/)).toBeVisible()
    await bob.goto(baseURL + '/my-groups')
    await expect(bob.getByText('Trip ' + id)).toBeVisible()
    await expect(bob.getByText('Manage invitations')).toHaveCount(0)
    await bob.goto(url)
    await expect(bob.getByRole('alert')).toContainText('unavailable')
  } finally {
    await bob.close()
  }
})
