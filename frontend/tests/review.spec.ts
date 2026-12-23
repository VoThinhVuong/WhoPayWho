import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

for (const width of [320, 390, 1280]) {
  test('offline screens fit a ' + width + 'px viewport', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (/^https?:/.test(request.url())) errors.push(request.url())
    })
    await page.setViewportSize({ width, height: 850 })
    await page.goto(pathToFileURL('dist/review.html').href)
    const screen = page.getByLabel('Sample screen')
    for (const view of ['login', 'groups', 'detail', 'add', 'settle', 'breakdown']) {
      await screen.selectOption(view)
      await expect(screen).toHaveValue(view)
      await expect(page.locator('h1')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(overflow, view).toBe(0)
      if (view === 'login') {
        await expect(page.getByLabel('Username')).toHaveAttribute('readonly', '')
        await page.screenshot({ path: 'dist/social-' + width + '.png', fullPage: true })
      }
    }
    expect(errors).toEqual([])
  })
}
