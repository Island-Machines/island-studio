"""What the simulator does for a program, done by the computer of a real robot: time and typed lines."""

import queue
import sys
import threading
import time

_start = time.monotonic()
lines = None  # typed lines; run.py puts its own queue here


def wait(seconds):
    time.sleep(seconds)


def seconds():
    return time.monotonic() - _start


def _typed():
    global lines
    if lines is None:  # started by hand in a terminal, without run.py
        lines = queue.Queue()

        def listen():
            for line in sys.stdin:
                lines.put(line.rstrip("\n"))

        threading.Thread(target=listen, daemon=True).start()
    return lines


def typed():
    return not _typed().empty()


def read_line():
    return _typed().get()
