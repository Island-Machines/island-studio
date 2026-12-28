// A robot that is not there: an SSH server on this computer, with a stand-in for the movement program of Luma-1.
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import ssh from 'ssh2'

const standIns = fileURLToPath(new URL('.', import.meta.url))
const robotEnv = (home: string) => ({
  ...process.env,
  HOME: home,
  PYTHONPATH: standIns,
  PYTHONDONTWRITEBYTECODE: '1',
  ISLAND_MOVEMENT: join(standIns, 'movement'),
  ISLAND_LUMA_STATE: join(home, 'state.json'),
})
/** The user is "ada", the password is "secret". */
const robotServer = (env: NodeJS.ProcessEnv) =>
  new ssh.Server({ hostKeys: [ssh.utils.generateKeyPairSync('ed25519').private] }, (client: ssh.Connection) =>
    client
      .on('error', () => {})
      .on('authentication', (c) =>
        c.method === 'password' && c.username === 'ada' && c.password === 'secret'
          ? c.accept()
          : c.reject(['password']),
      )
      .on('session', (accept) =>
        accept().on('exec', (accept, _, { command }) => {
          const ch = accept()
          const p = spawn('/bin/sh', ['-c', command], { env })
          ch.pipe(p.stdin).on('error', () => {})
          p.stdout.pipe(ch, { end: false })
          p.stderr.pipe(ch.stderr, { end: false })
          ch.on('close', () => (p.stdout.destroy(), p.stderr.destroy())) // nobody listens any more
          p.on('close', (code) => {
            ch.exit(code ?? 1)
            ch.end()
          })
        }),
      ),
  )
export async function until(true_: () => boolean, seconds = 30) {
  for (const end = Date.now() + seconds * 1000; !true_(); await sleep(10))
    if (Date.now() > end) throw new Error(`This never came true: ${true_}`)
}

/** The computer of Luma-1. With `awake` the robot has just stood up, and its owner allows movement. */
export async function robot(awake: boolean) {
  const home = mkdtempSync(join(tmpdir(), 'island-'))
  const env = robotEnv(home)
  const server = robotServer(env)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const read = (name: string) => (existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf8') : '')
  let body: ChildProcess | undefined
  /** Somebody lets it stand up, also once more after it has folded down. */
  const stand = async () => {
    body = spawn('python3', ['-m', 'movement', 'service'], { env, cwd: standIns, stdio: 'inherit' })
    await until(() => !!read('state.json') && state().running)
  }
  const state = () => JSON.parse(read('state.json')) as { running: boolean; state: string; phase: string }
  if (awake) {
    mkdirSync(join(home, '.island-studio'))
    writeFileSync(join(home, '.island-studio/allow-movement'), '')
    await stand()
  }
  return {
    home,
    read,
    port: (server.address() as AddressInfo).port,
    state,
    stand,
    close() {
      body?.kill('SIGKILL')
      server.close()
      rmSync(home, { recursive: true, force: true })
    },
  }
}
