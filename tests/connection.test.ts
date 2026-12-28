// The whole way to a real robot: a real SSH connection, the real run.py, and a stand-in for the robot itself.
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test as plain } from 'vitest'
import { Connection, type Ending, type Target } from '../src/main/connection.ts'
import { root } from './helpers.ts'
import { robot, until } from './robot/server.ts'

const files = Object.fromEntries(
  ['run.py', 'island/__init__.py', 'island/robots.py', 'island/_real.py', 'island/_luma.py'].map((n) => [
    n,
    new Uint8Array(readFileSync(join(root, 'python', n))),
  ]),
)
const sleep = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))

/** Every test has a robot of its own, so that they can run side by side. */
async function place(awake: boolean) {
  const there = await robot(awake)
  const target = (change?: Partial<Target>): Target => ({
    host: '127.0.0.1',
    port: there.port,
    user: 'ada',
    password: 'secret',
    ...change,
  })
  let here: () => Promise<unknown> = async () => {}
  /** From now on the window hangs, until somebody calls what this returns. */
  const hang = () => {
    const waiting: (() => void)[] = []
    here = () => new Promise<void>((done) => waiting.push(done))
    return () => waiting.forEach((done) => done())
  }
  /** Runs a program as the Run button does. `act` gets the text so far each time there is more. */
  async function run(
    code: string,
    act?: (c: Connection, text: string) => void,
    meanwhile?: (c: Connection) => void,
  ) {
    const c = new Connection()
    let text = ''
    const end = await new Promise<Ending>((ended, fail) => {
      c.run(
        target(),
        () => {},
        { ...files, 'main.py': new TextEncoder().encode('from island import *\n' + code) },
        {
          text: (t) => {
            text += t
            act?.(c, text)
          },
          ended,
          here: () => here(),
        },
      ).catch(fail)
      meanwhile?.(c)
    })
    return { text, end }
  }
  return { ...there, target, run, hang }
}
type Place = Awaited<ReturnType<typeof place>>
const test = plain.extend<{ asleep: Place; luma: Place }>({
  /** Its computer is on, but nobody has told it to stand. */
  asleep: async ({}, use) => {
    const c = await place(false)
    await use(c)
    c.close()
  },
  /** Has just stood up, and its owner allows movement. */
  luma: async ({}, use) => {
    const c = await place(true)
    await use(c)
    c.close()
  },
})

