import {
  IconEdit,
  IconFileExport,
  IconFileImport,
  IconPackage,
  IconPlus,
  IconPuzzle,
  IconTrash,
} from '@tabler/icons-react'
import { useState } from 'react'
import type { InstalledPack, Preview } from '../../shared/api.ts'
import { Button, Dialog, Empty, Field, IconButton, Menu, Text } from '../kit.tsx'
import { BlockMaker, newPack, PackText } from '../Makers.tsx'
import { attempt, call, learnInfo, note, useStore } from '../store.ts'

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
export const contents = (p: InstalledPack | Preview['pack']) =>
  [
    many(p.robots.length, 'robot'),
    many(p.blocks.length, 'block'),
    many(p.worlds.length, 'world'),
    many(p.examples.length, 'example'),
    many(p.lessons.length, 'lesson'),
  ]
    .filter((t) => !t.startsWith('0 '))
    .join(', ') || 'Nothing in it yet'

/** What others see before they add it */
function Share({ pack, onClose }: { pack: InstalledPack; onClose: () => void }) {
  const { builtin: _, base: __, ...plain } = pack
  const [d, setD] = useState({ name: pack.name, author: pack.author ?? '', about: pack.about ?? '' })
  const done = async () => {
    if (!d.name.trim()) return note('Give the add-on a name.')
    const next = {
      ...plain,
      name: d.name.trim(),
      author: d.author.trim() || undefined,
      about: d.about.trim() || undefined,
    }
    const info = await attempt(() => call('savePack', next))
    if (!info) return
    learnInfo(info)
    if (!(await attempt(() => call('sharePack', pack.id)))) return
    note('Saved as one file. Others add it with Import.')
    onClose()
  }
  return (
    <Dialog
      title="Share as a file"
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="signal" icon={IconFileExport} onClick={() => void done()}>
            Save the file
          </Button>
        </>
      }
    >
      <Field label="Name of the add-on">
        <Text
          autoFocus
          value={d.name}
          maxLength={60}
          onChange={(e) => setD({ ...d, name: e.target.value })}
        />
      </Field>
      <Field label="Made by" hint="Your name or the name of your team. You can leave it empty.">
        <Text value={d.author} maxLength={80} onChange={(e) => setD({ ...d, author: e.target.value })} />
      </Field>
      <Field label="What is in it" hint="One sentence for the people who get it.">
        <Text value={d.about} maxLength={300} onChange={(e) => setD({ ...d, about: e.target.value })} />
      </Field>
    </Dialog>
  )
}

/** Shows what is in an add-on before anything happens. */
export function Import({ preview, onClose }: { preview: Preview; onClose: () => void }) {
  const { pack } = preview
  const add = async () => {
    const info = await attempt(() => call('installPack', preview.token))
    if (!info) return
    learnInfo(info)
    note(`${pack.name} is ready to use.`)
    onClose()
  }
  return (
    <Dialog
      title={`Add “${pack.name}”?`}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="signal" onClick={() => void add()}>
            {preview.replaces ? 'Replace' : 'Add'}
          </Button>
        </>
      }
    >
      {pack.about && <p>{pack.about}</p>}
      <dl className="facts">
        <dt>From</dt>
        <dd>{pack.author || 'It does not say'}</dd>
        <dt>Version</dt>
        <dd>{preview.replaces ? `${pack.version}, replaces ${preview.replaces}` : pack.version}</dd>
        <dt>In it</dt>
        <dd>{contents(pack)}</dd>
      </dl>
      {preview.replaces && (
        <p>
          <strong>You have this add-on already.</strong> The version you have goes to the trash.
        </p>
      )}
      <p>
        The blocks of an add-on write code into your programs, and that code runs on your robot. Add it only
        if you trust the person it comes from.
      </p>
    </Dialog>
  )
}

