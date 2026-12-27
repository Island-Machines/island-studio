// What a program says: the console shows it, and the plotter draws the numbers in it.
import { beforeEach, expect, test, vi } from 'vitest'
import { plot } from '../src/ui/plot.ts'

vi.stubGlobal('window', { island: { call() {}, on() {} } })
const { get, hush, say, useStore } = await import('../src/ui/store.ts')
beforeEach(() => {
  vi.useFakeTimers()
  hush()
})

test('a program that never waits is drawn a few times a second, and none of its last words are lost', () => {
  let drawn = 0
  const off = useStore.subscribe((s, before) => void (s.console !== before.console && drawn++))
  for (let i = 0; i < 1000; i++) {
    say(`line ${i}\n`)
    vi.advanceTimersByTime(1)
  }
  vi.advanceTimersByTime(1000)
  off()
  expect(drawn).toBeLessThan(30)
  expect(get().console).toBe(Array.from({ length: 1000 }, (_, i) => `line ${i}\n`).join(''))
})
test(
  'the plotter still listens after more words than the console keeps, all in one line',
  { timeout: 2000 },
  () => {
    say(`${'x'.repeat(250_000)}\nspeed:1\n`)
    say('speed:2\n')
    expect(plot.series.map((s) => [s.name, s.values])).toEqual([['speed', [1, 2]]])
  },
)
test('an empty console stays empty', () => {
  say('speed:1\n')
  hush()
  vi.advanceTimersByTime(1000)
  expect([get().console, plot.series]).toEqual(['', []])
})
