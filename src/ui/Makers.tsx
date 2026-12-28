// Make your own blocks. They end up in an add-on that you can share.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { InstalledPack } from '../shared/api.ts'
import {
  type Catalog,
  type Category,
  catalog,
  type Colour,
  colours,
  type Input,
  Pack,
  parse,
} from '../shared/format.ts'
import { generate, type Node } from '../shared/generate.ts'
import {
  type BlockDraft,
  type CodeDraft,
  emptyPack,
  fromBlock,
  put,
  slots,
  slug,
  toBlock,
} from '../shared/make.ts'
import { Blockly, entry, paint, themes, toJson } from './blocks.ts'
import { Button, Dialog, Field, Segments, Select, Text } from './kit.tsx'
import { attempt, call, get, learnInfo, note, useStore } from './store.ts'
import { useDark } from './theme.ts'

const CodeEditor = lazy(() => import('./CodeEditor.tsx'))

/** The add-on that new things go into */
function myPack(id = get().info!.settings.mine): Pack {
  const found = get().info!.packs.find((p) => p.id === id && !p.builtin)
  if (!found) return emptyPack(id)
  const { builtin: _, base: __, ...pack } = found
  return pack
}
async function keep(pack: Pack, text: string) {
  const info = await attempt(() => call('savePack', pack))
  if (!info) return false
  learnInfo(info)
  note(text)
  return true
}
const full = (pack: Pack, id: string) => `${pack.id}/${id}`
const Extra = ({
  label,
  hint,
  value,
  onChange,
  rows = 2,
}: {
  label: string
  hint: string
  value: string
  onChange: (v: string) => void
  rows?: number
}) => (
  <Field label={label} hint={hint}>
    <textarea
      className="input"
      rows={rows}
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </Field>
)
// ---- blocks

/** Shows a block the way the editor will show it. */
function Preview({
  block,
  colour,
  all,
}: {
  block: ReturnType<typeof toBlock>
  colour: Colour
  all: Catalog
}) {
  const box = useRef<HTMLDivElement>(null)
  const dark = useDark()
  const key = JSON.stringify([block.text, block.inputs, block.shape, block.gives, colour])
  useEffect(() => {
    Blockly.Blocks['studio-preview'] = {
      init(this: Blockly.BlockSvg) {
        this.jsonInit(toJson('studio-preview', block, colour))
        this.addClass?.(`ink-${colour}`)
      },
    }
    const ws = Blockly.inject(box.current!, {
      renderer: 'island',
      theme: themes[dark ? 'dark' : 'light'],
      readOnly: true,
      media: '/vendor/blockly/',
      sounds: false,
      zoom: { startScale: 0.9 },
      move: { scrollbars: false, drag: false, wheel: false },
    })
    // In the middle, and smaller when it is long. The size of the box is known a moment later.
    let shown: Blockly.BlockSvg | undefined
    const fit = new ResizeObserver(([{ contentRect: r }]) => {
      if (!shown || !r.width) return
      Blockly.svgResize(ws)
      const { width, height } = shown.getHeightWidth()
      const scale = Math.min(0.9, (r.width - 32) / width, (r.height - 24) / height)
      ws.setScale(scale)
      ws.translate((r.width - width * scale) / 2, (r.height - height * scale) / 2)
    })
    try {
      shown = Blockly.serialization.blocks.append(
        entry('studio-preview', block) as Blockly.serialization.blocks.State,
        ws,
      ) as Blockly.BlockSvg
      fit.observe(box.current!)
    } catch {
      // Half a word in braces is no block yet.
    }
    return () => {
      fit.disconnect()
      ws.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dark, all])
  return <div ref={box} className="preview-block" />
}

const kindNames: Record<Input['type'], string> = {
  number: 'Number',
  text: 'Text',
  any: 'Number or text',
  boolean: 'Yes or no',
  choice: 'One from a list',
  variable: 'A variable',
  blocks: 'Blocks inside',
}
function first(type: Input['type']): Input {
  if (type === 'number') return { type, default: 1 }
  if (type === 'text') return { type, default: 'hello' }
  if (type === 'any') return { type, default: 'hello' }
  if (type === 'choice')
    return {
      type,
      options: [
        { text: 'left', value: '"left"' },
        { text: 'right', value: '"right"' },
      ],
    }
  if (type === 'variable') return { type, default: 'number' }
  return { type }
}
const optionText = (o: { text: string; value: string }) => `${o.text} = ${o.value}`
const readOptions = (s: string) =>
  s
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      const [text, value = text] = l.split(/=(.*)/s).map((x) => x.trim())
      return { text, value }
    })