// The computer of a robot always runs Linux.
describe.skipIf(process.platform === 'win32')(
  'a robot in the network',
  { timeout: 40_000, concurrent: true },
  () => {
    test('says what it is, and tells wrong passwords and strangers apart', async ({ asleep: { target } }) => {
      const c = new Connection()
      let key = ''
      expect(await c.test(target(), (k) => (key = k))).toMatch(/, Python 3\.\d+/)
      await c.test(target({ key }), () => {})
      await expect(c.test(target({ password: 'no' }), () => {})).rejects.toThrow('password is wrong')
      await expect(c.test(target({ key: 'other' }), () => {})).rejects.toThrow('not the robot you saved')
    })

    test('runs a program that talks, listens and makes a mistake', async ({ asleep: { run } }) => {
      let asked = false
      const r = await run(
        'say("Name?", 1.5)\nname = read_line()\nsay("Hi", name)\nimport helper',
        (c, text) => {
          if (asked || !text.includes('?')) return
          asked = true
          c.type('Ada\n')
        },
      )
      expect(r.text).toBe('Name? 1.50\nHi Ada\n')
      expect(r.end).toEqual({
        message: "ModuleNotFoundError: No module named 'helper'",
        file: 'main.py',
        line: 5,
      })
    })

    test('takes one program at a time', async ({ asleep: { run } }) => {
      // Two people press Run at the same moment. With two programs, Luma-1 would go on with the other one after a Stop.
      const two: Connection[] = []
      const [a, b] = ['A', 'B'].map((name) =>
        run(`say("${name}")\nread_line()`, undefined, (c) => two.push(c)),
      )
      const refused = await Promise.race([a, b])
      expect(refused.end.message).toMatch('Another program is still running')
      for (const c of two) c.type('\n')
      const other = refused === (await a) ? { text: 'B\n', end: {} } : { text: 'A\n', end: {} }
      expect([await a, await b]).toContainEqual(other)
      expect((await run('say("now")')).text).toBe('now\n')
    })

    test.for([
      ['waits', 'wait(60)', 1.5],
      ['is just ending', '', 1.5],
      ['refuses', 'while True:\n    try:\n        wait(1)\n    except BaseException:\n        pass', 4],
    ] as const)('stops a program that %s', async ([, code, most], { asleep: { run } }) => {
      let since = 0
      const r = await run(`say("on")\n${code}`, (c) => {
        since ||= Date.now()
        c.stop()
      })
      expect(r.end).toEqual({})
      expect((Date.now() - since) / 1000).toBeLessThan(most)
    })

    test.for([
      ['talks', 'while True:\n    say("still here")\n    wait(0.05)'],
      ['waits', 'wait(60)'],
      [
        'refuses to, and cannot reach its robot',
        'from island import _luma\n_luma.halt = lambda: 1 / 0\nwhile True:\n    try:\n        wait(60)\n    except BaseException:\n        pass',
      ],
    ])('ends when the connection breaks and the program %s', async ([, code], { asleep: { run, read } }) => {
      const itself = 'import os\nopen("../../program.pid", "w").write(str(os.getpid()))\nsay("on")\n'
      void run(itself + code, (c) => c['client']?.destroy())
      await until(() => !!read('program.pid'))
      const lives = () => {
        try {
          return process.kill(Number(read('program.pid')), 0)
        } catch {
          return false
        }
      }
      await until(() => !lives(), 8)
    })

    describe('that stands', () => {
      /** Waits until the robot has nothing left to do. A walk that nobody ends takes twice as long. */
      const rests = (l: Place) => until(() => l.state().state === 'ready' && l.state().phase === 'stand', 15)
      const step = 'walks 0.0 0.1 0.0\nstands\n'
      const go = 'say("go")\nrobot.go(0.2)\n'

      test('moves only after its owner allowed it', async ({ luma: { home, run, read } }) => {
        rmSync(join(home, '.island-studio/allow-movement'))
        const r = await run('robot.walk(0.1)')
        expect(r.end).toMatchObject({ line: 2, message: expect.stringMatching('Movement is switched off') })
        expect(read('diary.txt')).toBe('')
      })

      test('walks, and the program goes on when it stands again', async ({ luma: { run } }) => {
        const r = await run(
          'robot.walk(0.1)\nrobot.turn("right", 0)\nrobot.turn("left", 10)\nsay(open("../../diary.txt").read())',
        )
        expect(r).toEqual({ text: 'walks 0.2 0.5 0.0\nstands\nwalks 0.0 0.582 0.3\nstands\n\n', end: {} })
      })

      test('never sets off after the program has ended', async ({ luma }) => {
        expect((await luma.run(go)).end).toEqual({})
        await rests(luma)
        expect(luma.read('diary.txt')).toBe(step)
      })

      test('never sets off after Stop, also when it is deaf to all orders', async ({ luma }) => {
        const r = await luma.run(
          go,
          (c) => void until(() => luma.state().state === 'rise').then(() => c.stop()),
        )
        expect(r.end).toEqual({})
        expect(luma.state().state).toBe('rise')
        await rests(luma)
        expect(luma.read('diary.txt')).toBe(step)
      })

      // At first its last news still say that it stands.
      test.for([0, 1])('stands soon after Stop, %i s after it has set off', async (late, { luma }) => {
        const setsOff = () => until(() => luma.read('diary.txt').includes('walks'))
        const r = await luma.run(go + 'wait(60)', async (c) => {
          await setsOff()
          await sleep(late)
          c.stop()
        })
        expect(r.end).toEqual({})
        await rests(luma)
        expect(luma.read('diary.txt')).toMatch(
          /^walks 0.2 30.0 -?0.0\nstands\n(walks 0.0 0.1 0.0\nstands\n)?$/,
        )
      })

      test('starts nothing when Stop came before the program did', async ({ luma }) => {
        const r = await luma.run('say("Off I go")\nrobot.go(0.2)\nwait(60)', undefined, (c) => c.stop())
        expect(r).toEqual({ text: '', end: {} })
        expect(luma.read('diary.txt')).not.toContain('walks')
      })
      test('stands soon after Stop, also when the program refuses to end', async ({ luma }) => {
        const refuses = 'while True:\n    try:\n        robot.go(0.2)\n    except:\n        pass'
        const r = await luma.run(go + refuses, async (c) => {
          await until(() => luma.state().phase === 'walk')
          c.stop()
        })
        expect(r.end).toEqual({})
        await rests(luma)
      })

      test('does not set off beside somebody who has just helped it up', async ({ luma }) => {
        let helped = false
        const r = await luma.run(
          'robot.walk(0.1)\nsay("Ready")\nread_line()\nrobot.walk(0.1)',
          async (c, text) => {
            if (helped || !text.includes('Ready')) return
            helped = true
            process.kill(Number(luma.read('robot.pid'))) // stopped at the robot
            await until(() => luma.read('diary.txt').includes('folds') && !luma.state().running)
            await luma.stand()
            c.type('\n')
          },
        )
        expect(r.end).toMatchObject({ line: 5, message: expect.stringMatching('stood up again') })
        expect(luma.read('diary.txt')).toBe('walks 0.2 0.5 0.0\nstands\nfolds\n')
      })

      test('takes no walk from a program that is over', async ({ luma: { run, read } }) => {
        const r = await run('from island import _luma\n_luma.last_halt()\nrobot.go(0.2)')
        expect(r.end.message).toBe('The program has ended.')
        expect(read('diary.txt')).not.toContain('walks 0.2')
      })

      test('stands when the connection breaks', async ({ luma }) => {
        void luma.run(go + 'wait(60)', async (c) => {
          await until(() => luma.state().phase === 'walk')
          c['client']!.destroy()
        })
        await until(() => luma.read('diary.txt').includes('stands'))
        expect(luma.read('diary.txt')).toMatch(/^walks 0.2 30.0 -?0.0\nstands\n$/)
      })

      test('stands when the window hangs, and says why', async ({ luma }) => {
        let wake = () => {}
        const r = await luma.run(go + 'wait(60)', async () => {
          await until(() => luma.state().phase === 'walk')
          wake = luma.hang()
        })
        expect(r.end.message).toMatch('Studio did not react')
        await rests(luma)
        wake()
      })

      test('folds slowly at an emergency stop, however often it is pressed', async ({ luma }) => {
        const button = new Connection()
        const press = () => button.emergency(luma.target(), () => {})
        const pressing = async (c: Connection) => {
          await until(() => luma.state().phase === 'walk')
          c.stop() // the button in the window does this too
          await Promise.all([press(), press(), press()])
          await press().catch(() => {}) // on a slow computer it is down by now
        }
        let pressed: Promise<void> | undefined
        const r = await luma.run(go + 'wait(60)', (c) => (pressed ??= pressing(c)))
        expect(r.end).toEqual({})
        await pressed
        await until(() => !luma.state().running)
        expect(luma.read('diary.txt')).toMatch(/^walks 0.2 30.0 -?0.0\n(stands\n)?folds\n$/)
        await expect(press()).rejects.toThrow('Use the switch at the robot.')
      })

      test('says so when an emergency stop has no effect', async ({ luma }) => {
        process.kill(Number(luma.read('robot.pid')), 'SIGSTOP') // it hangs
        const pressed = new Connection().emergency(luma.target(), () => {})
        await expect(pressed).rejects.toThrow('Use the switch at the robot.')
      })
    })
  },
)
