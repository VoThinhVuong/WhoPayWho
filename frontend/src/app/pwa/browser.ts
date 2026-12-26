import { hasBlockedWork } from './updateBlockers'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type UpdateState = 'idle' | 'checking' | 'localWork' | 'blocked'

let state = {
  installPrompt: null as InstallPrompt | null,
  standalone: false,
  updateReady: false,
  deferred: false,
  updateState: 'idle' as UpdateState,
  prepared: false,
}

const listeners = new Set<() => void>()
let registration: ServiceWorkerRegistration | undefined
let releaseTimer: ReturnType<typeof setTimeout> | undefined
let preparedBy: MessageEvent['source']

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function browserState() {
  return state
}

function publish(changes: Partial<typeof state>) {
  state = { ...state, ...changes }
  listeners.forEach((listener) => listener())
}

export function deferUpdate() {
  publish({ deferred: true, updateState: 'idle' })
}

function setPrepared(worker: MessageEvent['source'] = null) {
  clearTimeout(releaseTimer)
  preparedBy = worker
  // Set synchronously so a tab cannot start an action between the reply and render.
  const content = document.getElementById('app-content')
  if (content) content.inert = Boolean(worker)
  publish({ prepared: Boolean(worker) })
  if (worker) releaseTimer = setTimeout(() => setPrepared(), 5500)
}

export function requestUpdate() {
  const worker = registration?.waiting
  if (!worker || state.updateState === 'checking') return
  if (hasBlockedWork()) {
    publish({ updateState: 'localWork' })
    return
  }

  publish({ updateState: 'checking' })
  const { port1, port2 } = new MessageChannel()
  const timeout = setTimeout(() => finish('blocked'), 4500)
  function finish(result: string) {
    clearTimeout(timeout)
    port1.close()
    if (result === 'blocked') publish({ updateState: 'blocked' })
  }
  port1.onmessage = ({ data }) => {
    if (data !== 'checking') finish(data)
  }
  try {
    worker.postMessage({ type: 'who-pay-who:apply' }, [port2])
  } catch {
    finish('blocked')
  }
}

export async function offerInstallation() {
  const prompt = state.installPrompt
  if (!prompt) return
  publish({ installPrompt: null })
  try {
    await prompt.prompt()
    await prompt.userChoice
  } catch {
    // The browser can invalidate its one-use prompt.
  }
}

export function startBrowserFeatures() {
  const displayMode = window.matchMedia('(display-mode: standalone)')
  const refreshDisplayMode = () =>
    publish({
      standalone:
        displayMode.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    })
  refreshDisplayMode()
  displayMode.addEventListener('change', refreshDisplayMode)
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    publish({ installPrompt: event as InstallPrompt })
  })
  window.addEventListener('appinstalled', () => publish({ installPrompt: null, standalone: true }))

  if (!('serviceWorker' in navigator)) return
  const serviceWorker = navigator.serviceWorker
  let hadController = Boolean(serviceWorker.controller)
  let reloading = false
  serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && serviceWorker.controller && !reloading) {
      reloading = true
      window.location.reload()
    }
    hadController ||= Boolean(serviceWorker.controller)
  })
  serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'who-pay-who:release' && event.source === preparedBy) {
      setPrepared()
    }
    if (event.data?.type !== 'who-pay-who:prepare' || event.source !== registration?.waiting) return
    const ready = Boolean(document.getElementById('app-content')) && !hasBlockedWork()
    if (ready) setPrepared(event.source)
    event.ports[0]?.postMessage(ready ? 'ready' : 'busy')
  })

  void serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((registered) => {
      registration = registered
      function notifyWaiting() {
        if (registered.waiting && serviceWorker.controller) {
          publish({ updateReady: true, deferred: false, updateState: 'idle' })
        }
      }
      registered.addEventListener('updatefound', followInstallation)
      function followInstallation() {
        const installing = registered.installing
        installing?.addEventListener('statechange', notifyWaiting)
      }
      followInstallation()
      notifyWaiting()
      window.addEventListener('focus', () => {
        void registered.update().catch(() => {})
      })
    })
    .catch(() => {
      // The same app is available online if registration fails.
    })
}
