// The right side: your robot, alive while the simulator runs.
import { lazy, Suspense, useEffect } from 'react'
import { Button, Empty, Select } from './kit.tsx'
import { idle } from './run.ts'
import { plain, reset, setSlow } from './sim.ts'
import { editProject, filesOf, note, robotOf, set, useStore } from './store.ts'

const RobotView = lazy(() => import('./RobotView.tsx'))

export default function Stage() {
  const s = useStore()
  const robot = robotOf(s)
  const project = s.open!.project
  const world = project.world ?? 'core/open-floor'
  // A program that runs goes on while you look at another screen, or give the project another name.
  useEffect(() => void (idle() && reset()), [s.open!.path, project.world, s.all])

  if (!robot)
    return (
      <aside className="stage">
        <Empty title="This robot is missing">
          This Studio does not know the robot “{project.robot}”. A newer Studio may know it.
        </Empty>
      </aside>
    )
  const files = filesOf(project.robot)
  const real = s.target !== 'sim'
  return (
    <aside className="stage" aria-label="Your robot">
      <header>
        <h2 title={robot.about}>{robot.name}</h2>
        {!real && (
          <>
            <Select
              aria-label="World"
              value={world}
              options={Object.entries(s.all.worlds).map(([value, w]) => ({ value, text: w.name }))}
              onChange={(w) =>
                idle()
                  ? (set({ phase: 'idle' }), editProject({ world: w }))
                  : note('Press Stop first, then change the world.')
              }
            />
            <Button
              className="toggle"
              tone="quiet"
              aria-pressed={s.slow}
              title="Slow motion: see every step of your program"
              onClick={() => setSlow(!s.slow)}
            >
              Slow
            </Button>
          </>
        )}
      </header>
      {real ? (
        <div className="real">
          <img src={files + robot.picture} alt="" draggable={false} />
          <p>Your program runs on the real robot. Clear the floor around it, and stay close to its switch.</p>
        </div>
      ) : s.broken ? (
        <Empty title="The robot cannot be shown">{s.broken}</Empty>
      ) : (
        <Suspense fallback={<div className="robot" />}>
          <RobotView visual={files + robot.visual} world={s.all.worlds[world] ?? plain} />
        </Suspense>
      )}
    </aside>
  )
}
