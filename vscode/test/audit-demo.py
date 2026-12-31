#!/usr/bin/env python3
"""Cài vài lỗi vào dự án nháp của plan-demo.py, và cho idev giả biết lệnh audit: python3 audit-demo.py THƯ_MỤC"""
import os, random, string, subprocess, sys
from pathlib import Path
root, tool = Path(sys.argv[1]).resolve(), Path(__file__).resolve().parents[2] / "bin/idev-audit"
home = root / "home"
p, old, plan = home / "Labs/dat-lich", root / "idev", root / "idev-plan"
some = lambda n: "".join(random.choice(string.ascii_letters + string.digits) for _ in range(n))  # khoá giả, ghép lúc chạy
(p / "src/thong-bao.js").write_text("// gửi tin nhắc lịch\nconst bot = '" + str(random.randrange(10**9, 10**10)) + ":A" + "A" + some(33) + "'\n")
(p / ".env").write_text(f"PAY_SECRET={some(24)}\n")
(p / ".claude").mkdir(exist_ok=True)
(p / ".claude/settings.json").write_text('{"permissions": {"allow": ["Bash(npm test)", "Bash(*)"]}}')
subprocess.run(["git", "add", "src/thong-bao.js", ".claude"], cwd=p, check=True)
subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@a", "commit", "-qm", "nhắc lịch", "--", "src/thong-bao.js", ".claude"], cwd=p, check=True)
old.rename(plan)
old.write_text(f"""#!{sys.executable}
import os, subprocess, sys, tempfile
a, env = sys.argv[1:], {{**os.environ, "HOME": {str(home)!r}, "IDEV_HOME": {str(home / ".idev")!r}}}
if a[:1] != ["audit"]:
    os.execv({str(plan)!r}, [{str(plan)!r}, *a])
run = lambda *x, say=None: subprocess.run([sys.executable, {str(tool)!r}, *x], env=env, input=say, capture_output=True, text=True)
a = a[3:] if a[1:2] == ["-H"] else a[1:]
if a[0] in ("accept", "reopen", "note"):
    r = run(*a, say="" if a[0] != "note" else sys.stdin.read()); sys.stderr.write(r.stderr); sys.exit(r.returncode)
with tempfile.TemporaryDirectory() as t:
    r = run("report", "m1"); sys.stderr.write(r.stderr); open(t + "/m1", "w").write(r.stdout); open(t + "/m5", "w").close()
    print(run("merge", "--json", t + "/m1", t + "/m5").stdout, end="")
""")
old.chmod(0o755)
