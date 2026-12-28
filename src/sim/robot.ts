// Luma-1 in a small world, moved by the MuJoCo physics engine.
import type { MainModule, MjData, MjModel } from '@mujoco/mujoco'
import type { World } from '../shared/format.ts'
import { Controller, JOINTS, Network, tensors } from './luma.ts'

const RAD = Math.PI / 180
const [BODY, JOINT, GEOM, SITE, ACTUATOR] = [1, 3, 5, 6, 19]

/** How far Luma-1 still goes after it was told to stop, in metres. Measured here, with 0.2 to 1.5 m at three speeds. */
const COAST = 0.12
/** Puts the floor and the boxes of a world into the robot's model. */
function scene(robot: string, world: World) {
  const box = (b: World['boxes'][number], i: number) => {
    const half = b.size.map((s) => s / 2).join(' ')
    const place = `pos="${b.at[0]} ${b.at[1]} ${b.size[2] / 2}" euler="0 0 ${b.turn * RAD}"`
    // 60 kg for each cubic metre: a light box of cardboard or foam
    const geom = (extra: string) =>
      `<geom type="box" size="${half}" group="0" contype="1" conaffinity="1" ${extra}/>`
    return b.loose
      ? `<body name="box_${i}" ${place}><freejoint/><inertial pos="0 0 0" mass="${(60 * b.size[0] * b.size[1] * b.size[2]).toFixed(4)}" diaginertia="${inertia(b.size)}"/>${geom('')}</body>`
      : geom(place)
  }
  const extra = `<geom name="floor" type="plane" size="0 0 1" group="0" contype="1" conaffinity="1" friction="1 0.005 0.0001"/>${world.boxes.map(box).join('')}`
  const end = robot.lastIndexOf('</worldbody>')
  if (end < 0) throw new Error('The robot model has no <worldbody>.')
  return robot.slice(0, end) + extra + robot.slice(end)
}
const inertia = ([x, y, z]: number[]) => {
  const m = (60 * x * y * z) / 12
  return [y * y + z * z, x * x + z * z, x * x + y * y]
    .map((v) => Math.max(1e-7, m * v).toExponential(3))
    .join(' ')
}

export class Robot {
  /** Metres from the start and degrees turned, the most so far */
  distance = 0
  turned = 0
  readonly bodies: string[]
  readonly luma: Luma
  readonly data: MjData
  private mj: MainModule
  private model: MjModel
  private start: number[]
  private yaw: number
  private total = 0

  constructor(mj: MainModule, xml: string, world: World, network: ArrayBuffer) {
    this.mj = mj
    this.model = mj.MjModel.from_xml_string(scene(xml, world))
    const { model } = this
    this.data = new mj.MjData(model)
    this.bodies = Array.from({ length: model.nbody }, (_, i) => mj.mj_id2name(model, BODY, i))
    this.luma = new Luma(mj, model, this.data, network)
    // Turn the whole robot about the vertical, then put it on its place. It looks along -y in its own model.
    const q = this.data.qpos as Float64Array
    const [x, y, turn] = world.start
    const h = ((turn + 90) * RAD) / 2
    const [w, a, b, c] = q.slice(3, 7)
    q.set(
      [
        Math.cos(h) * w - Math.sin(h) * c,
        Math.cos(h) * a - Math.sin(h) * b,
        Math.cos(h) * b + Math.sin(h) * a,
        Math.cos(h) * c + Math.sin(h) * w,
      ],
      3,
    )
    q[0] += x
    q[1] += y
    mj.mj_forward(model, this.data)
    this.luma.tick()
    this.start = [q[0], q[1]]
    this.yaw = this.heading()
  }

  private heading() {
    const [w, x, y, z] = (this.data.qpos as Float64Array).subarray(3, 7)
    return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) / RAD
  }
  step(until: number) {
    const { mj, model, data } = this
    const h = model.opt.timestep
    while (data.time + h / 2 < until) {
      mj.mj_step(model, data)
      this.luma.tick()
    }
    if (this.luma.control.why) return // sliding on the floor is not walking
    const q = data.qpos as Float64Array
    this.distance = Math.max(this.distance, Math.hypot(q[0] - this.start[0], q[1] - this.start[1]))
    const yaw = this.heading()
    this.total += ((yaw - this.yaw + 540) % 360) - 180
    this.yaw = yaw
    this.turned = Math.max(this.turned, Math.abs(this.total))
  }
  /** The angle of a joint in degrees */
  joint(name: string) {
    return Number(this.luma.command('angle', { joint: name }).value)
  }

  /** Place and turn of every body: x y z, w x y z */
  pose(): Float32Array {
    const out = new Float32Array(this.model.nbody * 7)
    const p = this.data.xpos as Float64Array
    const q = this.data.xquat as Float64Array
    for (let i = 0; i < this.model.nbody; i++) {
      out.set(p.subarray(3 * i, 3 * i + 3), 7 * i)
      out.set(q.subarray(4 * i, 4 * i + 4), 7 * i + 3)
    }
    return out
  }
}

