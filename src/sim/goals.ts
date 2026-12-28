// Watches a run and ticks off what a lesson asks for.
import type { Goal } from '../shared/format.ts'
import type { Robot } from './robot.ts'

export class Goals {
  readonly done: boolean[]
  private list: Goal[]
  private heard = ''
  constructor(list: Goal[], uses: (block: string) => boolean) {
    this.list = list
    this.done = list.map((g) => 'uses' in g && uses(g.uses))
  }
  /** Call this often, at least 50 times a second */
  look(robot: Robot) {
    this.list.forEach((g, k) => {
      if ('robot' in g) this.done[k] ||= robot[g.robot] >= g.atLeast
      if ('joint' in g) this.done[k] ||= Math.abs(robot.joint(g.joint) - g.reaches) <= g.within
    })
  }
  hear(text: string) {
    // A program may write letter by letter, so the last letters still count.
    const heard = this.heard + text.toLowerCase()
    let longest = 1
    this.list.forEach((g, k) => {
      if (!('says' in g)) return
      this.done[k] ||= heard.includes(g.says.toLowerCase())
      longest = Math.max(longest, g.says.length)
    })
    this.heard = heard.slice(-longest)
  }
}
