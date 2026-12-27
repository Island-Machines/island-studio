// Run and Stop when things take their time. The other side answers when the test says so.
import { beforeEach, expect, test, vi } from 'vitest'
import type { Open } from '../src/shared/api.ts'
import { all } from './helpers.ts'

let answer: (value: unknown) => void
let changed: Open
const asked: string[] = []
vi.stubGlobal('window', {
  island: {
    on() {},
    call: (name: string) => {
      asked.push(name)
      if (name === 'arduino') return Promise.resolve({ version: '1' })
      if (name === 'openProject') return Promise.resolve(changed)
      return ['compile', 'installCore'].includes(name)
        ? new Promise((done) => (answer = done))
        : Promise.resolve({ ok: true, problems: [], port: 'COM1' })
    },
  },
})
vi.stubGlobal(
  'Worker',
  class {
    postMessage() {}
    terminate() {}
  },
)
const { check, prepare, stop } = await import('../src/ui/run.ts')
const { openProject } = await import('../src/ui/projects.ts')
const { get, set } = await import('../src/ui/store.ts')
beforeEach(() => {
  asked.length = 0
  const project = { format: 1, name: 'x', board: 'boards/uno', mode: 'code', parts: [], packs: {} } as const
  set({
    all,
    open: { path: '/x', project: { ...project, parts: [], packs: {} }, files: { 'main.ino': '' } },
    ports: [{ address: 'COM1', boards: [] }],
    target: 'port:COM1',
    phase: 'idle',
  })
})

test('Stop ends the waiting for the compiler', async () => {
  const done = check()
  await vi.waitFor(() => expect(asked).toContain('compile'))
  await stop()
  answer({ ok: true, hex: ':', problems: [] })
  await done
  expect(get().phase).toBe('idle')
  expect(asked).not.toContain('upload')
})
test('tools that arrive late do not end the program that runs by then', async () => {
  set({ target: 'sim' })
  const done = prepare()
  await vi.waitFor(() => expect(asked).toContain('installCore'))
  await stop()
  set({ phase: 'running' })
  answer(undefined)
  await done
  expect(get().phase).toBe('running')
})
test('Home opens a project as it is on the disk now, but leaves a program that runs alone', async () => {
  const open = get().open!
  changed = { ...open, files: { 'main.ino': '// from another editor' } }
  await openProject('/x')
  expect(get().open!.files['main.ino']).toBe('// from another editor')
  changed = open
  set({ phase: 'running' })
  await openProject('/x')
  expect(get().open!.files['main.ino']).toBe('// from another editor')
  expect(get().phase).toBe('running')
})
