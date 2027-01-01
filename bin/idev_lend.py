#!/usr/bin/env python3
"""Cho mượn: dự án vẫn thuộc máy nhà, nhưng tạm thời làm thật ở máy khác, tới khi chủ đưa về. `idev lend`, `idev back`.
Chuyển hẳn: dự án sang ở luôn máy khác, bản cũ vào Thùng rác. `idev move`, dùng chung các bước chép với cho mượn.

Máy nhà giữ nguyên bản của nó trong lúc cho mượn. Máy mượn làm trên một bản chép ở ~/.idev/guest/TÊN/, đưa về xong thì xoá sạch.
Hai máy không cần vào được nhau: mọi thứ đi qua máy đang gõ lệnh, và được tính lại tổng kiểm ở cả hai đầu.

Trong danh bạ, dòng của dự án trỏ sang máy mượn, nên mọi lệnh tự đi tới đó; máy nhà nằm trong một dòng chú thích:
  # away: TÊN MÁY_NHÀ ĐƯỜNG_DẪN_NHÀ      đang cho mượn
  # clean: TÊN MÁY                       đã về nhà (hoặc đã chuyển hẳn đi), nhưng máy này chưa dọn xong

Nửa đầu tệp chạy trên máy giữ mã (`idev_lend.py VIỆC ĐƯỜNG_DẪN ...`), nửa sau chạy ở máy gõ lệnh (`idev_lend.py lend|back ...`).
"""
from __future__ import annotations

import hashlib
import json
import os
import plistlib
import re
import shlex
import shutil
import signal
import sqlite3
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOME = Path.home()
BASE = Path(os.environ.get("IDEV_HOME") or HOME / ".idev")
CLAUDE = HOME / ".claude/projects"
SKIP = {".venv", "node_modules", ".build", "DerivedData", "__pycache__"}  # dựng lại được, và thường gắn với một máy
VOLATILE = {".git/index", ".git/FETCH_HEAD", ".git/ORIG_HEAD", ".git/gc.log", ".git/gc.pid"}  # git tự ghi lại cả khi chỉ xem
MARK = b"\n--idev-lend--\n"  # mọi thứ trước dấu này là lời chào của login shell


class Wrong(Exception):
    pass


def away(text: str) -> dict[str, tuple[str, str]]:
    """Danh bạ: tên -> (máy nhà, đường dẫn ở nhà) của những dự án đang cho mượn."""
    return {m[1]: (m[2], m[3].strip()) for m in re.finditer(r"^# away: (\S+) (\S+) (.+)$", text, re.M)}


def lent(path, base: Path | None = None) -> str:
    """Tên máy đang làm dự án này thay cho máy đây, hoặc rỗng."""
    for f in ((base or BASE) / "lent").glob("*.json"):
        try:
            d = json.loads(f.read_text())
            if str(path) == d["root"] or str(path).startswith(d["root"] + "/"):
                return d["to"]
        except (OSError, ValueError, KeyError):
            continue
    return ""


# ------------------------------------------------------------------ trên máy giữ mã: tệp

def git(root: Path, *a: str, check: bool = False) -> str:
    p = subprocess.run(["git", *a], cwd=root, capture_output=True, text=True, errors="surrogateescape")
    if check and p.returncode:
        raise Wrong(f"git {a[0]} failed in {root}: {p.stderr.strip()[-400:]}")
    return p.stdout if p.returncode == 0 else ""


def put(f: Path, text: str):
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_name(f.name + ".tmp")
    tmp.write_text(text)
    tmp.replace(f)


def walk(root: Path):
    """(đường dẫn tương đối, lstat) của mọi thứ phải đi theo dự án."""
    kept = {p for p in git(root, "ls-files", "-z").split("\0") if p and SKIP & set(p.split("/")[:-1])}  # đã vào git thì vẫn đi, dù nằm trong thư mục bỏ qua
    inside = {"/".join(p.split("/")[:i]) for p in kept for i in range(1, p.count("/") + 1)}
    todo = [""]
    while todo:
        at = todo.pop()
        with os.scandir(root / at) as it:
            for e in it:
                p = f"{at}/{e.name}" if at else e.name
                if e.name == ".DS_Store" or p == ".git/worktrees" or (p.startswith(".git/") and p.endswith(".lock")):
                    continue
                st = e.stat(follow_symlinks=False)
                if e.is_dir(follow_symlinks=False):
                    if e.name in SKIP and not p.startswith(".git/") and p not in inside:
                        continue
                    todo.append(p)
                elif SKIP & set(p.split("/")[:-1]) and not p.startswith(".git/") and p not in kept:
                    continue
                if stat.S_ISREG(st.st_mode) or stat.S_ISDIR(st.st_mode) or stat.S_ISLNK(st.st_mode):  # ổ cắm, ống dẫn: của tiến trình đang chạy
                    yield p, st


def digest(f: Path) -> str:
    h = hashlib.sha256()
    with open(f, "rb") as r:
        while b := r.read(1 << 20):
            h.update(b)
    return h.hexdigest()


def one(root: Path, p: str, st) -> str | None:
    try:
        if stat.S_ISDIR(st.st_mode):
            return "d"
        if stat.S_ISLNK(st.st_mode):
            return "l" + os.readlink(root / p)
        return f"{'x' if st.st_mode & 0o100 else 'f'}{digest(root / p)}"
    except FileNotFoundError:  # vừa bị xoá; vòng sau sẽ thấy
        return None


