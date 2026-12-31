"""Runs a command in a real terminal and hands back every byte it wrote.

in_terminal.py <cols> <rows> <steps as JSON> <command...>

Steps: {"until": text}, the same with "reply": text to send at once, {"send": text}, {"size": [cols, rows]}, {"signal": name}, {"wait": seconds}.
Prints JSON: the exit code, negative for a signal; the output in base64; and whether
the terminal takes input the way it did before.
"""
import base64, fcntl, json, os, pty, select, signal, struct, sys, termios, time

cols, rows, steps, command = int(sys.argv[1]), int(sys.argv[2]), json.loads(sys.argv[3]), sys.argv[4:]
told, tell = os.pipe()
# The command runs under a parent that stays, as it would under a shell: a terminal
# is taken away when the first program in it ends.
shell, master = pty.fork()
if shell == 0:
    for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, lambda *_: None)
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    before = termios.tcgetattr(0)
    pid = os.fork()
    if pid == 0:
        for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(s, signal.SIG_DFL)
        os.execvp(command[0], command)
    os.write(tell, f"{pid}\n".encode())
    code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
    os.write(tell, json.dumps({"code": code, "restored": termios.tcgetattr(0) == before}).encode())
    os._exit(0)
os.close(tell)
child = int(os.read(told, 32).split()[0])
out = b""


def read(seconds):
    """True when something came, None when the other end is gone."""
    global out
    if not select.select([master], [], [], seconds)[0]:
        return False
    try:
        data = os.read(master, 1 << 16)
    except OSError:
        return None
    out += data
    return True if data else None


def settle():
    end = time.time() + 5
    while time.time() < end and read(0.25):
        pass


for step in steps:
    if "until" in step:
        end = time.time() + 30
        while step["until"].encode() not in out and time.time() < end and read(0.05) is not None:
            pass
        if "reply" in step:
            os.write(master, step["reply"].encode())
        settle()
    elif "send" in step:
        os.write(master, step["send"].encode())
        settle()
    elif "size" in step:
        c, r = step["size"]
        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", r, c, 0, 0))
        settle()
    elif "signal" in step:
        os.kill(child, getattr(signal, step["signal"]))
        settle()
    elif "wait" in step:
        time.sleep(step["wait"])

result = None
end = time.time() + 15
while time.time() < end and result is None:
    read(0.05)
    if select.select([told], [], [], 0)[0]:
        result = json.loads(os.read(told, 1 << 12))
if result is None:
    os.kill(child, signal.SIGKILL)
    result = {"code": None, "restored": False}
while read(0.1):
    pass
print(json.dumps({**result, "out": base64.b64encode(out).decode()}))
