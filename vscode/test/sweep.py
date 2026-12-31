#!/usr/bin/env python3
"""Thử bước dọn plan với repo nháp, agent giả, không tốn token: python3 sweep.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig")); os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
def here(d, what="_run"):
    old, sys.argv = sys.argv, ["idev-agent", what, str(d)]
    try: a.main()
    finally: sys.argv = old
a.launch, os.setpgrp, a.cage = here, lambda: None, lambda cwd: []
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:1800], flush=True)
(home / ".local/bin").mkdir(parents=True)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, sys
from pathlib import Path
h = Path({str(home)!r}); rows = json.loads((h / "turns").read_text()); said = rows.pop(0); (h / "turns").write_text(json.dumps(rows))
text = sys.argv[2] if sys.argv[1] == "-p" else next(x for x in sys.argv if x.startswith("--print="))
with open(h / "got", "a") as g: g.write(json.dumps([{who!r}, text]) + "\\n")
if said == "HỎNG": sys.exit("hết hạn mức")
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
'''); f.chmod(0o755)
p = home / "nhap"; p.mkdir()
sh = lambda c: subprocess.run(["/bin/sh", "-ec", c], cwd=p, check=True, capture_output=True)
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/plans src")
PLAN = p / "docs/plans/so-tay.md"
PLAN.write_text("""# Sổ tay

- [ ] Lưu từ khi học xong bài
- [ ] Chip nguồn trên thẻ
- [ ] Dùng Plaza để chia sẻ
- [ ] Nút dẫn tới bài khi trống
- [ ] Xuất sổ tay
- [ ] Danh sách cuộn ảo
- [ ] Nhắc giữ chuỗi
- [ ] Chỉ có lời
- [x] Đã xong từ trước