def refs(root: Path) -> dict[str, str]:
    """Nhánh, thẻ, stash và HEAD. Không tính refs/remotes: trình soạn thảo tự fetch cả khi không ai làm gì."""
    if not (root / ".git").is_dir():
        return {}
    got = dict(l.split(" ", 1) for l in git(root, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/tags", "refs/stash").splitlines())
    return {**got, "HEAD": git(root, "symbolic-ref", "-q", "HEAD").strip() or git(root, "rev-parse", "HEAD").strip()}


def sums(root: Path) -> dict:
    if not root.is_dir():
        raise Wrong(f"no such folder: {root}")
    all_ = list(walk(root))
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(lambda x: one(root, *x), all_))
    return {"files": {p: s for (p, _), s in zip(all_, got) if s}, "refs": refs(root), "size": sum(st.st_size for _, st in all_ if stat.S_ISREG(st.st_mode))}


class Tell:
    """Đọc tệp cho tarfile và tính tổng kiểm của đúng những byte đã gửi đi."""
    def __init__(self, f, size: int):
        self.f, self.h, self.left = f, hashlib.sha256(), size

    def read(self, n: int = -1) -> bytes:
        b = self.f.read(min(n, self.left) if n >= 0 else self.left)
        if not b and self.left:  # tệp vừa ngắn đi: tar đã hứa số byte; lấp cho đủ, vòng sau chép lại
            b = b"\0" * min(n, self.left)
        self.left -= len(b)
        self.h.update(b)
        return b


def pack(out, items: list[tuple[str, Path]]):
    """Gửi các tệp thành một dòng tar, tổng kiểm đi sau cùng."""
    import io
    seen = {}
    with tarfile.open(fileobj=out, mode="w|", format=tarfile.PAX_FORMAT, bufsize=1 << 20) as t:
        for name, f in items:
            try:
                i = t.gettarinfo(str(f), arcname=name)
                if not i:
                    continue
                if i.islnk() or f.is_file() and not f.is_symlink():  # liên kết cứng: gửi như tệp thường
                    i.type, i.linkname = tarfile.REGTYPE, ""
                    with open(f, "rb") as r:
                        i.size = os.fstat(r.fileno()).st_size
                        w = Tell(r, i.size)
                        t.addfile(i, w)
                        seen[name] = w.h.hexdigest()
                else:
                    t.addfile(i)
            except FileNotFoundError:
                continue
        b = json.dumps(seen).encode()
        i = tarfile.TarInfo(".idev-sums")
        i.size = len(b)
        t.addfile(i, io.BytesIO(b))


def unpack(src, to: Path) -> list[tarfile.TarInfo]:
    """Nhận vào một thư mục tạm, và chỉ trả về khi từng tệp đúng tổng kiểm. Tệp thật chưa bị đụng tới."""
    got, said, have = [], None, {}
    with tarfile.open(fileobj=src, mode="r|", bufsize=1 << 20) as t:
        for i in t:
            if i.name.startswith("/") or ".." in i.name.split("/"):
                raise Wrong(f"refused a strange path: {i.name}")
            if i.name == ".idev-sums":
                said = json.load(t.extractfile(i))
                continue
            f = to / i.name
            f.parent.mkdir(parents=True, exist_ok=True)
            if i.isfile():
                h, r = hashlib.sha256(), t.extractfile(i)
                with open(f, "wb") as w:
                    while b := r.read(1 << 20):
                        h.update(b)
                        w.write(b)
                have[i.name] = h.hexdigest()
                os.chmod(f, i.mode & 0o777)
                os.utime(f, (i.mtime, i.mtime))
            got.append(i)
    if said is None or said != have:
        raise Wrong("the copy arrived incomplete or damaged, nothing was changed. Run it again")
    return got


def inside(root: Path, p: str) -> Path:
    """Đường dẫn thật bên trong dự án. Một thư mục cha đã thành liên kết thì không đi theo nó ra ngoài."""
    f = root / p
    for d in list(f.relative_to(root).parents)[:-1]:
        if (root / d).is_symlink():
            (root / d).unlink()
    return f


def place(root: Path, name: str, src):
    """Dòng đầu: {"gone": xoá, "aside": cất riêng bản đang có}. Sau đó là tar. Làm lại từ đầu lúc nào cũng được."""
    todo = json.loads(src.readline())
    hold = BASE / "lent" / f"{name}.in"
    shutil.rmtree(hold, ignore_errors=True)
    hold.mkdir(parents=True, mode=0o700)
    try:
        got = unpack(src, hold)
        keep = BASE / "lent" / f"{name}.kept"
        for p in todo["aside"]:
            f = root / p
            if f.is_symlink() or f.is_file():
                (keep / p).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, keep / p, follow_symlinks=False)
        # Xoá trước khi ghi: trên ổ không phân biệt hoa thường, Foo đổi thành foo mà ghi trước thì bước xoá sẽ xoá luôn bản mới.
        for p in sorted(todo["gone"], key=lambda p: -p.count("/")):
            f = inside(root, p)
            if f.is_dir() and not f.is_symlink():
                try:
                    f.rmdir()
                except OSError:  # còn node_modules hay thứ khác của riêng máy này
                    pass
            else:
                f.unlink(missing_ok=True)
        root.mkdir(parents=True, exist_ok=True)
        order = lambda i: (0 if i.isdir() else 1 if i.name.startswith(".git/objects/") else 3 if i.name.startswith(".git/") else 2, i.name)
        for i in sorted(got, key=order):
            f = inside(root, i.name)
            if i.isdir():
                if f.is_symlink() or f.is_file():
                    f.unlink()
                f.mkdir(parents=True, exist_ok=True)
                os.chmod(f, i.mode & 0o777 | 0o700)
                continue
            if f.is_dir() and not f.is_symlink():
                raise Wrong(f"{f} is a folder here but a file on the other host. Move it away, then run it again")
            f.parent.mkdir(parents=True, exist_ok=True)
            if i.issym():
                f.unlink(missing_ok=True)
                os.symlink(i.linkname, f)
            else:
                try:
                    os.replace(hold / i.name, f)
                except OSError:  # thư mục tạm nằm ở ổ khác
                    f.unlink(missing_ok=True)
                    shutil.move(str(hold / i.name), str(f))
    finally:
        shutil.rmtree(hold, ignore_errors=True)


# ------------------------------------------------------------------ trên máy giữ mã: session, task và lịch sử của Claude Code

def tasks(root: Path) -> list[Path]:
    got = []
    for kind in ("tasks", "proofs"):
        for f in (BASE / kind / root.name).glob("*/task.json"):
            try:
                if json.loads(f.read_text()).get("root") == str(root):
                    got.append(f.parent)
            except (OSError, ValueError):
                continue
    return got


def chats(root: Path) -> list[Path]:
    got = []
    for f in (BASE / "chats").glob("*.json"):
        try:
            p = json.loads(f.read_text()).get("path", "")
            if p == str(root) or p.startswith(str(root) + "/"):
                got.append(f)
        except (OSError, ValueError):
            continue
    return got


def coded(path) -> str:
    """Tên thư mục lịch sử mà Claude Code đặt cho một thư mục làm việc."""
    return re.sub(r"[^A-Za-z0-9]", "-", str(path))


def born(folder: Path) -> str:
    """Thư mục làm việc ghi trong lịch sử. Tên thư mục không đủ: a-b và a/b cho cùng một tên."""
    for f in folder.glob("*.jsonl"):
        with open(f, "rb") as h:
            if m := re.search(rb'"cwd":("(?:[^"\\]|\\.)*")', h.read(400_000)):
                return json.loads(m[1])
    return ""


def histories(root: Path) -> list[Path]:
    """Mọi thư mục lịch sử Claude Code của dự án và của các task của nó."""
    got = []
    for top in (root, BASE / "work" / root.name):
        for d in CLAUDE.glob("*"):
            if d.name != coded(top) and not d.name.startswith(coded(top) + "-"):
                continue
            at = born(d) or (str(top) if d.name == coded(top) else "")
            if at == str(root) or at.startswith(str(root) + "/") or any(at == str(w) or at.startswith(f"{w}/") for w in worktrees(root)):
                got.append(d)
    return list(dict.fromkeys(got))


def worktrees(root: Path) -> list[Path]:
    """Worktree mà iDev tạo cho các task của dự án, kể cả cái đã gỡ."""
    return [Path(c) for d in tasks(root) if (c := json.loads((d / "task.json").read_text()).get("cwd") or "").startswith(f"{BASE}/work/")]


def sessions(root: Path) -> set[str]:
    """Mã session của agent mà iDev biết: của các cuộc trò chuyện và của task."""
    got = set()
    for f in chats(root):
        r = json.loads(f.read_text())
        got |= {r.get("session"), *(r.get("sessions") or {}).values()}
    for d in tasks(root):
        got.add(json.loads((d / "task.json").read_text()).get("talk"))
    return {s for s in got if s and re.fullmatch(r"[\w-]{8,}", s)}


def files_in(d: Path, name: str) -> list[tuple[str, Path]]:
    return [(f"{name}/{f.relative_to(d)}", f) for f in sorted(d.rglob("*")) if f.is_file() and not f.is_symlink()]


def prefs(root: Path) -> dict:
    try:
        return json.loads((BASE / "models.json").read_text()).get(str(root)) or {}
    except (OSError, ValueError, AttributeError):
        return {}


def colors(root: Path) -> dict[str, str]:
    """Màu chủ đã đặt cho dự án, các cuộc trò chuyện và task của nó."""
    try:
        got = json.loads((BASE / "colors.json").read_text())
    except (OSError, ValueError):
        return {}
    mine = {f"project:{root}", *(f"chat:{f.stem}" for f in chats(root)), *(f"task:{d.name}" for d in tasks(root))}
    return {k: c for k, c in got.items() if k in mine}


def state_out(root: Path, out, whole: bool):
    """Gửi session, task, bằng chứng và lịch sử. whole: gửi cả lịch sử không nằm trong iDev (máy mượn sắp bị xoá nên không được bỏ lại gì)."""
    items, known = [], sessions(root)
    for f in chats(root):
        items += [(f"chats/{g.name}", g) for g in (f, f.with_suffix(".events")) if g.exists()]
    for d in tasks(root):
        items += files_in(d, f"{d.parent.parent.name}/{d.name}")
    for d in histories(root):
        # Tên thư mục lịch sử đổi theo đường dẫn, nên gửi kèm phần đuôi sau đường dẫn gốc.
        top, tail = ("root", d.name[len(coded(root)):]) if d.name.startswith(coded(root)) else ("work", d.name[len(coded(BASE / "work" / root.name)):])
        items += [(f"claude/{top}/{tail or '-'}/{n[2:]}", f) for n, f in files_in(d, ".") if whole or n.split("/")[1].split(".")[0] in known | {"memory"}]
    live = [str(w) for w in worktrees(root) if w.is_dir()]
    with tempfile.TemporaryDirectory() as tmp:
        meta = Path(tmp) / "meta"
        meta.write_text(json.dumps({"root": str(root), "work": str(BASE / "work" / root.name), "live": live, "models": prefs(root), "colors": colors(root) if whole else {}}))
        pack(out, [("meta", meta), *items])


