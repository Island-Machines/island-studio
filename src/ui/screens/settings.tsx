import { IconExternalLink, IconPlus, IconRobot, IconTrash } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import type { Computer } from '../../shared/api.ts'
import { Button, Dialog, Empty, Field, IconButton, Segments, Select, Text } from '../kit.tsx'
import { held, password } from '../run.ts'
import { attempt, call, change, note, set, useStore } from '../store.ts'

/** Opens a guide in the browser. */
const Guide = ({ file, children }: { file: string; children: string }) => (
  <Button
    icon={IconExternalLink}
    onClick={() =>
      void call('link', `https://github.com/Island-Machines/island-studio/blob/main/docs/${file}`)
    }
  >
    {children}
  </Button>
)

function ComputerDialog({ computer, onClose }: { computer?: Computer; onClose: () => void }) {
  const [can, setCan] = useState<boolean>()
  useEffect(() => void call('canKeepPasswords').then(setCan), [])
  const [c, setC] = useState(
    computer ?? { id: crypto.randomUUID(), name: '', host: '192.168.55.1', port: 22, user: '', saved: false },
  )
  const [word, setWord] = useState('')
  const [keep, setKeep] = useState(computer?.saved ?? false)
  const done = async () => {
    if (!c.host.trim() || !c.user.trim()) return note('Type the address and the user name.')
    const settings = await attempt(() =>
      call(
        'saveComputer',
        { id: c.id, name: c.name.trim(), host: c.host.trim(), port: c.port, user: c.user.trim() },
        keep ? word || undefined : '',
      ),
    )
    if (!settings) return
    set((s) => ({ info: { ...s.info!, settings } }))
    onClose()
  }
  return (
    <Dialog
      title={computer ? computer.name : 'Add your robot'}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="signal" onClick={() => void done()}>
            Save
          </Button>
        </>
      }
    >
      <p>
        Studio reaches the computer inside the robot over your network or a USB cable. The robot has to be
        ready for that.
      </p>
      <Guide file="real-robot.md">How to get it ready</Guide>
      <Field label="Name">
        <Text
          autoFocus
          value={c.name}
          placeholder="Luma-1"
          maxLength={60}
          onChange={(e) => setC({ ...c, name: e.target.value })}
        />
      </Field>
      <div className="row even">
        <Field label="Address" hint="On a USB cable it is always 192.168.55.1.">
          <Text value={c.host} onChange={(e) => setC({ ...c, host: e.target.value })} />
        </Field>
        <Field label="Port">
          <Text type="number" value={c.port} onChange={(e) => setC({ ...c, port: e.target.valueAsNumber })} />
        </Field>
      </div>
      <Field label="User name">
        <Text value={c.user} onChange={(e) => setC({ ...c, user: e.target.value })} />
      </Field>
      {can ? (
        <>
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            Remember the password, locked with this computer's key ring
          </label>
          {keep && (
            <Field
              label="Password"
              hint={computer?.saved ? 'Leave it empty to keep the one that is saved.' : undefined}
            >
              <Text type="password" value={word} onChange={(e) => setWord(e.target.value)} />
            </Field>
          )}
        </>
      ) : can === undefined ? null : (
        <p className="dim">
          Studio asks for the password when you press Run, because this computer has no key ring to lock it
          in.
        </p>
      )}
    </Dialog>
  )
}

function Computers() {
  const list = useStore((s) => s.info!.settings.computers)
  const [open, setOpen] = useState<Computer | 'new'>()
  const [busy, setBusy] = useState('')
  const test = async (c: Computer) => {
    const word = await password(c.id)
    if (word === undefined) return
    setBusy(c.id)
    const found = await attempt(() => call('testComputer', c.id, word))
    setBusy('')
    if (found) note(`Connected. ${found}.`)
  }
  // While a program runs there, the emergency stop needs the address.
  const edit = (c: Computer) => held() || setOpen(c)
  const remove = async (c: Computer) => {
    if (held()) return
    const settings = await attempt(() => call('removeComputer', c.id))
    if (settings)
      set((s) => ({ info: { ...s.info!, settings }, target: s.target === `pc:${c.id}` ? 'sim' : s.target }))
  }
  return (
    <section>
      <h2>Your robots</h2>
      <p>Programs run on these over your network or a USB cable.</p>
      {list.length > 0 ? (
        <ul className="list">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" className="list-main" onClick={() => edit(c)}>
                <IconRobot size={19} stroke={1.6} aria-hidden />
                <strong>{c.name}</strong>
                <span>
                  {c.user} at {c.host}
                </span>
              </button>
              <Button busy={busy === c.id} onClick={() => void test(c)}>
                Test
              </Button>
              <IconButton icon={IconTrash} label={`Remove ${c.name}`} onClick={() => void remove(c)} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="None yet">
          Everything works in the simulator too. Add your real robot when you have it.
        </Empty>
      )}
      <Button icon={IconPlus} onClick={() => setOpen('new')}>
        Add your robot
      </Button>
      {open && (
        <ComputerDialog computer={open === 'new' ? undefined : open} onClose={() => setOpen(undefined)} />
      )}
    </section>
  )
}

export default function Settings() {
  const { info } = useStore()
  const { settings: s } = info!
  return (
    <div className="page settings">
      <header>
        <h1>Settings</h1>
      </header>
      <section>
        <h2>Look</h2>
        <div className="row">
          <Segments
            label="Colours"
            value={s.theme}
            onChange={(theme) => void change({ theme })}
            options={[
              { value: 'system', text: 'Like this computer' },
              { value: 'light', text: 'Light' },
              { value: 'dark', text: 'Dark' },
            ]}
          />
          <Select
            aria-label="Size of the code"
            value={String(s.textSize)}
            onChange={(v) => void change({ textSize: Number(v) })}
            options={[12, 13, 14, 15, 16, 18, 20, 24].map((n) => ({
              value: String(n),
              text: `Code size ${n}`,
            }))}
          />
        </div>
      </section>
      <Computers />
      <section>
        <h2>About</h2>
        <p>
          Island Studio {info!.version}, made by Island Machines. Free and open source under the MIT license.
          Your projects are in <code>{info!.folder}</code>.
        </p>
        <div className="row">
          <Guide file="tutorial.md">Tutorial</Guide>
          <Button
            icon={IconExternalLink}
            onClick={() => void call('link', 'https://github.com/Island-Machines/island-studio')}
          >
            Source code
          </Button>
        </div>
      </section>
    </div>
  )
}
