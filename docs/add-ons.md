# How add-ons are written

An add-on brings new blocks, worlds, examples and lessons into Studio. **Everything that comes with Studio is written in the same way**, so yours can do just as much: look into the folder [`packs`](../packs) and copy what you like. Only robots come from us, because each one needs a controller of its own inside Studio.

Most people never need this page, because **Add-ons**, **Make your own** writes the file for them. Read on if you would like to add a world or a lesson, or if you simply prefer typing.

- [A small add-on](#a-small-add-on)
- [Try it and share it](#try-it-and-share-it)
- [Blocks](#blocks)
- [The code of a block](#the-code-of-a-block)
- [Worlds](#worlds)
- [Examples and lessons](#examples-and-lessons)

## A small add-on

An add-on is a folder with a file called `pack.json`. This one is complete. It adds a block that lets Luma-1 cheer:

```json
{
  "$schema": "https://raw.githubusercontent.com/Island-Machines/island-studio/main/docs/pack.schema.json",
  "format": 1,
  "id": "party",
  "name": "Party moves",
  "version": "1.0.0",
  "author": "Ada",
  "about": "Luma-1 cheers with both arms.",
  "categories": [{ "id": "moves", "name": "Party moves", "colour": "red" }],
  "blocks": [
    {
      "id": "cheer",
      "text": "cheer {times} times and shout {words}",
      "category": "moves",
      "inputs": {
        "times": { "type": "number", "default": 3 },
        "words": { "type": "text", "default": "Hurray!" }
      },
      "python": {
        "code": "cheer({times:whole}, {words})",
        "functions": [
          "def cheer(times, words):\n    for _ in range(times):\n        say(words)\n        robot.arm(\"both\", \"up\")\n        robot.arm(\"both\", \"down\")"
        ]
      },
      "help": "Let Luma-1 stand while it cheers."
    }
  ]
}
```

The first line lets editors such as VS Code complete the names for you and mark mistakes while you type.

| Field                                                   | What goes in                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `format`                                                | Always `1`                                                                          |
| `id`                                                    | The short name: small letters, digits and hyphens. Choose one that nobody else uses |
| `name`, `about`, `author`, `website`, `license`         | For the person who decides whether to add it                                        |
| `version`                                               | Three numbers, such as `1.2.0`. Raise it when you change something                  |
| `categories`, `blocks`, `worlds`, `examples`, `lessons` | The things it brings. Leave out what you do not need                                |

Every thing has an `id` too. Together they make its full name: this block is `party/cheer`. Inside the same add-on `cheer` is enough. Things of other add-ons need the full name, such as `luma-1/arms`.

## Try it and share it

1. In Studio, open **Add-ons**, press **Import** and choose your `pack.json`. For a folder with lessons or examples, put the whole content into a zip file and give it the ending `.islandpack`.
2. If something is wrong, Studio names the place and says what it expects there.
3. Change it with **Edit as text**. When you save, open projects use the new version at once.
4. Press the share button beside it. You get one `.islandpack` file for others.

If you think that your add-on is useful to everybody, [suggest it](../CONTRIBUTING.md). The tests of this repository then run every block of it with the robot in the simulator.

## Blocks

| Field      | What goes in                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `text`     | What the block says. Every `{word}` is a slot, described under `inputs`                                                                                            |
| `category` | Where it is found: one of your own, or `luma-1/walking`, `luma-1/arms`, `luma-1/sensing`, `core/control`, `core/logic`, `core/math`, `core/text`, `core/variables` |
| `shape`    | `action` hangs in the program, `value` fits into a slot, `end` has nothing below it. Left out: `action`                                                            |
| `gives`    | For a value: `number`, `whole`, `text`, `boolean`, or `same` as what goes in                                                                                       |
| `python`   | [The code](#the-code-of-a-block) it writes                                                                                                                         |
| `help`     | Appears when somebody holds the pointer over the block                                                                                                             |

The slots:

| `type`           | What the person sees                      | More fields                                      |
| ---------------- | ----------------------------------------- | ------------------------------------------------ |
| `number`, `text` | A field to type in, or to drop a value on | `default`                                        |
| `any`            | The same, takes both                      | `default`                                        |
| `boolean`        | A six-sided gap for a condition           |                                                  |
| `choice`         | A list                                    | `options`, each with `text` and `value`          |
| `variable`       | A list of the variables                   | `default`, and `gets` for what the block puts in |
| `blocks`         | Room for other blocks                     |                                                  |

A category of your own has an `id`, a `name` and a `colour`. The colours have a meaning, so that every add-on feels familiar: `red` moves the robot, `orange` steers the program, `yellow` senses, `green` decides, `grey` is for numbers, `brown` for words and variables, `white` for blocks people make themselves.

## The code of a block

In the simplest case, `python` is one text with the line that the block writes:

```text
"python": "robot.arm({side}, {place})"
```

If more is needed, it has up to three places:

| Place       | What goes in                                   | Written                            |
| ----------- | ---------------------------------------------- | ---------------------------------- |
| `code`      | The line or lines of the block                 | Every time                         |
| `imports`   | A list of whole lines, such as `"import math"` | Once                               |
| `functions` | A list of functions, one text for each         | Once, however many blocks bring it |

Your code can use everything in the [library of Studio](tutorial.md#7-write-python), and everything Python has.

Words in braces are replaced:

| In the text               | Becomes                                                                           |
| ------------------------- | --------------------------------------------------------------------------------- |
| `{angle}`                 | What is in the slot called `angle`. Brackets are added only where they are needed |
| `{angle:whole}`           | The same as a whole number. `{angle:text}` makes a text of it                     |
| `{do}`, alone in its line | The blocks inside this block, moved in by one step                                |
| `{#}`                     | A number that is different for every use, for names of your own                   |

## Worlds

A world has a place where the robot starts and boxes to walk around, all in metres. The first two numbers of a place go ahead and to the left. Two posts make a gate, with a box behind it:

```json
{
  "id": "gate",
  "name": "Gate",
  "start": [0, 0, 0],
  "boxes": [
    { "at": [1, 0.7], "size": [0.1, 0.4, 0.9] },
    { "at": [1, -0.7], "size": [0.1, 0.4, 0.9] },
    { "at": [1.6, 0], "size": [0.1, 0.1, 0.4], "loose": true }
  ]
}
```

| Field   | What goes in                                                                                                            |
| ------- | ----------------------------------------------------------------------------------------------------------------------- |
| `start` | Where the robot stands at first, and the angle it looks to. `90` is to the left. Left out: in the middle, looking ahead |
| `at`    | The middle of the box on the floor                                                                                      |
| `size`  | Its size ahead, to the left and up                                                                                      |
| `turn`  | An angle, for a box that does not stand straight                                                                        |
| `loose` | `true` for a light box that the robot can push over                                                                     |

Luma-1 is 95 cm tall. A gap of one metre is comfortable for it.

## Examples and lessons

Both point to a folder in the add-on with a complete project. The easiest way to get one: build it in Studio, press its name, choose **Show the folder**, and copy that folder.

A lesson also has `steps`, a `hint`, a text for when it is `done`, and `goals`. Studio ticks off a goal as soon as it is true:

| Goal                                                    | Is reached when                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------- |
| `{ "uses": "core/repeat" }`                             | The program contains this block                                   |
| `{ "says": "Hello" }`                                   | The Console shows this text                                       |
| `{ "robot": "distance", "atLeast": 0.5 }`               | The robot is half a metre from its start. `turned` counts degrees |
| `{ "joint": "left elbow", "reaches": 90, "within": 8 }` | The joint comes this close to an angle                            |

Good lessons are short. Let the project begin with something that runs but is not finished, and make sure that no goal is reached before the person has done something.
