// What happens to the blocks around a block that is dropped, tried without a window.
import { expect, test, vi } from 'vitest'
import { all, b, program } from './helpers.ts'

vi.stubGlobal('window', { island: { call() {}, on() {} } })
const { Blockly, define, serialize } = await import('../src/ui/blocks.ts')
define(all)

/** Drops a new block, or a stack of them, directly under the start block of a program that walks and stops. */
async function drop(type: string, ...more: string[]) {
  const ws = new Blockly.Workspace()
  Blockly.serialization.workspaces.load(program([b('luma-1/walk', { distance: 50 }), b('luma-1/halt')]), ws, {
    recordUndo: false,
  })
  const before = serialize(ws)
  Blockly.Events.setGroup(true)
  const block = ws.newBlock(type)
  let last = block
  for (const next of more.map((t) => ws.newBlock(t))) {
    last.nextConnection!.connect(next.previousConnection!)
    last = next
  }
  ws.getBlocksByType('core/start')[0].nextConnection!.connect(block.previousConnection!)
  Blockly.Events.setGroup(false)
  await new Promise((done) => setTimeout(done, 20)) // Undo hears of it a moment later
  return { ws, block, before }
}

test('a block with a gap takes the blocks below it inside', async () => {
  for (const type of ['core/repeat', 'core/forever', 'core/if-else', 'core/count']) {
    const { ws, block, before } = await drop(type)
    const inside = block.inputList.find((i) => i.type === Blockly.inputs.inputTypes.STATEMENT)!.connection!
    expect(inside.targetBlock()?.type, type).toBe('luma-1/walk')
    expect(inside.targetBlock()?.getNextBlock()?.type, type).toBe('luma-1/halt')
    expect(block.getNextBlock(), type).toBe(null)
    ws.undo(false)
    expect(serialize(ws), `${type}, after Undo`).toBe(before)
  }
})

test('without a gap, or with more blocks below, they go between the others', async () => {
  for (const stack of [['core/say'], ['core/repeat', 'core/say']] as [string, ...string[]][]) {
    const { block } = await drop(...stack)
    const order = []
    for (let b: typeof block | null = block; b; b = b.getNextBlock()) order.push(b.type)
    expect(order).toEqual([...stack, 'luma-1/walk', 'luma-1/halt'])
  }
})
