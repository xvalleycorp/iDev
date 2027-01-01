#!/usr/bin/env python3
"""Dựng một dự án nháp có đủ trạng thái và một lệnh `idev` giả, để xem trang Plan mà không cần Studio hay token.
python3 plan-demo.py THƯ_MỤC [--slow]  rồi  IDEV_TEST_IDEV=THƯ_MỤC/idev node look.js plan THƯ_MỤC_ẢNH"""
import json, os, re, subprocess, sys, time
from pathlib import Path
root = Path(sys.argv[1]).resolve(); home = root / "home"; p = home / "Labs/dat-lich"; agent = Path(__file__).resolve().parents[2] / "bin/idev-agent"
if root.exists(): sys.exit("that folder exists")
(home / ".local/bin").mkdir(parents=True); p.mkdir(parents=True); (home / ".idev").mkdir()
env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig")}; env.pop("IDEV_IN_TASK", None)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, subprocess
from pathlib import Path
f = Path({str(home)!r}) / "turns"; rows = json.loads(f.read_text()) if f.exists() else []; cmd, said = rows.pop(0) if rows else ["true", "Xong."]; f.write_text(json.dumps(rows))
subprocess.run(cmd, shell=True)
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
'''); f.chmod(0o755)
# idev-agent chạy thẳng, không qua launchd và phiên desktop
run = root / "agent.py"
run.write_text(f'''import os, subprocess, sys
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
sys.dont_write_bytecode = True
l = SourceFileLoader("a", {str(agent)!r}); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
a.cage = lambda cwd: []
def launch(d, what="_run"):
    subprocess.run([sys.executable, __file__, what, str(d)], env={{**os.environ}})
