#!/usr/bin/env python3
"""Thử spec dựng từ mã với repo nháp, agent giả, không tốn token: python3 built.py ĐƯỜNG_DẪN/idev-agent"""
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
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/plans docs/specs src server")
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
(p / "src/cham.js").write_text("".join(f"dong {n}\n" for n in range(1, 31))); (p / "server/han.js").write_text("const MOI_NGAY = 10\nconst KHAC = 1\n"); (p / "src/tra-tien.js").write_text("a\nb\nc\n"); (p / "src/le.js").write_text("x\n")
(p / "docs/specs/cham-diem.md").write_text("# Chấm điểm\n\n## Hạn mức\n\nMỗi ngày chấm 5 lượt miễn phí thôi.\n"); (p / "src/anh.png").write_text("x")
sh("git add .; git commit -qm dau")
B = lambda *x: idev("plan", "built", *x)
S = lambda: json.loads(B("show", "--json")[1])
MD = p / "docs/specs/built/cham-diem.md"
MAP = """AREA: Chấm điểm
WHAT: Chấm phát âm của người học.
PATHS: `src/cham.js`, ./server/, src/khong-co/
AREA: Trả tiền
WHAT: Mua gói.
PATHS: src/tra-tien.js
AREA: Bịa
PATHS: khong/co"""
FIRST = """PART: Hạn mức
DOES: Mỗi ngày người học được chấm 10 lượt.
AT: `server/han.js:1`
ODD: HIGH - docs/specs/cham-diem.md ghi 5 lượt. 10 có đúng ý không?
DOES: Hết lượt thì phải chờ tới hôm sau.
AT: src/cham.js:3
PART: Kết quả
DOES: Điểm được lưu lại sau mỗi lần chấm.
AT: src/cham.js:9
ODD: LOW - Điểm lưu hai chỗ. Có cố ý không?
DOES: Người khác xem được điểm.
AT: src/cham.js:12
DOES: Câu không chỉ được chỗ nào có thật.
AT: src/khong-co.js:1
DOES: Điểm làm tròn tới hàng chục.
AT: src/cham.js:20"""
DOUBT = """ITEM 1: AGREE - đúng
ITEM 2: DISAGREE - lượt về lại lúc nửa đêm giờ Việt Nam
ITEM 3: AGREE - có
ITEM 4: DISAGREE - chỉ người học xem được
ITEM 5: DISAGREE - không làm tròn
MISSED: Bản thu bị xoá sau 30 ngày.
AT: src/cham.js:25
MISSED: Điều không có chỗ.
AT: src/zzz.js:1"""
MEND = """ITEM 2: FIX - Hết lượt thì phải chờ tới nửa đêm giờ Việt Nam.
AT: src/cham.js:4
ITEM 4: KEEP - tôi vẫn thấy vậy
ITEM 5: DROP - đúng là không
ITEM 6: KEEP - có thật
PART: Kết quả"""
s = S(); check("nothing is written at first", not s["areas"] and not s["mapped"] and s["loose"] == 4, s)
turns(MAP, FIRST, DOUBT, MEND); c, out, err = B("read", "1"); s, sent = S(), got()
check("one press divides the app, reads, refutes and corrects", c == 0 and [x[0] for x in sent] == ["claude", "claude", "agy", "claude"] and not s["running"] and not s["failed"], (c, err, s, len(sent)))
check("only files that exist make an area", [(a["slug"], a["paths"]) for a in sorted(s["areas"], key=lambda a: a["slug"])] == [("cham-diem", ["src/cham.js", "server"]), ("tra-tien", ["src/tra-tien.js"])] and s["loose"] == 1, s["areas"])
check("the reader is pointed at documents that may disagree", "docs/specs/cham-diem.md" in sent[1][1] and "src/cham.js" in sent[1][1] and "tra-tien" not in sent[1][1], sent[1][1])
check("the second AI gets every sentence with its place, not the made-up one", "ITEM 5: Điểm làm tròn" in sent[2][1] and "Câu không chỉ" not in sent[2][1] and "server/han.js:1" in sent[2][1], sent[2][1])
check("only what is disputed or missed goes back", "ITEM 2:" in sent[3][1] and "ITEM 6: Bản thu" in sent[3][1] and "ITEM 1:" not in sent[3][1].split("For every item")[0] and "zzz" not in sent[3][1], sent[3][1])
t = MD.read_text()
check("the file holds what both agree on", all(x in t for x in ("# Chấm điểm", "## Hạn mức\n\n- B1. Mỗi ngày người học được chấm 10 lượt.\n  - mã: `server/han.js:1`\n  - hỏi: docs/specs/cham-diem.md ghi 5 lượt", "- B2. Hết lượt thì phải chờ tới nửa đêm giờ Việt Nam.\n  - mã: `src/cham.js:4`", "## Kết quả\n\n- B3. Điểm được lưu", "- B4. Bản thu bị xoá sau 30 ngày.")) and "Người khác xem" not in t and "làm tròn" not in t and "0000000" not in t, t)
a1 = next(a for a in s["areas"] if a["slug"] == "cham-diem")
check("what they could not settle is said, not written", [x["text"] for x in a1["left"]] == ["Người khác xem được điểm."] and a1["left"][0]["stand"] == "tôi vẫn thấy vậy", a1)
check("what looks odd becomes a question", [(q["ref"], q["now"]) for q in s["asks"]] == [("docs/specs/built/cham-diem.md#B1", ""), ("docs/specs/built/cham-diem.md#B3", "")], s["asks"])
check("small ones are kept apart", [q["small"] for q in s["asks"]] == [False, True] and "  - hỏi nhỏ: Điểm lưu hai chỗ" in t and a1["asks"] == 1, (s["asks"], a1))
check("a written spec is no gap in the Spec tab", "built" not in json.dumps(json.loads(idev("plan", "specs", "--json")[1])["files"]) and not [b for b in json.loads(idev("plan", "--json")[1])["books"] if "built" in b["file"]])
c, out, err = B("wrong", "docs/specs/built/cham-diem.md#B1"); check("saying it is wrong needs what is right", c != 0)
c, ref, err = B("wrong", "docs/specs/built/cham-diem.md#B1", "Mỗi ngày người học được chấm 5 lượt."); t, pl = MD.read_text(), (p / "docs/plans/cham-diem.md").read_text(); s = S()
check("a mistake goes into the plan and the spec says what is right", c == 0 and "- [ ] Mỗi ngày người học được chấm 5 lượt.\n  - quyết: mã đang làm: Mỗi ngày người học được chấm 10 lượt. (server/han.js:1)" in pl and f"- B1. Mỗi ngày người học được chấm 5 lượt.\n  - mã: `server/han.js:1`\n  - mã nay: Mỗi ngày người học được chấm 10 lượt.\n  - chủ: mã sai, xem `{ref}`" in t and len(s["asks"]) == 1, (err, t, pl))
B("fine", "docs/specs/built/cham-diem.md#B3"); check("the owner can confirm a line", "- B3. Điểm được lưu lại sau mỗi lần chấm.\n  - mã: `src/cham.js:9`\n  - chủ: đúng ý\n" in MD.read_text(), MD.read_text())
check("nothing to read while the code stands still", not next(a for a in S()["areas"] if a["slug"] == "cham-diem")["todo"] and B("read", "cham-diem")[0] != 0)
MD.write_text(MD.read_text().replace("- B4. Bản", "Ghi chú tay của chủ.\n\n- B4. Bản")); sh("git add .; git commit -qm 'spec va plan'; echo y > src/anh.png; git add .; git commit -qm anh")
check("pictures and documents do not count as code", not next(a for a in S()["areas"] if a["slug"] == "cham-diem")["todo"], S())
sh("sed -i '' 's/= 10/= 5/' server/han.js; git add .; git commit -qm 'ha han muc xuong 5'"); a1 = next(a for a in S()["areas"] if a["slug"] == "cham-diem")
check("only lines whose code changed have to be read again", a1["old"] == 1 and a1["changed"] == ["server/han.js"], a1)
turns("ITEM B1: SAME\nAT: server/han.js:1", "ITEM 1: AGREE - 5"); c, out, err = B("read", "cham-diem"); sent, t = got(), MD.read_text()
check("an update asks only about those, with the change itself", "ITEM B1:" in sent[0][1] and "ITEM B2" not in sent[0][1].split("For each ITEM")[0] and "+const MOI_NGAY = 5" in sent[0][1] and "ha han muc" in sent[0][1] and len(sent) == 2, (err, sent[0][1]))
check("code that now does what the owner wanted settles it", "5 lượt.\n  - mã: `server/han.js:1`\n  - chủ: đúng ý\n" in t and "Ghi chú tay của chủ." in t and not S()["asks"], t)
sh("git add .; git commit -qm spec; sed -i '' 's/dong 4$/dong bon/;s/dong 9$/dong chin/;s/dong 25$/dong hai lam/' src/cham.js; git add .; git commit -qm 'giu ban thu 7 ngay'"); H = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=p, capture_output=True, text=True).stdout.strip()
turns(f"ITEM B2: CHANGED - Hết lượt thì được mua thêm lượt.\nAT: src/cham.js:4\nWHY: abcdef1 - bịa\nITEM B3: CHANGED - Điểm chỉ lưu khi đạt.\nAT: src/cham.js:9\nWHY: {H} - giu ban thu\nITEM B4: CHANGED - Bản thu bị xoá sau 7 ngày.\nAT: src/cham.js:25\nWHY: {H} - giu ban thu 7 ngay\nPART: Kết quả\nDOES: Người học tải được bản thu.\nAT: src/cham.js:26", "ITEM 1: AGREE\nITEM 2: AGREE\nITEM 3: AGREE\nITEM 4: AGREE")
c, out, err = B("read", "cham-diem"); s, t = S(), MD.read_text(); q = {x["ref"][-2:]: x for x in s["asks"]}
check("a change its commit explains just updates the spec", "- B4. Bản thu bị xoá sau 7 ngày.\n  - mã: `src/cham.js:25`\n" in t and "B4" not in q and "- B5. Người học tải được" in t, (err, t))
check("a change nobody explained is asked, with a made-up commit too", "- B2. Hết lượt thì phải chờ tới nửa đêm" in t and q["B2"]["now"] == "Hết lượt thì được mua thêm lượt.", (t, q))
check("a line the owner confirmed never changes on its own", "- B3. Điểm được lưu lại" in t and q["B3"]["intended"] and q["B3"]["now"] == "Điểm chỉ lưu khi đạt.", (t, q))
B("fine", q["B2"]["ref"]); c, ref, err = B("wrong", q["B3"]["ref"]); t = MD.read_text()
check("the owner picks the code or the spec", "- B2. Hết lượt thì được mua thêm lượt.\n  - mã: `src/cham.js:4`\n  - chủ: đúng ý" in t and "- B3. Điểm được lưu lại sau mỗi lần chấm.\n  - mã: `src/cham.js:9`\n  - mã nay: Điểm chỉ lưu khi đạt.\n  - chủ: mã sai" in t and "- [ ] Điểm được lưu lại sau mỗi lần chấm." in (p / "docs/plans/cham-diem.md").read_text(), t)
sh("git add .; git commit -qm spec; sed -i '' 's/dong 26/dong X/' src/cham.js; git add .; git commit -qm 'go tai ban thu'"); H = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=p, capture_output=True, text=True).stdout.strip()
turns("Không trả lời theo mẫu."); B("read", "cham-diem"); s = S(); check("an unreadable answer changes nothing and is reported", s["failed"] and "dong X" not in MD.read_text() and MD.read_text() == t, s["failed"])
turns(f"ITEM B5: GONE - đã gỡ\nWHY: {H} - go tai ban thu", "HỎNG"); B("read", "cham-diem"); s = S(); check("without the second AI nothing is written", s["failed"] and MD.read_text() == t, s)
turns(f"ITEM B5: GONE - đã gỡ\nWHY: {H} - go tai ban thu", "ITEM 1: AGREE"); B("read", "cham-diem"); t = MD.read_text(); a1 = next(a for a in S()["areas"] if a["slug"] == "cham-diem")
check("a line nobody answered is read again, one that is gone leaves", "B5" not in t.replace("last B5", "") and a1["old"] == 3 and "@" in t and "<!-- idev:last B5 -->" in t, (a1, t))
turns("ITEM B2: SAME\nITEM B3: SAME\nITEM B4: SAME", "ITEM 1: AGREE\nITEM 2: AGREE\nITEM 3: DISAGREE - xoá sau 9 ngày\nMISSED: Có nút nghe lại.\nAT: src/cham.js:30", "ITEM 3: FIX - Bản thu bị xoá sau 9 ngày.\nAT: src/cham.js:25\nITEM 4: KEEP - có\nPART: Kết quả")
sh("git add .; git commit -qm spec; echo them >> src/cham.js; git add .; git commit -qm them"); B("read", "cham-diem"); t = MD.read_text()
check("numbers are never given out twice", "- B6. Có nút nghe lại." in t and "- B5." not in t and "@" not in t and "9 ngày" in t, t)
os.environ["IDEV_IN_TASK"] = "1"; check("a running task may look but not touch", B("show")[0] == 0 and B("read")[0] != 0 and B("fine", "docs/specs/built/cham-diem.md#B1")[0] != 0); del os.environ["IDEV_IN_TASK"]
check("the plain view reads well", "written from the code" in B()[1] and "intended or not?" in B()[1], B())

# ---- tự cập nhật
sh("git add .; git commit -qm spec; echo nua >> src/cham.js; git add .; git commit -qm nua"); (home / "got").unlink(missing_ok=True)
a.keep_synced(); check("nothing runs by itself unless the owner turned it on", not (home / "got").exists())
B("auto", "on"); check("the switch shows", S()["auto"]); a.keep_synced(); check("not right after a commit", not (home / "got").exists())
sh("GIT_COMMITTER_DATE='2020-01-01T00:00:00' git commit -q --amend --no-edit --date '2020-01-01T00:00:00'"); (home / ".idev/spec-auto.at").unlink(); turns("ITEM B2: SAME", "ITEM 1: AGREE"); a.keep_synced()
check("then only the area that changed is read", len(got()) == 2 and "Chấm điểm" in got()[0][1], got())
(home / ".idev/spec-auto.at").unlink(); (home / "got").unlink(); a.DAILY = 1; sh("echo z >> src/cham.js; git add .; GIT_COMMITTER_DATE='2020-01-02T00:00:00' git commit -qm z"); a.keep_synced(); check("and there is a limit for each day", not (home / "got").exists())
B("auto", "off"); check("and it can be turned off", not S()["auto"])
shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} failed"); sys.exit(bool(bad))
