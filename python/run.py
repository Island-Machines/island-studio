"""Runs a program on a real robot.

Studio keeps this script company over the network. When Studio asks for a stop, or falls silent for five seconds,
the program ends, and a robot that walks plants its feet."""

import contextlib
import json
import os
import queue
import signal
import sys
import threading
import time
import traceback

HOME = os.path.dirname(os.path.abspath(__file__))
SILENCE = 5


def main():
    os.chdir(HOME)
    sys.path.insert(0, HOME)
    from island import _real

    _real.lines = queue.Queue()
    heard = time.monotonic()
    mistake = None
    one_at_a_time = threading.Lock()

    def finish():
        from island import _luma

        with one_at_a_time:
            try:
                _luma.last_halt()
            except Exception as e:
                with contextlib.suppress(OSError):  # the connection may be gone, and nobody hears this
                    print(e, file=sys.stderr)

    def stop():
        if hasattr(signal, "pthread_kill"):
            signal.pthread_kill(threading.main_thread().ident, signal.SIGINT)  # also wakes a program that waits
        time.sleep(2)  # a program may tidy up, but it may not refuse
        finish()
        os._exit(130)

    def listen():
        nonlocal heard
        for line in sys.stdin:
            heard = time.monotonic()
            if line == "\x01stop\n":
                break
            if line != "\x01here\n":
                _real.lines.put(line.rstrip("\n"))
        stop()

    def watch():
        nonlocal mistake
        while time.monotonic() - heard < SILENCE:
            time.sleep(0.25)
        mistake = {"message": "Studio did not react for a few seconds, so the program ended to be safe."}
        stop()

    for job in (listen, watch):
        threading.Thread(target=job, daemon=True).start()

    try:
        with open("main.py", encoding="utf-8") as f:
            code = compile(f.read(), "main.py", "exec")
        exec(code, {"__name__": "__main__", "__file__": "main.py"})
    except (SystemExit, KeyboardInterrupt):
        pass
    except BaseException as e:
        file, line = ("main.py", 0) if not isinstance(e, SyntaxError) else (e.filename or "main.py", e.lineno or 0)
        for frame in traceback.extract_tb(e.__traceback__):
            if frame.filename == "main.py" or os.path.dirname(frame.filename) == HOME and not frame.filename.endswith("run.py"):
                file, line = os.path.basename(frame.filename), frame.lineno
        words = list(traceback.TracebackException.from_exception(e).format_exception_only())[-1].strip()
        mistake = {"message": str(e) if type(e).__name__ == "RobotError" else words, "file": file, "line": line}
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # a late Stop must not break off what follows
    finish()
    if mistake:
        print("\x01mistake " + json.dumps(mistake), flush=True)
    sys.stdout.flush()
    os._exit(1 if mistake else 0)


if __name__ == "__main__":
    main()
