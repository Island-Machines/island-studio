# Island Studio

**Program Luma-1, a walking humanoid robot, with blocks or with Python.** Build your program, watch the robot carry it out in the simulator, then send the same program to the real one. You need no robot, no account and no internet connection to begin.

![A program made of blocks: the robot has walked into some light boxes and waves](docs/images/skittles.png)

## What you can do

|                       |                                                                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Start with blocks** | Snap them together. The block that runs lights up, and you can read the Python it writes at any time                             |
| **Go on in Python**   | A real editor that suggests what the robot can do, and takes you to the line with a mistake                                      |
| **Try it first**      | In the simulator the robot walks, turns, keeps its balance and sometimes falls, with the same trained controller as the real one |
| **Run it for real**   | Press the same **Run** button, and the robot in your network walks. [How to connect it](docs/real-robot.md)                      |
| **Make it yours**     | Add your own blocks, worlds and lessons, and share them as one file. They work exactly like the built-in ones                    |
| **Learn on the way**  | Ten short lessons, from the first hello to your own Python. Studio checks each goal by itself                                    |

| Take a lesson                                                                 | See what the robot does                                                      |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![A lesson with its steps and goals beside a program](docs/images/lesson.png) | ![The angles of both arms as curves in the Plotter](docs/images/plotter.png) |
| **Write Python**                                                              | **Make your own block**                                                      |
| ![The editor suggests what the robot can do](docs/images/code.png)            | ![The block maker shows the new block and its code](docs/images/block.png)   |

**New here? [Install Studio](#install). Then the [tutorial](docs/tutorial.md) takes you from the robot's first step to blocks and Python of your own.**

## The robots

Island Studio is made for the robots of Island Machines. Luma-1 is the first one: about one metre tall, with 19 motors.

| What it can do                             | In the simulator | On the real robot                            |
| ------------------------------------------ | ---------------- | -------------------------------------------- |
| Walk, turn, stop                           | Yes              | Built, [not tried yet](#what-has-been-tried) |
| Notice a fall                              | Yes              | Built, not tried yet                         |
| Move the arms, read the angles of joints   | Yes              | Not yet                                      |
| Worlds with walls and boxes, also your own | Yes              |                                              |

## Install

| Your computer                                           | Download                                                                                                                                             | Then                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Windows 10 or 11                                        | [Island-Studio-win-x64.exe](https://github.com/Island-Machines/island-studio/releases/latest/download/Island-Studio-win-x64.exe)                     | Open the file. Studio installs itself and starts             |
| Mac with an Apple chip (M1, M2 …) and macOS 13 or newer | [Island-Studio-mac-arm64.dmg](https://github.com/Island-Machines/island-studio/releases/latest/download/Island-Studio-mac-arm64.dmg)                 | Open the file and drag Studio into **Applications**          |
| Ubuntu or Debian                                        | [Island-Studio-linux-amd64.deb](https://github.com/Island-Machines/island-studio/releases/latest/download/Island-Studio-linux-amd64.deb)             | `sudo apt install ~/Downloads/Island-Studio-linux-amd64.deb` |
| Another Linux                                           | [Island-Studio-linux-x86_64.AppImage](https://github.com/Island-Machines/island-studio/releases/latest/download/Island-Studio-linux-x86_64.AppImage) | Make the file executable and open it                         |

Windows and macOS do not know Studio yet, so they warn you when you open it for the first time. Go on only if you got the file from this page:

- **Windows:** press **More info**, then **Run anyway**.
- **macOS:** press **Done**. Open **System Settings**, then **Privacy & Security**, scroll down and press **Open Anyway**.

If these buttons are missing, the person who looks after the computer has to allow it.

When there is a new version, download and install it the same way. Your projects stay.

### Build it yourself

This takes a few minutes. You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.18 or newer:

```sh
git clone https://github.com/Island-Machines/island-studio.git
cd island-studio
npm ci
npm run package
```

The installer for your system is then in the folder `dist`.

## What has been tried

Honest answers save you time, so here is what we know about this version:

|                 | State                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Linux           | Installed and tested on Ubuntu. Every step of the tutorial that needs no robot was followed in the real window               |
| Windows, macOS  | Installed and tested by a machine. Nobody has followed the tutorial there yet                                                |
| The real Luma-1 | Tested over a real network connection with the robot's own movement program, without motors. Not tried on the real robot yet |

If you try it on one of these, please [tell us how it went](https://github.com/Island-Machines/island-studio/issues).

## Guides

| Guide                                      | For                                                   |
| ------------------------------------------ | ----------------------------------------------------- |
| [Tutorial](docs/tutorial.md)               | Everybody. Start here                                 |
| [Connect your Luma-1](docs/real-robot.md)  | People with the real robot                            |
| [How add-ons are written](docs/add-ons.md) | People who write blocks, worlds and lessons as a file |
| [Work on Studio itself](CONTRIBUTING.md)   | Contributors                                          |

## Safety

- The real robot moves only after its owner has allowed it **at the robot**. Studio then sends only the robot's own named movements.
- **Stop** lets it plant its feet and stand. **Emergency stop** folds it down slowly and switches its motors off. Both stay in sight on every screen while a program runs on it. They need a working network, so keep a hand on the switch of the robot.
- The simulator is not the real world. A program that works there can still make a real robot fall.
- A program can do on the robot's computer whatever you can do there. Run only programs you trust.

## The real robot's parts

| Repository                                                                  | What is in it                                                                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [macro-actuator](https://github.com/Island-Machines/macro-actuator)         | The large actuator in Luma-1's waist, legs and shoulders: CAD, parts list, build guide and test results |
| [micro-actuator](https://github.com/Island-Machines/micro-actuator)         | The small actuator in its arms: CAD and test results                                                    |
| [foc-actuator-bench](https://github.com/Island-Machines/foc-actuator-bench) | The app that measures an actuator's torque, speed, friction and heat                                    |

## Earlier versions

This is a new program. It shares no code with the earlier ones. Your old projects stay where they are, and Studio shows them in the list, but it cannot open them. The first version is still available under the tag [`v0.1.0`](https://github.com/Island-Machines/island-studio/tree/v0.1.0).

## License and thanks

Copyright (c) 2026 Island Machines.

Island Studio source code is licensed under the **GNU Affero General Public License v3.0 (`AGPL-3.0-only`)** — see [LICENSE](LICENSE). Commercial dual licensing is available for organizations that require commercial use without AGPL-3.0 copyleft obligations — see [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md) or contact **hello@islandmachines.dev**.

Bundled trained policies and neural network weights (including `packs/luma-1/walk.safetensors`) are licensed separately under the **Island Machines Weights License** — see [WEIGHTS-LICENSE.md](WEIGHTS-LICENSE.md).

Contributions are governed by [CLA.md](CLA.md) (see [CONTRIBUTING.md](CONTRIBUTING.md)).

Island Studio stands on the work of others: [Blockly](https://developers.google.com/blockly), [Monaco](https://microsoft.github.io/monaco-editor/), [Electron](https://www.electronjs.org), [MuJoCo](https://mujoco.org), [Pyodide](https://pyodide.org), [three.js](https://threejs.org) and [Tabler Icons](https://tabler.io/icons). Their licenses come with the app, in its folder `licenses`.

Sharing a fork of Island Studio™? Please identify the publisher so people can distinguish your build from an [Island Machines™ release](https://github.com/Island-Machines/island-studio/releases). See our [brand guidelines](https://github.com/Island-Machines/.github/blob/main/profile/README.md#brand-use).
