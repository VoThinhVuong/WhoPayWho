import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { build } from 'vite'

const group = {
  id: 42,
  name: 'Private fixture outing',
  currency: 'VND',
  currencyLocked: true,
  isCreator: true,
  myMembershipId: 1,
  mode: 'Direct',
  requiresReconciliation: false,
}
const account = { id: 12, name: 'Private fixture Alice', kind: 'Registered' }
const members = [
  { id: 1, name: account.name, isCreator: true },
  { id: 2, name: 'Private fixture Bob' },
]
const eventsPath = '/groups/42/events'
const mime = {
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}

export async function runPwaTests(args) {
  const dist = await mkdtemp(join(tmpdir(), 'wpw-pwa-browser-'))
  let release = 'a'
  let failWorker = false
  let holdSave = false
  let finishSave
  let writes = 0
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname
    const json = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    if (pathname === '/_test/state') return json({ writes })
    if (pathname === '/_test/release' && req.method === 'POST') {
      release = 'b'
      return json(null)
    }
    if (pathname === '/_test/fail-worker' && req.method === 'POST') {
      failWorker = !failWorker
      return json(null)
    }
    if (pathname === '/_test/hold-save' && req.method === 'POST') {
      holdSave = !holdSave
      if (!holdSave) finishSave?.()
      return json(null)
    }
    if (pathname === '/api/auth/me') return json(account)
    if (pathname === '/api/auth/csrf') return json({ token: 'private-fixture-csrf' })
    if (pathname === '/api/dashboard')
      return json({ groups: [], groupsPendingReview: [], totals: [] })
    if (pathname === '/groups/42') return json(group)
    if (pathname === '/groups/42/members') return json(members)
    if (pathname === '/groups/42/balances') return json([])
    if (pathname === eventsPath + '/preview') {
      return json({ members: [{ memberId: 1, paid: 100, share: 50, net: 50 }] })
    }
    if (pathname === eventsPath) {
      if (req.method === 'GET') return json([])
      if (req.method === 'POST') {
        writes += 1
        req.resume()
        if (holdSave)
          await new Promise((done) => {
            finishSave = done
          })
        return json({ id: 3 }, 201)
      }
    }
    if (/^\/(?:api|groups)(?:\/|$)/.test(pathname)) {
      return json({ detail: 'fixture API failure' }, 403)
    }
    if (pathname === '/sw.js' && failWorker) {
      res.writeHead(503).end()
      return
    }
    const route = pathname.slice(1)
    const file = extname(pathname) ? route : 'index.html'
    try {
      const contents = await readFile(join(dist, release, file))
      res
        .writeHead(200, {
          'Content-Type': mime[extname(file)] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        .end(contents)
    } catch {
      res.writeHead(404).end()
    }
  })
  try {
    for (const version of ['a', 'b']) {
      await build({
        envFile: false,
        logLevel: 'warn',
        build: { outDir: join(dist, version), emptyOutDir: false },
        plugins: [
          {
            name: 'test-release',
            transformIndexHtml: () => [
              {
                tag: 'meta',
                attrs: { name: 'wpw-test-release', content: version },
                injectTo: 'head',
              },
            ],
          },
        ],
      })
    }
    await new Promise((ready, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', ready)
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    const tests = spawn(
      process.execPath,
      [
        'node_modules/@playwright/test/cli.js',
        'test',
        'pwa-update.spec.ts',
        ...args.filter((arg) => arg !== '--pwa-update'),
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, WPW_PWA_TEST_ORIGIN: origin },
      },
    )
    return await new Promise((done, reject) => {
      tests.once('error', reject)
      tests.once('exit', (code) => done(code ?? 1))
    })
  } finally {
    finishSave?.()
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
    await rm(dist, { recursive: true, force: true })
  }
}
