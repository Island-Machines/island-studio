// Runs programs in the simulator. A program blocks its thread, so the host moves time along while it waits.
import type { PyodideInterface } from 'pyodide'
import type { Goals } from './goals.ts'
import type { Robot } from './robot.ts'

/** Memory the window and the running program share. The window cannot send messages to a program that is busy. */
export const LAYOUT = { typedEnd: 0, typedStart: 1, slow: 2, never: 3, flags: 4, text: 4096 }
export const memory = (make: typeof SharedArrayBuffer | typeof ArrayBuffer = SharedArrayBuffer) =>
  new make(LAYOUT.flags * 4 + LAYOUT.text)
export const flagsOf = (m: ArrayBufferLike) => new Int32Array(m, 0, LAYOUT.flags)
const textOf = (m: ArrayBufferLike) => new Uint8Array(m, LAYOUT.flags * 4, LAYOUT.text)

/** Called by the window: hands a typed line to the program. */
export function typeInto(m: ArrayBufferLike, text: string) {
  const [flags, ring] = [flagsOf(m), textOf(m)]
  for (const b of new TextEncoder().encode(text))
    ring[Atomics.add(flags, LAYOUT.typedEnd, 1) % LAYOUT.text] = b
}

export interface Listener {
  text(text: string): void
  frame(line: number): void
}
const TICK = 0.002

export class Host {
  line = 0
  time = 0
  private robot: Robot
  private goals: Goals
  private shared: ArrayBufferLike
  private flags: Int32Array
  private listener: Listener
  private zero = 0
  private drawn = -1
  private looked = 0
  private count = 0
  private out = ''
  private partial: number[] = []
  /** Real time for people. `fast` for tests: time moves only when the program waits or works. */
  private fast: boolean
  /** The lines that count as a step. Left out: every line. */
  private steps?: Set<number>

  constructor(
    robot: Robot,
    goals: Goals,
    shared: ArrayBufferLike,
    listener: Listener,
    options: { fast?: boolean; steps?: number[] } = {},
  ) {
    this.robot = robot
    this.goals = goals
    this.shared = shared
    this.flags = flagsOf(shared)
    this.listener = listener
    this.fast = !!options.fast
    this.steps = options.steps && new Set(options.steps)
  }
  start() {
    this.zero = performance.now() / 1000 - this.time
  }

  // ---- time
  private step() {
    this.time += TICK
    this.robot.step(this.time)
    if (this.time - this.looked >= 0.01) {
      this.looked = this.time
      this.goals.look(this.robot)
    }
  }
  /** Brings the simulated time up to the clock on the wall. */
  private sync() {
    if (this.fast) {
      // Pretend every request costs a little time, so that loops without a wait still move on.
      if (++this.count % 40 === 0) this.step()
      return
    }
    const now = performance.now() / 1000
    if (now - this.zero - this.time > 0.25) this.zero = now - this.time - 0.05 // too slow for real time: slow motion, no jump
    while (this.time + TICK <= now - this.zero) this.step()
    if (now - this.drawn > 1 / 60) this.draw(now)
  }
  draw(now = performance.now() / 1000) {
    this.drawn = now
    if (this.out) this.listener.text(this.out)
    this.out = ''
    this.listener.frame(this.line)
  }
  /** Lets the world go on without a program: a robot still has to keep its balance. */
  live(): never {
    for (;;) this.until(() => false)
  }
  private until(done: () => boolean) {
    while (!done()) {
      if (this.fast) this.step()
      else {
        this.sync()
        if (!done()) Atomics.wait(this.flags, LAYOUT.never, 0, 2)
      }
    }
  }

