import math

from island import *

# A sine goes up and down between -1 and 1, without a jerk.
while seconds() < 20:
    left = 60 + 40 * math.sin(2 * seconds())
    right = 60 + 40 * math.sin(2 * seconds() + math.pi / 2)
    robot.move({"left shoulder pitch": left, "right shoulder pitch": right}, seconds=0.2)
    plot(left=robot.angle("left shoulder pitch"), right=robot.angle("right shoulder pitch"))

robot.arm("both", "down")
say("Thank you!")
