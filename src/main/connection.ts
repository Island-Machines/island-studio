// Runs programs on a real robot over SSH.
import { createHash } from 'node:crypto'
import { Client, type ClientChannel } from 'ssh2'

export interface Target {
  host: string
  port: number
  user: string
  password: string
  /** Fingerprint of the robot, remembered from the first visit */
  key?: string
}
export interface Ending {
  message?: string
  file?: string
  line?: number
}
interface Hear {
  text(text: string): void
  ended(why: Ending): void
  /** Answers as long as the window does */
  here(): Promise<unknown>
}

// Unpacks the program from the first line that it hears, then runs it. The lock is free again when this process ends:
// with the programs of two people at once, Luma-1 would go on after a Stop. Needs nothing there but Python itself.
const START = `import base64,fcntl,json,os,runpy,shutil,sys
base=os.path.expanduser("~/.island-studio/program")
files=json.loads(sys.stdin.readline())
try:
    os.makedirs(os.path.dirname(base),exist_ok=True)
    lock=open(base+".lock","w")
    fcntl.lockf(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    shutil.rmtree(base,ignore_errors=True)
    for name,data in files.items():
        path=os.path.join(base,name)
        os.makedirs(os.path.dirname(path),exist_ok=True)
        open(path,"wb").write(base64.b64decode(data))
except BlockingIOError: sys.exit("Another program is still running on this robot. Wait until it has ended.")
except OSError as e: sys.exit(f"The program could not be copied. {e}")
runpy.run_path(base+"/run.py",run_name="__main__")`

// Finds the movement program where island/_luma.py finds it. A second stop would release the motors at once, and the
// robot would drop. So none is sent while it folds, and this order takes until the robot has told that it does (0) or
// that its motors are off (2). A fold without any news of it takes 9.5 seconds.
const FOLD = `folds() { python3 -c '
import json,os,sys,time
end=time.monotonic()+float(sys.argv[1])
while 1:
    s=json.load(open(os.environ.get("ISLAND_LUMA_STATE","/dev/shm/luma_walk.json")))
    if not s["running"]: sys.exit(2)
    if s["phase"] in ("freeze","fold","rest") and time.time()-s["time"]<5: break
    if time.monotonic()>end: sys.exit(1)
    time.sleep(.05)' $1 2>/dev/null; }
folds 0 && exit 0
for d in "$ISLAND_MOVEMENT" ~/*/movement; do
  [ -f "$d/__main__.py" ] || continue
  cd "$d/.." && python3 -m movement stop || exit
  folds 10; [ $? != 1 ] && exit 0
  echo "Luma-1 does not say that it folds down." >&2; exit 1
done
echo "Its movement program is not on this computer." >&2; exit 3`

export class Connection {
  private client?: Client
  private channel?: ClientChannel
  private beat?: NodeJS.Timeout
  private asked = false
  private folding = new Map<string, Promise<void>>()

  /** Opens the connection. `meet` gets the fingerprint, to remember or to refuse. */
  private connect(t: Target, meet: (key: string) => void): Promise<Client> {
    return new Promise((done, fail) => {
      const c = new Client()
      let stranger = false
      c.on('ready', () => done(c))
      c.on('error', (e: Error & { level?: string; code?: string }) => {
        if (stranger)
          fail(
            new Error(
              `This is not the robot you saved: ${t.host} shows another fingerprint. If you set it up again, remove it in Studio and add it once more.`,
            ),
          )
        else if (e.level === 'client-authentication')
          fail(new Error('The user name or the password is wrong.'))
        else if (e.code === 'ECONNREFUSED')
          fail(new Error(`${t.host} answers, but does not allow remote control. Switch SSH on there.`))
        else
          fail(
            new Error(
              `There is no answer from ${t.host}. Is the robot on, and in the same network? On a USB cable it is at 192.168.55.1.`,
            ),
          )
      })
      c.connect({
        host: t.host,
        port: t.port,
        username: t.user,
        password: t.password,
        readyTimeout: 10_000,
        keepaliveInterval: 5000,
        hostVerifier: (key: Buffer) => {
          const print = createHash('sha256').update(key).digest('base64')
          stranger = !!t.key && t.key !== print
          if (!stranger) meet(print)
          return !stranger
        },
      })
    })
  }
  private command(
    c: Client,
    line: string,
    input?: string,
  ): Promise<{ code: number; out: string; err: string }> {
    return new Promise((done, fail) =>
      c.exec(line, (e, ch) => {
        if (e) return fail(e)
        let [out, err] = ['', '']
        ch.on('data', (d: Buffer) => (out += d))
        ch.stderr.on('data', (d: Buffer) => (err += d))
        ch.on('close', (code: number | null) => done({ code: code ?? 1, out, err }))
        ch.end(input)
      }),
    )
  }

