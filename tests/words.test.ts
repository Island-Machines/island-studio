// The suggestions of the code editor come from the Python library itself.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { offers } from '../src/ui/words.ts'

const read = (name: string) => readFileSync(`python/island/${name}.py`, 'utf8')
const words = offers(read('__init__'))
const robot = offers(read('robots'), 'Luma')
const insert = (list: typeof words, name: string) => list.find(([n]) => n === name)?.[1]

test('everything the library offers is suggested, and says what it does', () => {
  const all = /__all__ = \[([^\]]+)/.exec(read('__init__'))![1].match(/\w+/g)!
  expect([...words.map(([n]) => n), 'robot'].sort()).toEqual([...all].sort())
  expect(robot.map(([n]) => n)).toEqual(expect.arrayContaining(['walk', 'turn', 'arm', 'fallen']))
  for (const [name, , about] of [...words, ...robot]) expect(about, name).toMatch(/\w/)
})
test('gaps are what a call needs', () => {
  expect(insert(words, 'say')).toBe('say($0)')
  expect(insert(words, 'every')).toBe('every(${1:name}, ${2:seconds})')
  expect(insert(robot, 'turn')).toBe('turn(${1:direction}, ${2:degrees})')
  expect(insert(robot, 'fallen')).toBe('fallen')
})