| # | Việc | Trạng thái |
|---|---|---|
| 1 | Trang tìm kiếm | ⬜ |
| 2 | Kéo thả thẻ | ⬜ |
""")
(p / "docs/plans/nho.md").write_text("# Nhỏ\n\n- [ ] Việc nhỏ\n")
sh("printf 'mot\\nhai\\nba\\n' > src/luu.js; echo x > src/khac.js; git add .; git commit -qm dau")
def idev(*x):
    out, err, code, old = io.StringIO(), io.StringIO(), 0, sys.argv
    sys.argv = ["idev-agent", x[0], str(p), *x[1:]]
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err), contextlib.suppress(BrokenPipeError): a.main()
    except SystemExit as e: code = e.code if isinstance(e.code, int) else 1 if e.code else 0
    finally: sys.argv = old
    return code, out.getvalue().strip(), err.getvalue().strip()
turns = lambda *r: ((home / "turns").write_text(json.dumps(r)), (home / "got").unlink(missing_ok=True))
got = lambda: [json.loads(x) for x in (home / "got").read_text().splitlines()]
S = lambda: json.loads(idev("plan", "sweep", "show", "--json")[1])
FIRST = """Tóm tắt trước.
ITEM 1: DONE - Mã đã lưu khi xong bài.
AT: `src/luu.js:2`
**ITEM 2: DONE** - Có nút mở bài.
AT: src/luu.js:3 và src/khac.js:1
ITEM 3: DROPPED - Plaza đã gỡ.
AT: src/khac.js
ITEM 4: READY - Vẫn cần.
ITEM 5: OWNER - Tuỳ hướng đi.
ASK: Có cho xuất sổ tay không? Có thì làm CSV, không thì bỏ.
ITEM 6: UNSURE - Không có số liệu.
ITEM 7: READY - Vẫn cần.
ITEM 8: DONE - Xong rồi.
AT: src/khong-co.js:9
ITEM 9: DONE - Có ô tìm.
AT: src/luu.js:1
ITEM 10: DROPPED - Không hợp.
AT: src/luu.js:99
GOAL: Người học không bao giờ gặp màn hình trống
ITEMS: 4, 7, 1
MUST: màn trống có nút
CHECK: `grep -q nut src/luu.js`
MUST: có nhắc
CHECK: `npm test`"""
before = PLAN.read_text()
turns(FIRST, "ITEM 1: AGREE - src/luu.js:2 đúng\nITEM 2: DISAGREE - thiếu chip ở [luu.js](file:///Users/a/My%20App/src/luu.js#L2-L9) nhé\nITEM 3: AGREE - không còn Plaza\nITEM 9: AGREE\nITEM 9: DISAGREE")
s = S(); check("everything open is unread at first", s["open"] == 11 and [x["n"] for x in s["left"]] == [10, 1] and not s["cards"], s)
c, out, err = idev("plan", "sweep", "start", "1"); s, sent = S(), got()
check("one AI reads, the other one checks it", c == 0 and [x[0] for x in sent] == ["claude", "agy"] and "10. " in sent[0][1] and "Đã xong từ trước" not in sent[0][1], (c, err, sent))
check("only what would close an item goes to the second", "ITEM 1: Lưu từ" in sent[1][1] and "ITEM 4" not in sent[1][1] and "ITEM 8:" not in sent[1][1], sent[1][1])
k = s["cards"][0]; by = lambda w: [r["n"] for r in k[w]]
check("a link to a file on that Mac becomes a name and a line", "thiếu chip ở luu.js:2 nhé" in json.dumps(k, ensure_ascii=False) and "file://" not in json.dumps(k), k)
check("both agreeing, disagreeing and unclear are kept apart", (by("agreed"), by("split"), by("unsure")) == ([1, 3], [2, 9], [6, 8, 10]), k)
check("a place that does not exist does not count", "exists" in next(r for r in k["unsure"] if r["n"] == 8)["why"] and "exists" in next(r for r in k["unsure"] if r["n"] == 10)["why"], k["unsure"])
check("the plan is untouched until the owner says so", PLAN.read_text() == before)
check("a question reaches the owner", [x["ask"][:21] for x in s["asks"]] == ["Có cho xuất sổ tay kh"], s["asks"])
g = s["goals"]; check("open work is put into goals, without the finished item", len(g) == 1 and [x["title"] for x in g[0]["items"]] == ["Nút dẫn tới bài khi trống", "Nhắc giữ chuỗi"], g)
check("a check for the whole suite is left out", g[0]["checks"] == {"0": "grep -q nut src/luu.js"}, g)
c, out, err = idev("plan", "sweep", "ok", k["id"], "all"); t = PLAN.read_text()
check("accepting takes only what both agree on", c == 0 and "- [x] Lưu từ khi học xong bài\n  - quyết: đã có trong mã: Mã đã lưu khi xong bài (src/luu.js:2)" in t and "- [-] Dùng Plaza để chia sẻ\n  - quyết: bỏ: Plaza đã gỡ (src/khac.js)" in t and "- [ ] Chip nguồn" in t and "Trang tìm kiếm | ⬜" in t, (err, t))
i = next(i for b in json.loads(idev("plan", "--json")[1])["books"] for i in b["items"] if i["title"].startswith("Lưu từ"))
check("the ticked item shows what it rests on", i["state"] == "claimed" and "Two AIs" in i["say"] and i["gates"]["challenge"]["by"] == "agy", (i["state"], i["say"], i["gates"]))
check("accepting again changes nothing", idev("plan", "sweep", "ok", k["id"], "all")[1].startswith("0 items") and PLAN.read_text() == t)
idev("plan", "sweep", "keep", k["id"], "2"); idev("plan", "sweep", "done", k["id"], "9"); idev("plan", "sweep", "drop", k["id"], "10"); t, s = PLAN.read_text(), S()
check("the owner can decide the rest", "Trang tìm kiếm | ✅" in t and "Kéo thả thẻ | 🚫" in t and s["kept"] == 1 and [r["n"] for r in s["cards"][0]["unsure"]] == [6, 8] and not s["cards"][0]["split"], (t, s["cards"]))
check("nothing to accept on an unclear item", idev("plan", "sweep", "ok", k["id"], "6")[0] != 0)
c, out, err = idev("plan", "sweep", "answer", k["id"], "5", "Không, bỏ đi"); s = S()
check("an answer becomes a decision and is read again", c == 0 and "→ Không, bỏ đi" in PLAN.read_text() and not s["asks"] and s["left"][0]["n"] == 1, (err, s))
c, ref, err = idev("plan", "sweep", "goal", k["id"], "1"); t = PLAN.read_text(); s = S()
check("a goal enters the plan with its conditions and check", c == 0 and "- [ ] Người học không bao giờ gặp màn hình trống\n" in t and "  - phải đúng: màn trống có nút\n    - kiểm: `grep -q nut src/luu.js`" in t and not s["goals"], (err, t, s["goals"]))
check("asking twice does not add it twice", idev("plan", "sweep", "goal", k["id"], "1")[1] == ref and PLAN.read_text().count("màn hình trống") == 1)
turns("ITEM 1: READY - rõ", "ITEM 1: DROPPED - Chủ đã bỏ.\nAT: src/khac.js:1", "ITEM 1: AGREE - đúng")  # hai plan còn một mục mỗi cái: xếp theo thứ tự tệp
sh("git add .; git commit -qm plan"); c, out, err = idev("plan", "sweep", "start"); sent, s = got(), S()
check("the next read goes from plan to plan and sees the answer", len(sent) == 3 and "nho.md" in sent[0][1] and "→ Không, bỏ đi" in sent[1][1] and not s["left"], (err, [x[1][:300] for x in sent], s["left"]))
check("a goal that just entered the plan is not read again", "không bao giờ gặp" not in "".join(x[1] for x in sent))
check("and there is nothing left to read", idev("plan", "sweep", "start")[0] != 0)
was = S()["cards"][0]; sh("echo y >> src/khac.js; git add .; git commit -qm doi"); s = S()
check("a conclusion expires when the code it names changes", len(was["agreed"]) == 1 and {x["file"]: x["n"] for x in s["left"]} == {"docs/plans/so-tay.md": 1} and not s["cards"][0]["agreed"], (was, s))
last = [x for x in a.records(p) if x["kind"] == "sweep"][-1]["id"]; idev("plan", "sweep", "ok", last, "all"); check("and cannot be accepted in bulk any more", "- [ ] Xuất sổ tay" in PLAN.read_text())
turns("HỎNG"); idev("plan", "sweep", "start"); s = S(); check("it stops at the first failure and says where", s["failed"] and not s["running"] and len(got()) == 1, s)
turns("ITEM 1: DONE - có\nAT: src/khac.js:1", "HỎNG"); idev("plan", "sweep", "start", "docs/plans/so-tay.md"); s = S(); k = s["cards"][0]
check("without a second opinion nothing counts as agreed", not k["agreed"] and "Xuất sổ tay" in [r["title"] for r in k["split"]] and s["failed"], s)
turns("Tôi không làm được."); sh("echo z >> src/khac.js; git add .; git commit -qm doi2"); idev("plan", "sweep", "start", "docs/plans/so-tay.md"); s = S(); check("an answer iDev cannot read changes nothing", s["failed"] and s["left"][0]["n"] == 1, s)
os.environ["IDEV_IN_TASK"] = "1"; check("a running task may look but not touch", idev("plan", "sweep", "show")[0] == 0 and idev("plan", "sweep", "ok", last, "1")[0] != 0 and idev("plan", "sweep", "start")[0] != 0); del os.environ["IDEV_IN_TASK"]
check("the plain view reads well", "open," in idev("plan", "sweep")[1], idev("plan", "sweep"))
shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} failed"); sys.exit(bool(bad))
