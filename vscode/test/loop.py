#!/usr/bin/env python3
"""Thử vòng tự sửa khi kiểm hỏng, với repo nháp và agent giả, không tốn token: python3 loop.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile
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
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:900], flush=True)

# Agent giả: mỗi lượt lấy một dòng trong ~/plan ra chạy, và ghi lại lời giao cùng phiên được nối.
(home / ".local/bin").mkdir(parents=True)
fake = home / ".local/bin/claude"
fake.write_text(f'''#!/usr/bin/env python3
import json, subprocess, sys
from pathlib import Path
h = Path({str(home)!r})
cmd, *rest = (h / "plan").read_text().splitlines() or ["false"]
(h / "plan").write_text("\\n".join(rest))
said = json.loads((h / "said").read_text()) if (h / "said").exists() else []
(h / "said").write_text(json.dumps(said + [[sys.argv[2], sys.argv[sys.argv.index("--resume") + 1] if "--resume" in sys.argv else ""]]))
rc = subprocess.run(cmd, shell=True).returncode
print(json.dumps({{"result": "ran " + cmd, "subtype": "error" if rc else "success", "is_error": bool(rc), "session_id": "s1"}}))
''')
fake.chmod(0o755)
p = home / "nhap"; p.mkdir()
subprocess.run(["/bin/sh", "-ec", "git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir test; echo 'grep -q 3 n' > test/n.sh; echo 0 > n; echo x > README; git add .; git commit -qm 0"], cwd=p, check=True)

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

def task(plan, *opts, cmd="echo looking; sh test/n.sh"):
    """(mã, hồ sơ, các lời giao agent đã nhận)"""
    (home / "plan").write_text("\n".join(plan)); (home / "said").unlink(missing_ok=True)
    t = idev("task", "claude", f"--check={cmd}", *opts, text="viec")[1]
    return t, a.load(a.find(p, t)), json.loads((home / "said").read_text())

t, i, said = task(["echo 1 > n", "echo 3 > n", "echo thua > n"])
check("a failed check goes back and gets fixed", i["state"] == "done" and i["check_rc"] == 0 and len(said) == 2, (i, said))
check("in the same session, with the output", said[1][1] == "s1" and "looking" in said[1][0] and "fix 1 of 2" in said[1][0], said[1])
s = idev("show", t)[1]
check("show says which turns were automatic", "Turn 2: prompt (automatic" in s and "Turn 1: prompt\n" in s, s)
check("and it can be merged", idev("merge", t)[0] == 0)
subprocess.run(["/bin/sh", "-ec", "echo 0 > n; git commit -qam lai"], cwd=p, check=True)

t, i, said = task(["echo 1 > n", "echo 2 > n", "echo 4 > n", "echo 3 > n"])
check("it stops after two fixes", i["state"] == "failed" and len(said) == 3 and "still after 2 automatic fixes" in i["error"], (i, len(said)))
check("and cannot be merged", idev("merge", t)[0] == 3)
(home / "plan").write_text("echo 5 > n\necho 3 > n")
idev("reply", t, text="thu lai")
i = a.load(a.find(p, t))
check("a reply from the owner starts a new count", i["state"] == "done" and i["turns"] == 5 and i["auto"] == [2, 3, 5], i)

t, i, said = task(["echo 1 > n", "true", "echo 3 > n"])
check("it stops when the agent changes nothing", len(said) == 2 and "without changing anything" in i["error"] and i["check_rc"] == 1, (i, len(said)))
t, i, said = task(["echo 1 > n", "echo 2 > n; false", "echo 3 > n"])
check("it stops when the agent itself fails", len(said) == 2 and i["state"] == "failed" and i["unfinished"] and idev("merge", t)[0] == 3, (i, len(said)))
t, i, said = task(["echo 1 > n", "echo 3 > n"], "--fix=0")
check("--fix 0 turns it off", len(said) == 1 and i["error"] == "check failed (exit 1)", (i, len(said)))
t, i, said = task(["echo 1 > n", "echo 3 > n"], cmd="khong-co-lenh-nay")
check("a missing command is not the agent's to fix", len(said) == 1 and "command is missing" in i["error"], (i, len(said)))
t, i, said = task(["echo 1 > n", "echo 3 > n"], cmd="echo 'write: No space left on device'; exit 1")
check("nor is a full disk", len(said) == 1 and "disk is full" in i["error"], (i, len(said)))
(home / "khoa").write_text("KHOA")
t, i, said = task(["echo 1 > n", "true"], cmd="cat ~/khoa")
check("the agent is told what the sandbox blocked", "<blocked-by-sandbox>" in said[1][0] and "file-read-data" in said[1][0] and "KHOA" not in said[1][0], said[1:])

t, i, said = task(["echo 1 > n", "echo true > test/n.sh"])
code, _, err = idev("merge", t)
check("a pass won by editing an old test is held", i["check_rc"] == 0 and code == 3 and "test/n.sh" in err, (i, code, err))
(home / "plan").write_text("git checkout -q main -- test/n.sh; echo 3 > n")
idev("reply", t, text="tra lai test")
check("and released once the test is back", idev("merge", t)[0] == 0, idev("merge", t))
t, i, said = task(["echo 1 > n; echo 0 > test/moi.sh", "echo 33 > n; echo 1 > test/moi.sh"], cmd="grep -q 33 n")
check("changing its own new test is fine", idev("merge", t)[0] == 0, (i, idev("merge", t)))
t, i, said = task(["echo true > test/n.sh; echo 9 > k"])
code, _, err = idev("merge", t)
check("editing an old test on the first turn is held", i["check_rc"] == 0 and code == 3 and "test/n.sh" in err, (i, code, err))
j = json.loads(idev("show", t, "--json")[1])
check("show --json gives the numbers for the merge dialog", j["files"] == 2 and j["touched"] == ["test/n.sh"], j)
t, i, said = task(["rm test/n.sh"], cmd="true")
check("so is deleting one", idev("merge", t)[0] == 3 and "test/n.sh" in idev("merge", t)[2], idev("merge", t))
t, i, said = task(["echo true > test/n.sh; false"])
check("even when the agent then fails", "test/n.sh" in idev("merge", t)[2], idev("merge", t))
t, i, said = task(["echo 1 > z1"], cmd="true")
(home / "plan").write_text("echo true > test/n.sh")
idev("reply", t, text="nua")
check("and on a reply", a.load(a.find(p, t))["check_rc"] == 0 and "test/n.sh" in idev("merge", t)[2], idev("merge", t))
t, i, said = task(["echo 1 > test/them.sh"], cmd="true")
subprocess.run(["/bin/sh", "-ec", "echo '# moi' >> test/n.sh; git commit -qam test"], cwd=p, check=True)
code = idev("check", t)[0]
check("tests the project itself changed are not blamed on the agent", code == 0 and idev("merge", t)[0] == 0, idev("merge", t))
check("only real test and build files count", all(map(a.JUDGES.search, ("test/a.js", "src/a.test.ts", "app/Tests/X.swift", "AppTests/A.swift", "test_a.py", "Makefile", "web/package.json", ".github/workflows/x.yml")))
      and not any(map(a.JUDGES.search, ("src/latest.ts", "contest/a.js", "src/testing.ts", "README.md", "src/a.ts"))))

shutil.rmtree(home)
print("FAILED" if bad else "all good"); sys.exit(bool(bad))