// ---- Luma-1

const HOME = 20 * RAD // how far the body leans forward in its stand
const FASTEST = 0.3 // m/s, the limit of the real robot
const TURN = 22 // degrees a second

/** Joint names as people say them, to actuators and their direction */
const arms: Record<string, [string, number]> = {}
for (const [side, s] of [
  ['left', 1],
  ['right', -1],
] as const) {
  arms[`${side} shoulder pitch`] = [`shoulder_pitch_${side}`, s]
  arms[`${side} shoulder roll`] = [`shoulder_roll_${side}`, -s]
  arms[`${side} shoulder yaw`] = [`shoulder_yaw_${side}`, s]
  arms[`${side} elbow`] = [`elbow_pitch_${side}`, s]
  arms[`${side} wrist`] = [`wrist_pitch_${side}`, s]
}

export class Luma {
  readonly control: Controller
  private data: MjData
  private q: number[]
  private v: number[]
  private motors: number[]
  private torso: number
  private gyro: number
  private joints = new Map<string, { motor: number; q: number; sign: number; low: number; high: number }>()
  private moves: { motor: number; from: number; to: number; start: number; seconds: number }[] = []

  constructor(mj: MainModule, model: MjModel, data: MjData, network: ArrayBuffer) {
    this.data = data
    this.control = new Controller(new Network(tensors(network)))
    const id = (type: number, name: string) => {
      const i = mj.mj_name2id(model, type, name)
      if (i < 0) throw new Error(`The model of this robot has no "${name}".`)
      return i
    }
    const at = (name: string) => (model.jnt_qposadr as Int32Array)[id(JOINT, name)]
    this.q = JOINTS.map(at)
    this.v = JOINTS.map((n) => (model.jnt_dofadr as Int32Array)[id(JOINT, n)])
    this.motors = JOINTS.map((n) => id(ACTUATOR, n))
    this.torso = id(SITE, 'torso')
    this.gyro = (model.sensor_adr as Int32Array)[id(20, 'torso')]
    for (const [name, [joint, sign]] of Object.entries(arms)) {
      const j = id(JOINT, joint)
      const free = !(model.jnt_limited as Uint8Array)[j]
      const [a, b] = free ? [-Math.PI, Math.PI] : (model.jnt_range as Float64Array).subarray(2 * j, 2 * j + 2)
      const limits = [a * sign, b * sign].map((x) => x / RAD).sort((x, y) => x - y)
      this.joints.set(name, {
        motor: id(ACTUATOR, joint),
        q: at(joint),
        sign,
        low: limits[0],
        high: limits[1],
      })
    }
    // Stand up straight in the walking stance: soles flat, feet on the floor.
    const q = data.qpos as Float64Array
    q.set([Math.cos(HOME / 2), Math.sin(HOME / 2), 0, 0], 3)
    this.q.forEach((a, i) => (q[a] = this.control.nominal[i] * RAD))
    mj.mj_forward(model, data)
    const soles = ['left', 'right'].map((side) => ({ side, geom: id(GEOM, `sole_${side}`) }))
    for (const { side, geom } of soles) {
      const m = (data.geom_xmat as Float64Array).subarray(9 * geom, 9 * geom + 9)
      const joint = id(JOINT, `ankle_pitch_${side}`)
      q[(model.jnt_qposadr as Int32Array)[joint]] -=
        Math.atan2(m[7], m[8]) * (data.xaxis as Float64Array)[3 * joint]
    }
    mj.mj_forward(model, data)
    q[2] -= Math.min(
      ...soles.map(({ geom }) => {
        const m = (data.geom_xmat as Float64Array).subarray(9 * geom, 9 * geom + 9)
        const s = (model.geom_size as Float64Array).subarray(3 * geom, 3 * geom + 3)
        return (
          (data.geom_xpos as Float64Array)[3 * geom + 2] -
          Math.abs(m[6]) * s[0] -
          Math.abs(m[7]) * s[1] -
          Math.abs(m[8]) * s[2]
        )
      }),
    )
    const ctrl = data.ctrl as Float64Array
    this.motors.forEach((a, i) => (ctrl[a] = this.control.nominal[i] * RAD))
  }

