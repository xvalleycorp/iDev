#!/usr/bin/env python3
"""Thử cổng merge và `check` của idev-agent bằng repo nháp và agent giả, không gọi agent thật: python3 merge.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, os, shutil, subprocess, sys, tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig"))
os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
def here(d, what="_run"):  # chạy ngay tại chỗ, không qua launchd
    sys.argv = ["idev-agent", what, str(d)]
    a.main()
a.launch = here
os.setpgrp = lambda: None
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:600], flush=True)

def sh(cwd, cmd): return subprocess.run(["/bin/sh", "-ec", cmd], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()

# Agent giả: lời giao là lệnh shell chạy trong worktree; lệnh hỏng nghĩa là agent hỏng.
(home / ".local/bin").mkdir(parents=True)
fake = home / ".local/bin/claude"
fake.write_text('''#!/usr/bin/env python3
import json, subprocess, sys
rc = subprocess.run(sys.argv[2].split("\\n\\n")[-1], shell=True).returncode
print(json.dumps({"result": "ok", "subtype": "error" if rc else "success", "is_error": bool(rc), "session_id": "s1"}))
''')
fake.chmod(0o755)
p = home / "nhap"; p.mkdir()
sh(p, "git init -q -b main; git config --global user.name t; git config --global user.email t@t; echo 0 > a; git add .; git commit -qm 0")

def idev(*args, text=""):
    out, err, code = io.StringIO(), io.StringIO(), 0
    old, sys.argv, sys.stdin = sys.argv, ["idev-agent", args[0], str(p), *args[1:]], io.StringIO(text)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            a.main()
    except SystemExit as e:
        code = e.code or 0
    finally:
        sys.argv = old
    return code, out.getvalue().strip(), err.getvalue().strip()

n = 0
def task(cmd, *opts):
    global n
    n += 1
    return idev("task", "claude", "--fix=0", *opts, text=cmd.replace("NEW", f"f{n}"))[1]

def refused(name, t, why):
    head = sh(p, "git rev-parse HEAD")
    code, _, err = idev("merge", t)
    check(name, code == 3 and why in err and sh(p, "git rev-parse HEAD") == head and not a.load(a.find(p, t)).get("merged"), (code, err))

def merged(name, t, *opts):
    code, out, err = idev("merge", t, *opts)
    check(name, code == 0 and a.load(a.find(p, t)).get("merged") and sh(p, f"git rev-list --count HEAD..idev/{t}") == "0", (code, out, err))

merged("a passed check merges", task("echo 1 > NEW", "--check=true"))
t = task("echo 1 > NEW", "--check=exit 7")
refused("a failed check is refused", t, "failed (exit 7)")
merged("--force merges it", t, "--force")
check("and the reason is kept", "Merged with --force although the check `exit 7` failed" in idev("show", t)[1], idev("show", t)[1])
refused("no check command is refused", task("echo 1 > NEW"), "no check command")
refused("a failed agent is refused", task("echo 1 > NEW; false", "--check=true"), "did not run")

t = task("echo 1 > NEW", "--check=true")
a.save(a.find(p, t), state="stopped", error="stopped by the user", unfinished="it was interrupted", check_rc=None)
refused("a stopped task is refused", t, "it was interrupted")
code, out, err = idev("check", t)
check("its check can pass", code == 0 and a.load(a.find(p, t))["state"] == "done", (code, out, err))
refused("but the agent still has not finished", t, "it was interrupted")

t = task("echo 1 > NEW", "--check=true")
idev("reply", t, text="echo 2 > b; false")
refused("a pass from an earlier turn does not count", t, "did not run")
idev("reply", t, text="echo 3 > b")
merged("a later turn that passes merges", t)

t = task("echo 1 > NEW", "--check=true")
sh(a.load(a.find(p, t))["cwd"], "echo x > late; git add .; git commit -qm late")
refused("a commit after the check is refused", t, "changed after the check")

one, two = task("echo 1 > NEW", "--check=true"), task("echo 1 > NEW", "--check=true")
merged("the first of two parallel tasks merges", one)
refused("the second is refused, its check is older than the project", two, "newer commits")
head = sh(p, "git rev-parse HEAD")
code, out, err = idev("check", two)
check("check passes on the newest code", code == 0 and "check passed" in out, (code, out, err))
check("the main checkout did not move", sh(p, "git rev-parse HEAD; git status --porcelain") == head)
check("the diff shows only the task's own change", idev("diff", two)[1].count("diff --git") == 1, idev("diff", two)[1])
merged("then it merges", two)
check("nothing is left to check after merging", "nothing to check" in idev("check", two)[2])

# Từng phần đều đạt, ghép lại thì hỏng: đây là lý do phải kiểm trên mã mới nhất.
t = task("echo x > left", "--check=test ! -e left -o ! -e right")
sh(p, "echo x > right; git add .; git commit -qm right")
code, out, err = idev("check", t)
check("a break that only shows on the combined code is caught", code == 1 and "check failed (exit 1)" in err, (code, out, err))
refused("and then refused", t, "failed (exit 1)")
idev("reply", t, text="git rm -q left; echo y > other")
merged("the agent fixes it on the combined code and it merges", t)

t = task("echo 1 > NEW")
check("check needs a command", "no check command" in idev("check", t)[2])
check("an unquoted command is refused", "quotes" in idev("check", t, "make", "test")[2])
code, out, err = idev("check", t, "echo see this; exit 4")
check("a failed check shows its output and fails", code == 1 and "see this" in out and "exit 4" in err, (code, out, err))
check("a command can be given later", idev("check", t, "true")[0] == 0 and a.load(a.find(p, t))["check"] == "true")
cwd = a.load(a.find(p, t))["cwd"]
sh(cwd, "echo mine > note")
check("uncommitted work in the worktree is left alone", idev("check", t)[0] == 1 and (Path(cwd) / "note").exists(), idev("check", t))
(Path(cwd) / "note").unlink()
merged("and it merges", t)

t = task("true", "--check=false")
check("a task that changed nothing is not blocked", idev("merge", t)[0] == 0)
t = task("echo mine > a", "--check=true")
sh(p, "echo theirs > a; git commit -qam theirs")
cwd = a.load(a.find(p, t))["cwd"]; tip = sh(cwd, "git rev-parse HEAD")
code, _, err = idev("check", t)
check("check stops at a conflict and changes nothing", code == 1 and "conflicts" in err and "\na\n" in err and sh(cwd, "git rev-parse HEAD; git status --porcelain") == tip, (code, err))
code, _, err = idev("merge", t, "--force")
check("a conflict still aborts, even with --force", code == 1 and "main checkout unchanged" in err and not sh(p, "git status --porcelain"), (code, err))
os.environ["IDEV_IN_TASK"] = "1"
check("a running task may not merge, even with --force", idev("merge", t, "--force")[0] == 1)
check("nor check other tasks", "may not check" in idev("check", t)[2])

shutil.rmtree(home)
print("FAILED" if bad else "all good"); sys.exit(bool(bad))
