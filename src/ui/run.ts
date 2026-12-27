// The Run and Stop buttons, for the simulator, a board on a cable and a computer in the network.
import type { Mistake } from '../sim/python.ts'
import type { Port, Sketch } from '../shared/api.ts'
import { generate, type Problem, used } from '../shared/generate.ts'
import { onFrame, play, quit, reset, typeToSim, warm } from './sim.ts'
import { attempt, blocksOf, boardOf, call, get, hush, note, save, say, set, useStore } from './store.ts'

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
  const board = boardOf(s)
  if (!s.open) return note('Open a project first.')
  if (!board)
    return note(
      `This project needs the add-on "${s.open.project.board.split('/')[0]}". Add it under Add-ons.`,
      { bad: true },
    )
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
    const [kind, address] = [s.target.split(':')[0], s.target.slice(s.target.indexOf(':') + 1)]
    const bad = (p?: { problems: Problem[] }) => p?.problems.some((x) => !x.warning)

    if (kind === 'sim') {
      // Blocks run as Python in the simulator, whatever the board: no compiler, and every block lights up as it runs.
      const simulated =
        blocks && board.language !== 'python' ? generate(project, blocksOf(), s.all, 'python') : program
      const compiled = board.language === 'arduino' && (!blocks || (bad(simulated) && !bad(program)))
      if (compiled) {
        if (!board.chip) {
          const why = blocks
            ? 'One of the blocks has no Python code, so it cannot run in the simulator.'
            : `The simulator runs C++ of the Uno, Nano and Mega. This is C++ for ${board.name}.`
          return complain([{ message: `${why} Connect the board and choose it next to Run.` }])
        }
        const built = await build(program?.code, cancelled)
        if (!built) return
        map = []
        await play({ hex: built }, contains, finish, cancelled)
      } else {
        if (bad(simulated)) return complain(simulated!.problems)
        map = simulated?.lines ?? []
        await play(
          simulated
            ? {
                python: { 'main.py': simulated.code },
                steps: simulated.lines.flatMap((b, i) => (b ? [i + 1] : [])),
              }
            : { python: files },
          contains,
          finish,
          cancelled,
        )
      }
      return cancelled() ? undefined : set({ phase: 'running', work: '' })
    }

    if (bad(program)) return complain(program!.problems)
    if (kind === 'port') {
      const sketch = sketchOf(program?.code)
      if (!sketch) return
      if (!(await tools()) || cancelled()) return set({ phase: 'idle', work: '' })
      const built = await call('upload', sketch, address)
      if (built.port) set({ target: `port:${built.port}` })
      if (cancelled()) return
      if (!built.ok) return complain(place(built.problems))
      const speed = speedOf(program ? undefined : files['main.ino'])
      await call('openMonitor', built.port!, sketch.board.fqbn, speed)
      if (cancelled()) return
      set({ phase: 'running', work: `Running on ${board.name}`, problems: place(built.problems) })
    } else {
      const computer = s.info!.settings.computers.find((c) => c.id === address)
      if (!computer) return complain([{ message: 'Choose where to run it, next to the Run button.' }])
      const word = await password(computer.id)
      if (word === undefined || cancelled()) return set({ phase: 'idle', work: '' })
      set({ work: `Connecting to ${computer.name}` })
      map = program?.lines ?? []
      await call(
        'runOnComputer',
        address,
        board.robot?.driver === 'luma' ? 'luma' : '',
        program ? { 'main.py': program.code } : files,
        word,
      )
      passwords.set(address, word)
      if (cancelled()) return await halt()
      set({ phase: 'running', work: `Running on ${computer.name}` })
    }
  } catch (e) {
    const { phase } = get()
    if (phase === 'stopping' || (phase === 'starting' && !cancelled()))
      complain([{ message: e instanceof Error ? e.message : String(e) }])
  } finally {
    // However far it came until Stop, the board runs a program now: this one, or the one from before.
    if (cancelled() && s.target.startsWith('port:')) await halt()
  }
}

