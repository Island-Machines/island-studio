import {
  IconBlocks,
  IconCode,
  IconCopy,
  IconDots,
  IconFileExport,
  IconFolderOpen,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import type { Card } from '../../shared/api.ts'
import { Button, Dialog, Empty, Field, Menu, Segments, Text } from '../kit.tsx'
import { startLesson } from '../lessons.ts'
import { enter, openProject, start, trash } from '../projects.ts'
import { attempt, call, filesOf, get, note, useStore } from '../store.ts'

function NewProject({ robot, onClose }: { robot: string; onClose: () => void }) {
  const r = useStore((s) => s.all.robots[robot])
  const [name, setName] = useState('My project')
  const [mode, setMode] = useState<'blocks' | 'code'>('blocks')
  const [busy, setBusy] = useState(false)
  const make = async () => {
    if (!name.trim()) return note('Give your project a name first.')
    setBusy(true)
    if (!(await start(name.trim(), robot, mode))) setBusy(false)
  }
  return (
    <Dialog
      title={`New project for ${r.name}`}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="signal" busy={busy} onClick={() => void make()}>
            Start
          </Button>
        </>
      }
    >
      <Field label="Name">
        <Text
          value={name}
          autoFocus
          maxLength={60}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void make()}
        />
      </Field>
      <div className="field">
        <span className="field-label">How do you want to program?</span>
        <Segments
          label="How do you want to program?"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'blocks', text: 'Blocks', icon: IconBlocks },
            { value: 'code', text: 'Python', icon: IconCode },
          ]}
        />
        <span className="field-hint">
          {mode === 'blocks'
            ? 'Drag blocks together. You can see the Python they write, and go on in Python whenever you like.'
            : 'A full editor for your own code, with as many files as you like.'}
        </span>
      </div>
    </Dialog>
  )
}

const ago = (t: number) => {
  const days = Math.floor((Date.now() - t) / 86_400_000)
  if (new Date(t).toDateString() === new Date().toDateString())
    return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return days < 7 ? new Date(t).toLocaleDateString([], { weekday: 'long' }) : new Date(t).toLocaleDateString()
}

const SHOWN = 5
function Projects({ list, load }: { list: Card[]; load: () => void }) {
  const all = useStore((s) => s.all)
  const [more, setMore] = useState(false)
  const now = list.filter((c) => !c.old)
  const old = list.length - now.length
  return (
    <>
      {now.length ? (
        <ul className="list">
          {now.slice(0, more ? undefined : SHOWN).map((c) => (
            <li key={c.path}>
              <button type="button" className="list-main" onClick={() => void openProject(c.path)}>
                {c.mode === 'blocks' ? (
                  <IconBlocks size={19} stroke={1.6} aria-hidden />
                ) : (
                  <IconCode size={19} stroke={1.6} aria-hidden />
                )}
                <strong>{c.name}</strong>
                <span>{c.mode === 'blocks' ? 'Blocks' : 'Python'}</span>
                <time>{ago(c.changed)}</time>
              </button>
              <Menu
                label={`More for ${c.name}`}
                className="icon"
                align="right"
                button={<IconDots size={18} aria-hidden />}
                items={[
                  {
                    text: 'Make a copy',
                    icon: IconCopy,
                    run: () => void enter(() => call('copyProject', c.path, `${c.name} copy`)),
                  },
                  {
                    text: 'Share as a file',
                    icon: IconFileExport,
                    run: () =>
                      void attempt(() => call('shareProject', c.path)).then(
                        (to) => to && note('Saved as one file. Send it to anybody who has Studio.'),
                      ),
                  },
                  {
                    text: 'Move to the trash',
                    icon: IconTrash,
                    bad: true,
                    run: () => void trash(c.path).then(load),
                  },
                ]}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="No projects yet"
          action={
            Object.keys(all.lessons)[0] && (
              <Button onClick={() => void startLesson(Object.keys(all.lessons)[0])}>
                Take the first lesson
              </Button>
            )
          }
        >
          You need no robot for this: the simulator is always there. New to this? The first lesson takes five
          minutes.
        </Empty>
      )}
      {!more && now.length > SHOWN && (
        <Button className="more" onClick={() => setMore(true)}>
          Show all {now.length} projects
        </Button>
      )}
      {old > 0 && (
        <p className="dim">
          {old === 1 ? 'One project was' : `${old} projects were`} made with an older Island Studio, which
          worked in another way. {old === 1 ? 'Its' : 'Their'} files are untouched in{' '}
          <code>{get().info!.folder}</code>.
        </p>
      )}
    </>
  )
}

export default function Home() {
  const { all } = useStore()
  const [robot, setRobot] = useState<string>()
  const [list, setList] = useState<Card[]>()
  const load = () => void attempt(() => call('projects')).then((l) => setList(l ?? []))
  useEffect(load, [])
  // People who have projects want to go on with them. Everybody else starts with a robot.
  const sections = (list: Card[]) => {
    const mine = (
      <section key="mine">
        <h2>Your projects</h2>
        <Projects list={list} load={load} />
      </section>
    )
    const fresh = (
      <section key="new">
        <h2>Start something new</h2>
        <div className="robots">
          {Object.entries(all.robots).map(([ref, r]) => (
            <button key={ref} type="button" className="machine" onClick={() => setRobot(ref)}>
              <img src={filesOf(ref) + r.picture} alt="" draggable={false} />
              <span className="stack">
                <strong>{r.name}</strong>
                <span>{r.about}</span>
                <span className="button signal">
                  <IconPlus size={17} stroke={1.7} aria-hidden /> New project
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
    )
    return list.some((c) => !c.old) ? [mine, fresh] : [fresh, mine]
  }
  return (
    <div className="page home">
      <header>
        <div>
          <h1>Island Studio</h1>
          <p>
            Program your robot with blocks or Python. Try everything in the simulator, then run it on the real
            robot.
          </p>
        </div>
        <Button icon={IconFolderOpen} onClick={() => void enter(() => call('chooseProject'))}>
          Open a file
        </Button>
      </header>
      {list && sections(list)}
      {robot && <NewProject robot={robot} onClose={() => setRobot(undefined)} />}
    </div>
  )
}
