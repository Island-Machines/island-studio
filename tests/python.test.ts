import { expect, test } from 'vitest'
import { Goals } from '../src/sim/goals.ts'
import { python } from './simulate.ts'

test('a program prints, waits and ends', async () => {
  const r = await python(
    'from island import *\nsay("a", 1.5)\nwait(2)\nsay(round(seconds()))\nplot("x", 3)\nimport time\ntime.sleep(1)\nprint(round(time.monotonic()))',
  )
  expect(r.mistake).toBeUndefined()
  expect(r.text).toBe('a 1.50\n2\nx:3\n3\n')
})

test('a mistake names the line and gives Python its own hint', async () => {
  expect((await python('from island import *\nspeed = 13\nsay(sped)')).mistake).toEqual({
    message: "NameError: name 'sped' is not defined. Did you mean: 'speed'?",
    file: 'main.py',
    line: 3,
  })
  expect((await python('x = 1\nif x\n  pass')).mistake).toMatchObject({
    message: "SyntaxError: expected ':'",
    line: 2,
  })
})

test('typed lines reach the program', async () => {
  const r = await python(
    'from island import *\nname = read_line()\nsay("Hi", name)\nage = input("Age? ")\nsay(number(age) + 1, typed())',
    { typed: 'Ada\n36\n' },
  )
  expect(r.text).toBe('Hi Ada\nAge? 37.00 False\n')
})

test('Luma-1 walks, turns, moves an arm and stays on its feet', { timeout: 60_000 }, async () => {
  const heights: number[] = []
  const r = await python(
    `from island import *
robot.arm("left", "up")
say(round(robot.angle("left shoulder pitch")))
robot.walk(1)
robot.turn("left", 90)
say("fallen" if robot.fallen else "standing")
robot.move("left knee", 3)`,
    { seconds: 60, watch: (r) => heights.push(r.data.qpos[2]) },
  )
  expect(r.text).toMatch(/^1[67]\d\nstanding\n$/)
  expect(r.mistake!.message).toMatch(/^Luma-1 has no joint "left knee" you can move/)
  expect(r.robot.distance).toBeGreaterThan(0.9)
  expect(Math.min(...heights)).toBeGreaterThan(0.05) // it lies far lower when it falls
  expect(r.robot.turned).toBeGreaterThan(80)
  expect(r.robot.turned).toBeLessThan(100)
})

test('Luma-1 stops where it should', { timeout: 60_000 }, async () => {
  const r = await python('from island import *\nrobot.walk(0.5)', { seconds: 30 })
  expect(Math.abs(r.robot.distance - 0.5)).toBeLessThan(0.06)
})
test('a fall ends the walk, and nothing counts any more', { timeout: 60_000 }, async () => {
  const fell = { distance: 0, time: 0 }
  const code = `from island import *
robot.arm("both", "up")
robot.walk(3)
say(robot.fallen, seconds())
wait(5)`
  const r = await python(code, {
    seconds: 30,
    watch: ({ luma, distance, data }) => {
      if (!fell.time && luma.command('fallen', {}).value) Object.assign(fell, { distance, time: data.time })
    },
  })
  expect(fell.distance).toBeGreaterThan(1)
  expect(r.robot.distance).toBe(fell.distance)
  const [, went] = /^True (.*)\n$/.exec(r.text) ?? []
  expect(Number(went) - fell.time).toBeLessThan(0.1)
})
test('a goal hears words that arrive letter by letter', () => {
  const goals = new Goals([{ says: 'Round 5' }], () => false)
  for (const letter of 'Round 4\r\nround 5') goals.hear(letter)
  expect(goals.done).toEqual([true])
})
