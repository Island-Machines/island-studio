// The guides stay true: their links lead somewhere and their examples work.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { catalog } from '../src/shared/format.ts'
import { generate } from '../src/shared/generate.ts'
import { readAddon } from '../src/shared/packs.ts'
import { schema } from '../tools/schema.ts'
import { all, b, program, root } from './helpers.ts'
import { python } from './simulate.ts'

const guides = ['README.md', 'CONTRIBUTING.md', 'docs/tutorial.md', 'docs/add-ons.md', 'docs/real-robot.md']
const read = (file: string) => readFileSync(join(root, file), 'utf8')
const examples = (guide: string, language: string) =>
  [...read(guide).matchAll(new RegExp('```' + language + '\\n([\\s\\S]*?)```', 'g'))].map((m) => m[1])

test('every link leads somewhere', () => {
  // The names GitHub gives to headings
  const headings = (file: string) =>
    [...read(file).matchAll(/^#+ (.*)$/gm)].map(([, h]) =>
      h
        .toLowerCase()
        .replace(/[^\w\- ]/g, '')
        .replace(/ /g, '-'),
    )
  const lost: string[] = []
  for (const guide of guides)
    for (const [, link] of read(guide).matchAll(/\]\((?!https?:)([^)\s]+)\)/g)) {
      const [file, heading] = link.split('#')
      const to = file ? join(dirname(guide), file) : guide
      if (!existsSync(join(root, to)) || (heading && !headings(to).includes(heading)))
        lost.push(`${guide}: ${link}`)
    }
  // The buttons in Settings open guides, too.
  for (const [, file] of read('src/ui/screens/settings.tsx').matchAll(/<Guide file="([^"]+)"/g))
    if (!guides.includes(`docs/${file}`)) lost.push(`Settings: ${file}`)
  expect(lost).toEqual([])
})

test('the add-on in the guide works', async () => {
  const [pack, world] = examples('docs/add-ons.md', 'json').map((t) => JSON.parse(t))
  const party = { ...readAddon({ ...pack, worlds: [world] }, 'docs/add-ons.md'), builtin: false }
  const { code, problems } = generate(
    { name: 'Party' },
    program([b('party/cheer', { times: 2, words: 'Hurray!' }), b('luma-1/walk', { distance: 200 })]),
    catalog([...Object.values(all.packs), party]),
  )
  expect(problems).toEqual([])
  all.worlds['party/gate'] = party.worlds[0]
  const r = await python(code, { world: 'party/gate', seconds: 40 })
  expect(r.mistake).toBeUndefined()
  expect(r.text).toContain('Hurray!')
  // It went through the gate and pushed the box away.
  expect(r.fallen).toBe(false)
  expect(r.robot.distance).toBeGreaterThan(1.8)
})

test('the schema for editors fits the format', () => {
  expect(read('docs/pack.schema.json')).toBe(schema())
})

test('all the Python in the tutorial runs', async () => {
  const words: string[] = []
  for (const [row] of read('docs/tutorial.md').matchAll(/^\| (Walking|Arms|Sensing|Words|Time)\b.*$/gm))
    for (const [, code] of row.matchAll(/`([^`]+)`/g)) if (/^[\w.]+(\(.*\))?$/.test(code)) words.push(code)
  expect(words.length).toBeGreaterThan(15)
  const programs = [
    ...examples('docs/tutorial.md', 'python'),
    ['from island import *', ...words].join('\n'),
    ...examples('README.md', 'python'),
  ]
  for (const code of programs) {
    const r = await python(`${code}\nsay("done")`, { seconds: 90, typed: 'Ada\n' })
    expect(r.mistake, code).toBeUndefined()
    expect(r.text, code).toMatch(/done\n$/)
    expect(r.fallen, code).toBe(false)
  }
})
