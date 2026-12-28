// The blocks people make themselves have to work like the ones that come with Studio.
import { expect, test, vi } from 'vitest'
import { catalog, Pack, parse } from '../src/shared/format.ts'
import { generate } from '../src/shared/generate.ts'
import * as make from '../src/shared/make.ts'
import { all, b, program } from './helpers.ts'

vi.stubGlobal('window', { island: { call() {}, on() {} } })
const { starter } = await import('../src/ui/projects.ts')

test('names become ids that are free', () => {
  expect(make.slug('Funny walks (new)')).toBe('funny-walks-new')
  expect(make.slug('3 steps')).toBe('steps')
  expect(make.slug('机器人')).toBe('thing')
  expect(make.slug('Arm', ['arm', 'arm-2'])).toBe('arm-3')
})

test('a block of your own runs like any other', () => {
  const block = make.toBlock(
    {
      text: 'nod {times} times',
      category: 'luma-1/arms',
      shape: 'action',
      gives: 'number',
      inputs: { times: { type: 'number', default: 3 } },
      python: {
        code: 'nod({times:whole})',
        imports: 'import math\n',
        functions: 'def nod(times):\n    for _ in range(times):\n\n        wait(1)',
      },
      help: '',
    },
    [],
  )
  expect(block.id).toBe('nod-times')
  // The same block comes back when somebody changes it.
  expect(make.toBlock(make.fromBlock(block), [])).toEqual(block)
  const pack = make.put(make.emptyPack('my-1234'), 'blocks', block)
  expect(pack.version).toBe('1.0.1')
  const more = catalog([...Object.values(all.packs), { ...parse(Pack, pack, 'mine'), builtin: false }])
  const nod = { ...b('core/wait', { seconds: 4 }), type: 'my-1234/nod-times' }
  nod.inputs = { times: nod.inputs!.seconds }
  const { code, problems } = generate({ name: 'T' }, program([nod]), more)
  expect(problems).toEqual([])
  expect(code).toContain('import math\nfrom island import *\n\ndef nod(times):\n    for _ in range(times):')
  expect(code).toMatch(/\nnod\(4\)\n$/)
})

test('a new project begins with a program that works', () => {
  const { code, problems } = generate({ name: 'T' }, starter, all)
  expect(problems).toEqual([])
  expect(code).toMatch(/\nrobot\.walk\(0\.5\)\nwave\("right"\)\n$/)
})
