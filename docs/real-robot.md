# Connect your Luma-1

You write a program in Studio, try it in the simulator, and then run it on the real robot over your network. Studio copies the program there, starts it, shows what it says and stops it when you press **Stop**.

> **Not tried on the real robot yet.** Everything here is tested over a real network connection with the robot's own movement program, but without motors. If you are the first to try it, begin with a walk of 20 cm in the chains, and [tell us what happened](https://github.com/Island-Machines/island-studio/issues).

Walking and turning work. The arms move only in the simulator for now, and the angles of the joints can be read only there.

- [Get the robot ready, once](#get-the-robot-ready-once)
- [Connect Studio, once](#connect-studio-once)
- [Run a program](#run-a-program)
- [Stop it](#stop-it)
- [When it does not work](#when-it-does-not-work)

## Get the robot ready, once

Do this on the computer inside the robot:

1. Remote access (SSH) has to be on, and Python 3.9 or newer has to be there. On a Jetson both are there from the start.
2. The movement program of Luma-1 has to be in a folder called `movement`, one step below the home folder, such as `~/luma-1/movement`.
3. The owner allows movement:

   ```sh
   mkdir -p ~/.island-studio
   touch ~/.island-studio/allow-movement
   ```

   To forbid it again, delete that file. Without it, no program from Studio can make the robot walk.

## Connect Studio, once

1. Open **Settings**. Under **Your robots** press **Add your robot**.
2. Fill in a name, the address and the user name. On a USB-C cable the address is always `192.168.55.1`. In your network, look into the settings of your router.
3. If you like, let Studio remember the password. It is then locked with the key ring of your own computer.
4. Press **Save**, then **Test**. Studio answers with the kind of computer it found.

Studio remembers the fingerprint of the robot. If another computer answers at the same address later, Studio refuses to connect. When you have installed the robot's system again, remove the robot from the list and add it once more.

## Run a program

1. Try the program in the simulator.
2. Hang the robot in its chains, with room around it and a person beside it who can switch it off.
3. Let it stand. At the robot, in the folder above `movement`: `python3 -m movement stand`
4. In Studio, open the list next to **Emergency stop** or **Stop**, where it says **Simulator**, and choose your robot.
5. Press **Run**.

Before its first walk Luma-1 changes over to the stand it walks from and checks its feet, so it sets off after about eight seconds. Before every later walk it takes about four.

A program that works in the simulator can still make a real robot fall. The floor, the battery and the wear of the joints are different every day.

## Stop it

| Button             | What the robot does                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stop**           | Ends the program. The robot finishes its step, puts both feet down and stands                                                                |
| **Emergency stop** | Ends the program, folds the robot down slowly and switches its motors off. It has its own connection, so it also works while a program hangs |

While a program runs on the robot, both buttons stay at the top of every screen in Studio. Another project opens only after **Stop**.

**Both need a working network. The switch on the robot works without it.**

What Studio does for safety:

- It sends only the named movements a person could type at the robot: walk, halt and stop. It never moves a single motor.
- It refuses to walk when the robot does not stand, when movement is not allowed, or for more than 30 seconds at once.
- It runs one program at a time, also when several computers know the same robot. So after a **Stop** the robot never goes on with the program of somebody else.
- When a program ends in the middle of a walk, or the connection breaks, or Studio hangs, the robot plants its feet and stands. If it had not set off yet, it takes one small step on the spot instead of the walk.
- When Luma-1 loses its balance during a walk, it folds down by itself and your program ends. In the simulator the program goes on, so that it can say what happened.
- When somebody has stood it up again, a program that was still running does not walk it any more. It could set off beside that person. Press **Run** once everybody has stepped back.
- After an **Emergency stop** it waits until the robot says that it folds down. If it hears nothing, it tells you to use the switch.
- Press **Emergency stop** as often as you like: Studio sends one stop, and Luma-1 folds slowly.

> Do not type `python3 -m movement stop` twice at the robot. The second one releases the motors at once, and the robot drops.

## When it does not work

| Studio says                                 | What helps                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "There is no answer from …"                 | Is the robot on, and in the same network? Try the USB-C cable                                                                                                           |
| The same, on a Mac                          | macOS asks whether Studio may use your network. Press **Allow** and try again. Later you find this under **System Settings**, **Privacy & Security**, **Local Network** |
| "… does not allow remote control"           | Switch SSH on at the robot                                                                                                                                              |
| "This is not the robot you saved"           | Another computer has this address now, or the robot's system is new. If you are sure, remove it and add it again                                                        |
| "Another program is still running …"        | Somebody else uses the robot, or your last program is still ending. Wait a few seconds, then press **Run** again                                                        |
| "Movement is switched off on this robot"    | [Allow it at the robot](#get-the-robot-ready-once)                                                                                                                      |
| "Luma-1 is not standing"                    | Let it stand first, step 3 of [Run a program](#run-a-program)                                                                                                           |
| "Luma-1 is folding down, or its motors …"   | It lost its balance, or somebody stopped it at the robot. Look at it, then let it stand again                                                                           |
| "Luma-1 was stood up again while …"         | Step back and press **Run** again                                                                                                                                       |
| "Luma-1 does not stand well enough to walk" | Both feet have to stand flat on the floor. Look at them and try again                                                                                                   |
| "Studio did not react for a few seconds"    | The window on your computer hung, so the program ended to be safe. Press **Run** again                                                                                  |

## Good to know

| Question                      | Answer                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| Which Python can I use?       | Everything that is installed on the robot. The simulator has only the standard library                  |
| Where is my program?          | On the robot in `~/.island-studio/program`. A new run replaces it, so keep your own files elsewhere     |
| Does it go on without Studio? | No. When you press **Stop**, close Studio or lose the connection, the program ends within a few seconds |
