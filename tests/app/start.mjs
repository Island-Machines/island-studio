// Opens the real window with an empty home folder of its own, so that it never touches your projects.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
/** Set it to try a finished app, such as dist/linux-unpacked/island-studio */
const packed = process.env.ISLAND_STUDIO_APP

/** Starts Studio and gives back its address for tests, as soon as the page is there. */
async function start(home, card) {
  const flags = ['--remote-debugging-port=0']
  // Test machines have no graphics card, except for the Macs. With this the processor plays one.
  if (card && process.platform !== 'darwin') flags.push('--use-angle=swiftshader')
  // They often forbid the sandbox, too.
  if (process.platform === 'linux') flags.push('--ozone-platform=x11', '--no-sandbox')
  if (!packed) flags.push(root)
  const app = spawn(packed ?? (await import('electron')).default, flags, {
    env: { ...process.env, ISLAND_STUDIO_HOME: home, WAYLAND_DISPLAY: '' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let said = ''
  app.stderr.on('data', (d) => (said += d))
  for (let tries = 0; tries < 600; tries++) {
    const address = /DevTools listening on ws:\/\/(\S+?)\//.exec(said)?.[1]
    // Electron's own way for tests connects while the page is still loading, and on Windows that hangs.
    const pages = address && (await (await fetch(`http://${address}/json/list`)).json())
    if (pages?.some((p) => p.title === 'Island Studio')) return { app, address: `http://${address}` }
    if (app.exitCode !== null) break
    await sleep(100)
  }
  app.kill()
  throw new Error(`Studio did not start.\n${said}`)
}

/**
 * Gives the window to `work` and closes it afterwards. Throws when the page reports a mistake.
 * With `card` the robot is drawn as on a computer with a graphics card, and without it in the light way.
 */
export async function studio(work, { width = 1440, height = 900, card = false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'island-studio-'))
  const { app, address } = await start(home, card)
  const ended = once(app, 'exit')
  const mistakes = []
  try {
    const browser = await chromium.connectOverCDP(address)
    const page = browser.contexts()[0].pages()[0]
    page.setDefaultTimeout(20_000)
    await page.emulateMedia({ colorScheme: null }) // light or dark, as Studio says
    page.on('pageerror', (e) => mistakes.push(e.stack ?? e.message))
    await page.evaluate(([w, h]) => window.resizeTo(w, h), [width, height])
    await page.waitForSelector('.rail')
    await work(page).catch(async (e) => {
      await page.screenshot({ path: join(root, 'test-results/app.png') }).catch(() => {})
      throw e
    })
    if (mistakes.length) throw new Error(mistakes.join('\n'))
    // Looks for the window once more: a page that broke down has a new one in its place.
    const now = (await chromium.connectOverCDP(address)).contexts()[0].pages()[0]
    await now.waitForSelector('.rail')
    await now.evaluate(() => window.close())
    await Promise.race([
      ended,
      sleep(10_000, null, { ref: false }).then(() => Promise.reject(new Error('Studio did not close.'))),
    ])
  } finally {
    app.kill()
    await ended
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
/** Makes a project and opens it. */
export async function project(page, project, files) {
  await page.evaluate(
    ([p, f]) => window.island.call('createProject', p, f),
    [{ packs: {}, robot: 'luma-1/luma-1', ...project }, files],
  )
  await page.click('.rail >> text=Learn')
  await page.click('.rail >> text=Home')
  await page.click(`.list-main:has(strong:text-is("${project.name}"))`)
  await page.waitForSelector('.program')
}
