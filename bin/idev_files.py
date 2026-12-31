"""Cây tệp của một dự án, chỉ đọc. Hub gọi vào đây; không biết gì về session hay agent."""
from __future__ import annotations

import base64
import os
import subprocess
from pathlib import Path

MOST, BIG = 3000, 20 << 20
HIDE = {".git", ".DS_Store"}


class Wrong(Exception):
    pass


def git(root: Path, *a: str) -> bytes | None:
    # Không giành khoá index với agent đang commit.
    p = subprocess.run(["git", "--no-optional-locks", "-c", "core.quotepath=off", *a], cwd=root, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=60)
    return p.stdout if p.returncode == 0 else None


def inside(root: Path, name: str) -> Path:
    f = (root / name).resolve()
    if not f.is_relative_to(root.resolve()) or ".git" in f.relative_to(root.resolve()).parts:
        raise Wrong(f"not in this project: {name}")
    return f


def states(root: Path) -> dict[str, str]:
    """Đường dẫn -> M sửa, U mới, D xoá, C xung đột, I git bỏ qua. Thư mục mới hay bị bỏ qua thì có dấu / ở cuối."""
    top = git(root, "rev-parse", "--show-prefix")
    if top is None:
        return {}
    cut, got = top.decode(errors="replace").strip(), {}
    rows = iter((git(root, "status", "--porcelain=v1", "-z", "--ignored=matching", "--", ".") or b"").decode(errors="replace").split("\0"))
    for r in rows:
        if len(r) < 4:
            continue
        x, name = r[:2], r[3:]
        if x[0] in "RC" or x[1] in "RC":
            next(rows, "")  # tên cũ của tệp đổi tên
        k = "I" if x == "!!" else "U" if x == "??" else "C" if "U" in x or x in ("AA", "DD") else "D" if "D" in x else "A" if x[0] == "A" else "M"
        if name.startswith(cut):
            got[name[len(cut):]] = k
    return got


def listing(root: Path, paths: list[str]) -> dict:
    """Nội dung của vài thư mục (tương đối, "" là gốc) và trạng thái git của cả dự án."""
    out = {}
    for p in paths[:200]:
        try:
            with os.scandir(inside(root, p)) as it:
                rows = [[e.name, "d" if e.is_dir() else "f", int(e.is_symlink())] for e in it if e.name not in HIDE]
        except (Wrong, OSError) as e:
            out[p] = {"error": getattr(e, "strerror", None) or str(e)}
            continue
        rows.sort(key=lambda r: (r[1] != "d", r[0].lower()))
        out[p] = {"rows": rows[:MOST], "more": max(0, len(rows) - MOST)}
    seen = states(root)
    # Thư mục bị bỏ qua thường rất nhiều ở sâu bên trong; chỉ gửi phần nằm trong những thư mục đang mở.
    keep = {k: v for k, v in seen.items() if v != "I" or k.rstrip("/").rpartition("/")[0] in out}
    return {"dirs": out, "git": keep}


def names(root: Path) -> list[str]:
    got = git(root, "ls-files", "-co", "--exclude-standard", "-z")
    if got is not None:
        return sorted(set(got.decode(errors="replace").split("\0")) - {""})[:50000]
    out = []
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in HIDE | {"node_modules"}]
        out += [str((Path(d) / f).relative_to(root)) for f in files if f not in HIDE]
        if len(out) > 50000:
            break
    return sorted(out)[:50000]


def stat(root: Path, name: str) -> dict:
    s = inside(root, name).stat()
    return {"size": s.st_size, "mtime": int(s.st_mtime * 1000), "dir": inside(root, name).is_dir()}


def data(root: Path, name: str) -> str:
    f = inside(root, name)
    if not f.is_file():
        raise Wrong(f"no such file: {name}")
    if f.stat().st_size > BIG:
        raise Wrong(f"larger than {BIG >> 20} MB")
    return base64.b64encode(f.read_bytes()).decode()


def diff(root: Path, name: str) -> str:
    inside(root, str(Path(name).parent))  # tệp có thể đã bị xoá
    got = git(root, "diff", "--no-ext-diff", "HEAD", "--", name)
    return (got or b"").decode(errors="replace")


def answer(root: Path, m: dict) -> object:
    what = m.get("do")
    try:
        if what == "dir":
            return listing(root, [str(p) for p in m.get("paths") or [""]])
        if what == "names":
            return names(root)
        if what in ("stat", "data", "diff"):
            return {"stat": stat, "data": data, "diff": diff}[what](root, str(m.get("name") or ""))
    except OSError as e:
        raise Wrong(f"{m.get('name') or root}: {e.strerror}")
    except subprocess.TimeoutExpired:
        raise Wrong("git took too long in this project")
    raise Wrong("unknown file request")
