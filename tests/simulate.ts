// Runs programs in the simulator without a window, as fast as the computer can.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import loadMujoco from '@mujoco/mujoco'
import { loadPyodide } from 'pyodide'
import type { Goal } from '../src/shared/format.ts'
import { Goals } from '../src/sim/goals.ts'
import { Host, memory, prepare, runPython, typeInto } from '../src/sim/python.ts'
import { Robot } from '../src/sim/robot.ts'
import { all, root } from './helpers.ts'

const library = Object.fromEntries(
  ['__init__.py', 'robots.py'].map((f) => [f, readFileSync(join(root, 'python/island', f), 'utf8')]),
)
let mujoco: ReturnType<typeof loadMujoco> | undefined
const luma = async (world: string) =>
  new Robot(
    await (mujoco ??= loadMujoco()),
    readFileSync(join(root, 'packs/luma-1/luma-1.xml'), 'utf8'),
    all.worlds[world],
    new Uint8Array(readFileSync(join(root, 'packs/luma-1/walk.safetensors'))).buffer as ArrayBuffer,
  )

interface Options {
  world?: string
  seconds?: number
  goals?: Goal[]
  uses?: (b: string) => boolean
  /** What somebody types, and when */
  typed?: string | [seconds: number, line: string][]
  /** Called every 10 ms of simulated time */
  watch?: (r: Robot) => void
}
class Enough extends Error {}
/** Runs a program with Luma-1. */
export async function python(code: string, o: Options = {}) {
  const robot = await luma(o.world ?? 'core/open-floor')
  const goals = new Goals(o.goals ?? [], o.uses ?? (() => false))
  const shared = memory()
  const py = await loadPyodide({ indexURL: join(root, 'node_modules/pyodide') })
  prepare(py, library)
  let text = ''
  const host = new Host(robot, goals, shared, { text: (t) => (text += t), frame: () => {} }, { fast: true })
  const lines = typeof o.typed === 'string' ? [[0, o.typed] as const] : [...(o.typed ?? [])]
  const look = goals.look.bind(goals)
  goals.look = (r) => {
    look(r)
    while (lines[0]?.[0] <= host.time) typeInto(shared, lines.shift()![1])
    o.watch?.(r)
    if (host.time >= (o.seconds ?? 10)) throw new Enough('Enough')
  }
  let mistake
  try {
    mistake = runPython(py, host, { 'main.py': code })
  } catch (e) {
    if (!String(e).includes('Enough')) throw e
  }
  return {
    text,
    mistake: mistake?.message.includes('Enough') ? undefined : mistake,
    robot,
    fallen: robot.luma.command('fallen', {}).value as boolean,
    done: goals.done,
  }
}