function InputRow({ name, input, onChange }: { name: string; input: Input; onChange: (i: Input) => void }) {
  const [options, setOptions] = useState(
    input.type === 'choice' ? input.options.map(optionText).join('\n') : '',
  )
  return (
    <li className="slot">
      <code>{`{${name}}`}</code>
      <Select
        aria-label={`What goes into ${name}`}
        value={input.type}
        options={(Object.keys(kindNames) as Input['type'][]).map((value) => ({
          value,
          text: kindNames[value],
        }))}
        onChange={(t) => {
          const next = first(t)
          if (next.type === 'choice') setOptions(next.options.map(optionText).join('\n'))
          onChange(next)
        }}
      />
      {input.type === 'number' && (
        <Text
          type="number"
          step="any"
          aria-label={`${name} at first`}
          value={input.default ?? ''}
          onChange={(e) =>
            onChange({
              type: 'number',
              default: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : undefined,
            })
          }
        />
      )}
      {(input.type === 'text' || input.type === 'any') && (
        <Text
          aria-label={`${name} at first`}
          value={String(input.default ?? '')}
          onChange={(e) =>
            onChange({
              type: input.type,
              default:
                input.type === 'any' && e.target.value.trim() && Number.isFinite(Number(e.target.value))
                  ? Number(e.target.value)
                  : e.target.value,
            } as Input)
          }
        />
      )}
      {input.type === 'choice' && (
        <textarea
          className="input"
          rows={3}
          spellCheck={false}
          aria-label={`The list for ${name}`}
          title="One choice in each line: what you see = what goes into the code."
          value={options}
          onChange={(e) => {
            setOptions(e.target.value)
            const list = readOptions(e.target.value)
            if (list.length) onChange({ type: 'choice', options: list })
          }}
        />
      )}
    </li>
  )
}

function CodeFields({
  draft,
  words,
  onChange,
}: {
  draft: CodeDraft
  /** What goes into the block */
  words: string[]
  onChange: (d: CodeDraft) => void
}) {
  const field = (key: keyof CodeDraft) => ({
    value: draft[key],
    onChange: (v: string) => onChange({ ...draft, [key]: v }),
  })
  const more = draft.imports || draft.functions
  const all = Object.values(draft).join('\n')
  const unused = draft.code.trim() ? words.filter((w) => !new RegExp(`\\{${w}[.:}]`).test(all)) : []
  return (
    <>
      <Extra
        label="The Python code this block writes"
        hint={
          unused.length
            ? `Not used in the code yet: {${unused.join('}, {')}}`
            : 'Use the words in braces from above. A block that gives a value writes only the value.'
        }
        rows={3}
        {...field('code')}
      />
      <details open={!!more || undefined}>
        <summary>Imports and functions</summary>
        <div className="stack">
          <Extra label="Import lines" hint="Such as: import math" {...field('imports')} />
          <Extra
            label="Functions"
            hint="Written once, however often the block is used. Leave one empty line between two functions."
            rows={5}
            {...field('functions')}
          />
        </div>
      </details>
    </>
  )
}

