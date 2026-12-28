// The Run and Stop buttons, for the simulator and a computer in the network.
import type { Mistake } from '../sim/python.ts'
import { generate, type Problem, used } from '../shared/generate.ts'
import { onFrame, play, quit, reset, typeToSim, warm } from './sim.ts'
import { attempt, blocksOf, call, get, hush, note, robotOf, save, say, set } from './store.ts'

/** Marks the block that runs now. The block editor puts its own function here. */
export const light: { block: (id?: string) => void } = { block: () => {} }
let map: (string | undefined)[] = []
onFrame.add((f) => light.block(map[f.line - 1]))

export const idle = () => ['idle', 'over'].includes(get().phase)
const passwords = new Map<string, string>()

function complain(problems: Problem[]) {
  set({ problems, panel: 'problems', phase: get().phase === 'over' ? 'over' : 'idle', work: '' })
}
function finish(why?: Mistake) {
  light.block()
  const blocks = get().open?.project.mode === 'blocks'
  if (why?.message) {
    const line = why.line || undefined
    set({
      problems: [
        {
          message: why.message,
          file: blocks ? undefined : why.file,
          line: blocks ? undefined : line,
          block: blocks && line ? map[line - 1] : undefined,
        },
      ],
      panel: 'problems',
    })
  }
  set({ phase: 'over', work: '' })
  if (get().target === 'sim') warm()
}
/** Counts the runs, so that one that was stopped while it started never goes on. */
let turn = 0
export async function run() {
  if (get().phase === 'running') return note('Your program is running. Press Stop to end it.')
  if (!idle()) return
  const mine = ++turn
  const cancelled = () => mine !== turn
  const s = get()
  if (!s.open) return note('Open a project first.')
  if (!robotOf(s))
    return note(`This Studio does not know the robot "${s.open.project.robot}".`, { bad: true })
  const { project, files } = s.open
  hush()
  set({
    phase: 'starting',
    work: 'Starting',
    problems: [],
    goals: [],
    panel: s.panel === 'problems' || !s.panel ? 'console' : s.panel,
  })
  await save()
  try {
    const blocks = project.mode === 'blocks'
    const program = blocks ? generate(project, blocksOf(), s.all) : undefined
    const contains = used(blocksOf())
    if (program?.problems.length) return complain(program.problems)
    map = program?.lines ?? []

    if (s.target === 'sim') {
      await play(
        program
          ? {
              files: { 'main.py': program.code },
              steps: program.lines.flatMap((b, i) => (b ? [i + 1] : [])),
            }
          : { files },
        contains,
        finish,
        cancelled,
      )
      return cancelled() ? undefined : set({ phase: 'running', work: '' })
    }

    const id = s.target.slice('pc:'.length)
    const computer = s.info!.settings.computers.find((c) => c.id === id)
    if (!computer) return complain([{ message: 'Choose where to run it, next to the Run button.' }])
    const word = await password(id)
    if (word === undefined || cancelled()) return set({ phase: 'idle', work: '' })
    set({ work: `Connecting to ${computer.name}` })
    await call('runOnComputer', id, program ? { 'main.py': program.code } : files, word)
    passwords.set(id, word)
    if (cancelled()) return void (await attempt(() => call('stopComputer')))
    set({ phase: 'running', work: `Running on ${computer.name}` })
  } catch (e) {
    const { phase } = get()
    if (phase === 'stopping' || (phase === 'starting' && !cancelled()))
      complain([{ message: e instanceof Error ? e.message : String(e) }])
  }
}

export async function stop() {
  const { phase, target } = get()
  if (phase === 'idle') return note('Nothing is running.')
  if (phase === 'stopping') return note('It is already stopping.')
  light.block()
  turn++
  if (target === 'sim' || phase === 'over') {
    // The goals stay ticked. The next run begins with empty ones.
    set({ phase: 'idle', work: '' })
    return reset()
  }
  set({ phase: 'stopping', work: 'Stopping' })
  await attempt(() => call(phase === 'starting' ? 'cancelStart' : 'stopComputer'))
}
/** Says what to do when a program has to stop before its project can close. */
export function held() {
  const { phase, target } = get()
  if (idle() || target === 'sim') return false
  note(phase === 'stopping' ? 'It is still stopping. Try again in a moment.' : 'Press Stop first.')
  return true
}
/** The project closes, if it still may, and the simulator ends its program. */
export function letGo() {
  if (held()) return false
  turn++
  quit()
  return true
}
/** For the real Luma-1. Works at any time, also when no program runs. */
export async function emergency() {
  const id = get().target.slice('pc:'.length)
  const word = await password(id)
  if (word === undefined) return
  note('The emergency stop is on its way.')
  const silence = setTimeout(
    () => note('Luma-1 has not answered yet. Use the switch at the robot.', { bad: true }),
    3000,
  )
  // The connection of the program is open already. So the robot stands soon, also when the new one takes long.
  if (['starting', 'running'].includes(get().phase)) void stop()
  await attempt(async () => {
    await call('emergencyStop', id, word)
    note('Luma-1 folds down slowly, then its motors go off.')
  })
  clearTimeout(silence)
}

/** Chooses where programs run. */
export const aim = (target: string) =>
  idle() ? set({ target, phase: 'idle', problems: [] }) : note('Press Stop first.')
export async function password(id: string): Promise<string | undefined> {
  const computer = get().info!.settings.computers.find((c) => c.id === id)!
  if (computer.saved) return ''
  if (passwords.has(id)) return passwords.get(id)
  const word = await new Promise<string | undefined>((answer) =>
    set({ password: { name: computer.name, answer } }),
  )
  set({ password: undefined })
  return word
}

// ---- what comes back from the other computer
export function listen() {
  window.island.on('text', say)
  window.island.on('ended', (why) => {
    if (get().phase === 'stopping') set({ phase: 'idle', work: '' })
    else if (get().phase === 'running')
      finish(why.message ? { message: why.message, file: why.file, line: why.line } : undefined)
  })
}
export function type(text: string) {
  const { target, phase } = get()
  if (phase !== 'running') return note('Press Run first. Then your program can read what you type.')
  say(`${text}\n`)
  if (target === 'sim') typeToSim(`${text}\n`)
  else void attempt(() => call('typeOnComputer', `${text}\n`))
}
