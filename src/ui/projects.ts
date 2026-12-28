// Starting, opening and copying projects.
import type { Open } from '../shared/api.ts'
import { type Blocks, generate } from '../shared/generate.ts'
import { held, idle, letGo } from './run.ts'
import { attempt, BLOCKS, call, get, note, save, set, show } from './store.ts'

/** The first program of a new project: small, and it does something you can see at once.
 *  shortcut: only for Luma-1. A second robot needs its own, best in its pack. */
export const starter: Blocks = {
  blocks: {
    blocks: [
      {
        type: 'core/start',
        id: 'start',
        x: 48,
        y: 40,
        next: {
          block: {
            type: 'luma-1/walk',
            inputs: { distance: { shadow: { type: 'math_number', fields: { NUM: 50 } } } },
            next: { block: { type: 'luma-1/wave', fields: { side: '"right"' } } },
          },
        },
      },
    ],
  },
}

export async function start(name: string, robot: string, mode: 'blocks' | 'code') {
  const project = { name, robot, mode, packs: {} }
  const files: Record<string, string> =
    mode === 'blocks'
      ? { [BLOCKS]: JSON.stringify(starter, null, 2) + '\n' }
      : { 'main.py': generate(project, starter, get().all).code }
  return enter(() => call('createProject', project, files))
}
/** Saves the project that is open now, then opens the next one. */
export async function enter(job: () => Promise<Open | undefined>) {
  if (held()) return false
  await save()
  const open = await attempt(job)
  if (!open || !letGo()) return false
  show(open)
  const info = await attempt(() => call('info'))
  if (info) set({ info })
  return true
}
/** Opens a project as it is on the disk now. One whose program runs only comes back into sight. */
export const openProject = (path: string) =>
  get().open?.path === path && !idle() ? set({ screen: 'program' }) : enter(() => call('openProject', path))
/** Moves a project to the trash, also the one that is open. */
export async function trash(path: string) {
  const mine = get().open?.path === path
  if (mine && held()) return
  await attempt(async () => {
    await call('deleteProject', path)
    if (mine && letGo()) set({ open: undefined, target: 'sim', phase: 'idle', work: '', screen: 'home' })
    note('The project is in the trash.')
  })
}
/** Copies a project made of blocks into a project made of code. The blocks stay as they are. */
export async function continueInCode() {
  const { open, written } = get()
  if (!open || !written) return
  if (written.problems.length) return set({ panel: 'problems', problems: written.problems })
  const { name, lesson: _, ...rest } = open.project
  const done = await enter(() =>
    call('createProject', { ...rest, name: `${name} in code`, mode: 'code' }, { 'main.py': written.code }),
  )
  if (done) note('This is a copy. Your project with blocks is still in the list.')
}
