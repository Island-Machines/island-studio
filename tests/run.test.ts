// Run and Stop when things take their time. The other side answers when the test says so.
import { beforeEach, expect, test, vi } from 'vitest'
import type { Info, Open, Sketch } from '../src/shared/api.ts'
import { all, program } from './helpers.ts'

let answer: (value: unknown) => void
let refuse: (why: Error) => void
let changed: Open
let slow = '' // this step takes until the test answers
const EMPTY = 'void setup() {}\nvoid loop() {}\n'
const lab = { id: 'lab', name: 'Luma', host: '10.0.0.2', port: 22, user: 'ada', saved: true }
const info = { settings: { computers: [lab] } } as Info
const asked: string[] = []
const sent: string[] = [] // the programs for the board
const close = vi.fn()
vi.stubGlobal('window', {
  close,
  island: {
    on() {},
    call: (name: string, sketch?: Sketch) => {
      asked.push(name)
      if (name === 'upload') sent.push(sketch!.files['main.ino'])
      if (name === 'arduino') return Promise.resolve({ version: '1' })
      if (name === 'openProject') return Promise.resolve(changed)
      return ['compile', 'installCore', 'emergencyStop', slow].includes(name)
        ? new Promise((done, no) => ((answer = done), (refuse = no)))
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
const { check, emergency, leave, prepare, run, stop } = await import('../src/ui/run.ts')
const { changeBoard, openProject } = await import('../src/ui/projects.ts')
const { get, set } = await import('../src/ui/store.ts')
beforeEach(() => {
  asked.length = sent.length = 0
  const project = { format: 1, name: 'x', board: 'boards/uno', mode: 'code', parts: [], packs: {} } as const
  set({
    all,
    open: { path: '/x', project: { ...project, parts: [], packs: {} }, files: { 'main.ino': '' } },
    ports: [{ address: 'COM1', boards: [] }],
    target: 'port:COM1',
    phase: 'idle',
  })
})

test('Stop right after Run ends what the board did before', async () => {
  const done = run()
  await stop()
  await done
  expect(sent).toEqual([EMPTY])
  expect(get().phase).toBe('idle')
})
test('Stop right after Run ends what the board did before, also when a block has a mistake', async () => {
  const open = get().open!
  const files = { 'program.blocks.json': JSON.stringify(program([{ type: 'other/thing', id: 'x' }])) }
  set({ open: { ...open, project: { ...open.project, mode: 'blocks' }, files } })
  const done = run()
  await stop()
  await done
  expect(get().problems).toHaveLength(1)
  expect(sent).toEqual([EMPTY])
  expect(get().phase).toBe('idle')
})
test.for([
  ['is still being compiled', 'upload', () => answer({ ok: true, problems: [] })], // it never leaves, so no address
  ['has a mistake', 'upload', () => answer({ ok: false, problems: [{ message: 'A mistake' }] })],
  ['needs a library and there is no internet', 'upload', () => refuse(new Error('No internet'))],
  ['has just arrived', 'openMonitor', () => answer(undefined)],
] as const)('Stop ends what the board does, also when the new program %s', async ([, step, goOn]) => {
  slow = step
  const done = run()
  await vi.waitFor(() => expect(asked).toContain(step))
  slow = ''
  const stopped = stop()
  goOn()
  await Promise.all([done, stopped])
  expect(asked).toContain('cancelStart')
  expect(sent).toEqual(['', EMPTY])
  expect(get()).toMatchObject({ phase: 'idle', target: 'port:COM1' })
})
test.for([
  ['closes when the board has its empty program', true, 1],
  ['stays open when the board could not be stopped', false, 0],
] as const)('a window that somebody closes right after Stop %s', async ([, ok, closed]) => {
  close.mockClear()
  slow = 'upload'
  const stopped = stop()
  await vi.waitFor(() => expect(asked).toContain('upload'))
  slow = ''
  const preventDefault = vi.fn()
  leave({ preventDefault } as unknown as BeforeUnloadEvent)
  expect(preventDefault).toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
  answer({ ok, problems: [], port: 'COM1' })
  await stopped
  expect(close).toHaveBeenCalledTimes(closed)
})
test('Stop counts while Studio still connects to a computer', async () => {
  set({ info, target: 'pc:lab' })
  slow = 'runOnComputer'
  const done = run()
  await vi.waitFor(() => expect(asked).toContain('runOnComputer'))
  slow = ''
  await stop()
  expect(asked.at(-1)).toBe('cancelStart')
  answer(undefined)
  await done
  expect(get().phase).toBe('stopping') // until it hears that the program has ended
})
// Stop has to know which board runs the program. And what is chosen for the old board may not understand the new one.
test('a project gets another board only when nothing runs, and then begins in the simulator', () => {
  const now = () => [get().open!.project.board, get().target]
  const both = (work: () => void) => {
    set({ phase: 'running' })
    const before = now()
    work()
    expect(now()).toEqual(before)
    set({ phase: 'idle' })
    work()
  }
  both(() => changeBoard('boards/mega'))
  expect(now()).toEqual(['boards/mega', 'sim'])
  both(get().notes.at(-1)!.act!.run) // Undo
  expect(now()).toEqual(['boards/uno', 'port:COM1'])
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
test('the emergency stop ends the program at once, and does not keep quiet while it is on its way', async () => {
  vi.useFakeTimers()
  set({ info, target: 'pc:lab', phase: 'running' })
  void emergency()
  await vi.waitFor(() => expect(asked).toEqual(expect.arrayContaining(['emergencyStop', 'stopComputer'])))
  expect(get().notes.at(-1)!.text).toBe('The emergency stop is on its way.')
  vi.advanceTimersByTime(3000)
  expect(get().notes.at(-1)!.text).toBe('Luma-1 has not answered yet. Use the switch at the robot.')
})
