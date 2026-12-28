// Blocks in, readable code out. Works on the saved blocks (plain JSON), so it runs anywhere and needs no screen.
import type { Block, Catalog, Code, Input, Project } from './format.ts'

export interface Node {
  type: string
  id?: string
  x?: number
  y?: number
  fields?: Record<string, unknown>
  inputs?: Record<string, { block?: Node; shadow?: Node } | undefined>
  next?: { block?: Node }
  extraState?: { name?: string; params?: (string | { name: string; id?: string })[] }
  disabledReasons?: string[]
}
export interface Blocks {
  blocks?: { blocks?: Node[] }
  variables?: { id: string; name: string }[]
}
export interface Problem {
  message: string
  block?: string
  file?: string
  line?: number
  column?: number
}
export interface Program {
  code: string
  /** The block that wrote each line */
  lines: (string | undefined)[]
  problems: Problem[]
}

type Type = 'boolean' | 'whole' | 'number' | 'text'
interface Value {
  code: string
  type: Type
  literal?: boolean
}
interface Line {
  text: string
  block?: string
}

const empty: Record<Type, string> = { boolean: 'False', whole: '0', number: '0', text: '""' }
const tab = '    '

// Names that already mean something: in Python, in the island library, or in the code that blocks write.
const reserved = new Set(
  `and as assert async await break class continue def del elif else except False finally for from global if import in is lambda
  None nonlocal not or pass raise return True try while with yield
  abs all any bool dict float format id input int len list max min open print range round set sorted str sum type
  every math number plot random read_line robot say scale seconds typed wait`.split(/\s+/),
)
/** Turns "My speed" into a name that Python accepts, and keeps names apart. */
export function identifier(name: string, taken: Iterable<string> = []) {
  let base = name
    .normalize('NFKD')
    .replace(/[^\w ]/g, '')
    .trim()
    .replace(/\s+/g, '_')
  if (!/^[A-Za-z_]/.test(base)) base = `value_${base}`.replace(/_$/, '')
  const used = new Set(taken)
  let out = base
  for (let i = 2; reserved.has(out) || used.has(out); i++) out = `${base}_${i}`
  return out
}

const pieces = (c: Code) => (typeof c === 'string' ? { code: c } : c)
const number = (n: unknown) => String(Number(n) || 0)
/** Whether a value can stand next to an operator without brackets. */
function whole(code: string) {
  let rest = code.replace(/"(?:[^"\\]|\\.)*"/g, 's')
  for (let last = ''; last !== rest;) [last, rest] = [rest, rest.replace(/\([^()]*\)|\[[^[\]]*\]/g, '')]
  return /^-?[\w.]*$/.test(rest)
}
const join = (a: Type | undefined, b: Type | undefined): Type | undefined =>
  !a || a === b
    ? b
    : !b
      ? a
      : a === 'text' || b === 'text'
        ? 'text'
        : a === 'number' || b === 'number'
          ? 'number'
          : 'whole'