def swapper(pairs: list[tuple[str, str]]):
    """Đổi đường dẫn của máy kia thành đường dẫn ở đây, trong mọi chuỗi. /a/b không được khớp với /a/bc hay /a/b.md."""
    pat = re.compile("(?:" + "|".join(re.escape(a) for a, _ in pairs) + r")(?![\w-]|\.\w)")
    to = dict(pairs)
    swap = lambda s: pat.sub(lambda m: to[m[0]], s)

    def deep(x):
        if isinstance(x, str):
            return swap(x)
        if isinstance(x, list):
            return [deep(v) for v in x]
        if isinstance(x, dict):
            # Phần suy nghĩ của Claude có chữ ký đi kèm, sửa một chữ là API từ chối cả cuộc trò chuyện.
            return x if x.get("type") in ("thinking", "redacted_thinking") else {k: deep(v) for k, v in x.items()}
        return x
    return deep


def lines_of(f: Path) -> list[str]:
    """Chỉ cắt ở \\n: trong chữ của người có thể có U+2028 và các dấu khác mà splitlines cũng coi là xuống dòng."""
    return [l + "\n" for l in f.read_bytes().decode(errors="surrogateescape").split("\n") if l]


def line_of(l: str, deep) -> str:
    """Một dòng lịch sử. Dòng không có gì để đổi thì giữ đúng từng byte. api-request*: Claude Code đánh dấu bằng mã băm, để nguyên."""
    try:
        d = json.loads(l)
    except ValueError:
        return l
    if not isinstance(d, dict) or str(d.get("type")).startswith("api-request"):
        return l
    new = deep(d)
    if new == d:
        return l
    out = json.dumps(new, ensure_ascii=False, separators=(",", ":"))
    return (json.dumps(new, separators=(",", ":")) if re.search("[\ud800-\udfff]", out) else out) + "\n"  # nửa ký tự emoji bị cắt: không ghi thẳng ra UTF-8 được


def mixed(old: Path, new: list[str], deep) -> list[str] | None:
    """Lịch sử đã có ở nhà cộng phần máy mượn viết thêm. Phần cũ giữ nguyên từng byte. None: bản ở nhà đã rẽ sang hướng khác."""
    had = lines_of(old)
    if len(new) < len(had):
        return None
    mark = lambda l: (d := json.loads(l)) and (d.get("type"), d.get("uuid"), d.get("timestamp"))
    try:
        if had and mark(had[-1]) != mark(new[len(had) - 1]):
            return None
    except (ValueError, AttributeError):
        return None
    return had + [line_of(l, deep) for l in new[len(had):]]


def state_in(root: Path, name: str, src, who: str) -> dict:
    """Nhận session, task và lịch sử, đổi đường dẫn cho hợp máy này."""
    hold = BASE / "lent" / f"{name}.state"
    keep = BASE / "lent" / f"{name}.kept"
    shutil.rmtree(hold, ignore_errors=True)
    hold.mkdir(parents=True, mode=0o700)
    notes, work = [], BASE / "work" / root.name
    try:
        got = [i.name for i in unpack(src, hold)]
        meta = json.loads((hold / "meta").read_text())
        deep = swapper([(meta["root"], str(root)), (meta["work"], str(work))])
        mine = json.loads((BASE / "lent" / f"{name}.json").read_text()) if (BASE / "lent" / f"{name}.json").exists() else {}

        # Cuộc trò chuyện. Chỉ lịch sử của Claude Code chuyển được; agent khác mở phiên mới và nhận bản tóm tắt ở tin đầu tiên.
        ids = {Path(n).stem for n in got if n.startswith("chats/") and n.endswith(".json")}
        for i in ids:
            f, g = hold / f"chats/{i}.json", hold / f"chats/{i}.events"
            r, ev = deep(json.loads(f.read_text())), deep(json.loads(g.read_text())) if g.exists() else []
            at, old = BASE / f"chats/{i}.json", {}
            if at.exists():
                old = json.loads(at.read_text())
                had = BASE / f"chats/{i}.events"
                same = had.exists() and len(json.loads(had.read_text())) == len(ev)
            others = {a: s for a, s in (r.get("sessions") or {}).items() if a == "claude"}
            if r.get("agent") != "claude":
                if old and same and old.get("agent") == r["agent"]:  # không ai nói gì thêm: phiên cũ ở nhà vẫn đúng
                    r["session"], r["handoff"] = old.get("session", ""), old.get("handoff", False)
                elif r.get("session") or r.get("handoff"):
                    r["session"], r["handoff"] = "", bool(ev)
            r["sessions"] = {**{a: s for a, s in (old.get("sessions") or {}).items() if a != "claude" and old and same}, **others}
            put(BASE / f"chats/{i}.events", json.dumps(ev, ensure_ascii=False))
            put(at, json.dumps(r, ensure_ascii=False))
        for f in chats(root):  # đã bỏ ở máy kia
            if f.stem in mine.get("chats", []) and f.stem not in ids:
                f.with_suffix(".events").unlink(missing_ok=True)
                f.unlink()

        # Lịch sử Claude Code.
        for n in (n for n in got if n.startswith("claude/")):
            _, top, tail, rest = n.split("/", 3)
            to = CLAUDE / (coded(root if top == "root" else work) + (tail if tail != "-" else "")) / rest
            to.parent.mkdir(parents=True, exist_ok=True)
            f = hold / n
            st = f.stat()
            if rest.endswith(".jsonl"):
                new = lines_of(f)
                out = mixed(to, new, deep) if to.exists() else None
                if out is None:
                    if to.exists():
                        (keep / "claude").mkdir(parents=True, exist_ok=True)
                        shutil.copy2(to, keep / "claude" / to.name)
                        notes.append(f"a Claude Code session had also gone on here, its copy is in {keep}/claude")
                    out = [line_of(l, deep) for l in new]
                tmp = to.with_name(to.name + ".tmp")
                tmp.write_bytes("".join(out).encode(errors="surrogateescape"))
                tmp.replace(to)
            elif to.exists() and rest.startswith("memory/") and digest(to) not in (digest(f), mine.get("memory", {}).get(rest)):
                beside = to.with_name(f"{to.stem}-from-{who}{to.suffix}")
                shutil.copy2(f, beside)
                notes.append(f"{to.name} in Claude Code's memory changed on both hosts, the other one is beside it as {beside.name}")
            else:
                shutil.copy2(f, to)
            os.utime(to, (st.st_atime, st.st_mtime))
        mem = CLAUDE / coded(root) / "memory"
        for n, h in mine.get("memory", {}).items():
            f = mem.parent / n
            if f.exists() and f"claude/root/-/{n}" not in got and digest(f) == h:
                f.unlink()

        # Task và bằng chứng, rồi worktree của task.
        have = {"/".join(n.split("/")[:2]) for n in got if n.startswith(("tasks/", "proofs/"))}
        for n in have:
            d = BASE / n.split("/")[0] / root.name / n.split("/")[1]
            j = hold / n / "task.json"
            if j.exists():
                j.write_text(json.dumps(deep(json.loads(j.read_text())), ensure_ascii=False))
            shutil.rmtree(d, ignore_errors=True)
            d.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(hold / n), str(d))
        for n in mine.get("tasks", []):
            if n not in have:
                d = BASE / n.split("/")[0] / root.name / n.split("/")[1]
                try:
                    cwd = json.loads((d / "task.json").read_text()).get("cwd") or ""
                except (OSError, ValueError):
                    continue
                if cwd.startswith(f"{work}/") and Path(cwd).is_dir() and not git(Path(cwd), "status", "--porcelain"):
                    git(root, "worktree", "remove", "--force", cwd)
                shutil.rmtree(d, ignore_errors=True)
        live = set(deep(meta["live"]))
        for w in worktrees(root):
            branch = f"idev/{w.name}"
            if w.is_dir():
                if str(w) not in live and not git(w, "status", "--porcelain"):
                    git(root, "worktree", "remove", "--force", str(w))
                elif str(w) in live and (w / ".git").exists():
                    notes += refresh(w)
            elif str(w) in live and git(root, "rev-parse", "-q", "--verify", f"refs/heads/{branch}"):
                git(root, "worktree", "prune")
                git(root, "worktree", "add", "-q", str(w), branch, check=True)
        if meta["models"] or prefs(root):
            try:
                all_ = json.loads((BASE / "models.json").read_text())
            except (OSError, ValueError):
                all_ = {}
            all_.pop(str(root), None)
            put(BASE / "models.json", json.dumps({**all_, **({str(root): meta["models"]} if meta["models"] else {})}, ensure_ascii=False))
        for k, c in deep([list(x) for x in (meta.get("colors") or {}).items()]):
            hub("color", root, op="color", keys=[k], color=c)
        return {"chats": len(ids), "tasks": len(have), "notes": list(dict.fromkeys(notes))}
    finally:
        shutil.rmtree(hold, ignore_errors=True)


