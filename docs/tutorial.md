# Tutorial

This takes you from the first step of a walking robot to blocks and Python of your own. All you need is a computer: everything runs in the simulator, and the text tells you when the real robot comes in. If you do not have Studio yet, [install it](../README.md#install) first.

1. [Open Studio](#1-open-studio)
2. [Let Luma-1 walk](#2-let-luma-1-walk)
3. [Walk a square](#3-walk-a-square)
4. [Keep it on its feet](#4-keep-it-on-its-feet)
5. [See a movement as a curve](#5-see-a-movement-as-a-curve)
6. [Give a few blocks a name](#6-give-a-few-blocks-a-name)
7. [Write Python](#7-write-python)
8. [Make blocks for all your projects](#8-make-blocks-for-all-your-projects)
9. [Share what you made](#9-share-what-you-made)
10. [Run it on the real robot](#10-run-it-on-the-real-robot)
11. [When something goes wrong](#11-when-something-goes-wrong)

## 1. Open Studio

![The Home screen with the robot and your projects](images/home.png)

On the left are five places:

| Place        | What it is for                                         |
| ------------ | ------------------------------------------------------ |
| **Home**     | Start something new, or open one of your projects      |
| **Program**  | Build the project that is open, and run it             |
| **Learn**    | Ten short lessons, and finished programs to take apart |
| **Add-ons**  | Blocks of your own, and blocks from others             |
| **Settings** | Light or dark, text size, your real robots             |

Everything saves itself. Your projects are ordinary folders in `Island Studio/Projects` in your home folder.

**Do you like to be led by the hand?** Open **Learn** and begin with _Say hello_. Each lesson tells you what to do and ticks off every goal you reach.

![A lesson beside a program](images/lesson.png)

## 2. Let Luma-1 walk

Luma-1 is a humanoid robot, about one metre tall. In the simulator it keeps its balance with the same trained controller as the real one.

1. On **Home**, press **New project**. Type a name, choose **Blocks** and press **Start**.
2. A small program is waiting for you. Press **Run**. Luma-1 walks half a metre and waves, and in the program you see which block runs at this moment.
3. Read it from top to bottom: **when the program starts**, **walk 50 cm**, then **wave with the right arm**. Everything you hang under the start block runs in this order. Each block waits until the one before it is done.
4. Change the 50 to 100 and press **Run** again. Below the robot you read how far it is from its start.
5. Now add something of your own. Open **Text** and drag **say Hello!** under the last block. Write what you like. The words appear in the **Console**, below your program.

Two things are worth trying now:

- **Slow**, above the robot, runs the program in slow motion.
- **Code**, below the program, shows the same program in Python. It changes with every block you move.

Press **Stop** when you have seen enough. To find a block without opening the lists, type a word into **Find a block**. To throw a block away, drag it into the bin.

## 3. Walk a square

1. Drag **wave with the right arm** into the bin. The blocks below it go along.
2. Open **Walking** and hang **turn left 90°** under **walk 100 cm**. That is one side and one corner.
3. Drag **repeat 10 times** from **Control** to the start of the stack, just under the orange block. It takes the other two inside.
4. A square has four sides. Change the 10 to 4 and press **Run**.

You can look at the robot from every side: drag the picture with the mouse, and zoom with the wheel. The small button in its corner brings the first view back.

Above the robot you choose its world. In **Hallway** it has to find the way around a corner, in **Skittles** there are light boxes to push over. Other worlds come with [add-ons](add-ons.md#worlds).

![Luma-1 walks through a hallway](images/hallway.png)

## 4. Keep it on its feet

Luma-1 really balances, so it can really fall. This is good to know:

| What                   | How it is                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| Arms are heavy         | With both arms up or forward it falls when it walks. To the side and down work well                |
| Waving                 | Let it stand while it waves                                                                        |
| Turning                | It turns with small steps and creeps forward meanwhile, about 60 cm in a quarter turn              |
| Going back             | It has only learned to walk forward. Turn it around first                                          |
| Walking and doing more | **keep walking at …** starts to walk and goes on with your program at once, until **stop walking** |
| After a fall           | Press **Run** again. It stands at its start                                                        |

A program can find out for itself: **Luma-1 has fallen**, from **Sensing**, fits into the gap of **if … then**. The lesson _Keep your balance_ builds such a program.

A program can also listen to you. The lesson _Listen to orders_ shows how, and with the example _Remote control_ you steer Luma-1 with a few keys.

## 5. See a movement as a curve

1. Start a new project. Drag **walk 50 cm** into the bin. The block below it goes along.
2. Hang **forever** from **Control** under the start block, and put **move left shoulder pitch to 45° in 0.5 seconds** from **Arms** inside. Choose **left elbow** in its list.
3. A round field takes a number, or another block. Drop **random number from 1 to 10** from **Math** on the 45, and change the 10 to 90.
4. Put **plot 0 as value** from **Text** under it, still inside **forever**. Drop **angle of left shoulder pitch** from **Sensing** on the 0 and choose **left elbow** there, too. Write _elbow_ in place of _value_.
5. Press **Run** and open the **Plotter** below.

Every name gets its own line with its own scale. You can save the curve as a table for a spreadsheet with the button above the Plotter.

![Two curves in the Plotter, while the robot moves both arms](images/plotter.png)

## 6. Give a few blocks a name

When you need the same few blocks again and again, make one block out of them:

1. Open **My blocks** and drag **define my block** onto a free place. Change its name, for example to _dance_.
2. Put the moves inside.
3. Open **My blocks** again. Your new block is there. Use it as often as you like.

The gear on the block adds inputs, such as how many times to dance. A block you make this way belongs to its project. Section 8 shows how to make blocks for all projects.

## 7. Write Python

There are two ways into code:

- **Continue in code**, above the **Code** view, makes a copy of your project in Python. The one with blocks stays as it is.
- Choose **Python** when you start a project.

![A Python program in the editor](images/code.png)

This is the square from section 3:

```python
from island import *

for side in range(4):
    robot.walk(1)
    robot.turn("left", 90)
```

The names say what they do:

|         |                                                                                                                                        |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Walking | `robot.walk(0.5)` in metres, `robot.turn("left", 90)`, `robot.go(0.2)` to keep walking, `robot.go(0.2, 15)` in a curve, `robot.halt()` |
| Arms    | `robot.arm("left", "up")`, `robot.arm("both", "out")`, `robot.arm("both", "down")`, `robot.move("left elbow", 45)`                     |
| Sensing | `robot.angle("left elbow")`, `robot.fallen`, `robot.joints` for the names of all joints you can move                                   |
| Words   | `say("Hello", 42)`, `plot(elbow=45)`, `typed()`, `read_line()`, `number("12 cm")`                                                      |
| Time    | `wait(1)`, `seconds()`, `every("look", 0.5)`                                                                                           |

Good to know:

- The editor suggests words while you type. Press `Ctrl+Space` to see all of them, with an explanation.
- Mistakes appear under **Problems**. Press one to jump to its line.
- Lines such as `elbow:45` appear in the **Plotter**, too.
- The button with the small plus beside `main.py` adds a file. Write `import` and its name in `main.py` to use it.
- The standard library of Python is there. On the real robot you can also use everything that is installed on it.

To move several joints at once, or for a longer time, give `robot.move` a list and the seconds:

```python
from island import *

while seconds() < 10:
    robot.move({"left elbow": 60, "right elbow": 60}, seconds=0.4)
    robot.move({"left elbow": 0, "right elbow": 0}, seconds=0.4)
    plot(elbow=robot.angle("left elbow"))
```

The example _Dance in Python_ goes on from here.

## 8. Make blocks for all your projects

Open **Add-ons**, press **Make your own** and choose **A block**. What you make here appears in all your projects, and works exactly like the built-in blocks.

![The block maker shows the new block and its code](images/block.png)

The form opens with a finished example, a block that raises an arm a few times. Read it from top to bottom:

1. **What the block says** is `raise the {side} arm {times} times`. Every word in braces is a place where something goes in.
2. Below that you say what goes in: `{side}` is **One from a list**, `{times}` is a **Number**, at first 3.
3. **The Python code this block writes** is `raise_arm({side}, {times:whole})`. The word `whole` makes sure that the number has no decimals.
4. **Imports and functions** holds the rest. Here it is the function `raise_arm`, which does the work.

On the right you see the block, and a program that uses it. Press **Save the block**, and you find it under **My blocks** in every project. Then make one of your own: change the words, and the code to go with them.

A block can also give a value back, such as an angle. Choose **Gives a value** for that.

## 9. Share what you made

| To share    | Do this                                                    | The other person                                                                     |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A project   | Press its name above the program, then **Share as a file** | Opens the `.island` file with **Open a file** on Home, or drops it onto the window   |
| Your blocks | In **Add-ons**, press the share button beside your add-on  | Opens the `.islandpack` file with **Import** in Add-ons, or drops it onto the window |

Before an add-on is added, Studio shows who made it and what is in it. Its blocks write code that runs on your robot, so add only what you trust.

If a project needs an add-on that is missing, nothing is lost: Studio says which one, and everything is back in its place when you add it.

Would you like to write a whole add-on, with worlds and lessons? Read [How add-ons are written](add-ons.md).

## 10. Run it on the real robot

Press the list that says **Simulator**, choose **Add your robot**, and follow the guide [Connect your Luma-1](real-robot.md). After that, your robot is in the same list, and the same **Run** button starts the program there. Two buttons stop it: **Stop** lets it stand, and **Emergency stop** folds it down.

Walking and turning work on the real robot. Its arms move only in the simulator for now.

## 11. When something goes wrong

| What you see                                        | What helps                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The program does nothing                            | Is every block connected to **when the program starts**? Loose blocks do not run                                    |
| The program does something odd                      | Turn on **Slow** and watch which block lights up. Put **say** where you are not sure                                |
| Luma-1 falls                                        | See [Keep it on its feet](#4-keep-it-on-its-feet). Does it walk into something? The world is chosen above the robot |
| "Press Stop first"                                  | A program still runs on your real robot. Press **Stop** at the top. After that, another project opens               |
| "This project needs the add-on …"                   | Ask the person you got the project from for the `.islandpack` file, and add it under **Add-ons**                    |
| "This project was made with an older Island Studio" | Older versions worked in another way. The files are untouched: start a new project and copy over what you need      |
| Luma-1 looks rough, or moves in jerks               | Studio found no graphics card, so the processor draws. Your program does the same as on any other computer          |
| I moved something to the trash by mistake           | It is in the trash of your computer. Put it back from there                                                         |
| The real robot does not answer, or does not walk    | See [When it does not work](real-robot.md#when-it-does-not-work)                                                    |

Something else? [Tell us](https://github.com/Island-Machines/island-studio/issues), and describe what you did and what you saw.

## Keys

| Key                         | What it does                          |
| --------------------------- | ------------------------------------- |
| `F5` or `Ctrl+Enter`        | Run                                   |
| `Shift+F5` or `Ctrl+.`      | Stop                                  |
| `Ctrl+S`                    | Save now. Studio also saves by itself |
| `Ctrl+Z` and `Ctrl+Shift+Z` | Undo and redo                         |

On a Mac, press `Cmd` in place of `Ctrl`.