  // ---- what the Python library calls
  readonly module = {
    wait: (seconds: number) => {
      const end = this.time + seconds - TICK / 2
      this.until(() => this.time >= end)
    },
    seconds: () => (this.sync(), this.time),
    typed: () => {
      this.sync()
      for (
        let i = Atomics.load(this.flags, LAYOUT.typedStart);
        i < Atomics.load(this.flags, LAYOUT.typedEnd);
        i++
      )
        if (textOf(this.shared)[i % LAYOUT.text] === 10) return true
      return false
    },
    read_line: () => {
      for (;;) {
        this.until(
          () => Atomics.load(this.flags, LAYOUT.typedStart) < Atomics.load(this.flags, LAYOUT.typedEnd),
        )
        const at = Atomics.load(this.flags, LAYOUT.typedStart)
        const b = textOf(this.shared)[at % LAYOUT.text]
        Atomics.store(this.flags, LAYOUT.typedStart, at + 1)
        if (b === 10) return new TextDecoder().decode(Uint8Array.from(this.partial.splice(0)))
        this.partial.push(b)
      }
    },
    robot: (command: string, args: string) => {
      this.sync()
      try {
        const r = this.robot.luma.command(command, JSON.parse(args))
        if (r.busy) this.until(() => !r.busy!())
        return JSON.stringify({ value: r.value })
      } catch (e) {
        return JSON.stringify({ error: e instanceof Error ? e.message : String(e) })
      }
    },
    /** Called for every line of the program that runs. */
    line: (n: number) => {
      const step = !this.steps || this.steps.has(n)
      if (step) this.line = n
      const slow = step && Atomics.load(this.flags, LAYOUT.slow)
      if (slow) this.module.wait(slow / 1000)
      else if (this.fast || ++this.count % 32 === 0) this.sync()
    },
  }
  text(text: string) {
    this.goals.hear(text)
    this.out += text
    if (this.fast || performance.now() / 1000 - this.drawn > 1 / 60) this.draw()
  }
}

const LIB = '/lib/island-library'
const HOME = '/home/pyodide/project'

// Runs main.py the way Python itself would, and reports mistakes with the line of the person's own file.
const RUNNER = `
import builtins, json, linecache, os, sys, time, traceback
import _island_simulator as studio

def input_(prompt=""):
    if prompt:
        print(prompt, end="", flush=True)
    return studio.read_line()

builtins.input = input_
_epoch = time.time()
time.sleep = lambda s: studio.wait(max(0.0, float(s)))
time.monotonic = time.perf_counter = studio.seconds
time.time = lambda: _epoch + studio.seconds()

def _run(home):
    sys.path[:0] = [home, "${LIB}"]
    os.chdir(home)
    main = "main.py"
    def trace(frame, event, arg):
        if frame.f_code.co_filename != main:
            return None
        if event == "line":
            studio.line(frame.f_lineno)
        return trace
    try:
        with open(main, encoding="utf-8") as f:
            source = f.read()
        code = compile(source, main, "exec")
        space = {"__name__": "__main__", "__file__": main, "__builtins__": builtins}
        sys.settrace(trace)
        try:
            exec(code, space)
        finally:
            sys.settrace(None)
    except SystemExit:
        pass
    except BaseException as e:
        file, line = main, 0
        if isinstance(e, SyntaxError) and e.filename:
            file, line = e.filename, e.lineno or 0
        for f in traceback.extract_tb(e.__traceback__):
            name = f.filename
            if name == main or name.startswith(home):
                file, line = name, f.lineno
        kind = "" if type(e).__name__ in ("RobotError", "JsException") else type(e).__name__ + ": "
        hint = traceback.TracebackException.from_exception(e)
        words = list(hint.format_exception_only())[-1].strip().split(": ", 1)
        return json.dumps({"message": kind + (words[1] if len(words) > 1 else str(e)), "file": file.replace(home + "/", ""), "line": line})
    finally:
        sys.stdout.flush()
    return ""
`

export interface Files {
  [name: string]: string
}
/** Gets Python ready. Takes about a second, so do it before anybody presses Run. */
export function prepare(py: PyodideInterface, library: Files) {
  py.FS.mkdirTree(`${LIB}/island`)
  py.FS.mkdirTree(HOME)
  for (const [name, text] of Object.entries(library)) py.FS.writeFile(`${LIB}/island/${name}`, text)
}
export interface Mistake {
  message: string
  file?: string
  line?: number
}
/** Runs main.py until it ends. Gives back the mistake that stopped it, if there was one. */
export function runPython(py: PyodideInterface, host: Host, files: Files): Mistake | undefined {
  for (const [name, text] of Object.entries(files)) {
    if (name.includes('/')) py.FS.mkdirTree(`${HOME}/${name.replace(/\/[^/]*$/, '')}`)
    py.FS.writeFile(`${HOME}/${name}`, text)
  }
  const decoder = new TextDecoder()
  const write = (b: Uint8Array) => (host.text(decoder.decode(b, { stream: true })), b.length)
  py.setStdout({ write, isatty: false })
  py.setStderr({ write, isatty: false })
  py.registerJsModule('_island_simulator', host.module)
  py.runPython(RUNNER)
  host.start()
  const result = py.globals.get('_run')(HOME) as string
  host.draw()
  return result ? (JSON.parse(result) as Mistake) : undefined
}
