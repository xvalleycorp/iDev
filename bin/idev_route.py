"""Chọn model và mức effort cho việc iDev tự giao, và sổ ghi mỗi việc tốn bao nhiêu để biết chọn vậy có lợi thật không.

Chọn bằng luật theo loại việc, không hỏi AI: hỏi cũng tốn, mà loại việc thì iDev đã biết. Chỉ áp cho Claude Code;
Antigravity giữ model chủ đặt trong agy. Chủ ghi --model hay --effort thì luật này đứng ngoài.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

EFFORTS = ("low", "medium", "high", "xhigh", "max")
NAME = re.compile(r"[\w.\- ()\[\]]{1,60}")
READS = "it reads and sums up"
DOUBTS = "it looks for mistakes others missed"
# Tên gọi chung (sonnet, opus) chứ không phải số phiên bản, để Claude Code trên từng máy tự lấy bản mới nhất nó có.
RULES = {
    "ask": ("sonnet", "medium", READS), "map": ("sonnet", "medium", READS), "built": ("sonnet", "medium", READS), "draft": ("sonnet", "medium", READS),
    "sweep": ("sonnet", "medium", READS), "report": ("sonnet", "medium", READS),
    "task+check": ("sonnet", "medium", "a check decides, and a failure moves it up"), "task": ("opus", "medium", "no check would catch a mistake"),
    "review": ("opus", "high", DOUBTS), "challenge": ("opus", "high", DOUBTS), "doubt": ("opus", "medium", DOUBTS), "refute": ("opus", "medium", DOUBTS), "loophole": ("opus", "medium", DOUBTS), "weigh": ("opus", "medium", DOUBTS),
}


class Wrong(Exception):
    pass


def work(kind: str, check: str) -> str:
    return "task+check" if kind == "task" and check else kind


def settings(base: Path) -> dict:
    """{"*" hay đường dẫn dự án: {"off": true, LOẠI_VIỆC: [model, effort]}}"""
    f = base / "models.json"
    try:
        got = json.loads(f.read_text()) if f.exists() else {}
        assert isinstance(got, dict) and all(isinstance(v, dict) for v in got.values())
        return got
    except (ValueError, AssertionError):
        raise Wrong(f"cannot read {f}: fix it, or delete it to go back to iDev's own choices")


def choose(base: Path, root: str, agent: str, kind: str, check: str) -> tuple[str, str, str] | None:
    """(model, effort, vì sao), hoặc None: để agent dùng model mặc định của nó."""
    what = work(kind, check)
    if agent != "claude" or what not in RULES:
        return None
    all_, own = (settings(base).get(k, {}) for k in ("*", root))
    if own.get("off", all_.get("off")):
        return None
    if said := own.get(what) or all_.get(what):
        return said[0], said[1], "the owner set it"
    return RULES[what]


def up(model: str, effort: str) -> tuple[str, str, bool] | None:
    """Bước tiếp khi kiểm hỏng: (model, effort, phải mở phiên mới). Nâng effort trước vì vẫn dùng lại được cache của phiên;
    đổi model thì đằng nào cũng nạp lại từ đầu, nên mở phiên mới cho gọn."""
    if "haiku" in model:
        return "sonnet", "medium", True
    if "sonnet" in model:
        return (model, "high", False) if effort in ("", "low", "medium") else ("opus", "medium", True)
    if "opus" in model and effort in ("", "low", "medium"):
        return model, "high", False
    return None


def label(model: str, effort: str) -> str:
    return ", ".join(x for x in (model or "its default model", effort) if x)


# ------------------------------------------------------------------ đo

def spent(agent: str, out: str, runs: list[dict]) -> dict:
    """Một lượt đã dùng bao nhiêu, đọc từ JSON agent in ra. `total` của Claude Code cộng dồn qua các lượt nối cùng phiên, nên phải trừ lượt trước."""
    try:
        d = json.loads(out[out.index("{"):])
        u = d.get("usage") or {}
        if agent != "claude":
            return {"tokens": int(u.get("total_tokens") or 0)}
        talk, total = str(d.get("session_id") or ""), float(d.get("total_cost_usd") or 0)
        was = next((r["total"] for r in reversed(runs) if r.get("talk") == talk and "total" in r), 0)
        each = {m: float(x.get("costUSD") or 0) for m, x in (d.get("modelUsage") or {}).items()}
        return {"talk": talk, "total": total, "cost": round(total - was if total >= was else total, 6), "real": max(each, key=each.get) if each else "",
                "tokens": sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"))}
    except (ValueError, TypeError, AttributeError):
        return {}


def note(base: Path, info: dict) -> None:
    """Task xoá đi thì hồ sơ mất, nên số liệu nằm ở sổ riêng. Một việc có thể có nhiều dòng, dòng cuối là đúng nhất."""
    if not info.get("runs"):
        return
    row = {k: info.get(k) for k in ("id", "root", "agent", "state", "check_rc", "turns", "routed")}
    row |= {"at": int(time.time()), "work": work(info["kind"], info.get("check", "")),
            "runs": [{k: r.get(k) for k in ("model", "effort", "real", "cost", "tokens", "s")} for r in info["runs"]]}
    with open(base / "runs.jsonl", "a") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def money(x: float) -> str:
    return f"${x:.2f}" if x >= 0.1 else f"${x:.3f}"


def path(runs: list[dict]) -> str:
    """sonnet, medium -> sonnet, high -> opus, medium"""
    got = []
    for r in runs:
        x = label(r.get("model", ""), r.get("effort", ""))
        got += [x] if not got or got[-1] != x else []
    return " -> ".join(got)


def table(base: Path, root: str) -> str:
    conf = settings(base)
    all_, own = conf.get("*", {}), conf.get(root, {})
    off = own.get("off", all_.get("off"))
    out = ["Claude Code starts with" + (" its own default model: choosing is off for this project." if off else ":")]
    if not off:
        for k, (m, e, why) in RULES.items():
            said = own.get(k) or all_.get(k)
            out.append(f"  {k:11} {label(*(said or (m, e))):16} {'you set it' + ('' if own.get(k) else ' for every project here') if said else why}")
        out.append("A failed check moves a task up: first more effort in the same session, then Opus in a new one.")
    out.append("Antigravity uses the model set in agy. --model or --effort on a command always wins.")
    rows = {}
    for l in (base / "runs.jsonl").read_text().splitlines() if (base / "runs.jsonl").exists() else []:
        try:
            r = json.loads(l)
            if r["root"] == root and r["runs"]:
                rows[r["id"]] = r
        except (ValueError, KeyError, TypeError):
            continue
    if not rows:
        return "\n".join([*out, "", "Nothing measured yet. Every finished job adds its cost here."])
    sums = {}
    for r in rows.values():
        first = r["runs"][0]
        x = sums.setdefault((r["work"], r["agent"], label(first["model"], first["effort"])), {"n": 0, "done": 0, "once": 0, "moved": 0, "cost": 0.0, "tokens": 0})
        x["n"] += 1
        x["done"] += r["state"] == "done"
        x["once"] += r["check_rc"] == 0 and r["turns"] == 1
        x["moved"] += any(q["model"] != first["model"] for q in r["runs"])
        x["cost"] += sum(q["cost"] or 0 for q in r["runs"])
        x["tokens"] += sum(q["tokens"] or 0 for q in r["runs"])
    out += ["", "Measured in this project:"]
    for (w, agent, how), x in sorted(sums.items()):
        say = [f"{x['done']} of {x['n']} finished"]
        if w == "task+check":
            say += [f"{x['once']} passed the check at the first try", f"{x['moved']} moved to a larger model"]
        if x["done"]:
            say.append(f"{money(x['cost'] / x['done'])} per finished job" if agent == "claude" else f"{x['tokens'] // x['done']:,} tokens per finished job")
        out.append(f"  {w} with {agent}, {how}: " + ", ".join(say))
    out.append("Dollars are API prices, to compare choices; a subscription is not billed by them. Failed jobs count in the cost of the finished ones.")
    if any(x["n"] < 10 for x in sums.values()):
        out.append("Fewer than 10 jobs says little: do not change a choice because of it yet.")
    return "\n".join(out)


def change(base: Path, root: str, words: list[str], everywhere: bool) -> str:
    """use LOẠI MODEL [EFFORT] | auto [LOẠI] | off | on"""
    conf, do = settings(base), words[0]
    at = conf.setdefault("*" if everywhere else root, {})
    where = "every project on this host" if everywhere else "this project"
    kind = words[1] if len(words) > 1 else ""
    if kind and kind not in RULES:
        raise Wrong(f"unknown kind of work {kind!r}, use one of: {', '.join(RULES)}")
    if do == "use" and len(words) in (3, 4):
        model, effort = words[2], words[3] if len(words) > 3 else ""
        if not NAME.fullmatch(model) or model.startswith("-"):
            raise Wrong("invalid model name")
        if effort and effort not in EFFORTS:
            raise Wrong(f"effort must be one of: {', '.join(EFFORTS)}")
        at[kind], said = [model, effort], f"{kind} in {where} now starts with {label(model, effort)}"
    elif do == "auto" and len(words) <= 2:
        for k in [kind] if kind else [k for k in at if k in RULES]:
            at.pop(k, None)
        said = f"{kind or 'every kind of work'} in {where} is chosen by iDev again"
    elif do in ("off", "on") and len(words) == 1:
        at["off"], said = do == "off", f"choosing a model is {do} for {where}"
    else:
        raise Wrong("usage: idev models PROJECT [use KIND MODEL [EFFORT] | auto [KIND] | off | on] [--all]")
    f = base / "models.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps({k: v for k, v in conf.items() if v}, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(f)
    return said
