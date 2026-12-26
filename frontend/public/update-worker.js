// The waiting worker can enumerate clients, including tabs that cannot answer yet.
let preparing = false

async function appClients() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return clients.filter((client) => new URL(client.url).pathname !== '/review.html')
}

function prepare(client) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    function finish(ready) {
      clearTimeout(timer)
      port1.close()
      resolve(ready)
    }
    const timer = setTimeout(() => finish(false), 1500)
    port1.onmessage = ({ data }) => finish(data === 'ready')
    try {
      client.postMessage({ type: 'who-pay-who:prepare' }, [port2])
    } catch {
      finish(false)
    }
  })
}

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'who-pay-who:apply' || !event.ports[0]) return
  const reply = event.ports[0]
  if (preparing) {
    reply.postMessage('checking')
    return
  }

  preparing = true
  event.waitUntil((async () => {
    let clients = []
    let activated = false
    try {
      clients = await appClients()
      const approvals = await Promise.all(clients.map(prepare))
      const checked = new Set(clients.map(({ id }) => id))
      if (
        approvals.every(Boolean) &&
        clients.some(({ id }) => id === event.source?.id) &&
        (await appClients()).every(({ id }) => checked.has(id))
      ) {
        await self.skipWaiting()
        activated = true
      }
    } finally {
      if (!activated) {
        for (const client of clients) client.postMessage({ type: 'who-pay-who:release' })
      }
      reply.postMessage(activated ? 'activating' : 'blocked')
      preparing = activated
    }
  })())
})