/** An empty program: the only way to stop a board from here */
const EMPTY = 'void setup() {}\nvoid loop() {}\n'
export async function stop() {
  const { phase, target } = get()
  // A board on the cable may run a program that Studio knows nothing about, such as the one from yesterday.
  const board = target.startsWith('port:') && !lost()
  if (phase === 'idle' && !board) return note('Nothing is running.')
  if (phase === 'stopping') return note('It is already stopping.')
  light.block()
  turn++
  if (target === 'sim' || (phase === 'over' && !board)) {
    // The goals stay ticked. The next run begins with empty ones.
    set({ phase: 'idle', work: '' })
    return reset()
  }
  set({ phase: 'stopping', work: 'Stopping' })
  // While it is still starting, `run` sees that it was cancelled, and halts whatever runs in the end.
  if (phase !== 'starting') await halt()
  else await attempt(() => call('cancelStart'))
}
/** Ends the program on a real board or computer. */
async function halt() {
  const { target } = get()
  if (target.startsWith('pc:')) return void (await attempt(() => call('stopComputer')))
  set({ phase: 'stopping', work: 'Stopping: an empty program is on its way' })
  const board = boardOf()?.arduino
  const sketch = board && { board, files: { 'main.ino': EMPTY }, libraries: [] }
  await attempt(() => call('closeMonitor'))
  const done = sketch && (await attempt(() => call('upload', sketch, target.slice('port:'.length))))
  if (done?.ok) set({ target: `port:${done.port}` })
  else note('The board could not be stopped from here. Unplug it.', { bad: true })
  set({ phase: 'idle', work: '' })
}