  /** Says what kind of computer is in the robot. */
  async test(t: Target, meet: (key: string) => void) {
    const c = await this.connect(t, meet)
    try {
      const r = await this.command(
        c,
        `cat /proc/device-tree/model 2>/dev/null | tr -d '\\0'; echo; python3 --version`,
      )
      const [model, python] = r.out.split('\n').map((l) => l.trim())
      if (!/^Python 3\.(9|\d\d)/.test(python ?? ''))
        throw new Error('This robot has no Python 3.9 or newer, which programs need.')
      return `${model || 'Computer'}, ${python}`
    } finally {
      c.end()
    }
  }

  async run(t: Target, meet: (key: string) => void, files: Record<string, Uint8Array>, hear: Hear) {
    this.close()
    this.asked = false
    const c = (this.client = await this.connect(t, meet))
    const packed = JSON.stringify(
      Object.fromEntries(Object.entries(files).map(([n, b]) => [n, Buffer.from(b).toString('base64')])),
    )
    await new Promise<void>((done, fail) =>
      c.exec(`python3 -u -c '${START}'`, (e, ch) => {
        if (e) return fail(e)
        this.channel = ch
        let why: Ending = {}
        let rest = ''
        let trouble = ''
        const decoder = new TextDecoder()
        ch.on('data', (d: Buffer) => {
          // Lines that begin with \x01 are for Studio. All others are for the person.
          const lines = (rest + decoder.decode(d, { stream: true })).split(/(?<=\n)/)
          rest = lines.at(-1)?.startsWith('\x01') && !lines.at(-1)!.endsWith('\n') ? lines.pop()! : ''
          let text = ''
          for (const l of lines)
            if (l.startsWith('\x01mistake ')) why = JSON.parse(l.slice(9))
            else text += l
          if (text) hear.text(text)
        })
        ch.stderr.on('data', (d: Buffer) => ((trouble += d), hear.text(String(d))))
        ch.on('close', (code: number | null) => {
          if (!this.asked && code !== 0 && !why.message)
            why = {
              message:
                code === null
                  ? 'The connection to the robot was lost. The program there ends by itself.'
                  : trouble.trim().split('\n').at(-1) || 'The program ended with an error.',
            }
          this.close()
          hear.ended(this.asked ? {} : why)
        })
        // A window that hangs has no Stop button. Then nothing is sent, and the program there ends after five seconds.
        const beat = () => this.channel === ch && ch.write('\x01here\n')
        this.beat = setInterval(() => void hear.here().then(beat, () => {}), 1000)
        if (this.asked)
          this.close() // Stop came first. So the program is not even sent.
        else ch.write(`${packed}\n`)
        done()
      }),
    )
  }
  type(text: string) {
    this.channel?.write(text.replaceAll('\x01', ''))
  }
  /**
   * Luma-1 folds down slowly, then its motors go off. Has its own connection, so a program that hangs is no matter.
   * People press such a button many times. While one order is on its way, all of them wait for its answer.
   */
  emergency(t: Target, meet: (key: string) => void): Promise<void> {
    const robot = `${t.host}:${t.port}`
    const order = this.folding.get(robot) ?? this.fold(t, meet).finally(() => this.folding.delete(robot))
    this.folding.set(robot, order)
    return order
  }
  private async fold(t: Target, meet: (key: string) => void) {
    const c = await this.connect(t, meet)
    try {
      const r = await this.command(c, FOLD)
      if (r.code)
        throw new Error(
          `The emergency stop did not reach Luma-1. Use the switch at the robot. ${r.err.trim().split('\n').at(-1)}`,
        )
    } finally {
      c.end()
    }
  }
  /** Asks the program to end. It gets a few seconds, so that the robot can plant its feet. */
  stop() {
    this.asked = true // `run` looks at this when the program is still on its way
    if (!this.channel) return
    this.channel.write('\x01stop\n')
    const c = this.client
    setTimeout(() => this.client === c && this.close(), 20_000)
  }
  private close() {
    clearInterval(this.beat)
    this.client?.end()
    this.client = this.channel = undefined
  }
}
