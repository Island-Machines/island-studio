import { expect, test } from 'vitest'
import { generate, identifier, type Node } from '../src/shared/generate.ts'
import { all, b, program, sample } from './helpers.ts'
import { python } from './simulate.ts'

const project = { name: 'Patrol' }
const turn = b('luma-1/turn', { direction: '"left"', degrees: 90 })
const patrol = [
  b('core/repeat', { times: 4, do: [b('luma-1/walk', { distance: 50 }), turn] }),
  b('core/say', { words: 'Back again' }),
]
const define = (name: string, inside: Node, params: string[] = []) => ({
  type: 'procedures_defnoreturn',
  id: `define ${name}`,
  fields: { NAME: name },
  extraState: { params: params.map((p) => ({ name: p, id: p })) },
  inputs: { STACK: { block: inside } },
})

test('a program reads like a person wrote it', () => {
  const p = generate(project, program(patrol), all)
  expect(p.problems).toEqual([])
  expect(p.code).toMatchInlineSnapshot(`
    "# Patrol

    from island import *

    for _ in range(4):
        robot.walk(0.5)
        robot.turn("left", 90)
    say("Back again")
    "
  `)
})

test('every line knows the block that wrote it', () => {
  const choice = b('core/if-else', {
    condition: true,
    do: [b('core/say', { words: 'yes' })],
    otherwise: [],
  })
  const p = generate(project, program([...patrol, choice]), all)
  expect(p.code).toContain('if True:\n    say("yes")\nelse:\n    pass')
  const lines = p.code.split('\n')
  expect(p.lines).toHaveLength(lines.length - 1)
  expect(p.lines[lines.indexOf('    robot.walk(0.5)')]).toBe('luma-1/walk#50')
  expect(p.lines[lines.indexOf('    say("yes")')]).toBe('core/say#yes')
})

test('variables get a first value, brackets and conversions appear only where needed', () => {
  const [v, n, name] = [{ var: 'my speed' }, { var: 'n' }, { var: 'name' }]
  const p = program(
    [
      b('core/set', { variable: v, value: b('core/divide', { a: v, b: 2 }) }),
      b('core/set', {
        variable: n,
        value: b('core/multiply', { a: b('core/add', { a: n, b: 1 }), b: 3 }),
      }),
      b('core/set', { variable: name, value: 'Ada' }),
      b('core/repeat', { times: v, do: [b('core/wait', { seconds: b('core/add', { a: v, b: 1 }) })] }),
      b('core/say', { words: b('core/join', { a: name, b: n }) }),
    ],
    ['my speed', 'n', 'name'],
  )
  const { code, problems } = generate(project, p, all)
  expect(problems).toEqual([])
  expect(code).toContain('my_speed = 0\nn = 0\nname = ""\n')
  expect(code).toContain('my_speed = my_speed / 2')
  expect(code).toContain('n = (n + 1) * 3')
  expect(code).toContain('for _ in range(int(my_speed)):\n    wait(my_speed + 1)')
  expect(code).toContain('say(name + str(n))')
})

test('My blocks become functions with inputs and a result', () => {
  const half = {
    type: 'procedures_defreturn',
    id: 'half',
    fields: { NAME: 'half of' },
    extraState: { params: [{ name: 'x', id: 'x' }] },
    inputs: { RETURN: { block: b('core/divide', { a: { var: 'x' }, b: 2 }) } },
  }
  const count = b('core/change', { variable: { var: 'total' }, amount: 1 })
  const dance = define('dance', b('core/repeat', { times: { var: 'times' }, do: [count] }), ['times'])
  const call = (name: string, input: number) => ({
    id: name,
    extraState: { name, params: ['p'] },
    inputs: { ARG0: { block: { type: 'math_number', fields: { NUM: input } } } },
  })
  const p = program(
    [
      { type: 'procedures_callnoreturn', ...call('dance', 3) },
      b('core/say', { words: { type: 'procedures_callreturn', ...call('half of', 2.5) } }),
    ],
    ['times', 'total', 'x'],
    [dance, half],
  )
  const { code, problems } = generate(project, p, all)
  expect(problems).toEqual([])
  expect(code).toContain('total = 0\n\ndef dance(times):\n    global total\n    for _ in range(times):')
  expect(code).toContain('def half_of(x):\n    return x / 2\n')
  expect(code).toContain('dance(3)\nsay(half_of(2.5))')
  expect(code).not.toContain('\nx = 0')
})

test('a block of your own never takes the name of a function that another block brings along', () => {
  const wave = b('luma-1/wave', { side: '"right"' })
  const call = { type: 'procedures_callnoreturn', id: 'c', extraState: { name: 'wave' } }
  const { code } = generate(project, program([call], [], [define('wave', wave)]), all)
  expect(code).toContain('def wave(side):')
  expect(code).toContain('def wave_2():\n    wave("right")\n')
  expect(code).toMatch(/\nwave_2\(\)\n$/)
})

test('problems are told in plain words, with the block they belong to', () => {
  const problem = (block: Parameters<typeof program>[0][0]) =>
    generate(project, program([block]), all).problems[0]
  expect(problem({ type: 'other/thing', id: 'x' })).toEqual({
    message: 'This block comes from the add-on "other", which is not installed.',
    block: 'x',
  })
  expect(problem(b('core/if', { do: [] })).message).toMatch(/needs a condition/)
  expect(problem({ type: 'procedures_callnoreturn', id: 'c', extraState: { name: 'jump' } }).message).toBe(
    'The block "jump" does not exist any more.',
  )
})

test('names are safe', () => {
  expect(identifier('My speed')).toBe('My_speed')
  expect(identifier('robot')).toBe('robot_2')
  expect(identifier('2 fast', ['value_2_fast'])).toBe('value_2_fast_2')
  expect(identifier('café')).toBe('cafe')
  expect(identifier('速度')).toBe('value')
})

test('every block that comes with Studio runs', { timeout: 60_000 }, async () => {
  const blocks = Object.entries(all.blocks).filter(([, d]) => d.shape !== 'start')
  const last = ['core/forever', 'core/stop'] // nothing comes after these
  const actions = blocks.filter(([ref, d]) => d.shape !== 'value' && !last.includes(ref))
  const values = blocks.filter(([, d]) => d.shape === 'value')
  const list = [
    ...values.map(([ref]) => b('core/say', { words: sample(ref) })),
    ...actions.map(([ref]) => (ref === 'core/while' ? b(ref, { condition: false, do: [] }) : sample(ref))),
    b('core/say', { words: 'done' }),
    b('core/forever', { do: [b('core/stop')] }),
  ]
  const made = generate(project, program(list, ['n']), all)
  expect(made.problems).toEqual([])
  const r = await python(made.code, { seconds: 60, typed: '1\n2\n' })
  expect(r.mistake).toBeUndefined()
  expect(r.text).toMatch(/\ndone\n$/)
})