a.launch = launch
if sys.argv[1].startswith("_"): os.setpgrp = lambda: None
a.main()
''')
def idev(*a, text=""):
    r = subprocess.run([sys.executable, str(run), a[0], str(p), *a[1:]], input=text, env=env, capture_output=True, text=True)
    return r.stdout.strip()
def turns(*r): (home / "turns").write_text(json.dumps(r))
def sh(c): subprocess.run(["/bin/sh", "-ec", c], cwd=p, env=env, check=True, capture_output=True)
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/specs docs/orders src test; echo x > test/a.js")
(p / "docs/specs/dat-lich.md").write_text("# Đặt lịch\n\n## 3.1 Đặt cọc\nKhách trả cọc để giữ lịch.\n")
(p / "docs/ROADMAP.md").write_text("""# Đợt 1: đặt lịch khám

## Khách đặt lịch

- [ ] G1 Đặt lịch theo bác sĩ
  - từ: docs/specs/dat-lich.md
  - phải đúng: chỉ hiện giờ bác sĩ còn trống
  - kiểm: `grep -q ok src/book.js`
- [ ] G2 Không đặt trùng khung giờ
  - dựa vào: G1
  - tin: đồng hồ của máy chủ chạy đúng giờ
  - phải đúng: hai người cùng bấm thì chỉ một người giữ được
    - kiểm: `grep -q ok src/slot.js`
  - phải đúng: giờ vừa nhả ra thì đặt lại được ngay
- [ ] G3 Đặt cọc khi giữ lịch
  - từ: docs/specs/dat-lich.md#3-1-dat-coc
  - phải đúng: chưa trả sau 15 phút thì nhả khung giờ
  - phải đúng: một lịch không bao giờ bị thu cọc hai lần
  - kiểm: `grep -q ok src/pay.js`
- [ ] G4 Hoàn cọc khi huỷ
  - từ: docs/specs/dat-lich.md
- [x] G5 Nhắc lịch qua SMS

## Phòng khám

- [ ] G6 Bác sĩ tự khoá giờ nghỉ
- [~] G7 Xuất danh sách khám theo ngày
""")
(p / "docs/orders/giao-dien.md").write_text("# Giao diện\n\n| # | Hạng mục | Trạng thái |\n|---|---|---|\n| 1 | Trang chủ | ✅ |\n| 2 | Trang bác sĩ | 🟡 |\n| 3 | Bản tiếng Anh | ⬜ |\n")
sh("echo x > src/a.js; git add .; git commit -qm 0"); R = "docs/ROADMAP.md#"
def ship(ref, cmd, said="Xong.", force=False):
    turns([cmd, said]); t = idev("task", "claude", "--plan", R + ref); turns(["true", "VERDICT: PASS"]); idev("review", "agy", t); idev("diff", t, "--seen"); idev("merge", t, *(["--force"] if force else [])); idev("plan", "done", R + ref); sh("git add .; git commit -qm plan || true"); return t
ship("G1", "printf '// ok\\nexport const free = (slot, now) => slot.start > now && !slot.taken\\n' > src/book.js; echo t > test/book.test.js", "Xong.\nDECIDED: Giờ hiện theo múi giờ của phòng khám, không theo máy của khách.")
ship("G2", "echo ok > src/slot.js"); sh("echo 'ok // sửa sau' > src/slot.js; git add .; git commit -qm sua")
(home / ".idev/checks.conf").write_text("dat-lich risk:src/pay*\n")
turns(["echo ok > src/pay.js; echo t > test/pay.test.js", "Xong."]); t3 = idev("task", "claude", "--plan", R + "G3")
turns(["true", "MUST 1: PASS - src/pay.js:1\nMUST 2: UNCHECKED - không thấy test cho trường hợp cổng thanh toán báo hai lần\nVERDICT: UNSURE"]); idev("review", "agy", t3)
turns(["true", "Spec chỉ nói hoàn cọc khi huỷ sớm.\nQUESTION: Huỷ trước giờ khám dưới 2 tiếng thì có hoàn cọc không?"]); idev("task", "claude", "--plan", R + "G4")
turns(["true", "CLAIM 1: HOLDS - src/slot.js:1 vẫn khoá theo khung giờ\nCLAIM 2: HOLDS - src/book.js:1\nCLAIM 3: REFUTED - không có mã nào gửi SMS trong src/\nCLAIM 4: UNPROVEN\nGAP: Spec yêu cầu báo cho phòng khám khi khách huỷ, plan chưa có mục nào"]); idev("plan", "challenge")
(home / ".idev/projects.conf").write_text(f"# rev: 1\ndat-lich m1  {p}\ntrang-chu m1  /x/trang-chu\nghi-chu air  /y/ghi-chu\n")
sh("echo build > .gitignore; git add .gitignore; git commit -qm i; echo sua >> src/a.js; echo moi > src/moi.js; mkdir build; echo 1 > build/x")
(root / "idev").write_text(f'''#!{sys.executable}
import json, os, subprocess, sys, time
a = sys.argv[1:]; env = {{**os.environ, "HOME": {str(home)!r}, "GIT_CONFIG_GLOBAL": {str(home / ".gitconfig")!r}}}
H = a[2] if a[1:2] == ["-H"] else ""
if H: a = [a[0], *a[3:]]
REPO, P, BOOK = {str(agent.parent)!r}, {str(p)!r}, {str(home / ".idev/projects.conf")!r}
book = open(BOOK).read(); called = {{x[2]: x[0] for l in book.splitlines() if not l.startswith("#") and len(x := l.split(None, 2)) == 3}}
if a[0] == "status":
    i = {{"ok": True, "chip": "Apple M1 Max", "cores": 10, "load": 2.0, "memGB": 32, "memFree": 60, "swapUsedGB": 0, "swapGB": 0, "book": book, "diskFreeGB": 400, "agents": ["claude", "agy"]}}
    i["tasks"] = json.loads(subprocess.run([sys.executable, {str(run)!r}, "tasks", P, "--json"], env=env, capture_output=True, text=True).stdout)
    i["projects"] = [{{"name": called.get(P, "dat-lich"), "path": P, "branch": "main", "booked": True, "there": True, "plan": {{"total": 10, "done": 4}}}}, {{"name": called.get("/x/trang-chu", "trang-chu"), "path": "/x/trang-chu", "branch": "main", "booked": "/x/trang-chu" in called, "there": True}}, {{"name": "trang-chu-sua", "path": "/x/trang-chu-sua", "of": "/x/trang-chu", "branch": "sua", "booked": False, "there": True}}]
    here = {{**i, "chip": "Apple M2", "tasks": [], "projects": [{{"name": "ghi-chu", "path": "/y/ghi-chu", "branch": "main", "booked": "/y/ghi-chu" in called, "there": True}}, {{"name": "nhap", "path": "/y/nhap", "branch": "main", "booked": "/y/nhap" in called, "there": True}}]}}
    print(json.dumps([{{"name": "m1", "ip": "", "self": False, "root": "/x", "info": i}}, {{"name": "air", "ip": "local", "self": True, "root": "/y", "info": here}}]))
elif a[0] == "hub":
    now = time.time(); c = lambda n, t, s, g: {{"id": n, "agent": g, "title": t, "project": "dat-lich", "path": P, "state": s, "created": now - 9000, "updated": now - 4000, "live": True}}
    for d in [{{"ev": "hello"}}] if H == "air" else ({{"ev": "hello"}}, {{"ev": "chats", "chats": [c("a", "Hỏi về múi giờ", "idle", "claude"), c("b", "Run dev server", "waiting", "agy")]}},
              {{"ev": "ports", "ports": [{{"port": n, "path": P, "pid": 1, "inner": n != 38787, "app": "wrangler"}} for n in (38787, 9229, 52503, 52504, 52512)]}}): print(json.dumps(d), flush=True)
    sys.path.insert(0, REPO); import idev_files
    for l in sys.stdin:
        m = json.loads(l)
        try: print(json.dumps({{"id": m["id"], "ok": idev_files.answer(__import__("pathlib").Path(m["path"]), m)}}), flush=True); continue
        except Exception as e: pass
        print(json.dumps({{"id": json.loads(l)["id"], "error": "demo"}}), flush=True)
elif a[0] == "project": sys.exit(subprocess.run([sys.executable, {str(agent)!r}, "_book", BOOK, *(["add", a[3], H, a[2]] if a[1] == "attach" else [a[1], H, *a[2:]] if "group" in a[1] else a[1:])]).returncode)
else: sys.exit(subprocess.run([sys.executable, {str(run)!r}, a[0], P, *a[2:]], env=env).returncode)
'''); (root / "idev").chmod(0o755)
print(root / "idev")