  tick() {
    const d = this.data
    const m = d.site_xmat as Float64Array
    const at = (row: number, col: number) => m[9 * this.torso + 3 * row + col]
    // The balance sensor sits a quarter turn round in the torso.
    const euler = [
      Math.atan2(-at(2, 0), at(2, 2)),
      -Math.asin(Math.min(1, Math.max(-1, at(2, 1)))),
      Math.atan2(-at(0, 1), at(1, 1)),
    ]
    const [q, v, g] = [
      d.qpos as Float64Array,
      d.qvel as Float64Array,
      (d.sensordata as Float64Array).subarray(this.gyro, this.gyro + 3),
    ]
    const orders = this.control.tick(
      this.q.map((a) => q[a] / RAD),
      this.v.map((a) => v[a] / RAD),
      euler.map((x) => x / RAD),
      [g[1], -g[0], g[2]],
    )
    const ctrl = d.ctrl as Float64Array
    this.motors.forEach((a, i) => (ctrl[a] = orders[i] * RAD))
    for (const move of this.moves) {
      const u = Math.min(1, (d.time - move.start) / move.seconds)
      ctrl[move.motor] = move.from + (move.to - move.from) * u * u * (3 - 2 * u)
    }
    this.moves = this.moves.filter((x) => d.time - x.start < x.seconds)
  }

  /** Runs one order. `busy` tells the program how long to wait for it. */
  command(
    name: string,
    a: {
      metres?: number
      speed?: number
      turn?: number
      degrees?: number
      goals?: Record<string, number>
      seconds?: number
      joint?: string
    },
  ): { value?: number | boolean; busy?: () => boolean } {
    const { control: c, data } = this
    const q = data.qpos as Float64Array
    const speed = Math.min(FASTEST, Math.max(0.05, Math.abs(a.speed ?? 0.2)))
    if (c.why && ['walk', 'go', 'turn'].includes(name))
      throw new Error(`Luma-1 has fallen: ${c.why}. Press Run to start again.`)
    if (name === 'walk') {
      const from = [q[0], q[1]]
      const start = data.time
      const limit = (a.metres! / speed) * 3 + 5
      c.walk(speed, 0)
      let stopping = false
      return {
        busy: () => {
          if (stopping || c.why) return c.phase === 'walk'
          const left = a.metres! - Math.hypot(q[0] - from[0], q[1] - from[1])
          // The steps get smaller on the way, so that it stops where it should.
          c.walk(Math.min(speed, Math.max(0.06, 0.4 * left)), 0)
          if (left < Math.min(COAST, 0.8 * a.metres!) || data.time - start > limit) {
            c.halt()
            stopping = true
          }
          return true
        },
      }
    }
    if (name === 'turn') {
      const rate = 0.8 * TURN * RAD * -Math.sign(a.degrees!)
      const goal = Math.abs(a.degrees!) * RAD
      c.walk(0, rate)
      const from = c.heading
      let stopping = false
      return {
        busy: () => {
          if (!stopping && Math.abs(c.heading - from) >= goal) {
            c.heading = from + Math.sign(rate) * goal
            c.walk(0, 0)
            c.halt()
            stopping = true
          }
          return c.phase === 'walk'
        },
      }
    }
    if (name === 'go')
      c.walk(Math.min(FASTEST, Math.max(0, a.speed!)), -Math.min(TURN, Math.max(-TURN, a.turn!)) * RAD)
    else if (name === 'halt') {
      c.halt()
      return { busy: () => c.phase === 'walk' }
    } else if (name === 'move') {
      const seconds = Math.max(0.2, a.seconds!)
      const ctrl = data.ctrl as Float64Array
      for (const [name, angle] of Object.entries(a.goals!)) {
        const j = this.joints.get(name)!
        this.moves = this.moves.filter((m) => m.motor !== j.motor)
        this.moves.push({
          motor: j.motor,
          from: ctrl[j.motor],
          to: Math.min(j.high, Math.max(j.low, angle)) * j.sign * RAD,
          start: data.time,
          seconds,
        })
      }
      const end = data.time + seconds
      return { busy: () => data.time < end }
    } else if (name === 'angle') {
      const j = this.joints.get(a.joint!)
      if (!j) throw new Error(`Luma-1 has no joint "${a.joint}".`)
      return { value: (q[j.q] * j.sign) / RAD }
    } else if (name === 'fallen') return { value: !!c.why }
    return {}
  }
}