def refresh(w: Path) -> list[str]:
    """Nhánh của worktree này đã tiến ở máy kia: đưa tệp theo. Trước khi cho mượn nó sạch, nên khác gì cũng là do nhánh tiến lên;
    chỉ khi tệp không khớp cả mã cũ (ghi trong index) thì mới có người sửa."""
    if git(w, "diff", "--name-only") or git(w, "ls-files", "-o", "--exclude-standard"):
        return [f"{w} was edited here in the meantime and was left alone"]
    git(w, "reset", "-q", "--hard", check=True)
    return []


# ------------------------------------------------------------------ trên máy giữ mã: xem, khoá, dọn

def hub(act: str, root: Path, **more) -> object:
    """Nhờ hub trên máy này. Hub giữ session trong bộ nhớ, nên không được sửa tệp của nó sau lưng nó."""
    p = subprocess.run([sys.executable, str(Path(__file__).resolve().with_name("idev-hub")), "ask"], input=json.dumps({"op": "lend", "act": act, "path": str(root), **more}), capture_output=True, text=True)
    if p.returncode:
        why = p.stderr.strip().removeprefix("idev: ")
        raise Wrong("iDev was updated here while sessions were running, and waits for them to end. Try again then" if why == "no such session" else why)  # hub cũ chưa biết việc này
    return json.loads(p.stdout)


def fade(root: Path):
    """Gỡ màu của dự án ở máy này. Hub cũ còn bận phiên khác thì chưa biết việc này: để lại vài màu không dùng, không chặn việc dọn."""
    try:
        hub("fade", root)
    except Wrong as e:
        if "unknown request" not in str(e):
            raise


def users(root: Path, stop: bool = False) -> list[tuple[int, str]]:
    """Tiến trình của người dùng này đang đứng trong thư mục. stop: sắp dừng chúng, nên từ chối nếu chính lệnh này được gọi từ trong đó."""
    got, pid, name = [], 0, ""
    if shutil.which("lsof"):
        out = subprocess.run(["lsof", "-a", "-u", str(os.getuid()), "-d", "cwd", "-Fpcn"], capture_output=True, text=True, errors="replace").stdout
        for l in out.splitlines():
            if l[0] == "p":
                pid = int(l[1:])
            elif l[0] == "c":
                name = l[1:]
            elif l[0] == "n" and (l[1:] + "/").startswith(f"{root}/"):
                got.append((pid, name))
    elif Path("/proc").is_dir():
        for d in Path("/proc").glob("[0-9]*"):
            try:
                if (os.readlink(d / "cwd") + "/").startswith(f"{root}/"):
                    got.append((int(d.name), (d / "comm").read_text().strip()))
            except OSError:
                continue
    up = set()  # chính lệnh này và những gì gọi ra nó
    p = os.getpid()
    while p > 1 and p not in up:
        up.add(p)
        p = int(subprocess.run(["ps", "-o", "ppid=", "-p", str(p)], capture_output=True, text=True).stdout.strip() or 0)
    if stop and any(p in up for p, _ in got):
        raise Wrong(f"this command was started from inside {root}, which is about to be removed. Run it from another folder")
    return [(p, n) for p, n in got if p not in up]


def running(root: Path) -> list[str]:
    got = []
    for d in tasks(root):
        t = json.loads((d / "task.json").read_text())
        pid, live = t.get("pid"), False
        if t.get("state") == "running":
            try:
                live = bool(pid) and os.kill(pid, 0) is None
            except PermissionError:
                live = True
            except OSError:
                pass
            if live or time.time() - t.get("updated", 0) < 20:
                got.append(f"task {d.name}")
    return got


def services(root: Path) -> list[str]:
    """Những thứ máy này tự chạy từ trong thư mục: launchd, systemd, cron. Thư mục đi mất thì chúng hỏng."""
    got, within = [], re.compile(re.escape(str(root)) + r"(?![\w.-])")
    for f in sorted((HOME / "Library/LaunchAgents").glob("*.plist")):
        try:
            if within.search(json.dumps(plistlib.loads(f.read_bytes()), default=str, ensure_ascii=False)):
                got.append(f.stem)
        except Exception:  # plist hỏng thì launchd cũng không chạy nó
            continue
    for f in sorted((HOME / ".config/systemd/user").glob("*.service")):
        if f.is_file() and within.search(f.read_text(errors="replace")):
            got.append(f.name)
    if shutil.which("crontab"):
        out = subprocess.run(["crontab", "-l"], capture_output=True, text=True, errors="replace", stdin=subprocess.DEVNULL).stdout
        if any(within.search(l) for l in out.splitlines() if not l.lstrip().startswith("#")):
            got.append("crontab")
    return got


def leaving(root: Path, to: str, force: bool) -> list[str]:
    """Chuyển hẳn thì bản ở đây sẽ biến mất, nên phải xét kỹ hơn cho mượn. Trả về điều chủ nên biết."""
    if root.is_symlink():
        raise Wrong(f"{root} is a link, not the folder itself. Attach the real folder first")
    if HOME not in root.parents:
        raise Wrong(f"{root} is not inside your home folder, iDev does not remove it")
    if any(root in f.resolve().parents for f in (Path(__file__), BASE / "projects.conf")):
        raise Wrong(f"iDev itself runs from {root} here, so it cannot move that folder away")
    mine = worktrees(root)
    trees = [Path(l[9:]) for l in git(root, "worktree", "list", "--porcelain").splitlines() if l.startswith("worktree ")][1:]
    if other := [str(t) for t in trees if t.is_dir() and t not in mine]:
        raise Wrong("it has other worktrees here, which would stop working:\n" + "\n".join(f"  {t}" for t in other)
                    + "\nTheir branches go along, their folders do not. Commit what is in them, then: git worktree remove FOLDER")
    busy = [f"{n} ({p})" for p, n in users(root, stop=True)]
    jobs = services(root)
    if (busy or jobs) and not force:
        raise Wrong("still in use here:\n" + "\n".join([f"  {x}" for x in busy[:10]] + [f"  {x}, started by this computer itself" for x in jobs])
                    + "\nStop them first. Or add --force: they are not stopped, but lose the folder they work in")
    notes = [f"still in use on the old host, and now without their folder: {', '.join([*busy[:6], *jobs])}"] if busy or jobs else []
    try:
        own = json.loads((HOME / ".claude.json").read_text())["projects"][str(root)].get("mcpServers") or {}
    except (OSError, ValueError, KeyError, AttributeError):
        own = {}
    if own:
        notes.append(f"MCP servers that Claude Code only has for this project on the old host, add them again on {to}: {', '.join(sorted(own))}")
    return notes


def look(root: Path, name: str, to: str = "", force: bool = False) -> dict:
    """Trước khi cho mượn: có gì cản không, và chủ nên biết gì. Có `to`: chuyển hẳn sang máy đó."""
    if not root.is_dir():
        raise Wrong(f"no such folder: {root}")
    if (root / ".git").is_file():
        raise Wrong("this project is a worktree of another repository, its Git data is not in this folder. Choose that repository instead")
    book = (BASE / "projects.conf").read_text() if (BASE / "projects.conf").exists() else ""
    within = [l.split(None, 2)[0] for l in book.splitlines() if l and not l.startswith("#") and len(l.split(None, 2)) == 3 and l.split(None, 2)[2].strip().startswith(f"{root}/")]
    if within:
        raise Wrong(f"another project is inside this folder: {within[0]}")
    for w in worktrees(root):
        if w.is_dir() and git(w, "status", "--porcelain"):
            raise Wrong(f"task {w.name} has changes that are not committed, in {w}. Commit or discard them first")
    if run := running(root):
        raise Wrong(f"{run[0]} is still running. Wait for it, or stop it first")
    notes, agents = leaving(root, to, force) if to else [], set()
    for f in chats(root):
        r = json.loads(f.read_text())
        agents |= {r.get("agent")} | {a for a in (r.get("sessions") or {})}
    trees = [l[9:] for l in git(root, "worktree", "list", "--porcelain").splitlines() if l.startswith("worktree ")][1:]
    mine = {str(w) for w in worktrees(root)}
    if not to and (other := [t for t in trees if t not in mine]):
        notes.append(f"these worktrees stay here, do not work in them meanwhile: {', '.join(other)}")
    links = [p for p, st in walk(root) if stat.S_ISLNK(st.st_mode) and os.readlink(root / p).startswith("/") and not p.startswith(".git/")]
    if links:
        notes.append(f"links that point to a fixed place on this computer may not work there: {', '.join(links[:5])}{' …' if len(links) > 5 else ''}")
    gone = sorted({str(d.relative_to(root)) for s in SKIP - {"__pycache__"} for d in (root / s, *root.glob(f"*/{s}")) if d.is_dir()})
    if gone:
        notes.append(f"not copied, install or build again there: {', '.join(gone[:8])}{' …' if len(gone) > 8 else ''}")
    if not to and (busy := users(root)):
        notes.append(f"still running at home, and not touched: {', '.join(f'{n} ({p})' for p, n in busy[:6])}")
    return {"notes": notes, "agents": sorted(a for a in agents if a), "mode": root.stat().st_mode & 0o777}


