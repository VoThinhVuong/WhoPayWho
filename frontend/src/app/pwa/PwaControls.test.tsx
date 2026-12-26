import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import '@/shared/i18n'
import { startBrowserFeatures } from './browser'
import { InstallationHelp } from './PwaControls'

it('offers a one-use install prompt and hides installation controls when standalone', async () => {
  const displayMode = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => displayMode)
  try {
    startBrowserFeatures()
    const user = userEvent.setup()
    render(<InstallationHelp />)
    await user.click(screen.getByText('Install WhoPayWho'))
    expect(screen.getByText(/look for an Install option/i)).toBeVisible()

    const prompt = vi.fn().mockResolvedValue(undefined)
    const install = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    })
    act(() => {
      window.dispatchEvent(install)
    })
    expect(install.defaultPrevented).toBe(true)
    await user.click(screen.getByRole('button', { name: /^Install$/ }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.getByText(/look for an Install option/i)).toBeVisible()

    displayMode.matches = true
    act(() => {
      displayMode.dispatchEvent(new Event('change'))
    })
    expect(screen.queryByText('Install WhoPayWho')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