function PackRow({ pack }: { pack: InstalledPack }) {
  const [dialog, setDialog] = useState<'text' | 'share' | { block?: string }>()
  const own = !pack.builtin
  const remove = async () => {
    const info = await attempt(() => call('removePack', pack.id))
    if (!info) return
    learnInfo(info)
    note(`${pack.name} is in the trash.`)
  }
  return (
    <li>
      <div className="list-text">
        <strong>{pack.name}</strong>
        {pack.about && <span>{pack.about}</span>}
        <small>
          Version {pack.version}
          {pack.author ? ` by ${pack.author}` : ''}. {contents(pack)}
        </small>
        {own && pack.blocks.length > 0 && (
          <div className="chips">
            {pack.blocks.map((b) => (
              <button
                key={b.id}
                type="button"
                className="chip"
                title="Change this block"
                onClick={() => setDialog({ block: b.id })}
              >
                {b.text.replace(/\{(\w+)\}/g, '…')}
              </button>
            ))}
          </div>
        )}
      </div>
      {own && (
        <Button icon={IconPuzzle} onClick={() => setDialog({})}>
          Add a block
        </Button>
      )}
      <Button icon={IconEdit} tone={own ? 'plain' : 'quiet'} onClick={() => setDialog('text')}>
        {own ? 'Edit as text' : 'Look inside'}
      </Button>
      {own && (
        <>
          <IconButton
            icon={IconFileExport}
            label={`Share ${pack.name} as a file`}
            onClick={() => setDialog('share')}
          />
          <IconButton icon={IconTrash} label={`Remove ${pack.name}`} onClick={() => void remove()} />
        </>
      )}
      {dialog === 'share' && <Share pack={pack} onClose={() => setDialog(undefined)} />}
      {dialog === 'text' && <PackText pack={pack} onClose={() => setDialog(undefined)} />}
      {typeof dialog === 'object' && (
        <BlockMaker pack={pack.id} id={dialog.block} onClose={() => setDialog(undefined)} />
      )}
    </li>
  )
}

export default function Addons() {
  const { info } = useStore()
  const [maker, setMaker] = useState<'block' | 'pack'>()
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const own = info!.packs.filter((p) => !p.builtin)
  const close = () => setMaker(undefined)
  return (
    <div className="page addons">
      <header>
        <div>
          <h1>Add-ons</h1>
          <p>
            Blocks, worlds and lessons from others, or your own. Everything that comes with Studio is made in
            the same way, so yours can do just as much.
          </p>
        </div>
        <div className="row">
          <Menu
            label="Make your own"
            className="framed"
            align="right"
            button={
              <>
                <IconPlus size={16} stroke={1.8} aria-hidden /> Make your own
              </>
            }
            items={[
              {
                text: 'A block',
                hint: 'Your own words for your own code',
                icon: IconPuzzle,
                run: () => setMaker('block'),
              },
              {
                text: 'An empty add-on',
                hint: 'To share something with its own name',
                icon: IconPackage,
                run: () => (setName(''), setMaker('pack')),
              },
            ]}
          />
          <Button
            tone="signal"
            icon={IconFileImport}
            onClick={() => void attempt(() => call('choosePack')).then(setPreview)}
          >
            Import
          </Button>
        </div>
      </header>
      <section>
        <h2>Yours</h2>
        {own.length ? (
          <ul className="list">
            {own.map((p) => (
              <PackRow key={p.id} pack={p} />
            ))}
          </ul>
        ) : (
          <Empty title="Nothing added yet">
            Drop an .islandpack file onto this window, press Import, or make your own block.
          </Empty>
        )}
        {info!.broken.map((b) => (
          <p key={b.folder} className="banner">
            <strong>{b.folder.split(/[/\\]/).pop()}</strong> could not be read. {b.message}
          </p>
        ))}
      </section>
      <section>
        <h2>Comes with Studio</h2>
        <ul className="list">
          {info!.packs
            .filter((p) => p.builtin)
            .map((p) => (
              <PackRow key={p.id} pack={p} />
            ))}
        </ul>
      </section>
      {maker === 'block' && <BlockMaker onClose={close} />}
      {maker === 'pack' && (
        <Dialog
          title="New add-on"
          onClose={close}
          foot={
            <>
              <Button onClick={close}>Cancel</Button>
              <Button
                tone="signal"
                onClick={() =>
                  name.trim()
                    ? void newPack(name).then((ok) => ok && close())
                    : note('Give the add-on a name first.')
                }
              >
                Make it
              </Button>
            </>
          }
        >
          <Field label="Name" hint="Such as the name of your class, your club or your school.">
            <Text autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
        </Dialog>
      )}
      {preview && <Import preview={preview} onClose={() => setPreview(undefined)} />}
    </div>
  )
}