export function generate(project: Pick<Project, 'name'>, workspace: Blocks, catalog: Catalog): Program {
  const problems: Problem[] = []
  const tell = (message: string, block: Node) => {
    if (!problems.some((p) => p.message === message && p.block === block.id))
      problems.push({ message, block: block.id })
  }
  const top = workspace.blocks?.blocks ?? []
  const definitions = top.filter((b) => b.type.startsWith('procedures_def') && !b.disabledReasons?.length)

  // ---- names. The functions that blocks bring along keep theirs.
  const taken = new Set(
    Object.values(catalog.blocks)
      .flatMap((d) => (typeof d.python === 'object' ? (d.python.functions ?? []) : []))
      .flatMap((f) => [...f.matchAll(/^def (\w+)/gm)].map((m) => m[1])),
  )
  const variables = new Map<string, string>()
  const byName = new Map<string, string>()
  for (const v of workspace.variables ?? []) {
    const n = identifier(v.name, taken)
    taken.add(n)
    variables.set(v.id, n)
    byName.set(v.name, n)
  }
  const functions = new Map<string, string>()
  for (const d of definitions) {
    const n = identifier(String(d.fields?.NAME ?? 'my block'), taken)
    taken.add(n)
    functions.set(String(d.fields?.NAME), n)
  }
  const params = (n: Node) => (n.extraState?.params ?? []).map((p) => (typeof p === 'string' ? p : p.name))

  // ---- what the program collects on its way
  const imports = new Set<string>()
  const helpers = new Set<string>()
  const types = new Map<string, Type>() // variable, parameter "f(a", result "f()"
  const used = new Set<string>()
  const numbers = new Map<Node, number>()
  let changed = false
  let scope = '' // the My Block being written
  let assigned = new Set<string>()
  const learn = (key: string, type: Type | undefined) => {
    const next = join(types.get(key), type)
    if (next && next !== types.get(key)) {
      types.set(key, next)
      changed = true
    }
  }

  function add(c: ReturnType<typeof pieces>, fill: (t: string) => string) {
    for (const i of c.imports ?? []) imports.add(i)
    for (const f of c.functions ?? []) helpers.add(fill(f))
  }

  // ---- values
  function value(n: Node | undefined, wanted: Input, owner: Node): Value {
    if (!n || n.disabledReasons?.length) {
      if (wanted.type === 'boolean') {
        tell('This block needs a condition. Drop a six-sided block into the empty slot.', owner)
        return { code: 'False', type: 'boolean', literal: true }
      }
      if (wanted.type === 'text') return { code: '""', type: 'text', literal: true }
      return { code: '0', type: 'whole', literal: true }
    }
    if (n.type === 'math_number') {
      const code = number(n.fields?.NUM)
      return { code, type: /^-?\d+$/.test(code) ? 'whole' : 'number', literal: true }
    }
    if (n.type === 'text')
      return { code: JSON.stringify(String(n.fields?.TEXT ?? '')), type: 'text', literal: true }
    if (n.type === 'variables_get') return variable(n.fields?.VAR)
    if (n.type === 'procedures_callreturn') {
      const name = String(n.extraState?.name)
      return { code: call(n), type: types.get(`${name}()`) ?? 'number' }
    }
    const def = catalog.blocks[n.type]
    if (!def?.python) {
      missing(n)
      return { code: '0', type: 'whole' }
    }
    const c = pieces(def.python)
    const args = inputs(n, def)
    add(c, (t) => fill(t, n, def, args))
    const same = Object.entries(def.inputs)
      .filter(([, i]) => i.type === 'number' || i.type === 'any')
      .reduce<Type | undefined>((t, [k]) => join(t, args[k]?.type), undefined)
    return {
      code: fill(c.code, n, def, args),
      type: def.gives === 'same' ? (same ?? 'number') : (def.gives ?? 'number'),
    }
  }
  function variable(field: unknown): Value {
    const id = String((field as { id?: string })?.id ?? field ?? '')
    const name = variables.get(id) ?? 'value'
    const own = scope && types.get(`${scope}(${name}`)
    if (!own) used.add(name)
    return { code: name, type: own || types.get(name) || 'whole' }
  }
  function call(n: Node) {
    const name = String(n.extraState?.name)
    if (!functions.has(name)) tell(`The block "${name}" does not exist any more.`, n)
    const args = params(n).map((p, i) => {
      const v = value(n.inputs?.[`ARG${i}`]?.block ?? n.inputs?.[`ARG${i}`]?.shadow, { type: 'any' }, n)
      learn(`${name}(${byName.get(p) ?? identifier(p)}`, v.type)
      return v.code
    })
    return `${functions.get(name) ?? identifier(name)}(${args.join(', ')})`
  }
  const missing = (n: Node) =>
    tell(`This block comes from the add-on "${n.type.split('/')[0]}", which is not installed.`, n)

  type Args = Record<string, Value & { body?: Line[] }>
  function inputs(n: Node, def: Block): Args {
    const out: Args = {}
    for (const [key, i] of Object.entries(def.inputs)) {
      const field = n.fields?.[key]
      if (i.type === 'blocks') out[key] = { code: '', type: 'text', body: stack(n.inputs?.[key]?.block) }
      else if (i.type === 'choice') {
        const option = i.options.find((o) => o.value === field) ?? i.options[0]
        out[key] = { code: option.value, type: 'text' }
      } else if (i.type === 'variable') out[key] = variable(field)
      else out[key] = value(n.inputs?.[key]?.block ?? n.inputs?.[key]?.shadow, i, n)
    }
    for (const [key, i] of Object.entries(def.inputs))
      if (i.type === 'variable' && i.gets) {
        const type = i.gets in def.inputs ? out[i.gets].type : (i.gets as Type)
        learn(types.has(`${scope}(${out[key].code}`) ? `${scope}(${out[key].code}` : out[key].code, type)
        assigned.add(out[key].code)
      }
    return out
  }

  /** Puts the values into a template. Adds brackets and conversions only where the result needs them. */
  function fill(template: string, n: Node, def: Block, args: Args): string {
    let out = ''
    let rest = template
    for (;;) {
      const m = /\{(#|[a-z]\w*)(?::(\w+))?\}/.exec(rest)
      if (!m) return out + rest
      out += rest.slice(0, m.index)
      rest = rest.slice(m.index + m[0].length)
      const [all, key, to] = m
      if (key === '#') {
        if (!numbers.has(n)) numbers.set(n, numbers.size + 1)
        out += numbers.get(n)
        continue
      }
      const v = args[key]
      const input = def.inputs[key]
      if (!v || !input) {
        out += all
        continue
      }
      if (['choice', 'variable'].includes(input.type)) {
        out += v.code
        continue
      }
      // 0.5 * 1000 becomes 500, because that is what a person would write.
      const math =
        v.literal &&
        v.type !== 'text' &&
        /[(,]\s*$/.test(out) &&
        /^\s*([*+/])\s*(\d+(?:\.\d+)?)(?=\s*[),])/.exec(rest)
      if (math) {
        const a = Number(v.code)
        const b = Number(math[2])
        out += number(Number((math[1] === '*' ? a * b : math[1] === '/' ? a / b : a + b).toPrecision(12)))
        rest = rest.slice(math[0].length)
        continue
      }
      const code = convert(v, to)
      const alone = /(^|[(,[\n]|[^=!<>+*/-]=|\breturn)\s*$/.test(out) && /^\s*([),;:\]\n]|$)/.test(rest)
      const bare = alone || (whole(code) && !(/-\s*$/.test(out) && code.startsWith('-')))
      out += bare ? code : `(${code})`
    }
  }
  function convert(v: Value, to: string | undefined) {
    if (to === 'text' && v.type !== 'text')
      return v.type === 'number' ? `format(${v.code}, ".2f")` : `str(${v.code})`
    return to === 'whole' && v.type === 'number' ? `int(${v.code})` : v.code
  }

  // ---- actions
  function stack(n: Node | undefined): Line[] {
    const out: Line[] = []
    for (; n; n = n.next?.block) if (!n.disabledReasons?.length) out.push(...action(n))
    return out
  }
  function action(n: Node): Line[] {
    if (n.type === 'procedures_callnoreturn') return [{ text: call(n), block: n.id }]
    const def = catalog.blocks[n.type]
    if (!def?.python) {
      missing(n)
      return []
    }
    const c = pieces(def.python)
    const args = inputs(n, def)
    add(c, (t) => fill(t, n, def, args))
    const out: Line[] = []
    // Bodies go in line by line, so that every line keeps the block that wrote it.
    let text = ''
    const flush = () => {
      if (text)
        out.push(
          ...fill(text.replace(/\n$/, ''), n, def, args)
            .split('\n')
            .map((t) => ({ text: t, block: n.id })),
        )
      text = ''
    }
    for (const row of c.code.split('\n')) {
      const m = /^(\s*)\{([a-z]\w*)\}$/.exec(row)
      const body = m && args[m[2]]?.body
      if (!body) {
        text += row + '\n'
        continue
      }
      flush()
      const inside = body.length ? body : [{ text: 'pass', block: n.id }]
      out.push(...indent(inside, m[1].length ? tab : ''))
    }
    flush()
    return out
  }
  const indent = (lines: Line[], by = tab) => lines.map((l) => ({ ...l, text: l.text && by + l.text }))
  const plain = (text: string): Line[] => text.split('\n').map((t) => ({ text: t }))

  function define(d: Node): Line[] {
    const key = String(d.fields?.NAME)
    const name = functions.get(key)!
    scope = key
    const outer = assigned
    assigned = new Set()
    const args = params(d).map((p) => byName.get(p) ?? identifier(p))
    for (const a of args) if (!types.has(`${key}(${a}`)) types.set(`${key}(${a}`, 'whole')
    const body = stack(d.inputs?.STACK?.block)
    if (d.type === 'procedures_defreturn') {
      const v = value(d.inputs?.RETURN?.block, { type: 'any' }, d)
      learn(`${key}()`, v.type)
      body.push({ text: `return ${v.code}`, block: d.id })
    }
    const globals = [...assigned].filter((a) => !args.includes(a))
    assigned = outer
    scope = ''
    if (globals.length) body.unshift({ text: `global ${globals.join(', ')}`, block: d.id })
    return [
      { text: `def ${name}(${args.join(', ')}):`, block: d.id },
      ...indent(body.length ? body : [{ text: 'pass' }]),
    ]
  }

  // ---- the program. What a variable holds depends on the rest, so repeat until nothing new is learned.
  let main: Line[] = []
  let own: Line[][] = []
  const start = top.find((b) => catalog.blocks[b.type]?.shape === 'start')
  for (let round = 0; round < 8; round++) {
    changed = false
    for (const s of [imports, helpers, used, assigned]) s.clear()
    numbers.clear()
    main = stack(start?.next?.block)
    own = definitions.map(define)
    if (!changed) break
  }

  // ---- put it on paper
  const out: Line[] = []
  const section = (lines: Line[]) => {
    if (lines.length) out.push(...(out.length ? [{ text: '' }] : []), ...lines)
  }
  section(plain(`# ${project.name.replace(/\s+/g, ' ')}`))
  const holders = [...new Set([...used, ...assigned])].filter((v) => [...variables.values()].includes(v))
  const values = holders.map((v) => ({ text: `${v} = ${empty[types.get(v) ?? 'whole']}` }))
  section([
    ...[...imports]
      .filter((i) => i !== 'from island import *')
      .sort()
      .map((text) => ({ text })),
    { text: 'from island import *' },
  ])
  section(values)
  for (const h of helpers) section(plain(h))
  for (const f of own) section(f)
  section(main)
  return {
    code: out.map((l) => l.text).join('\n') + '\n',
    lines: out.map((l) => l.block),
    problems,
  }
}

/** All blocks that a program contains, also those inside others. A call of your own block counts as "core/my-block". */
export function used(program: Blocks): string[] {
  const visit = (n: Node | undefined): string[] =>
    n
      ? [
          n.type.startsWith('procedures_call') ? 'core/my-block' : n.type,
          ...visit(n.next?.block),
          ...Object.values(n.inputs ?? {}).flatMap((i) => [...visit(i?.block), ...visit(i?.shadow)]),
        ]
      : []
  return (program.blocks?.blocks ?? []).flatMap(visit)
}
