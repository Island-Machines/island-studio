// The simulator has its own thread, so a busy program never freezes the window.
// One worker runs one program. To stop it, the window ends the worker and prepares a new one.
import loadMujoco from '@mujoco/mujoco'
import mujocoFile from '@mujoco/mujoco/mujoco.wasm?url'
import type { PyodideInterface } from 'pyodide'
import type { Goal, World } from '../shared/format.ts'
import { Goals } from './goals.ts'
import { Host, type Mistake, prepare, runPython } from './python.ts'
import { Robot } from './robot.ts'

export interface Setup {
  type: 'setup'
  /** Where the files of the robot are */
  base: string
  /** The MuJoCo model among them */
  model: string
  world: World
}
export interface Start {
  type: 'start'
  memory: SharedArrayBuffer
  goals: Goal[]
  /** Blocks the program contains */
  blocks: string[]
  /** main.py and its neighbours */
  files: Record<string, string>
  /** The lines that belong to a block. Left out: every line counts. */
  steps?: number[]
}
export interface Scene {
  bodies: string[]
  pose: Float32Array
}
export interface Frame {
  time: number
  line: number
  goals: boolean[]
  pose: Float32Array
}
export type News =
  | { type: 'scene'; scene: Scene }
  | { type: 'ready' }
  | { type: 'frame'; frame: Frame }
  | { type: 'text'; text: string }
  | { type: 'ended'; mistake?: Mistake }
  | { type: 'broken'; message: string }

// Programs of other people run in this thread. None of them needs to draw, or a thread of its own that Stop does not know.
for (const name of ['OffscreenCanvas', 'Worker']) Reflect.deleteProperty(self, name)

const tell = (news: News) => postMessage(news)
const words = (e: unknown) => (e instanceof Error ? e.message : String(e))
const get = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`The file ${url} is missing.`)
  return r
}

let ready: Promise<[Robot, PyodideInterface]>

async function setUpRobot(s: Setup) {
  const [mj, xml, network] = await Promise.all([
    loadMujoco({ locateFile: () => mujocoFile }),
    get(s.base + s.model).then((r) => r.text()),
    get(`${s.base}walk.safetensors`).then((r) => r.arrayBuffer()),
  ])
  const robot = new Robot(mj, xml, s.world, network)
  tell({ type: 'scene', scene: { bodies: robot.bodies, pose: robot.pose() } })
  return robot
}
async function setUpPython() {
  const { loadPyodide } = (await import(
    /* @vite-ignore */ `${location.origin}/vendor/pyodide/pyodide.mjs`
  )) as typeof import('pyodide')
  const names = ['__init__.py', 'robots.py']
  const [py, ...files] = await Promise.all([
    loadPyodide({ indexURL: `${location.origin}/vendor/pyodide/` }),
    ...names.map((n) => get(`/python/island/${n}`).then((r) => r.text())),
  ])
  prepare(py, Object.fromEntries(names.map((n, i) => [n, files[i]])))
  return py
}

function start(s: Start, robot: Robot, py: PyodideInterface) {
  const goals = new Goals(s.goals, (b) => s.blocks.includes(b))
  const host = new Host(
    robot,
    goals,
    s.memory,
    {
      text: (text) => tell({ type: 'text', text }),
      frame: (line) =>
        tell({ type: 'frame', frame: { time: host.time, line, goals: goals.done, pose: robot.pose() } }),
    },
    { steps: s.steps },
  )
  const mistake = runPython(py, host, s.files)
  host.line = 0
  tell({ type: 'ended', mistake })
  host.live()
}

onmessage = async ({ data }: MessageEvent<Setup | Start>) => {
  if (data.type === 'setup') {
    ready = Promise.all([setUpRobot(data), setUpPython()])
    ready.then(
      () => tell({ type: 'ready' }),
      (e) => tell({ type: 'broken', message: words(e) }),
    )
    return
  }
  try {
    start(data, ...(await ready))
  } catch (e) {
    tell({ type: 'ended', mistake: { message: words(e) } })
  }
}
