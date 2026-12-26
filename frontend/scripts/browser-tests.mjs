// Build the real API and frontend, then use an isolated database and loopback ports.
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { build, preview } from 'vite'

const args = process.argv.slice(2)
if (args.includes('--pwa-update')) {
  const { runPwaTests } = await import('./pwa-browser-server.mjs')
  process.exitCode = await runPwaTests(args)
} else {
  await runMembershipTests(args)
}

async function runMembershipTests(args) {
  const cwd = '../backend/src/WhoPayWho.Api'
  const dll = 'bin/Debug/net10.0/WhoPayWho.Api.dll'
  const password = randomUUID()
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
  execFileSync('dotnet', ['build', '--nologo'], { cwd, stdio: 'inherit' })
  await build({ envFile: false })
  await import('./review.mjs')
  const db = docker(
    'run',
    '--rm',
    '-d',
    '-e',
    'POSTGRES_PASSWORD=' + password,
    '-p',
    '127.0.0.1::5432',
    'postgres:18',
  )
  let server, api
  try {
    const port = docker('port', db, '5432/tcp').split(':').at(-1)
    for (let attempt = 0; attempt < 60; attempt++) {
      if (
        docker('exec', db, 'sh', '-c', 'pg_isready -h 127.0.0.1 -U postgres || true').includes(
          'accepting connections',
        )
      )
        break
      await delay(500)
    }
    const env = {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Development',
      DOTNET_ENVIRONMENT: 'Development',
      'Logging__LogLevel__Microsoft.EntityFrameworkCore': 'Warning',
      ConnectionStrings__Default:
        'Host=127.0.0.1;Port=' + port + ';Database=postgres;Username=postgres;Password=' + password,
      'Logging__LogLevel__Microsoft.Hosting.Lifetime': 'Information',
    }
    execFileSync('dotnet', [dll, '--migrate'], { cwd, env, stdio: 'inherit' })
    api = spawn('dotnet', [dll, '--urls', 'http://127.0.0.1:0'], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const timer = setTimeout(() => api.kill(), 60000)
    const origin = await new Promise((resolve, reject) => {
      createInterface({ input: api.stdout }).on('line', (line) => {
        const url = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
        if (url) resolve(url)
      })
      api.once('exit', () => reject(new Error('API did not start')))
    }).finally(() => clearTimeout(timer))
    server = await preview({
      configFile: false,
      envFile: false,
      preview: { host: '127.0.0.1', port: 0, proxy: { '^/(api/|groups(/|$))': origin } },
    })
    const url = 'http://127.0.0.1:' + server.httpServer.address().port
    const tests = spawn(
      process.execPath,
      ['node_modules/@playwright/test/cli.js', 'test', ...args],
      { stdio: 'inherit', env: { ...process.env, WPW_TEST_ORIGIN: url } },
    )
    process.exitCode = await new Promise((resolve) =>
      tests.once('exit', (code) => resolve(code ?? 1)),
    )
  } finally {
    api?.kill()
    docker('stop', '-t', '2', db)
    await server?.close()
  }
}
