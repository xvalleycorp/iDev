#!/usr/bin/env python3
"""Thử sandbox của lệnh kiểm với Home giả, khoá giả và cổng do bài này tự mở: python3 fence.py ĐƯỜNG_DẪN/idev-agent
Không đụng khoá, dịch vụ hay cấu hình thật. Không thử launchd, keychain, mở app: những chỗ đó chỉ có luật, chưa có bài thử."""
import os, shutil, socket, subprocess, sys, tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL="/dev/null")
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
bad = n = 0
left = lambda: {x.name for x in Path("/private/tmp").glob("idev-????????")}
before = left()
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:900], flush=True)

p, w, base = home / "nhap", home / ".idev/work/nhap/t", home / ".idev"
p.mkdir(); w.parent.mkdir(parents=True)
subprocess.run(["/bin/sh", "-ec", f"git init -q -b main; echo 0 > a; git add .; git -c user.name=t -c user.email=t@t commit -qm 0; git worktree add -q -b idev/t '{w}'; echo KHOA > .env"], cwd=p, check=True)
(home / ".ssh").mkdir(); (home / ".ssh/id").write_text("KHOA"); (home / "Vault").write_text("KHOA")
near = socket.create_server(("127.0.0.1", 0)); port = near.getsockname()[1]  # đóng vai dịch vụ của chủ
sock = home / "s"; hub = socket.socket(socket.AF_UNIX); os.chdir(home); hub.bind("s"); hub.listen()

def go(cmd, conf=""):
    global n
    n += 1
    d = base / f"tasks/nhap/{n}"; d.mkdir(parents=True)
    (base / "checks.conf").write_text(conf)
    err, new = a.verify(d, {"cwd": str(w), "root": str(p), "check": cmd}, dict(os.environ))
    out = (d / "check.log").read_text() if (d / "check.log").exists() else ""
    return err, out, new

def stopped(name, cmd, seen, conf=""):
    err, out, new = go(cmd, conf)
    check(name, err and "KHOA" not in out and "OPEN" not in out and any(seen in b for b in new["blocked"]), (err, out, new))

def works(name, cmd, want="", conf=""):
    err, out, new = go(cmd, conf)
    check(name, not err and want in out, (err, out, new))

works("an ordinary check runs", "cat a && git log --oneline && echo x > made && cat made", "x")
stopped("a key cannot be read", "cat ~/.ssh/id", "file-read-data")
stopped("nor anything else in Home", "cat ~/Vault", "Vault")
stopped("nor the project's .env", f"cat '{p}/.env'", ".env")
stopped("nothing is written outside", "echo x > ~/out", "file-write-create")
check("and the file is not there", not (home / "out").exists())
stopped("the project itself cannot be changed", f"echo x > '{p}/a'", "file-write")
stopped("git hooks cannot be planted", f"echo x > '{p}/.git/hooks/post-merge'", "file-write")
stopped("the worktree's .git cannot be replaced", "rm -f .git && mkdir .git", ".git")
stopped("the exceptions cannot be edited", "echo 'nhap off' > ~/.idev/checks.conf", "checks.conf")
stopped("a running service cannot be reached", f"nc -z -w 2 127.0.0.1 {port} && echo OPEN", str(port))
stopped("nor through a unix socket", f"""python3 -c 'import socket; socket.socket(socket.AF_UNIX).connect("{sock}"); print("OPEN")'""", "network-outbound")
stopped("no network", "curl -sS -m 5 http://192.0.2.1", "network-outbound")
works("its own server works", """python3 -c 'import socket; s = socket.create_server(("localhost", 0)); socket.create_connection(("localhost", s.getsockname()[1])); print("fine")'""", "fine")
works("temporary files work", "x=$(mktemp) && echo fine > $x && cat $x && python3 -c 'import tempfile; tempfile.mkdtemp()'", "fine")
works("port: opens one service", f"nc -z -w 2 127.0.0.1 {port} && echo OPEN", "OPEN", f"nhap port:{port}")
works("read: opens one path", "cat ~/Vault", "KHOA", 'nhap "read:~/Vault"')
works("write: opens one path", "echo x > ~/khac/f", "", "nhap write:~/khac") if (home / "khac").mkdir() is None else None
works("another project's exceptions do not apply", "! cat ~/Vault", "", "khac read:~/Vault")
works("off removes the sandbox", "cat ~/Vault", "KHOA", "nhap off")
(base / "projects.conf").write_text(f"ten-goi  m1  {p}\n")
works("the name in projects.conf works too", "cat ~/Vault", "KHOA", "ten-goi read:~/Vault")
err, _, new = go("true", "nhap netwrok")
check("a misspelt word fails the check instead of being ignored", "netwrok" in err and "check_rc" not in new, (err, new))
check("no temporary folder is left", not left() - before, left() - before)
os.chdir("/"); shutil.rmtree(home)
print("FAILED" if bad else "all good"); sys.exit(bool(bad))
