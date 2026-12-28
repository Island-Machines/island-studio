// Every lesson can be solved, none is solved before you begin, and every example runs.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parse, Project } from '../src/shared/format.ts'
import { type Blocks, generate, type Node, used } from '../src/shared/generate.ts'
import { all, b, chain, program, root } from './helpers.ts'
import { python } from './simulate.ts'

type Options = NonNullable<Parameters<typeof python>[2]>
const read = (folder: string) => {
  const at = join(root, 'packs/learn', folder)
  const project = parse(Project, JSON.parse(readFileSync(join(at, 'island.json'), 'utf8')), folder)
  const file = (name: string) => readFileSync(join(at, name), 'utf8')
  return {
    project,
    blocks: project.mode === 'blocks' ? (JSON.parse(file('program.blocks.json')) as Blocks) : undefined,
    file,
  }
}
const translate = (project: ReturnType<typeof read>['project'], blocks: Blocks) => {
  // Blocks run as Python in the simulator, on every board.
  const made = generate(project, blocks, all, 'python')
  expect(made.problems.filter((p) => !p.warning)).toEqual([])
  return made.code
}

const luma = (id: string, args: Parameters<typeof b>[1] = {}) => b(`luma-1/${id}`, args)
const say = (words: string) => b('core/say', { words })
const walk = (distance: number) => luma('walk', { distance })
const turn = (direction: string, degrees: number) => luma('turn', { direction: `"${direction}"`, degrees })
const arms = (side: string, place: string) => luma('arm', { side: `"${side}"`, place: `"${place}"` })
const number = { var: 'number' }
const shoulder = '"right shoulder pitch"'
const dance: Node = { type: 'procedures_callnoreturn', extraState: { name: 'dance' } }

const solutions: Record<string, [Blocks | string, Options?]> = {
  hello: [program([say('Hello!'), luma('wave', { side: '"right"' }), say('Nice to meet you')])],
  'first-steps': [program([walk(100), turn('left', 180), walk(100)]), { seconds: 30 }],
  square: [program([b('core/repeat', { times: 4, do: [walk(50), turn('left', 90)] })]), { seconds: 45 }],
  circle: [
    program([luma('go', { speed: 20, turn: 15 }), b('core/wait', { seconds: 24 }), luma('halt')]),
    { seconds: 30 },
  ],
  corner: [program([walk(100), turn('left', 90), walk(200)]), { seconds: 30 }],
  balance: [
    program([
      arms('both', 'out'),
      walk(150),
      b('core/if-else', {
        condition: luma('fallen'),
        do: [say('Ouch!')],
        otherwise: [say('Still standing')],
      }),
    ]),
    { seconds: 20 },
  ],
  joints: [
    program(
      [
        b('core/count', {
          number,
          first: 1,
          last: 17,
          do: [
            luma('joint', {
              joint: shoulder,
              angle: b('core/multiply', { a: number, b: 10 }),
              seconds: 0.5,
            }),
            b('core/plot', { value: luma('angle', { joint: shoulder }), name: 'shoulder' }),
          ],
        }),
      ],
      ['number'],
    ),
    { seconds: 15 },
  ],
  orders: [
    program(
      [
        b('core/forever', {
          do: [
            say('Left or right?'),
            b('core/set', { variable: { var: 'answer' }, value: b('core/read-typed') }),
            b('core/if-else', {
              condition: b('core/compare', {
                a: { var: 'answer' },
                is: '==',
                b: b('core/word', { words: 'left' }),
              }),
              do: [turn('left', 45)],
              otherwise: [turn('right', 45)],
            }),
          ],
        }),
      ],
      ['answer'],
    ),
    { seconds: 12, typed: 'left\nleft\n' },
  ],
  'own-block': [
    program(
      [say('Watch me dance!'), dance, dance],
      [],
      [
        {
          type: 'procedures_defnoreturn',
          fields: { NAME: 'dance' },
          inputs: {
            STACK: {
              block: chain([arms('both', 'out'), arms('both', 'up'), arms('both', 'down')]),
            },
          },
        },
      ],
    ),
    { seconds: 10 },
  ],
  'first-code': [
    `from island import *

for i in range(3):
    robot.arm("right", "up")
    robot.arm("right", "down")
    say("Round", i + 1)

robot.walk(0.5)
`,
    { seconds: 15 },
  ],
}

describe.each(Object.entries(all.lessons).filter(([ref]) => ref.startsWith('learn/')))(
  '%s',
  (ref, lesson) => {
    const { project, blocks, file } = read(lesson.project)
    const run = (code: string, program: Blocks | undefined, o: Options = {}) =>
      python(project, code, { goals: lesson.goals, uses: (x) => used(program ?? {}).includes(x), ...o })
    test('is not solved before you begin', { timeout: 60_000 }, async () => {
      const start = await run(blocks ? translate(project, blocks) : file('main.py'), blocks, { seconds: 6 })
      expect(start.mistake).toBeUndefined()
      expect(start.done.every(Boolean)).toBe(false)
    })
    test('can be solved', { timeout: 60_000 }, async () => {
      const [answer, options] = solutions[ref.split('/')[1]]
      const code = typeof answer === 'string' ? answer : translate(project, answer)
      const end = await run(code, typeof answer === 'string' ? undefined : answer, options)
      expect(end.mistake).toBeUndefined()
      expect(end.robot?.luma?.command('fallen', {}).value ?? false).toBe(false)
      expect(lesson.goals.filter((_, i) => !end.done[i])).toEqual([])
    })
  },
)

const examples: Record<string, [Options, (r: Awaited<ReturnType<typeof python>>) => void]> = {
  patrol: [
    { seconds: 45 },
    (r) => {
      expect(r.text.match(/Corner \d/g)).toEqual(['Corner 1', 'Corner 2', 'Corner 3', 'Corner 4'])
      expect(r.robot!.turned).toBeGreaterThan(300)
    },
  ],
  remote: [
    {
      seconds: 12,
      typed: [
        [1, 'w\n'],
        [4, 'd\n'],
        [9, 's\n'],
      ],
    },
    (r) => {
      expect(r.robot!.distance).toBeGreaterThan(0.5)
      expect(r.robot!.turned).toBeGreaterThan(40)
      expect(r.robot!.luma!.control.phase).toBe('stand')
    },
  ],
  skittles: [
    { seconds: 20 },
    (r) => {
      const heights = r.robot!.bodies.flatMap((name, i) =>
        name.startsWith('box_') ? [(r.robot!.data.xpos as Float64Array)[3 * i + 2]] : [],
      )
      expect(heights.length).toBe(6)
      expect(heights.filter((z) => z < 0.14).length).toBeGreaterThan(3) // they lie on their side
    },
  ],
  dance: [{ seconds: 25 }, (r) => expect(r.text).toMatch(/left:-?\d+.*,right:-?\d+/)],
}
test.each(Object.entries(all.examples).filter(([ref]) => ref.startsWith('learn/')))(
  '%s runs',
  { timeout: 90_000 },
  async (ref, example) => {
    const { project, blocks, file } = read(example.project)
    const [options, look] = examples[ref.split('/')[1]]
    const end = await python(project, blocks ? translate(project, blocks) : file('main.py'), options)
    expect(end.mistake).toBeUndefined()
    expect(end.robot!.luma!.command('fallen', {}).value).toBe(false)
    look(end)
  },
)
