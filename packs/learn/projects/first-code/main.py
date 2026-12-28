from island import *

# Every line does what a block did.
for i in range(2):
    robot.arm("right", "up")
    robot.arm("right", "down")

say("Done")
