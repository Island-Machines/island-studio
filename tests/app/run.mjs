// The first day of a beginner, in the real window. Build first: npm run build
import assert from 'node:assert/strict'
import { computer, until } from '../robot/server.ts'
import { address, compiles, free, hold, plug, pull } from './board.mjs'
import { project, studio } from './start.mjs'

const running = '.stop[data-live]'
/** Waits until nothing runs and nothing is on its way. */
const idle = (page) =>
  page.waitForFunction(() => !document.querySelector('.stop[data-live], .run[aria-busy], .spinner'))
const text = (page, wanted) =>
  page.waitForFunction((t) => document.querySelector('.console')?.textContent.includes(t), wanted, {
    timeout: 60_000,
  })
const open = async (page, name) => {
  await page.click('.rail >> text=Home')
  await page.click(`.list-main:has(strong:text-is("${name}"))`)
}

await studio(async (page) => {
  // Every board and robot that comes with Studio is there to choose.
  for (const name of ['Rover', 'Luma-1', 'Arduino Uno', 'Jetson Orin Nano Super'])
    assert.equal(await page.locator(`.machine strong:text-is("${name}")`).count(), 1, name)

  // The first lesson opens with its steps and its blocks.
  await page.click('.rail >> text=Learn')
  await page.locator('.lessons li .button').first().click()
  await page.waitForSelector('.lesson ol li')
  await page.waitForSelector('.blocklySvg')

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

  // Code that asks a question. It waits while you look at something else, and the console takes the answer.
  // Then it talks without a pause, and Stop still works.
  const code =
    'from island import *\n\nsay("Who are you?")\nname = read_line()\nwhile True:\n    say("Hello", name)\n'
  await project(page, { name: 'Ask', board: 'boards/jetson-orin-nano', mode: 'code' }, { 'main.py': code })
  await page.click('.run')
  await text(page, 'Who are you?')
  await page.click('.rail >> text=Home')
  await page.click('.rail >> text=Program')
  await page.fill('.panel input', 'Ada')
  await page.keyboard.press('Enter')
  await text(page, 'Hello Ada')
  await page.click('.stop')
  await page.waitForSelector(running, { state: 'detached' })

  // A real board: Studio gets its tools, offers it, follows it to other addresses, and notices when it is pulled out.
  // Windows starts no script in place of arduino-cli.
  if (process.platform === 'win32') return
  const target = (name) => page.waitForSelector(`.target:has-text("${name}")`)
  await project(page, { name: 'Real', board: 'boards/uno', mode: 'blocks' }, { 'program.blocks.json': '{}' })
  await page.click('.target')
  await page.click('text=Get the tools for the Arduino Uno')
  await page.waitForSelector('text=The tools for the Arduino Uno are here')
  plug('COM1')
  await page.click('text=Run programs on it')
  // It may still run a program from yesterday. Pressing twice must not start a second upload.
  await page.dblclick('.stop')
  await idle(page)
  await page.click('.run')
  await text(page, 'Hello from COM3')
  await page.dblclick('.stop')
  await idle(page)
  await target('Arduino Uno')
  // Stop while the program is still being compiled: it never reaches the board. Only the empty one does.
  hold()
  await page.click('.run')
  await until(compiles)
  await page.click('.stop')
  await page.evaluate(() => window.island.call('info')) // the answer comes after Stop was heard
  free()
  await idle(page)
  await page.click('.run')
  await text(page, 'Hello from COM6')
  // A board keeps its program without Studio. So another project may open, and hears nothing of it.
  await open(page, 'Ask')
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.console-empty').count(), 1, 'Another program talks in this project.')
  await open(page, 'Real')
  await page.click('text=Run programs on it')
  await page.click('.run')
  await text(page, 'Hello from COM7')
  pull()
  await page.waitForSelector('text=The board on COM7 was unplugged')
  await target('Simulator')

  // A robot in the network walks until somebody stops it. So its Stop button is on every screen, and its project stays.
  const luma = await computer(true)
  try {
    const walks = () => luma.read('diary.txt').split('walks 0.2').length - 1 // without its steps on the spot
    const stands = () => luma.read('diary.txt').trim().endsWith('stands')
    await page.evaluate(
      (port) =>
        window.island.call('saveComputer', { id: 'lab', name: 'Luma', host: '127.0.0.1', port, user: 'ada' }),
      luma.port,
    )
    const walk = 'from island import *\n\nrobot.go(0.2)\nwait(60)\n'
    await project(page, { name: 'Walk', board: 'luma-1/luma-1', mode: 'code' }, { 'main.py': walk })
    await page.click('.target')
    await page.click('[role=menuitem]:has-text("ada at 127.0.0.1")')
    await page.click('.run')
    await page.fill('.dialog .input', 'secret')
    await page.keyboard.press('Enter')
    // Stop also counts while the program is still on its way to the robot.
    await page.click('.stop')
    await idle(page)
    assert.equal(walks(), 0, 'Luma-1 walked after Stop.')
    await page.click('.run')
    await until(() => walks() === 1)
    await open(page, 'Real')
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
  } finally {
    luma.close()
  }
})
// Many people press Stop and close the window right after it. The empty program still has to get to the board.
if (process.platform !== 'win32') {
  await studio(async (page) => {
    await project(
      page,
      { name: 'Last', board: 'boards/uno', mode: 'blocks' },
      { 'program.blocks.json': '{}' },
    )
    plug('COM1')
    await page.click('text=Run programs on it')
    await page.click('.run')
    await text(page, 'Hello from COM2')
    hold()
    await page.click('.stop')
    setTimeout(free, 1000)
  })
  assert.equal(address(), 'COM3', 'The board goes on after Stop.')
}
console.log('The window works.')
