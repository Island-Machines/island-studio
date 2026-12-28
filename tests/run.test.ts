// Run and Stop when things take their time. The other side answers when the test says so.
import { beforeEach, expect, test, vi } from 'vitest'
import type { Info, Open } from '../src/shared/api.ts'
import { all, program } from './helpers.ts'

let answer: (value: unknown) => void
let changed: Open
let slow = '' // this step takes until the test answers
const lab = { id: 'lab', name: 'Luma', host: '10.0.0.2', port: 22, user: 'ada', saved: true }
const asked: string[] = []
vi.stubGlobal('window', {
  island: {
    on() {},
    call: (name: string) => {
      asked.push(name)
      if (name === 'openProject') return Promise.resolve(changed)
      return name === slow ? new Promise((done) => (answer = done)) : Promise.resolve()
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
const { emergency, run, stop } = await import('../src/ui/run.ts')
const { openProject } = await import('../src/ui/projects.ts')
const { get, set } = await import('../src/ui/store.ts')
beforeEach(() => {
  asked.length = 0
  slow = ''
  set({
    all,
    info: { settings: { computers: [lab] } } as Info,
    open: {
      path: '/x',
      project: { format: 1, name: 'x', robot: 'luma-1/luma-1', mode: 'code', packs: {} },
      files: { 'main.py': '' },
    },
    target: 'pc:lab',
    phase: 'idle',
    problems: [],
  })
})

test('Stop right after Run keeps the program from the robot', async () => {
  const done = run()
  await stop()
  await done
  expect(asked).not.toContain('runOnComputer')
  expect(get().phase).toBe('idle')
})
test('Stop counts while Studio still connects to the robot', async () => {
  slow = 'runOnComputer'
  const done = run()
  await vi.waitFor(() => expect(asked).toContain('runOnComputer'))
  await stop()
  expect(asked.at(-1)).toBe('cancelStart')
  answer(undefined)
  await done
  expect(get().phase).toBe('stopping') // until it hears that the program has ended
})
test('a program with a mistake shows it, and nothing of it reaches the robot', async () => {
  const { open } = get()
  const files = { 'program.blocks.json': JSON.stringify(program([{ type: 'other/thing', id: 'x' }])) }
  set({ open: { ...open!, project: { ...open!.project, mode: 'blocks' }, files } })
  await run()
  expect(get().problems).toMatchObject([{ block: 'x' }])
  expect(asked).not.toContain('runOnComputer')
  expect(get().phase).toBe('idle')
})
test('Home opens a project as it is on the disk now, but leaves a program that runs alone', async () => {
  const open = get().open!
  changed = { ...open, files: { 'main.py': '# from another editor' } }
  await openProject('/x')
  expect(get().open!.files['main.py']).toBe('# from another editor')
  changed = open
  set({ phase: 'running' })
  await openProject('/x')
  expect(get().open!.files['main.py']).toBe('# from another editor')
  expect(get().phase).toBe('running')
})
test('the emergency stop ends the program at once, and does not keep quiet while it is on its way', async () => {
  vi.useFakeTimers()
  slow = 'emergencyStop'
  set({ phase: 'running' })
  void emergency()
  await vi.waitFor(() => expect(asked).toEqual(expect.arrayContaining(['emergencyStop', 'stopComputer'])))
  expect(get().notes.at(-1)!.text).toBe('The emergency stop is on its way.')
  vi.advanceTimersByTime(3000)
  expect(get().notes.at(-1)!.text).toBe('Luma-1 has not answered yet. Use the switch at the robot.')
})
