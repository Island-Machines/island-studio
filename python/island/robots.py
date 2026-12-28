"""The robots of Island Machines. `robot` is the robot of your project."""

import json

try:
    import _island_simulator as _simulator
except ImportError:
    _simulator = None


class RobotError(Exception):
    pass


class Luma:
    """Luma-1, the walking robot of Island Machines.

    robot.walk(1)            walk one metre            robot.go(0.2)        keep walking, 0.2 metres a second
    robot.turn("left", 90)   turn with small steps       robot.halt()         stop walking and stand
    robot.arm("left", "up")  down, forward, out or up  robot.move("left elbow", 45)
    """

    name = "Luma-1"
    joints = tuple(
        f"{side} {joint}" for side in ("left", "right") for joint in ("shoulder pitch", "shoulder roll", "shoulder yaw", "elbow", "wrist")
    )
    arms = {"down": (0, 0), "forward": (90, 0), "out": (0, 90), "up": (170, 0)}

    def __init__(self, send):
        self._send = send

    def walk(self, metres, speed=0.2):
        """Walks this far and stops. The program goes on when both feet stand still."""
        if metres <= 0:
            raise RobotError("Luma-1 has only learned to walk forward. Turn it around first.")
        self._send("walk", metres=float(metres), speed=float(speed))

    def go(self, speed=0.2, turn=0):
        """Keeps walking: speed in metres a second, turn in degrees a second to the right. The program goes on at once."""
        if speed < 0:
            raise RobotError("Luma-1 has only learned to walk forward. Turn it around first.")
        self._send("go", speed=float(speed), turn=float(turn))

    def turn(self, direction, degrees):
        """Turns "left" or "right" with small steps, creeping forward a little."""
        if direction not in ("left", "right"):
            raise RobotError('Turn "left" or "right".')
        self._send("turn", degrees=float(degrees) * (1 if direction == "right" else -1))

    def halt(self):
        """Stops walking and stands on both feet."""
        self._send("halt")

    def arm(self, side, place, seconds=1):
        """Moves "left", "right" or "both" arms "down", "forward", "out" or "up"."""
        if place not in self.arms:
            raise RobotError(f'An arm can go {", ".join(self.arms)}, not "{place}".')
        pitch, roll = self.arms[place]
        goals = {}
        for s in ("left", "right") if side == "both" else (side,):
            goals |= {f"{s} shoulder pitch": pitch, f"{s} shoulder roll": roll, f"{s} elbow": 0}
        self.move(goals, seconds=seconds)

    def move(self, joint, angle=0, seconds=0.5):
        """Turns one joint to an angle in degrees, or several at once: robot.move({"left elbow": 45, "right elbow": 45})"""
        goals = joint if isinstance(joint, dict) else {joint: angle}
        for j in goals:
            if j not in self.joints:
                raise RobotError(f'Luma-1 has no joint "{j}" you can move. It has: {", ".join(self.joints)}.')
        self._send("move", goals={j: float(a) for j, a in goals.items()}, seconds=float(seconds))

    def angle(self, joint):
        """The angle of a joint now, in degrees."""
        return float(self._send("angle", joint=joint))

    @property
    def fallen(self):
        """True when the robot lies on the floor."""
        return bool(self._send("fallen"))


def _simulated(command, **values):
    answer = json.loads(_simulator.robot(command, json.dumps(values)))
    if "error" in answer:
        raise RobotError(answer["error"])
    return answer.get("value")


if _simulator:
    robot = Luma(_simulated)
else:
    from ._luma import send

    robot = Luma(send)