# Chuyển hẳn: bản mới nằm ngay ở chỗ thật. Tới khi danh bạ đổi, tệp `.coming` ghi nó là của iDev và những gì đã có sẵn ở đây từ trước.

def traces(root: Path) -> set[Path]:
    """Mọi tệp và thư mục ngoài dự án mà iDev hay Claude Code đang giữ cho nó trên máy này."""
    past = {CLAUDE / coded(root), *histories(root)}
    return {*(f for d in past for f in d.rglob("*")), *past, *tasks(root), *worktrees(root), *(g for f in chats(root) for g in (f, f.with_suffix(".events")))}


def site(root: Path, name: str, size: int, mode: int) -> dict:
    """Chuẩn bị chỗ ở mới. Lần trước đứt giữa chừng thì chép tiếp vào đúng chỗ đó."""
    f = BASE / "lent" / f"{name}.coming"
    was = json.loads(f.read_text()) if f.exists() else {}
    again = was.get("state") == "copying" and was.get("root") == str(root)
    if was.get("state") == "copying" and not again:
        drop(name)
    if os.path.lexists(root) and not again:
        raise Wrong(f"{root} already exists, nothing was changed. Name another folder: idev move {name} HOST FOLDER")
    up = next(d for d in root.parents if d.is_dir())
    free = shutil.disk_usage(up).free
    if size > free * 0.9:
        raise Wrong(f"not enough disk space: {size / 1e9:.1f} GB needed, {free / 1e9:.1f} GB free")
    if not again:
        put(f, json.dumps({"root": str(root), "state": "copying", "had": [str(p) for p in traces(root) if os.path.lexists(p)], "models": prefs(root)}))
    root.mkdir(parents=True, exist_ok=True)
    os.chmod(root, mode | 0o700)
    return {"agents": [a for a in ("claude", "agy", "codex") if shutil.which(a)]}


def coming(name: str, state: str):
    """copying: iDev được xoá. landed: danh bạ đang trỏ tới, không ai được xoá nữa. Rỗng: xong hẳn."""
    f = BASE / "lent" / f"{name}.coming"
    if not state:
        f.unlink(missing_ok=True)
    elif f.exists():
        put(f, json.dumps({**json.loads(f.read_text()), "state": state}))


def drop(name: str) -> dict:
    """Chuyển không thành: gỡ đúng những gì vừa chép tới, không đụng tới thứ đã có ở đây từ trước."""
    f = BASE / "lent" / f"{name}.coming"
    was = json.loads(f.read_text()) if f.exists() else {}
    if was.get("state") != "copying":
        return {"left": []}
    root, had = Path(was["root"]), set(was["had"])
    fade(root)
    hub("forget", root)
    for p in sorted(traces(root), key=lambda p: -len(p.parts)):
        if str(p) not in had and os.path.lexists(p):
            erase(p)
    if prefs(root) != was["models"]:
        all_ = json.loads((BASE / "models.json").read_text())
        all_.pop(str(root), None)
        put(BASE / "models.json", json.dumps({**all_, **({str(root): was["models"]} if was["models"] else {})}, ensure_ascii=False))
    erase(root)
    for x in (".in", ".state"):
        erase(BASE / "lent" / (name + x))
    hub("load", root)
    f.unlink()
    return {"left": [str(root)] if os.path.lexists(root) else []}


def trash(p: Path) -> str:
    """Bỏ vào Thùng rác. Máy không có thì cất sang một bên: không bao giờ xoá hẳn bản cũ."""
    for c in ([os.environ.get("IDEV_TRASH") or "/usr/bin/trash"], ["gio", "trash"]):
        if shutil.which(c[0]):
            subprocess.run([*c, str(p)], capture_output=True)
            if not os.path.lexists(p):
                return "the Trash"
    to = BASE / "moved" / time.strftime("%Y%m%d-%H%M%S")
    to.mkdir(parents=True, exist_ok=True, mode=0o700)
    shutil.move(str(p), str(to / p.name))
    return str(BASE / "moved")


def retire(root: Path, name: str) -> dict:
    """Dự án đã ở hẳn máy khác và đủ mọi thứ: bản cũ, session và task của nó vào Thùng rác. Đứt giữa chừng thì làm lại được."""
    users(root, stop=True)
    fade(root)
    hub("forget", root)
    bag, past, trees = BASE / "lent" / f"{name} sessions", histories(root), worktrees(root)
    if (BASE / "cost.db").exists():  # lịch sử Claude Code được tính ở máy mới, nên ở đây thôi tính
        try:
            con = sqlite3.connect(BASE / "cost.db", timeout=20)
            for d in past:
                mine = "(SELECT id FROM files WHERE substr(path, 1, ?) = ?)"
                a = (len(str(d)) + 1, f"{d}/")
                for t in ("calls", "compacts"):
                    con.execute(f"DELETE FROM {t} WHERE file IN {mine}", a)
                con.execute("DELETE FROM files WHERE substr(path, 1, ?) = ?", a)
            con.commit()
            con.close()
        except sqlite3.Error:
            pass
    # Task đi sau cùng: lịch sử và worktree được tìm ra nhờ chúng.
    for kind, all_ in (("claude", past), ("work", [w for w in trees if w.is_dir()]), ("chats", [g for f in chats(root) for g in (f.with_suffix(".events"), f)]), ("", tasks(root))):
        for p in all_:
            to = bag / (kind or p.parent.parent.name) / p.name
            if p.exists():
                to.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                shutil.move(str(p), str(to))
    for d in (BASE / "tasks" / root.name, BASE / "proofs" / root.name, BASE / "work" / root.name):
        try:
            d.rmdir()
        except OSError:
            pass
    if prefs(root):
        all_ = json.loads((BASE / "models.json").read_text())
        all_.pop(str(root), None)
        put(BASE / "models.json", json.dumps(all_, ensure_ascii=False))
    where = [trash(p) for p in (bag, root) if os.path.lexists(p)]
    for x in (".json", ".base"):
        (BASE / "lent" / (name + x)).unlink(missing_ok=True)
    return {"left": [], "where": where[-1] if where else "the Trash"}


