// What the code editor suggests.
export type Word = [name: string, goesIn: string, about: string]

export const python: Word[] = [
  ['forever', 'while True:\n    $0', 'Repeats until you press Stop'],
  ['for', 'for ${1:i} in range(${2:10}):\n    $0', 'Repeats a number of times'],
  ['if', 'if ${1:True}:\n    $0', 'Does something only when it is true'],
  ['def', 'def ${1:name}():\n    $0', 'Your own function'],
]

/** Reads from the source of the Python library what it offers, so that the suggestions are always right:
 *  the functions of a file, or what one of its classes can do. */
export function offers(source: string, owner = ''): Word[] {
  const words: Word[] = []
  const lines = source.split('\n')
  let inside = ''
  lines.forEach((line, i) => {
    const m = /^( {4})?(?:class (\w+).*|def ([a-z]\w*)\((.*)\)):$/.exec(line)
    if (!m) return
    const [, indent, thing, name, takes] = m
    if (thing) inside = thing
    if (thing || (indent ? inside : '') !== owner) return
    // What has a default can be left out, and `self` is not for the reader.
    const needs = takes.split(', ').filter((t) => t && t !== 'self' && !/[=*]/.test(t))
    const gaps = needs.map((t, k) => `\${${k + 1}:${t}}`).join(', ') || (takes.includes('*') ? '$0' : '')
    words.push([
      name,
      lines[i - 1].trim() === '@property' ? name : `${name}(${gaps})`,
      /^\s*"""(.*?)(?:""")?$/.exec(lines[i + 1])?.[1] ?? '',
    ])
  })
  return words
}
