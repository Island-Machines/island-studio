// The first day of a beginner, in the real window. Build first: npm run build
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zip } from '../../src/main/disk.ts'
import { robot, until } from '../robot/server.ts'
import { project, studio } from './start.mjs'

const running = '.stop[data-live]'
/** Waits until nothing runs and nothing is on its way. */
const idle = (page) =>
  page.waitForFunction(() => !document.querySelector('.stop[data-live], .run[aria-busy], .spinner'))
const text = (page, wanted) =>
  page.waitForFunction((t) => document.querySelector('.console')?.textContent.includes(t), wanted, {
    timeout: 60_000,
  })
/** Takes a block out of its list with the mouse and drops it just under the start block. */
async function drop(page, list, words) {
  await page.click(`.blocklyToolboxCategory:has-text("${list}")`)
  const from = await page
    .locator(`.blocklyFlyout .blocklyDraggable:has-text("${words}")`)
    .first()
    .boundingBox()
  const start = page.locator(
    '.blocklyBlockCanvas > .blocklyDraggable:has-text("when the program starts") > .blocklyPath',
  )
  const to = await start.first().boundingBox()
  await page.mouse.move(from.x + 7, from.y + 9)
  await page.mouse.down()
  await page.mouse.move(to.x + 30, to.y + to.height + 30, { steps: 8 })
  await page.mouse.move(to.x + 7, to.y + to.height + 9, { steps: 4 })
  await page.mouse.up()
}
/** Lets go of a file over the window. */
async function dropFile(page, path) {
  const inside = await page.context().newCDPSession(page)
  const data = { items: [], files: [path], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'drop'])
    await inside.send('Input.dispatchDragEvent', { type, x: 600, y: 400, data })
}

await studio(async (page) => {
  // A new project. Its program is there already, and Luma-1 walks.
  await page.click('.machine:has-text("Luma-1")')
  await page.fill('.dialog .input', 'My first')
  await page.click('.dialog .button.signal')
  await page.waitForSelector('.blocklySvg')
  await page.click('.run')
  await page.waitForFunction(() =>
    /[1-9]\d* cm from the start/.test(document.querySelector('.robot output').textContent),
  )
  await page.click('.stop')

  // The first lesson opens with its steps and its blocks.
  await page.click('.rail >> text=Learn')
  await page.locator('.lessons li .button').first().click()
  await page.waitForSelector('.lesson ol li')
  await page.waitForSelector('.blocklySvg')

  // A loop takes the blocks below it inside, as the third lesson says. One without an end does so, too.
  await page.click('.rail >> text=Learn')
  await page.click('.lessons li:has-text("Walk a square") .button')
  await page.waitForSelector('.lesson >> text=Walk a square')
  await page.click('#tab-code')
  await drop(page, 'Control', 'repeat')
  await drop(page, 'Control', 'forever')
  await page.waitForFunction(() => {
    const lines = [...document.querySelectorAll('.panel .view-line')]
    lines.sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
    const code = lines
      .map((l) => l.textContent.trim())
      .join('\n')
      .replace(/\u00a0/g, ' ')
    return code.includes('while True:\nfor _ in range(10):\nrobot.walk(0.5)\nrobot.turn')
  })

  // A program that uses an add-on which is not here says so.
  const gift = { blocks: { blocks: [{ type: 'core/start', next: { block: { type: 'party/cheer' } } }] } }
  await project(
    page,
    { name: 'Gift', mode: 'blocks' },
    { 'program.blocks.json': JSON.stringify(gift, null, 2) },
  )
  await page.waitForSelector('.banner:has-text("This project needs the add-on “party”.")', { timeout: 5000 })

  // A project that somebody sent opens when it is dropped onto the window.
  const sent = mkdtempSync(join(tmpdir(), 'island-sent-'))
  try {
    writeFileSync(
      join(sent, 'Sent.island'),
      zip(join(import.meta.dirname, '../../packs/learn/projects/patrol')),
    )
    await dropFile(page, join(sent, 'Sent.island'))
    await page.waitForSelector('.project-name:has-text("Luma-1 on patrol")', { timeout: 5000 })
  } finally {
    rmSync(sent, { recursive: true, force: true })
  }

  // Luma-1 walks to its first corner and says so. Then Stop stops it.
  await page.click('.rail >> text=Learn')
  await page.click('.list-main:has-text("Luma-1 on patrol")')
  await page.click('.run')
  await text(page, 'Corner 1')
  await page.click('.stop')
  await page.waitForSelector(running, { state: 'detached' })

  // Stop also counts while a program is still starting.
  await page.keyboard.press('F5')
  await page.keyboard.press('Shift+F5')
  await page.waitForTimeout(1500)
  assert.equal(await page.locator(running).count(), 0, 'It ran on after Stop.')

  // A program that somebody sent reaches neither the graphics of this computer nor a thread that Stop does not know.
  const reach =
    'import js\nfrom island import *\n\nsay([n for n in ("OffscreenCanvas", "Worker") if hasattr(js, n)])\n'
  await project(page, { name: 'Reach', mode: 'code' }, { 'main.py': reach })
  await page.click('.run')
  await text(page, '[]')

  // Code that asks a question. It waits while you look at something else, and the console takes the answer.
  // Then it talks without a pause, and Stop still works.
  const code =
    'from island import *\n\nsay("Who are you?")\nname = read_line()\nwhile True:\n    say("Hello", name)\n'
  await project(page, { name: 'Ask', mode: 'code' }, { 'main.py': code })
  await page.click('.run')
  await text(page, 'Who are you?')
  await page.click('.rail >> text=Home')
  await page.click('.rail >> text=Program')
  await page.fill('.panel input', 'Ada')
  await page.keyboard.press('Enter')
  await text(page, 'Hello Ada')
  await page.click('.stop')
  await page.waitForSelector(running, { state: 'detached' })
})

