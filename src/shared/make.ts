// Makes packs from what a person fills in. No screen in here, so it can be tested.
import { type Block, type Code, type Input, type Pack, FORMAT } from './format.ts'

export const emptyPack = (id: string, name = 'My add-on'): Pack => ({
  format: FORMAT,
  id,
  name,
  version: '1.0.0',
  categories: [],
  robots: [],
  blocks: [],
  worlds: [],
  examples: [],
  lessons: [],
})

/** "Raise an arm (new)" becomes "raise-an-arm-new", and gets a number when that is taken. */
export function slug(name: string, taken: Iterable<string> = []) {
  const plain = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 34)
    .replace(/-$/, '')
  const base = plain || 'thing'
  const used = new Set(taken)
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`
    if (!used.has(id)) return id
  }
}
/** Makes a new version number, so that others see that something changed. */
export const bump = (v: string) => v.replace(/\d+$/, (n) => String(Number(n) + 1))
export function put<K extends 'blocks' | 'categories'>(pack: Pack, key: K, item: Pack[K][number]): Pack {
  const list = pack[key] as { id: string }[]
  const at = list.findIndex((x) => x.id === item.id)
  return {
    ...pack,
    version: bump(pack.version),
    [key]: at < 0 ? [...list, item] : list.map((x, i) => (i === at ? item : x)),
  }
}

// ---- blocks
/** The words in braces, in their order */
export const slots = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))]
export interface BlockDraft {
  id?: string
  text: string
  category: string
  shape: 'action' | 'value'
  gives: 'number' | 'text' | 'boolean'
  inputs: Record<string, Input>
  python: CodeDraft
  help: string
}
export interface CodeDraft {
  code: string
  imports: string
  functions: string
}
const noCode: CodeDraft = { code: '', imports: '', functions: '' }
const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
function toCode(d: CodeDraft): Code | undefined {
  if (!d.code.trim()) return undefined
  const more = {
    ...(lines(d.imports).length ? { imports: lines(d.imports) } : {}),
    // An empty line ends a function, so that two helpers with the same name in two blocks are written once.
    ...(d.functions.trim() ? { functions: d.functions.trim().split(/\n\s*\n(?=\S)/) } : {}),
  }
  const code = d.code.replace(/\s+$/, '')
  return Object.keys(more).length ? { code, ...more } : code
}
function fromCode(c: Code | undefined): CodeDraft {
  if (!c) return noCode
  if (typeof c === 'string') return { ...noCode, code: c }
  return {
    code: c.code,
    imports: (c.imports ?? []).join('\n'),
    functions: (c.functions ?? []).join('\n\n'),
  }
}
export function toBlock(d: BlockDraft, taken: string[]): Block {
  const inputs = Object.fromEntries(
    slots(d.text).map((k) => [k, d.inputs[k] ?? { type: 'number' as const, default: 0 }]),
  )
  const python = toCode(d.python)
  return {
    id: d.id ?? slug(d.text.replace(/\{\w+\}/g, ' '), taken),
    text: d.text.trim(),
    category: d.category,
    shape: d.shape,
    ...(d.shape === 'value' ? { gives: d.gives } : {}),
    inputs,
    ...(python ? { python } : {}),
    ...(d.help.trim() ? { help: d.help.trim() } : {}),
  }
}
export const fromBlock = (b: Block): BlockDraft => ({
  id: b.id,
  text: b.text,
  category: b.category,
  shape: b.shape === 'value' ? 'value' : 'action',
  gives: b.gives === 'text' || b.gives === 'boolean' ? b.gives : 'number',
  inputs: b.inputs,
  python: fromCode(b.python),
  help: b.help ?? '',
})