/** Says what to do when a program has to stop before its project can close. A board keeps its program without Studio. */
export function held() {
  const { phase, target } = get()
  if (idle() || target === 'sim' || (phase === 'running' && target.startsWith('port:'))) return false
  note(phase === 'stopping' ? 'It is still stopping. Try again in a moment.' : 'Press Stop first.')
  return true
}
/** The project closes, if it still may: the simulator ends its program, and a board goes on alone. */
export async function letGo() {
  await attempt(() => call('closeMonitor')) // first, so that the last words of a board stay out of the next project
  if (held()) return false
  turn++
  quit()
  return true
}
let leaving = false
/** Closing the window waits until a board has its program, or after Stop the empty one. Closing it twice does not wait. */
export function leave(e: BeforeUnloadEvent) {
  void save()
  const busy = () => get().target.startsWith('port:') && ['starting', 'stopping'].includes(get().phase)
  if (leaving || !busy()) return
  e.preventDefault()
  leaving = true
  note('Studio closes as soon as the board is ready. To leave at once, close it again.')
  const end = useStore.subscribe((s) => {
    if (busy()) return
    end()
    leaving = false
    // Perhaps the board could not be stopped. Then somebody has to read that first.
    if (!s.notes.some((n) => n.bad)) window.close()
  })
}
/** Does something that takes a while, but runs no program. Stop ends the waiting for it. */
async function busy<T>(work: string, job: () => Promise<T>) {
  const mine = ++turn
  set({ phase: 'starting', work })
  const done = await attempt(job)
  if (mine === turn || get().phase === 'stopping') set({ phase: 'idle', work: '' })
  return done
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

// ---- the program as Arduino wants it
function sketchOf(code?: string): Sketch | undefined {
  const { open, written } = get()
  const board = boardOf()?.arduino
  if (!open || !board) {
    complain([
      {
        message:
          'This board is not an Arduino, so a program cannot go over the cable. Choose a computer next to the Run button.',
      },
    ])
    return undefined
  }
  const files = code
    ? { 'main.ino': code }
    : Object.fromEntries(Object.entries(open.files).filter(([n]) => /\.(ino|h|hpp|c|cc|cpp|s)$/i.test(n)))
  return { board, files, libraries: code ? (written?.libraries ?? []) : [] }
}
async function build(code?: string, cancelled = () => false): Promise<string | undefined> {
  const sketch = sketchOf(code)
  if (!sketch) return undefined
  if (!(await tools())) {
    set({ phase: 'idle', work: '' })
    return undefined
  }
  set({ work: 'Compiling' })
  const built = await call('compile', sketch)
  if (cancelled()) return undefined
  if (built.ok && built.hex) {
    set({ problems: place(built.problems) })
    say(
      built.flash === undefined
        ? ''
        : `Compiled. It fills ${built.flash} % of the program memory and ${built.ram ?? 0} % of the RAM.\n`,
    )
    return built.hex
  }
  complain(
    built.ok ? [{ message: 'The compiler made no file that the simulator can run.' }] : place(built.problems),
  )
  return undefined
}
/** Compiles without running, to see whether everything is right. */
export async function check() {
  const s = get()
  if (!s.open) return
  if (!idle()) return note('Press Stop first.')
  if (boardOf(s)?.language !== 'arduino') return note('Python needs no compiling. Press Run.')
  set({ problems: [] })
  const done = await busy('Compiling', async () => {
    await save()
    return build(s.open!.project.mode === 'blocks' ? s.written?.code : undefined)
  })
  if (done && !get().problems.length) note('No mistakes found.')
}
/** The compiler speaks about lines. People who use blocks want to see the block. */
function place(problems: Problem[]): Problem[] {
  const { open, written } = get()
  if (open?.project.mode !== 'blocks') return problems
  return problems.map((p) =>
    p.line
      ? { message: p.message, warning: p.warning, library: p.library, block: written?.lines[p.line - 1] }
      : p,
  )
}
const speedOf = (code?: string) => Number(/Serial\s*\.\s*begin\s*\(\s*(\d+)/.exec(code ?? '')?.[1] ?? 115200)

async function tools() {
  if (await call('arduino')) return true
  const yes = await new Promise<boolean>((done) => {
    set({ install: done })
  })
  set({ install: undefined })
  if (!yes) return false
  set({ work: 'Getting the Arduino tools' })
  await call('installArduino')
  return true
}
/** Gets what a real board needs before Studio can find it: the Arduino tools, and the package of its maker. */
export async function prepare() {
  const { arduino, name } = boardOf()!
  if (!idle()) return note('Press Stop first.')
  set({ panel: 'console' })
  const done = await busy('Getting the tools', async () => {
    if (!(await tools())) return false
    await call('installCore', coreOf(arduino!.fqbn), arduino!.url)
    return true
  })
  if (done) note(`The tools for the ${name} are here. Plug it in, and choose it next to Run.`)
}
/** The package in an Arduino name such as "arduino:avr:nano" */
export const coreOf = (fqbn: string) => fqbn.split(':').slice(0, 2).join(':')
const kindOf = (fqbn?: string) => fqbn?.split(':').slice(0, 3).join(':')
/** What a board on the cable is, for a project that is made for `fqbn` */
export function look(port: Port, fqbn?: string) {
  const same = port.boards.find((b) => fqbn && kindOf(b.fqbn) === kindOf(fqbn))
  const other = !same && !!port.boards.length && port.boards.every((b) => b.fqbn)
  return { same: !!same, other, name: (same ?? port.boards[0])?.name ?? port.loader }
}

/** Chooses where programs run. */
export const aim = (target: string) =>
  idle() ? set({ target, phase: 'idle', problems: [] }) : note('Press Stop first.')
/** Offers a board on the cable that fits the open project. */
function offer(ports: Port[]) {
  const board = boardOf()
  if (!board?.arduino || get().target !== 'sim' || !ports.length) return
  const seen = ports.map((p) => ({ address: p.address, ...look(p, board.arduino!.fqbn) }))
  const {
    address,
    name = 'A board',
    other,
  } = seen.find((p) => p.same) ?? seen.find((p) => !p.other) ?? seen[0]
  if (other)
    note(
      `${name} is connected, but this project is for the ${board.name}. Press the name of the project to change that.`,
    )
  else
    note(`${name} is connected.`, {
      act: { label: 'Run programs on it', run: () => aim(`port:${address}`) },
    })
}
/** The chosen board is not there, and no program is on its way to it. */
const lost = () => {
  const { target, ports } = get()
  return target.startsWith('port:') && idle() && !ports.some((p) => `port:${p.address}` === target)
}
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

// ---- what comes back from boards and computers
export function listen() {
  window.island.on('text', say)
  window.island.on('work', (line) => {
    say(`${line}\n`)
    if (get().phase === 'starting') set({ work: line.length > 60 ? `${line.slice(0, 60)}…` : line })
  })
  window.island.on('plugged', ({ ports, cores }) => {
    const before = get().ports
    set({ ports, cores })
    offer(ports.filter((p) => !before.some((b) => b.address === p.address)))
  })
  let waits = false
  useStore.subscribe((now, before) => {
    if (
      now.open &&
      (now.open.path !== before.open?.path || now.open.project.board !== before.open.project.board)
    )
      offer(now.ports)
    // Many boards leave for a moment during an upload. One that stays away was unplugged.
    if (waits || !lost()) return
    waits = true
    setTimeout(() => {
      waits = false
      if (lost()) set({ target: 'sim' })
    }, 4000)
  })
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
  const kind = target.split(':')[0]
  if (kind === 'sim') typeToSim(`${text}\n`)
  else void attempt(() => call(kind === 'port' ? 'writeMonitor' : 'typeOnComputer', `${text}\n`))
}
