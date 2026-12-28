// Takes the pictures for the documents from the real window. Run: npm run build && npm run pictures
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { project, studio } from '../tests/app/start.mjs'
import { b, program } from '../tests/helpers.ts'

const folder = join(import.meta.dirname, '../docs/images')
mkdirSync(folder, { recursive: true })
const only = process.argv.slice(2)
const walk = (distance) => b('luma-1/walk', { distance })
/** A program with its start where the editor puts it */
const blocks = (list) => {
  const p = program(list)
  Object.assign(p.blocks.blocks[0], { x: 48, y: 40 })
  return { 'program.blocks.json': JSON.stringify(p) }
}

const scenes = {
  async home(page) {
    for (const name of ['Robot for the science fair', 'Dance for the school show'])
      await project(page, { name, mode: name.includes('Dance') ? 'code' : 'blocks' }, blocks([]))
    await page.click('.rail >> text=Home')
    await page.waitForTimeout(700)
  },
  async skittles(page) {
    await example(page, 'Skittles')
    await run(page, 8000)
  },
  async lesson(page) {
    const square = [b('core/repeat', { times: 4, do: [walk(50), b('luma-1/turn', { degrees: 90 })] })]
    await project(page, { name: 'Walk a square', mode: 'blocks', lesson: 'learn/square' }, blocks(square))
    await run(page, 6000)
  },
  async plotter(page) {
    await example(page, 'Dance in Python')
    await page.click('#tab-plotter')
    await run(page, 9000)
  },
  async code(page) {
    const square =
      'from island import *\n\nfor side in range(4):\n    robot.walk(1)\n    robot.turn("left", 90)\n\nif robot.fallen:\n    say("Ouch!")\nelse:\n    '
    await project(page, { name: 'Walk a square', mode: 'code' }, { 'main.py': square })
    await page.click('.monaco-editor')
    await page.keyboard.press('Control+End')
    await page.keyboard.type('robot.', { delay: 60 })
    await page.waitForSelector('.suggest-widget.visible')
    await page.waitForTimeout(600)
  },
  async hallway(page) {
    const way = [walk(100), b('luma-1/turn', { degrees: 90 }), walk(130)]
    await project(page, { name: 'Around the corner', mode: 'blocks', world: 'luma-1/hallway' }, blocks(way))
    await run(page, 7500)
  },
  async block(page) {
    await page.click('.rail >> text=Add-ons')
    await page.click('[aria-label="Make your own"]')
    await page.click('[role=menuitem]:has-text("A block")')
    await page.waitForTimeout(1500)
  },
}
async function example(page, name) {
  await page.click('.rail >> text=Learn')
  await page.click(`.list-main:has(strong:text-is("${name}"))`)
  await page.waitForSelector('.program')
  await page.waitForTimeout(1500)
}
async function run(page, time) {
  await page.click('.run')
  await page.waitForSelector('.stop[data-live]')
  await page.waitForTimeout(time)
}

for (const [name, scene] of Object.entries(scenes)) {
  if (only.length && !only.includes(name)) continue
  await studio(
    async (page) => {
      await page.evaluate(() => window.island.call('settings', { theme: 'dark' }))
      await page.waitForTimeout(500)
      await scene(page)
      await page.screenshot({ path: join(folder, `${name}.png`) })
    },
    { width: 1280, height: 800, card: true },
  )
  console.log(`docs/images/${name}.png`)
}