/** The first window had no graphics card. The others have one. */
const studioWithCard = (work) => studio(work, { card: true })

// The real robot, with a stand-in for its movement program. Its computer runs Linux, so Windows cannot play it.
if (process.platform !== 'win32') {
  const luma = await robot(true)
  const walks = () => luma.read('diary.txt').split('walks 0.2').length - 1 // without its steps on the spot
  const stands = () => luma.read('diary.txt').trim().endsWith('stands')
  /** Gets a program ready that walks until somebody stops it, and gives it to the robot. */
  const walk = async (page) => {
    await page.evaluate(
      (port) =>
        window.island.call('saveRobot', { id: 'lab', name: 'Luma', host: '127.0.0.1', port, user: 'ada' }),
      luma.port,
    )
    const code = 'from island import *\n\nrobot.go(0.2)\nwait(60)\n'
    await project(page, { name: 'Walk', mode: 'code' }, { 'main.py': code })
    await page.click('.target')
    await page.click('[role=menuitem]:has-text("ada at 127.0.0.1")')
    await page.click('.run')
    await page.fill('.dialog .input', 'secret')
    await page.keyboard.press('Enter')
  }
  try {
    await studioWithCard(async (page) => {
      await project(page, { name: 'Other', mode: 'code' }, { 'main.py': '' })
      await walk(page)
      // Stop also counts while the program is still on its way to the robot.
      await page.click('.stop')
      await idle(page)
      assert.equal(walks(), 0, 'Luma-1 walked after Stop.')
      await page.click('.run')
      await until(() => walks() === 1)
      // It walks until somebody stops it. So its Stop button is on every screen, and its project stays.
      await page.click('.rail >> text=Home')
      await page.click('.list-main:has(strong:text-is("Other"))')
      await page.waitForSelector('text=Press Stop first.')
      // Without its address in Settings, the emergency stop would not find the robot.
      await page.click('.rail >> text=Settings')
      await page.click('[aria-label="Remove Luma"]')
      await page.waitForTimeout(300)
      assert.equal(
        await page.locator('.list strong:text-is("Luma")').count(),
        1,
        'A robot that walks was removed.',
      )
      await page.click('.stop')
      await until(stands)
      // The window hangs, and its Stop button with it. So the robot stands without one.
      await page.click('.rail >> text=Program')
      await idle(page)
      await page.click('.run')
      await until(() => walks() === 2)
      const hangs = page.evaluate(() => {
        for (const end = Date.now() + 8000; Date.now() < end;);
      })
      await until(stands)
      await hangs
      await page.waitForSelector('text=Studio did not react')
      // The window breaks down.
      await page.click('.run')
      await until(() => walks() === 3)
      const inside = await page.context().newCDPSession(page)
      inside.send('Page.crash').catch(() => {}) // a page that is gone cannot answer
      await until(stands)
    })
    // Somebody closes the window while the robot walks.
    await studioWithCard(async (page) => {
      await walk(page)
      await until(() => walks() === 4)
    })
    await until(stands)
  } finally {
    luma.close()
  }
}
console.log('The window works.')
