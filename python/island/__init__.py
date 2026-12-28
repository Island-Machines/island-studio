"""Island: a few plain words for programs that move a robot.

The same program runs in the simulator of Island Studio and on the real Luma-1:

    from island import *

    say("Here I come!")
    robot.walk(1)
    robot.turn("left", 90)
"""

import re as _re

try:
    import _island_simulator as _studio  # the simulator inside Studio
except ImportError:
    from . import _real as _studio  # the computer of a real robot

from .robots import robot

__all__ = [
    "every",
    "number",
    "plot",
    "read_line",
    "robot",
    "say",
    "scale",
    "seconds",
    "typed",
    "wait",
]  # fmt: skip


def _words(x):
    """Numbers with a point show two digits after it."""
    return f"{x:.2f}" if isinstance(x, float) else str(x)


# ---- time


def wait(seconds):
    """Does nothing for a while. A robot that walks goes on walking."""
    _studio.wait(max(0.0, float(seconds)))


def seconds():
    """Seconds since the program started."""
    return _studio.seconds()


_timers = {}


def every(name, seconds):
    """True once every so many seconds. Give each timer its own name: if every("look", 0.5): ..."""
    now = _studio.seconds()
    if now - _timers.setdefault(name, 0.0) < seconds:
        return False
    _timers[name] = now
    return True


# ---- words and numbers


def say(*words):
    """Writes a line in the Console."""
    print(*(_words(w) for w in words), flush=True)


def plot(*pair, **values):
    """Draws values in the Plotter: plot("elbow", 45) or plot(left=3, right=5)"""
    if pair:
        values = {pair[0]: pair[1]}
    print(",".join(f"{str(k).replace(',', ' ').replace(':', ' ')}:{float(v):.4g}" for k, v in values.items()), flush=True)


def typed():
    """True when a line typed in the Console is waiting."""
    return bool(_studio.typed())


def read_line():
    """The next line typed in the Console. Waits for one if there is none."""
    return str(_studio.read_line())


def number(text):
    """The number at the start of a text, or 0."""
    m = _re.match(r"\s*[-+]?(\d+\.?\d*|\.\d+)", str(text))
    return float(m[0]) if m else 0.0


def scale(x, a, b, c, d):
    """Stretches x from the range a to b into the range c to d."""
    return c + (x - a) * (d - c) / (b - a)