def guest(name: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", name):
        raise Wrong(f"invalid project name: {name}")
    return BASE / "guest" / name


def lease(name: str, **new) -> dict:
    f = guest(name) / "lease.json"
    d = json.loads(f.read_text()) if f.exists() else {}
    if new:
        put(f, json.dumps({**d, **new}))
    return {**d, **new}


def room(name: str, base: str, size: int) -> dict:
    """Chuẩn bị chỗ trên máy mượn."""
    if not base or "/" in base or base.startswith("."):
        raise Wrong(f"cannot lend a folder named {base}")
    was = lease(name)
    if was.get("state") == "working":
        raise Wrong(f"an earlier copy of {name} is still at {guest(name) / base}, and it may hold work that never came back. Look at it, then delete {guest(name)} yourself")
    if not was and guest(name).exists():
        raise Wrong(f"{guest(name)} already exists and iDev did not make it. Move it away first")
    free = shutil.disk_usage(BASE).free
    if size > free * 0.9:
        raise Wrong(f"not enough disk space: {size / 1e9:.1f} GB needed, {free / 1e9:.1f} GB free")
    root = guest(name) / base
    root.mkdir(parents=True, exist_ok=True)
    for d in (BASE / "guest", guest(name)):
        os.chmod(d, 0o700)
    lease(name, root=str(root), state="copying")
    return {"root": str(root), "agents": [a for a in ("claude", "agy", "codex") if shutil.which(a)]}


def seal(root: Path, name: str, to: str, moved: bool = False) -> dict:
    """Từ đây máy này không nhận việc mới cho dự án nữa. Có gì đang chạy thì từ chối và để nguyên như cũ."""
    f = BASE / "lent" / f"{name}.json"
    was = f.read_text() if f.exists() else None
    mem = CLAUDE / coded(root) / "memory"
    now = {"name": name, "root": str(root), "to": to, **({"moved": True} if moved else {}), "at": time.time(), "chats": [c.stem for c in chats(root)], "tasks": [f"{d.parent.parent.name}/{d.name}" for d in tasks(root)],
           "memory": {f"memory/{g.relative_to(mem)}": digest(g) for g in mem.rglob("*") if g.is_file()} if mem.is_dir() else {}}
    put(f, json.dumps(now))
    f.chmod(0o600)
    try:
        if run := running(root):
            raise Wrong(f"{run[0]} is still running. Wait for it, or stop it first")
        hub("seal", root)
    except BaseException:
        f.write_text(was) if was else f.unlink()
        raise
    return {}


def unseal(root: Path, name: str) -> dict:
    for x in (".json", ".base"):
        (BASE / "lent" / (name + x)).unlink(missing_ok=True)
    hub("load", root)
    return {}


def halt(root: Path) -> dict:
    """Dừng những gì còn đứng trong bản mượn. Chúng sinh ra ở đây, và thư mục này sắp mất."""
    if BASE / "guest" not in root.parents:
        raise Wrong(f"{root} is not a lent copy")
    got = users(root, stop=True)
    for sig in (signal.SIGTERM, signal.SIGKILL):
        for p, _ in users(root):
            try:
                os.kill(p, sig)
            except OSError:
                pass
        for _ in range(25):
            if not users(root):
                break
            time.sleep(0.2)
    if left := users(root):
        raise Wrong(f"could not stop {left[0][1]} ({left[0][0]})")
    return {"stopped": sorted({n for _, n in got})}


def erase(p: Path):
    def again(f, path, _):
        os.chmod(os.path.dirname(path), 0o700)
        if not os.path.islink(path):
            os.chmod(path, 0o700)
        f(path)
    if p.is_dir() and not p.is_symlink():
        shutil.rmtree(p, onerror=again)
    else:
        p.unlink(missing_ok=True)


def wipe(name: str) -> dict:
    """Trả lại máy mượn. Chỉ làm khi mọi thứ đã được xác nhận là có ở nhà, hoặc khi máy mượn chưa từng làm gì."""
    f = BASE / "lent" / f"{name}.json"
    if f.exists() and (was := json.loads(f.read_text())).get("moved"):  # chỉ được gọi khi danh bạ đã ghi dự án ở hẳn máy khác
        return retire(Path(was["root"]), name)
    now = lease(name)
    if not now:
        return {"left": []}
    if now.get("state") == "working":
        raise Wrong(f"the work in {now['root']} has not been brought home, nothing was deleted")
    root = Path(now["root"])
    if root.parent != guest(name):
        raise Wrong(f"{root} is not a lent copy")
    halt(root)
    ids, work = sessions(root), BASE / "work" / root.name
    past = histories(root)
    ids |= {f.stem for d in past for f in d.glob("*.jsonl")}
    gone = [*past, *tasks(root), *worktrees(root)]
    hub("forget", root)
    gone += [g for f in chats(root) for g in (f.with_suffix(".events"), f)]
    for s in ids:  # bản lưu tệp cũ để hoàn tác, biến môi trường… mà agent giữ riêng cho từng session
        gone += [*(HOME / ".claude").glob(f"*/{s}*"), *(HOME / ".gemini").glob(f"*/*/{s}*")]
    for f in (HOME / "Library/Developer/Xcode/DerivedData").glob("*/info.plist"):
        try:
            if str(root).encode() + b"/" in f.read_bytes() or str(root).encode() + b"<" in f.read_bytes():
                gone.append(f.parent)
        except OSError:
            continue
    for p in gone:
        erase(p)
    for d in (BASE / "tasks" / root.name, BASE / "proofs" / root.name, work):
        try:
            d.rmdir()  # dự án khác có thể trùng tên thư mục: chỉ gỡ khi rỗng
        except OSError:
            pass
    if prefs(root):
        all_ = json.loads((BASE / "models.json").read_text())
        all_.pop(str(root), None)
        put(BASE / "models.json", json.dumps(all_, ensure_ascii=False))
    if (BASE / "cost.db").exists():  # lịch sử đã về nhà và được tính ở đó
        try:
            con = sqlite3.connect(BASE / "cost.db", timeout=20)
            mine = "(SELECT id FROM words WHERE w = ? OR substr(w, 1, ?) = ?)"
            a = (str(root), len(str(root)) + 1, f"{root}/")
            con.execute(f"DELETE FROM titles WHERE session IN (SELECT session FROM calls WHERE cwd IN {mine})", a)
            con.execute(f"DELETE FROM calls WHERE cwd IN {mine}", a)
            for d in past:
                con.execute("DELETE FROM files WHERE substr(path, 1, ?) = ?", (len(str(d)) + 1, f"{d}/"))
            con.commit()
            con.close()
        except sqlite3.Error:
            pass
    typed = HOME / ".claude/history.jsonl"  # những câu đã gõ trong Claude Code ở terminal
    if typed.exists():
        here = json.dumps(str(root), ensure_ascii=False)[:-1].encode()
        rest = [l for l in typed.read_bytes().splitlines(keepends=True) if here + b'"' not in l and here + b"/" not in l]
        tmp = typed.with_name("history.jsonl.idev")
        tmp.write_bytes(b"".join(rest))
        tmp.replace(typed)
    for x in (".json", ".base", ".in", ".state", ".kept"):
        erase(BASE / "lent" / (name + x))
    erase(root)
    erase(guest(name))
    left = [str(p) for p in (*gone, guest(name)) if os.path.lexists(p)]
    return {"left": left}


def host_side(do: str, a: list[str]) -> object:
    root = Path(a[0]) if a and a[0].startswith("/") else None
    if do == "sums":
        return sums(root)
    if do == "pack":
        sys.stdout.buffer.write(MARK)
        pack(sys.stdout.buffer, [(p, root / p) for p in json.loads(sys.stdin.read())])
        return sys.stdout.buffer.flush()
    if do == "place":
        return place(root, a[1], sys.stdin.buffer)
    if do == "state-out":
        sys.stdout.buffer.write(MARK)
        state_out(root, sys.stdout.buffer, a[1:] == ["whole"])
        return sys.stdout.buffer.flush()
    if do == "state-in":
        hub("forget", root)
        got = state_in(root, a[1], sys.stdin.buffer, a[2])
        hub("load", root)
        return got
    if do == "look":
        return look(root, a[1], a[2] if a[2:] else "", a[3:] == ["force"])
    if do == "site":
        return site(root, a[1], int(a[2]), int(a[3]))
    if do == "coming":
        return coming(a[0], a[1])
    if do == "drop":
        return drop(a[0])
    if do == "room":
        return room(a[0], a[1], int(a[2]))
    if do == "seal":
        return seal(root, a[1], a[2], a[3:] == ["moved"])
    if do == "unseal":
        return unseal(root, a[1])
    if do == "halt":
        return halt(root)
    if do == "lease":
        return lease(a[0], state=a[1])
    if do == "wipe":
        return wipe(a[0])
    if do == "base":  # tổng kiểm lúc cho mượn, để lúc về biết bên nào đã sửa
        f = BASE / "lent" / f"{a[0]}.base"
        if a[1:] == ["get"]:
            return json.loads(f.read_text()) if f.exists() else None
        return put(f, sys.stdin.read())
    if do == "keep-refs":  # --force: nhánh ở nhà bị bản mượn thay, commit cũ vẫn phải tìm lại được
        for r, sha in json.loads(sys.stdin.read()).items():
            if re.fullmatch(r"[0-9a-f]{40,64}", sha):
                git(root, "update-ref", f"refs/idev/kept/{time.strftime('%Y%m%d-%H%M%S')}/{r.removeprefix('refs/')}", sha, check=True)
        return None
    raise Wrong(f"unknown request: {do}")


# ------------------------------------------------------------------ ở máy gõ lệnh

def say(text: str):
    print(text, file=sys.stderr, flush=True)


class Host:
    def __init__(self, name: str):
        self.name = name

    def start(self, *a: str, **kw) -> subprocess.Popen:
        cmd = "exec python3 ~/.idev/bin/idev_lend.py " + " ".join(shlex.quote(x) for x in a)
        err = tempfile.TemporaryFile()
        p = subprocess.Popen([os.environ["IDEV_SELF"], "_on", self.name, cmd], stderr=err, **kw)
        p.err = err
        return p

    def end(self, p: subprocess.Popen):
        if p.wait():
            p.err.seek(0)
            text = p.err.read().decode(errors="replace").strip()
            if "idev_lend.py" in text and "No such file" in text:
                text = "iDev there is older than here, run: idev deploy"
            lines = [l for l in text.splitlines() if l.strip()]
            said = re.search(r"^idev: (.+?)(?=^idev: |\Z)", text, re.M | re.S)
            raise Wrong(f"{self.name}: " + (said[1].strip() if said else "\n".join(lines[-3:]) or f"exit {p.returncode}"))

    def ask(self, *a: str, text: str = "") -> object:
        p = self.start(*a, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        out, _ = talk(p, text.encode())
        self.end(p)
        return json.loads(out.split(MARK, 1)[1] or b"null") if MARK in out else None


def talk(p: subprocess.Popen, b: bytes):
    try:
        return p.communicate(b)
    except BrokenPipeError:
        return p.stdout.read(), None


def relay(src: Host, out: tuple, dst: Host, into: tuple, first: bytes = b"", ask: bytes = b"") -> bytes:
    """Đầu ra của lệnh trên src đi thẳng vào lệnh trên dst."""
    a = src.start(*out, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    b = dst.start(*into, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        a.stdin.write(ask)
        a.stdin.close()
        b.stdin.write(first)
        head, on = b"", False
        while x := a.stdout.read1(1 << 20):
            if not on:
                head += x
                if MARK not in head:
                    continue
                x, on = head.split(MARK, 1)[1], True
            b.stdin.write(x)
    except BrokenPipeError:  # một đầu đã dừng; lỗi thật nằm ở end()
        pass
    finally:
        a.stdout.close()
        try:
            b.stdin.close()
        except BrokenPipeError:
            pass
    got = b.stdout.read()
    bad = []
    for h, p in ((dst, b), (src, a)):
        try:
            h.end(p)
        except Wrong as e:
            bad.append(e)
    if bad:
        raise bad[0]
    return got


def send(src: Host, sroot: str, dst: Host, droot: str, name: str, paths: list[str], gone: list[str], aside: list[str] = []):
    if paths or gone:
        relay(src, ("pack", sroot), dst, ("place", droot, name), first=json.dumps({"gone": gone, "aside": aside}).encode() + b"\n", ask=json.dumps(sorted(paths)).encode())


def merge(base: dict, home: dict, there: dict) -> tuple[dict, list[str]]:
    """(máy nhà phải thành thế nào, chỗ cả hai bên cùng sửa khác nhau). Bên nào sửa thì lấy bên đó. Riêng .git đi trọn theo máy mượn."""
    want, both = {}, []
    for p in {*home["files"], *there["files"]}:
        b, h, t = (x["files"].get(p) for x in (base, home, there))
        if p.startswith(".git/"):
            keep = h if t is None and p.startswith((".git/objects/", ".git/refs/idev/")) else t  # mã cũ trong kho git không bao giờ bị xoá
        elif h == b or h == t:
            keep = t
        elif t == b:
            keep = h
        else:
            keep = t
            if not (h == "d" or t == "d") or h and t:
                both.append(p)
        if keep:
            want[p] = keep
    for p in list(want):  # tệp còn lại thì thư mục chứa nó cũng phải còn
        while "/" in p:
            p = p.rsplit("/", 1)[0]
            want.setdefault(p, "d")
    both += [r for r, v in home["refs"].items() if v != base["refs"].get(r) and v != there["refs"].get(r)]
    both += [r for r in base["refs"] if r not in home["refs"] and there["refs"].get(r, base["refs"][r]) != base["refs"][r]]
    return want, sorted(both)


def differ(want: dict, have: dict) -> tuple[list[str], list[str]]:
    return [p for p, s in want.items() if have.get(p) != s], [p for p in have if p not in want]


def settled(todo: list[str], gone: list[str], have: dict) -> bool:
    return not [p for p in todo if p not in VOLATILE] and not [p for p in gone if p not in VOLATILE and have[p] != "d"]


def copy_to(src: Host, sroot: str, dst: Host, droot: str, name: str) -> dict:
    """Chép tới khi hai bên giống nhau theo tổng kiểm. Trả về những gì đã chép."""
    for turn in range(5):
        a, b = src.ask("sums", sroot), dst.ask("sums", droot)
        todo, gone = differ(a["files"], b["files"])
        if settled(todo, gone, b["files"]):
            return a
        if turn == 4:
            raise Wrong("the files keep changing while they are copied. Stop what is writing to them, then run it again. Still different: " + ", ".join(sorted([*todo, *gone])[:5]))
        say(f"Copying {len(todo)} files to {dst.name}…")
        send(src, sroot, dst, droot, name, todo, gone)


def bring(there: Host, troot: str, home: Host, hroot: str, name: str, force: bool) -> dict:
    """Đưa tệp và lịch sử git về nhà. Trả về tổng kiểm của bản mượn."""
    base = home.ask("base", name, "get") or {"files": {}, "refs": {}}
    kept = False
    for turn in range(5):
        t, h = there.ask("sums", troot), home.ask("sums", hroot)
        want, both = merge(base, h, t)
        if both and not force:
            raise Wrong(f"changed both on {home.name} and on {there.name} since it was lent:\n" + "\n".join(f"  {p}" for p in both[:20]) + (f"\n  and {len(both) - 20} more" if len(both) > 20 else "")
                        + f"\nNothing was changed. Undo them on {home.name} ({hroot}), or add --force: {there.name} wins, and the versions from {home.name} are put aside")
        todo, gone = differ(want, h["files"])
        todo = [p for p in todo if t["files"].get(p) == want[p]]  # thư mục của riêng nhà thì đã ở đó
        if settled(todo, gone, h["files"]):
            return {**t, "aside": kept}
        if turn == 4:
            raise Wrong(f"the files keep changing while they are copied. Stop what is writing to them, then run it again. Still different: " + ", ".join(sorted([*todo, *gone])[:5]))
        if both:
            moved = {r: h["refs"][r] for r in both if r in h["refs"]}
            if moved:
                home.ask("keep-refs", hroot, text=json.dumps(moved))
            kept = True
        say(f"Copying {len(todo)} files back to {home.name}…")
        send(there, troot, home, hroot, name, todo, gone, [p for p in both if p in h["files"]])


class Book:
    def __init__(self):
        self.path, self.agent = Path(os.environ["IDEV_BOOK"]), str(Path(__file__).resolve().with_name("idev-agent"))
        subprocess.run([os.environ["IDEV_SELF"], "_book-pull"], check=True)
        self.read()

    def read(self):
        text = self.path.read_text() if self.path.exists() else ""
        rows = [l.split(None, 2) for l in text.splitlines() if l and not l.startswith("#")]
        self.rows = {r[0]: (r[1], r[2].strip()) for r in rows if len(r) == 3}
        self.away = away(text)
        self.dirty = dict(re.findall(r"^# clean: (\S+) (\S+)$", text, re.M))

    def edit(self, *a: str):
        p = subprocess.run([sys.executable, self.agent, "_book", str(self.path), *a], capture_output=True, text=True)
        if p.returncode:
            raise Wrong(p.stderr.strip().removeprefix("idev: "))
        subprocess.run([os.environ["IDEV_SELF"], "_book-push"], check=False)
        self.read()


def tidy(book: Book, name: str):
    """Dọn máy mượn sau khi mọi thứ đã về nhà. Chưa dọn được thì danh bạ còn ghi, chạy `idev back` lần nữa là dọn tiếp."""
    host = book.dirty[name]
    try:
        got = Host(host).ask("wipe", name)
        if got["left"]:
            raise Wrong(f"{host}: could not delete {', '.join(got['left'][:5])}")
    except Wrong as e:
        raise Wrong(f"{name} is complete on {book.rows[name][0]}, but {host} is not cleaned up yet: {e}\nRun this again later: idev back {name}")
    book.edit("cleaned", name)
    print(f"The old folder and its sessions on {host} are in {got['where']}. Look at {name} on {book.rows[name][0]} before you empty it." if "where" in got else f"Nothing of {name} is left on {host}.")


def missing(seen: dict, got: dict, then: str) -> list[str]:
    return [f"{label} is not installed {then}" for a, label in dict(agy="Antigravity", claude="Claude Code", codex="Codex").items() if a in seen["agents"] and a not in got["agents"]]


def move(name: str, to: str, folder: str = "", force: bool = False):
    """Chuyển hẳn. Chép, khoá bản cũ, chép nốt, đối chiếu tổng kiểm, đổi danh bạ, rồi bản cũ mới vào Thùng rác."""
    book = Book()
    if name not in book.rows:
        raise Wrong(f"{name} is not in the list of projects. Add it first: idev project attach PATH")
    if name in book.away:
        raise Wrong(f"{name} belongs to {book.away[name][0]} and is working on {book.rows[name][0]} for now. Bring it back first: idev back {name}")
    if name in book.dirty:
        tidy(book, name)
    at, root = book.rows[name]
    if at == to:
        raise Wrong(f"{name} already lives on {to}")
    dest = os.path.normpath(folder or f"{os.environ['IDEV_ROOT']}/{Path(root).name}")
    if not dest.startswith("/"):
        raise Wrong(f"give the whole path of the folder on {to}, starting with /")
    if taken := [n for n, x in book.rows.items() if x[0] == to and (x[1] == dest or dest.startswith(f"{x[1]}/"))]:
        raise Wrong(f"{dest} on {to} belongs to {taken[0]}. Name another folder: idev move {name} {to} FOLDER")
    home, there = Host(at), Host(to)
    seen = home.ask("look", root, name, to, *(["force"] if force else []))
    size = home.ask("sums", root)["size"]
    got = there.ask("site", dest, name, str(size), str(seen["mode"]))
    sealed = ok = False
    try:
        say(f"{name}: {size / 1e6:,.0f} MB, from {at} to {to}")
        copy_to(home, root, there, dest, name)
        home.ask("seal", root, name, to, "moved")
        sealed = True
        copy_to(home, root, there, dest, name)
        came = json.loads(relay(home, ("state-out", root, "whole"), there, ("state-in", dest, name, at)).split(MARK, 1)[1])
        there.ask("coming", name, "landed")
        ok = True
        book.edit("move", name, to, dest)
    except BaseException:
        ok = ok and Book().rows.get(name) == (to, dest)
        if not ok:
            say("Putting everything back as it was…")
            for h, a in ([(home, ("unseal", root, name))] if sealed else []) + [(there, ("coming", name, "copying")), (there, ("drop", name))]:
                try:
                    h.ask(*a)
                except Wrong as e:
                    say(f"idev: {e}")
        raise
    print(f"{name} now lives on {to}, in {dest}. Checksums match, and {came['chats']} sessions and {came['tasks']} tasks went along.")
    for n in [*seen["notes"], *came["notes"], *missing(seen, got, f"on {to}, its sessions wait there until it is"), *([f"its folder was {root} before. Files that name the old place may need a change"] if dest != root else [])]:
        print(f"- {n}")
    sys.stdout.flush()
    try:
        there.ask("coming", name, "")
    except Wrong as e:
        say(f"idev: {e}")
    tidy(book, name)


def lend(name: str, to: str):
    book = Book()
    if name not in book.rows:
        raise Wrong(f"{name} is not in the list of projects. Add it first: idev project attach PATH")
    if name in book.away:
        raise Wrong(f"{name} is already working on {book.rows[name][0]}. Bring it back first: idev back {name}")
    if name in book.dirty:
        tidy(book, name)
    at, root = book.rows[name]
    if at == to:
        raise Wrong(f"{name} already lives on {to}")
    home, there = Host(at), Host(to)
    seen = home.ask("look", root, name)
    size = home.ask("sums", root)["size"]
    got = there.ask("room", name, Path(root).name, str(size))
    copy, ok, sealed = got["root"], False, False
    try:
        say(f"{name}: {size / 1e6:,.0f} MB, from {at} to {to}")
        copy_to(home, root, there, copy, name)
        home.ask("seal", root, name, to)  # từ đây nhà không đổi nữa, nên lượt chép sau chỉ còn phần vừa sửa
        sealed = True
        base = copy_to(home, root, there, copy, name)
        home.ask("base", name, text=json.dumps({"files": base["files"], "refs": base["refs"]}))
        came = json.loads(relay(home, ("state-out", root), there, ("state-in", copy, name, at)).split(MARK, 1)[1])
        there.ask("lease", name, "working")
        ok = True
        book.edit("away", name, to, copy)
    except BaseException:
        ok = ok and name in Book().away
        if not ok:
            say("Putting everything back as it was…")
            for h, a in ([(home, ("unseal", root, name))] if sealed else []) + [(there, ("lease", name, "copying")), (there, ("wipe", name))]:
                try:
                    h.ask(*a)
                except Wrong as e:
                    say(f"idev: {e}")
        raise
    print(f"{name} now works on {to}, in {copy}. It still belongs to {at}.")
    print(f"{came['chats']} sessions and {came['tasks']} tasks went along. New work is only on {to} until: idev back {name}")
    for n in [*seen["notes"], *came["notes"], *missing(seen, got, f"on {to}, its sessions wait until the project is back")]:
        print(f"- {n}")


def back(name: str, keep: bool, force: bool, abandon: bool):
    book = Book()
    if name in book.dirty:
        return tidy(book, name)
    if name not in book.rows:
        raise Wrong(f"{name} is not in the list of projects")
    if name not in book.away:
        at, root = book.rows[name]
        Host(at).ask("unseal", root, name)  # một lần cho mượn bị cắt ngang có thể để lại khoá
        raise Wrong(f"{name} is not lent, it works on {at}")
    (to, copy), (at, root) = book.rows[name], book.away[name]
    home, there = Host(at), Host(to)
    if abandon:
        home.ask("unseal", root, name)
        book.edit("home", name)
        book.edit("cleaned", name)
        return print(f"{name} works on {at} again, as it was when it was lent or last saved with --keep.\nWhatever was done since is still on {to}, in {copy}. iDev does not delete it.")
    if keep:
        t = bring(there, copy, home, root, name, force)
        home.ask("base", name, text=json.dumps({"files": t["files"], "refs": t["refs"]}))
        print(f"The files and Git history of {name} are safe on {at}. Work goes on on {to}.")
        return aside(t, at, name)
    there.ask("seal", copy, name, at)
    ok = False
    try:
        # Xem có đụng nhau không trước khi dừng bất cứ gì.
        base = home.ask("base", name, "get") or {"files": {}, "refs": {}}
        if not merge(base, home.ask("sums", root), there.ask("sums", copy))[1] or force:
            if stopped := there.ask("halt", copy)["stopped"]:
                say(f"Stopped on {to}: {', '.join(stopped)}")
        t = bring(there, copy, home, root, name, force)
        came = json.loads(relay(there, ("state-out", copy, "whole"), home, ("state-in", root, name, to)).split(MARK, 1)[1])
        ok = True
    finally:
        if not ok:
            try:
                there.ask("unseal", copy, name)
            except Wrong as e:
                say(f"idev: {e}")
    home.ask("unseal", root, name)
    there.ask("lease", name, "returned")
    book.edit("home", name)
    print(f"{name} is back on {at}, with {came['chats']} sessions and {came['tasks']} tasks. Checksums match.")
    for n in came["notes"]:
        print(f"- {n}")
    aside(t, at, name)
    tidy(book, name)


def aside(t: dict, at: str, name: str):
    if t["aside"]:
        print(f"- versions from {at} that lost are in ~/.idev/lent/{name}.kept there, and its old branches under refs/idev/kept")


def main():
    os.umask(0o077)
    do, a = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    try:
        if do == "lend" and len(a) == 2:
            return lend(*a)
        if do == "move":
            names = [x for x in a if x != "--force"]
            if len(names) not in (2, 3) or any(x.startswith("-") for x in names):
                raise Wrong("usage: idev move PROJECT HOST [FOLDER] [--force]")
            return move(*names, force="--force" in a)
        if do == "back" and a:
            opts = {x for x in a[1:]}
            if opts - {"--keep", "--force", "--abandon"}:
                raise Wrong("usage: idev back PROJECT [--keep] [--force] [--abandon]")
            return back(a[0], "--keep" in opts, "--force" in opts, "--abandon" in opts)
        got = host_side(do, a)
        if do not in ("pack", "state-out"):
            sys.stdout.buffer.write(MARK + json.dumps(got).encode())
    except (Wrong, OSError, tarfile.TarError) as e:
        sys.exit(f"idev: {e}")


if __name__ == "__main__":
    main()