/** Something to change: a block with a choice, a number and a function */
const newBlock: BlockDraft = {
  text: 'raise the {side} arm {times} times',
  category: '',
  shape: 'action',
  gives: 'number',
  inputs: {
    side: {
      type: 'choice',
      options: [
        { text: 'left', value: '"left"' },
        { text: 'right', value: '"right"' },
      ],
    },
    times: { type: 'number', default: 3 },
  },
  python: {
    code: 'raise_arm({side}, {times:whole})',
    imports: '',
    functions:
      'def raise_arm(side, times):\n    for _ in range(times):\n        robot.arm(side, "up")\n        robot.arm(side, "down")',
  },
  help: '',
}
export function BlockMaker({
  pack: packId,
  id,
  onClose,
}: {
  pack?: string
  id?: string
  onClose: () => void
}) {
  const all = useStore((s) => s.all)
  const pack = useMemo(() => myPack(packId), [packId])
  const old = pack.blocks.find((b) => b.id === id)
  const [d, setD] = useState<BlockDraft>(() =>
    old ? fromBlock(old) : { ...newBlock, category: pack.categories[0]?.id ?? 'my-blocks' },
  )
  const own: Category[] = pack.categories.length
    ? pack.categories
    : [{ id: 'my-blocks', name: pack.name === 'My add-on' ? 'My blocks' : pack.name, colour: 'white' }]
  const [colour, setColour] = useState<Colour>(own.find((c) => c.id === d.category)?.colour ?? 'white')
  const [bad, setBad] = useState('')
  const isOwn = !d.category.includes('/')
  const shownColour = isOwn ? colour : (all.categories[d.category]?.colour ?? 'grey')
  const block = toBlock(
    d,
    pack.blocks.filter((b) => b !== old).map((b) => b.id),
  )

  // The catalog as it will be after saving. The example below the picture comes from it.
  const categories = own.map((c) => (c.id === d.category ? { ...c, colour } : c))
  const next = put({ ...pack, categories }, 'blocks', block)
  const example = useMemo(() => {
    if (!block.python) return ''
    try {
      const later = catalog([
        ...Object.values(all.packs).filter((p) => p.id !== pack.id),
        { ...next, builtin: false },
      ])
      const type = full(pack, block.id)
      const node: Node = {
        ...entry(type, block),
        fields: Object.fromEntries(
          Object.entries(block.inputs).flatMap(([k, i]): [string, unknown][] =>
            i.type === 'choice'
              ? [[k, i.options[0]?.value]]
              : i.type === 'variable'
                ? [[k, { id: 'v' }]]
                : [],
          ),
        ),
      } as Node
      const body: Node =
        block.shape === 'value' ? { type: 'core/say', inputs: { words: { block: node } } } : node
      return generate(
        { name: 'Example' },
        {
          blocks: { blocks: [{ type: 'core/start', next: { block: body } }] },
          variables: [{ id: 'v', name: 'number' }],
        },
        later,
      ).code
    } catch {
      return ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(next)])

  const done = async () => {
    try {
      parse(Pack, next, 'The block')
    } catch (e) {
      return setBad((e as Error).message.replace(/^.*\n/, ''))
    }
    if (
      await keep(
        next,
        `The block is ready. You find it under “${isOwn ? own.find((c) => c.id === d.category)?.name : all.categories[d.category]?.name}”.`,
      )
    )
      onClose()
  }
  return (
    <Dialog
      wide
      title={old ? 'Change your block' : 'Make a block'}
      onClose={onClose}
      foot={
        <>
          {bad && <p className="field-bad grow">{bad}</p>}
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="signal" onClick={() => void done()}>
            Save the block
          </Button>
        </>
      }
    >
      <div className="maker">
        <div className="stack">
          <Field
            label="What the block says"
            hint="Write a word in braces where something goes in: raise the {side} arm {times} times"
          >
            <Text
              autoFocus
              value={d.text}
              onChange={(e) =>
                setD({
                  ...d,
                  text: e.target.value,
                  inputs: {
                    ...Object.fromEntries(
                      slots(e.target.value).map((k) => [k, { type: 'number', default: 1 }]),
                    ),
                    ...d.inputs,
                  } as BlockDraft['inputs'],
                })
              }
            />
          </Field>
          {slots(d.text).length > 0 && (
            <ul className="slots">
              {slots(d.text).map((k) => (
                <InputRow
                  key={k}
                  name={k}
                  input={d.inputs[k] ?? { type: 'number', default: 1 }}
                  onChange={(i) => setD({ ...d, inputs: { ...d.inputs, [k]: i } })}
                />
              ))}
            </ul>
          )}
          <div className="row">
            <Segments
              label="What the block is"
              value={d.shape}
              onChange={(shape) => setD({ ...d, shape })}
              options={[
                { value: 'action', text: 'Does something' },
                { value: 'value', text: 'Gives a value' },
              ]}
            />
            {d.shape === 'value' && (
              <Select
                aria-label="Kind of value"
                value={d.gives}
                onChange={(gives) => setD({ ...d, gives })}
                options={[
                  { value: 'number', text: 'Number' },
                  { value: 'text', text: 'Text' },
                  { value: 'boolean', text: 'Yes or no' },
                ]}
              />
            )}
          </div>
          <div className="row">
            <Field label="Where you find it">
              <Select
                value={d.category}
                onChange={(category) => setD({ ...d, category })}
                options={[
                  ...own.map((c) => ({ value: c.id, text: c.name, group: 'Yours' })),
                  ...Object.entries(all.categories)
                    .filter(([ref]) => ref.split('/')[0] !== pack.id)
                    .map(([value, c]) => ({ value, text: c.name, group: 'From Studio and add-ons' })),
                ]}
              />
            </Field>
            {isOwn && (
              <div className="field">
                <span className="field-label">Colour</span>
                <div className="swatches" role="radiogroup" aria-label="Colour">
                  {colours.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={c === colour}
                      aria-label={c}
                      title={c}
                      style={{ background: paint[c].fill }}
                      onClick={() => setColour(c)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          <CodeFields words={slots(d.text)} draft={d.python} onChange={(python) => setD({ ...d, python })} />
          <Field label="Help" hint="Shows when somebody holds the pointer over the block.">
            <Text value={d.help} onChange={(e) => setD({ ...d, help: e.target.value })} />
          </Field>
        </div>
        <div className="maker-side">
          <Preview block={block} colour={shownColour} all={all} />
          <h3>A program with this block</h3>
          <pre className="selectable">{example || 'The block writes no code yet.'}</pre>
        </div>
      </div>
    </Dialog>
  )
}

// ---- the whole add-on as text: blocks, worlds, lessons and everything else the format can do
export function PackText({ pack, onClose }: { pack: InstalledPack; onClose: () => void }) {
  const { builtin, base: _, ...plain } = pack
  const [text, setText] = useState(() =>
    JSON.stringify(plain, (_, v) => (Array.isArray(v) && !v.length ? undefined : v), 2),
  )
  const [schema, setSchema] = useState<object>()
  const [bad, setBad] = useState('')
  useEffect(
    () => void fetch('/docs/pack.schema.json').then(async (r) => r.ok && setSchema(await r.json())),
    [],
  )
  const done = async () => {
    try {
      const next = parse(Pack, JSON.parse(text), 'The add-on')
      if (next.id !== pack.id)
        return setBad('The id has to stay the same. To make another add-on, use “Make your own”.')
      if (await keep(next, `${next.name} is saved.`)) onClose()
    } catch (e) {
      setBad((e as Error).message)
    }
  }
  return (
    <Dialog
      wide
      title={pack.name}
      onClose={onClose}
      foot={
        <>
          {bad && <p className="field-bad grow">{bad}</p>}
          <Button onClick={onClose}>{builtin ? 'Close' : 'Cancel'}</Button>
          {!builtin && (
            <Button tone="signal" onClick={() => void done()}>
              Save
            </Button>
          )}
        </>
      }
    >
      <p>
        {builtin
          ? 'This is how an add-on of Studio is written. Copy anything you like into your own.'
          : 'The whole add-on. Press Ctrl+Space to see what is possible at the cursor.'}
      </p>
      <div className="pack-text">
        <Suspense fallback={null}>
          {(schema || builtin) && (
            <CodeEditor
              id={`pack-${pack.id}`}
              file="pack.json"
              text={text}
              schema={schema}
              onChange={builtin ? undefined : setText}
            />
          )}
        </Suspense>
      </div>
    </Dialog>
  )
}

export async function newPack(name: string) {
  const packs = get().info!.packs.map((p) => p.id)
  return keep(
    emptyPack(slug(name, packs), name.trim()),
    `${name.trim()} is ready. Edit it as text, or share it when it is done.`,
  )
}
