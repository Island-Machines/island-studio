// The whole way to a Jetson or a robot: a real SSH connection, the real run.py, and stand-ins for pins and robot.
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test as plain } from 'vitest'
import { Computer, type Ending, pinTrouble, type Target } from '../src/main/computer.ts'
import { root } from './helpers.ts'
import { computer, until } from './robot/server.ts'

const files = Object.fromEntries(
  ['run.py', 'island/__init__.py', 'island/robots.py', 'island/_gpio.py', 'island/_luma.py'].map((n) => [
    n,
    new Uint8Array(readFileSync(join(root, 'python', n))),
  ]),
)
const sleep = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))

/** Every test has a computer of its own, so that they can run side by side. */
async function place(robot = false) {
  const there = await computer(robot)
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
    act?: (c: Computer, text: string) => void,
    meanwhile?: (c: Computer) => void,
  ) {
    const c = new Computer()
    let text = ''
    const end = await new Promise<Ending>((ended, fail) => {
      c.run(
        target(),
        () => {},
        robot ? 'luma' : '',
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
const test = plain.extend<{ jetson: Place; luma: Place }>({
  jetson: async ({}, use) => {
    const c = await place()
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

plain('a Jetson whose pins need an update says so', () => {
  const release = (r: number, revision: string) =>
    pinTrouble(`# R${r} (release), REVISION: ${revision}, GCID: 1, BOARD: generic, EABI: aarch64`)
  expect(release(36, '4.4')).toMatch('JetPack 6.2.2')
  expect([release(36, '5.0'), release(39, '2.0'), release(35, '4.1'), pinTrouble()].join('')).toBe('')
})

// The other computer always runs Linux.
describe.skipIf(process.platform === 'win32')(
  'a computer in the network',
  { timeout: 40_000, concurrent: true },
  () => {
    test('says what it is, and tells wrong passwords and strangers apart', async ({ jetson: { target } }) => {
      const c = new Computer()
      let key = ''
      expect(await c.test(target(), (k) => (key = k))).toMatch(/, Python 3\.\d+/)
      await c.test(target({ key }), () => {})
      await expect(c.test(target({ password: 'no' }), () => {})).rejects.toThrow('password is wrong')
      await expect(c.test(target({ key: 'other' }), () => {})).rejects.toThrow('not the computer you saved')
    })

    test('runs a program that talks, listens and makes a mistake', async ({ jetson: { run } }) => {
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

    test('drives the pins and leaves them off', async ({ jetson: { run, read } }) => {
      const r = await run(`led, dim, eyes, buzzer = LED(7), LED(32), DistanceSensor(13, 11), Buzzer(15)
led.on()
dim.dim(25)
Servo(33).turn(90)
buzzer.play(440, 0.01)
if Button(12).pressed:
    say(sorted(eyes.distance for _ in range(15))[7])  # the middle one: a busy computer spoils a few
led.dim(50)`)
      expect(Number(r.text)).toBeGreaterThan(15)
      expect(Number(r.text)).toBeLessThan(40)
      expect(r.end.message).toMatch(/^Pin 7 cannot dim.*use pin 15, 32 or 33/)
      const pins = read('pins.txt').split('\n')
      expect(pins.slice(0, 8)).toEqual([
        '7 out 1',
        '32 1000 Hz 25.0 %',
        '33 50 Hz 7.4 %',
        '15 440 Hz 50.0 %',
        '15 440 Hz 0.0 %',
        '12 in',
        '11 in',
        '13 out 0',
      ])
      expect(pins.slice(-7)).toEqual(['7 0', '32 off', '33 off', '15 off', '13 0', 'the end', ''])
      expect((await run('LED(9).on()')).end.message).toMatch(/^Pin 9 cannot be used/)
    })

    test.for([
      ['waits', 'wait(60)', 1.5],
      ['is just ending', '', 1.5],
      ['refuses', 'while True:\n    try:\n        led.on()\n    except BaseException:\n        pass', 4],
    ] as const)('stops a program that %s', async ([, code, most], { jetson: { run, read } }) => {
      let since = 0
      const r = await run(`led = LED(7)\nled.on()\nsay("on")\n${code}`, (c) => {
        since ||= Date.now()
        c.stop()
      })
      expect(r.end).toEqual({})
      expect((Date.now() - since) / 1000).toBeLessThan(most)
      expect(read('pins.txt')).toMatch(/\n7 0\nthe end\n$/)
    })

    test.for([
      ['talks', 'while True:\n    say("still here")\n    wait(0.05)'],
      ['waits', 'wait(60)'],
      [
        'cannot reach its robot',
        'import sys, types\nsys.modules["island._luma"] = types.SimpleNamespace(last_halt=lambda: 1 / 0)\nwait(60)',
      ],
    ])(
      'leaves no pin on when the connection breaks and the program %s',
      async ([, code], { jetson: { run, read } }) => {
        void run(`led = LED(7)\nled.on()\nsay("on")\n${code}`, (c) => c['client']?.destroy())
        await until(() => read('pins.txt').includes('the end'), 8)
        expect(read('pins.txt')).toMatch(/\n7 0\nthe end\n$/)
      },
    )

    describe('Luma-1', () => {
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
        const button = new Computer()
        const press = () => button.emergency(luma.target(), () => {})
        const pressing = async (c: Computer) => {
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
        const pressed = new Computer().emergency(luma.target(), () => {})
        await expect(pressed).rejects.toThrow('Use the switch at the robot.')
      })
    })
  },
)
