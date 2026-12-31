# Work on Island Studio

Thank you for helping. You do not have to write code: a clear [report](https://github.com/Island-Machines/island-studio/issues) of what you did, what you expected and what you saw is worth a lot. The most useful reports at the moment come from people who try Studio on Windows or on a Mac.

If you made a block, a world or a lesson that others would like, read [how add-ons are written](docs/add-ons.md). Things for everybody live in the folder `packs`.

## Set up

You need [Node.js](https://nodejs.org) 22.18 or newer, and Python 3 for some of the tests.

```sh
git clone https://github.com/Island-Machines/island-studio.git
cd island-studio
npm ci
npm run dev
```

| Command            | What it does                                                      |
| ------------------ | ----------------------------------------------------------------- |
| `npm run dev`      | Starts Studio. The window follows your changes                    |
| `npm run check`    | Checks the types and the formatting                               |
| `npm run format`   | Puts the formatting right                                         |
| `npm test`         | Runs all tests without a window                                   |
| `npm run build`    | Builds Studio into `out`                                          |
| `npm run test:app` | Opens the real window and uses it like a beginner. Build first    |
| `npm run package`  | Makes the installer for your system in `dist`                     |
| `npm run schema`   | Writes `docs/pack.schema.json` again after a change to the format |
| `npm run pictures` | Takes the pictures for the guides again. Build first              |

No test needs a real robot, and none can move one.

To try things without touching your own projects, give Studio another home: set `ISLAND_STUDIO_HOME` to an empty folder before you start it.

## Where things are

| Folder       | What is in it                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `packs`      | Everything Studio offers: the robot, blocks, worlds, lessons. No program code                  |
| `src/shared` | The format of packs and projects, and the generator that turns blocks into Python              |
| `src/sim`    | The simulator: the physics, the walking controller of Luma-1, and Python                       |
| `src/ui`     | The window                                                                                     |
| `src/main`   | What needs the computer: files, and the connection to the real robot                           |
| `python`     | The library `island` for programs, and `run.py`, which looks after a program on the real robot |
| `tests`      | The tests. `tests/robot` has a stand-in for the real robot                                     |

A program takes this way:

```mermaid
flowchart LR
  B[Blocks] --> G[Generator] --> P[Python]
  E[Your own code] --> P
  P --> S[Luma-1 in the simulator]
  P -->|network| R[The real Luma-1]
```

## Add another robot

Studio is the platform for the robots of Island Machines. The next one needs these things. Until then, these places know only Luma-1:

| What                                                  | Where                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| Its picture, MuJoCo model, 3D view, blocks and worlds | A new folder in `packs`. `packs/luma-1` shows how                            |
| Its controller in the simulator                       | `src/sim/robot.ts`                                                           |
| The words of its programs, such as `robot.walk`       | `python/island/robots.py`                                                    |
| Its movements on the real robot, and how it stops     | `python/island/_luma.py`, and the emergency stop in `src/main/connection.ts` |
| The program a new project begins with                 | `starter` in `src/ui/projects.ts`                                            |

## What we care about

- **One way for everything.** Built-in things and add-ons use the same format and the same code. If a new block needs an exception in the program, the format is missing something. Change the format.
- **Plain words.** Write for a twelve-year-old who reads English as a second language. A message says what happened and what to do next.
- **Every button answers.** If something has to be done first, the click says so. No button does nothing.
- **Colours mean something.** The colour of a block says what it does. The rest of the window has one accent colour.
- **Real things stay safe.** A change to `src/main/connection.ts`, `python/run.py` or `python/island/_luma.py` needs a test with the stand-in. Stopping a robot must always work.
- **Say what you tried.** If something was tested only in the simulator, write that.

## Send a change

1. Make one change at a time, with a test if there is something to get wrong.
2. Run `npm run check` and `npm test`.
3. Open a pull request and say in a few words what is better now.

## Contributor License Agreement

**All contributions are governed by the [Island Machines Contributor License Agreement (CLA)](CLA.md).** By submitting a pull request or other contribution, you confirm that you have read and agree to [CLA.md](CLA.md), including Island Machines' right to distribute and dual-license contributions under both [GNU AGPL v3.0](LICENSE) and [commercial](COMMERCIAL-LICENSE.md) terms.
