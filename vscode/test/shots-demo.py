#!/usr/bin/env python3
"""Lệnh `idev` giả với dữ liệu hư cấu, để chụp ảnh giới thiệu: đội nào cũng thấy mình trong đó, không có máy hay dự án thật nào.
python3 shots-demo.py THƯ_MỤC  rồi  IDEV_TEST_IDEV=THƯ_MỤC/idev node look.js shots THƯ_MỤC_ẢNH"""
import json, os, subprocess, sys, time
from pathlib import Path

NOW = time.time(); H, D = 3600, 86400


def project(name, host, done, total, branch="main"):
    return {"name": name, "path": f"/work/{name}", "branch": branch, "booked": True, "there": True, "plan": {"done": done, "total": total}, "_": host}


PROJECTS = [project("storefront-web", "build-server", 46, 52), project("payments-api", "build-server", 31, 38), project("data-pipeline", "build-server", 17, 29),
            project("mobile-app", "mac-mini", 24, 33), project("docs-site", "laptop", 12, 13)]


def task(n, host, name, title, agent, state, ago, **more):
    return {"id": n, "project": name, "root": f"/work/{name}", "title": title, "agent": agent, "state": state, "kind": "task", "started": NOW - ago - 600, "updated": NOW - ago, "turns": 1, "write": True, "branch": f"idev/{n}", "error": "", "_": host, **more}


TASKS = [
    task("1204-challenge", "build-server", "payments-api", "Challenge the plan", "agy", "done", 1500, kind="challenge", write=False, branch=""),
    task("1204-refunds", "build-server", "payments-api", "Partial refunds for split orders", "claude", "done", 2400, plan={"file": "docs/ROADMAP.md", "key": "P8"}),
    task("1204-search", "build-server", "storefront-web", "Typo-tolerant product search", "agy", "running", 120),
    task("1204-offline", "mac-mini", "mobile-app", "Offline cart that syncs on reconnect", "claude", "done", 5200, questions=["If a price changed while offline, keep the old price or the new one?"]),
    task("1203-sitemap", "laptop", "docs-site", "Rebuild the sitemap on publish", "agy", "done", 80000, merged=True),
    task("1203-dedupe", "build-server", "data-pipeline", "Drop duplicate order events", "claude", "done", 90000, merged=True),
]


def chat(n, host, name, title, agent, state, ago, **more):
    return {"id": n, "agent": agent, "title": title, "project": name, "path": f"/work/{name}", "state": state, "created": NOW - ago - 5000, "updated": NOW - ago, "live": True, "star": 0, "hybrid": True, "_": host, **more}


CHATS = [
    chat("webhook", "build-server", "payments-api", "Make webhook retries safe", "claude", "idle", 40, star=1),
    chat("checkout", "build-server", "storefront-web", "Speed up checkout page", "agy", "running", 20, star=2),
    chat("push", "mac-mini", "mobile-app", "Push notification opt-in", "codex", "waiting", 200),
    chat("guide", "laptop", "docs-site", "Rewrite the quick start", "claude", "idle", 7000),
]
HOSTS = [  # chip là đúng thứ `idev` báo trên từng hệ điều hành
    ("laptop", True, {"chip": "WSL2 (Ubuntu) · Intel Core Ultra 7", "cores": 16, "load": 2.1, "memGB": 32, "memFree": 58, "swapUsedGB": 0, "swapGB": 8, "diskFreeGB": 312}),
    ("build-server", False, {"chip": "AMD Ryzen 9 7950X", "cores": 32, "load": 13.4, "memGB": 128, "memFree": 64, "swapUsedGB": 0, "swapGB": 16, "diskFreeGB": 1460}),
    ("mac-mini", False, {"chip": "Apple M4 Pro", "cores": 12, "load": 3.0, "memGB": 48, "memFree": 51, "swapUsedGB": 1, "swapGB": 2, "diskFreeGB": 540}),
]
mine = lambda rows, host: [{k: v for k, v in r.items() if k != "_"} for r in rows if r["_"] == host]
BOOK = "# rev: 1\n" + "".join(f"{p['name']} {p['_']} {p['path']}\n" for p in PROJECTS) + "# group@build-server: Shop = storefront-web payments-api\n"
STATUS = [{"name": n, "ip": "local" if me else "", "self": me, "root": "/work", "info": {"ok": True, **i, "book": BOOK, "agents": ["claude", "agy"], "projects": mine(PROJECTS, n), "tasks": mine(TASKS, n)}} for n, me, i in HOSTS]

day = lambda n: time.strftime("%Y-%m-%d", time.localtime(NOW - n * D))
USE = {"payments-api": ("build-server", 1.0), "storefront-web": ("build-server", .8), "mobile-app": ("mac-mini", .55), "data-pipeline": ("build-server", .3), "docs-site": ("laptop", .14)}
SHAPE = [7, 11, 9, 15, 12, 6, 14]  # triệu token mỗi ngày, cũ trước
MODELS = [("Opus", .5, "plan"), ("Sonnet", .2, "plan"), ("gemini-4-helium", .3, "google"), ("gpt-6.2-sol", .12, "codex")]
WEEK = {"plan": 46, "google": 31, "codex": 27}  # mỗi gói một giới hạn tuần riêng
def cell(h, p, n, m, k, model, part, pay):  # đúng thứ tự cột trong media/cost.js
    load, read, out = int(m * k * part * 3e5), int(m * k * part * 6.4e6), int(m * k * part * 6e4)
    a, b, c = load * 6e-6, read * .5e-6, out * 25e-6
    return [h, p, day(6 - n), {"plan": 0, "google": 1, "codex": 2}[pay], model, 0, int(m * k * part * 60), load, read, out, 0, a + b + c, a, b, pay, 0]
CELLS = [cell(h, p, n, m, k, *x) for n, m in enumerate(SHAPE) for p, (h, k) in USE.items() for x in MODELS]
money = {w: sum(c[11] for c in CELLS if c[14] == w) for w in WEEK}
for c in CELLS: c[15] = round(WEEK[c[14]] * c[11] / money[c[14]], 5)
SESSIONS = [{"id": str(n), "host": h, "project": p, "title": t, "model": "Opus", "tokens": k * 10**6, "cost": k * .7, "plan": round(k * .7 * 46 / money["plan"], 2), "pay": "plan", "calls": k * 6, "peak": f * 1000, "to": NOW - n * 9000} for n, (h, p, t, k, f) in enumerate([
    ("build-server", "payments-api", "Make webhook retries safe", 41, 172), ("build-server", "storefront-web", "Speed up checkout page", 33, 158), ("mac-mini", "mobile-app", "Offline cart that syncs on reconnect", 21, 131)])]
find = lambda project, host, plan, say, fix, kind="waste": {"project": project, "host": host, "kind": say[:9], "pay": "plan", "n": 3, "save": plan * 2.0, "plan": plan, "sessions": [], "in": 3, "class": kind, "fix": fix, "say": say}
FINDINGS = [find("payments-api", "build-server", 4.1, "3 sessions ran past 150k tokens, and every call read all of it again", "Start a new session for the next piece of work, or press Compact between steps"),
            find("storefront-web", "build-server", 2.6, "5 sessions were picked up again after their cache had expired", "Finish a piece of work before the break, or start fresh with a short brief"),
            find("mobile-app", "mac-mini", 1.2, "A session opens with 38k tokens of rules before the first question", "Shorten CLAUDE.md and move rare rules to their own files")]
def limit(pay, agent, pool, tier, kind, pct, resets):
    span = 7 * D if kind == "weekly" else 5 * H
    return {"pay": pay, "agent": agent, "pool": pool, "tier": tier, "kind": kind, "scope": "", "pct": pct, "resets": NOW + resets, "from": NOW + resets - span, "to": NOW - 120, "idle": False, "pace": round(pct * span / (span - resets)) if kind == "weekly" else None}
COST = {"at": NOW, "days": 7, "plans": {"plan": {"name": "Claude", "agent": "Claude Code", "pool": ""}, "google": {"name": "Gemini", "agent": "Antigravity", "pool": "Gemini"}, "google2": {"name": "Antigravity Claude/GPT", "agent": "Antigravity", "pool": "Claude and GPT"}, "codex": {"name": "Codex", "agent": "Codex", "pool": ""}}, "hosts": [{"name": n, "tier": "Max 5x"} for n, *_ in HOSTS], "cells": CELLS, "since": NOW - 6 * D, "weeks": 1, "past": 0, "full": False, "guess": False, "off": [], "priced": "December 2026", "sessions": SESSIONS, "findings": FINDINGS,
        "projects": [{"host": h, "name": p, "tokens": sum(sum(c[7:10]) for c in CELLS if c[1] == p), **{w: round(sum(c[15] for c in CELLS if c[1] == p and c[14] == w), 1) for w in WEEK}, "past": 0, "cost": 1} for p, (h, _) in USE.items()],
        "limits": [limit("plan", "Claude Code", "", "Max 5x", "weekly", 46, 3 * D + 5 * H), limit("plan", "Claude Code", "", "Max 5x", "session", 71, 2 * H + 900), limit("google", "Antigravity", "Gemini", "Google AI Pro", "weekly", 31, 4 * D), limit("google", "Antigravity", "Gemini", "Google AI Pro", "session", 8, 3 * H),
                   limit("google2", "Antigravity", "Claude and GPT", "Google AI Pro", "weekly", 41, 4 * D), limit("google2", "Antigravity", "Claude and GPT", "Google AI Pro", "session", 16, 3 * H),
                   limit("codex", "Codex", "", "Plus", "weekly", 27, 4 * D + 9 * H), limit("codex", "Codex", "", "Plus", "session", 22, 1 * H + 1800)]}
extra = lambda kind, name, source, tokens, last=None, parts=(), uses=0: {"id": f"{kind}/{name}", "kind": kind, "name": name, "source": source, "off": False, "here": False, "tokens": tokens, "sessions": 34, "share": 0, "parts": list(parts), "uses": uses, "last": NOW - last * D if last is not None else 0, "suggest": last is None}
EXTRAS = {"days": 30, "sessions": 34, "enough": True, "opens": 31400, "items": [
    extra("plugin", "design-tools@design", "plugin", 2650, None, [f"s{n}" for n in range(9)]), extra("mcp", "claude.ai Calendar", "mcp", 1840), extra("plugin", "postgres@postgres", "plugin", 1120, 1, ["query", "schema"], 41),
    extra("mcp", "issue-tracker", "mcp", 960, 0, uses=63), extra("skill", "anthropic-skills:pptx", "account", 410), extra("skill", "anthropic-skills:xlsx", "account", 390), extra("skill", "anthropic-skills:docx", "account", 340), extra("skill", "release-notes", "user", 250)], "share": 0.023}
EXTRAS["tokens"] = sum(x["tokens"] for x in EXTRAS["items"] if x["suggest"])

pick = lambda i, name, now, *all_: {"id": i, "name": name, "type": "select", "currentValue": now, "options": [{"value": v, "name": n} for v, n in all_]}
OLD = """export async function onPaymentEvent(event: PaymentEvent) {
  const order = await orders.find(event.orderId)
  await ledger.credit(order.id, event.amount)
  await mailer.receipt(order)
}"""
NEW = """export async function onPaymentEvent(event: PaymentEvent) {
  const first = await events.claim(event.id)
  if (!first) return
  const order = await orders.find(event.orderId)
  await ledger.credit(order.id, event.amount)
  await mailer.receipt(order)
}"""
tool = lambda kind, title, **m: {"t": "tool", "kind": kind, "title": title, "status": "completed", "diffs": [], "at": [], "input": "", "out": "", **m}
OPEN = {"chat": mine(CHATS, "build-server")[0], "usage": {"used": 84200, "size": 200000}, "state": "idle", "queue": [], "asks": [], "steer": True, "commands": [], "hybrid": True, "cut": False,
        "agents": [{"id": "claude", "name": "Claude Code", "ready": True}, {"id": "agy", "name": "Antigravity", "ready": True}, {"id": "codex", "name": "Codex", "ready": True}],
        "autocompact": {"enabled": True, "threshold": 85, "limit": 200000, "scope": "host"},
        "options": [pick("mode", "Mode", "acceptEdits", ("acceptEdits", "Accept edits")), pick("model", "Model", "opus", ("opus", "Opus")), pick("effort", "Effort", "high", ("high", "High"))],
        "events": [
            {"t": "user", "text": "The payment provider sometimes sends the same webhook twice. Make sure an order is never credited twice."},
            tool("search", "PaymentEvent in src/"), tool("read", "src/payments/webhook.ts"),
            {"t": "say", "text": "`onPaymentEvent` credits the ledger every time it runs, so a repeated webhook credits the order again. I will claim each event ID once, before anything is written."},
            tool("edit", "webhook.ts", diffs=[{"path": "/work/payments-api/src/payments/webhook.ts", "old": OLD, "new": NEW}]),
            tool("execute", "npm test -- webhook", out="12 passed"),
            {"t": "say", "text": "Repeated webhooks are now ignored. The new test in `test/webhook.test.ts:41` sends the same event twice at once and expects one credit. It fails without the change."},
        ]}
part = lambda i, label, n, detail="": {"id": i, "label": label, "tokens": n, "color": i, "detail": detail}
CONTEXT = {"used": 84200, "size": 200000, "pct": 42.1, "exact": True, "agent": "claude", "model": "Opus", "max": 1000000, "buffer": 33000, "free": 82800, "compactions": 0, "autocompact": {"enabled": True, "threshold": 85, "limit": 200000, "scope": "host", "claudeSynced": True},
           "categories": [part("system", "System & tools", 36000), part("memory", "Memory & rules", 8200, "3 files"), part("messages", "Messages", 22000, "12 turns"), part("tools", "Tool calls & outputs", 18000, "19 calls")],
           "memoryFiles": [{"name": "CLAUDE.md", "tokens": 3400}, {"name": "AGENTS.md", "tokens": 3100}, {"name": ".claude/rules/api.md", "tokens": 1700}]}

claim = lambda key, title, got, why: {"plan": {"file": "docs/ROADMAP.md", "key": key, "title": title}, "got": got, "why": why}
CLAIMS = [
    claim("P4", "Refunds reach the customer within one day", "refuted", "The job that sends refunds is never scheduled: `src/jobs/index.ts:22` does not register it."),
    claim("P7", "Failed payments are retried three times", "refuted", "The loop stops after the first timeout, see `src/payments/retry.ts:58`."),
    claim("P2", "An order is never credited twice", "unproven", "The code looks right, but no test sends the same event twice (`src/payments/webhook.ts:14`)."),
    claim("P1", "Customers can pay by card and by bank transfer", "holds", "Both paths are covered by `test/checkout.test.ts:30`."),
    claim("P3", "Receipts are sent in the customer's language", "holds", "The locale comes from the order, see `src/mail/receipt.ts:12`."),
    claim("P5", "Every ledger change leaves an audit entry", "holds", "Written in the same transaction at `src/ledger/write.ts:44`."),
    claim("P6", "Card numbers never reach our logs", "holds", "The logger strips them at `src/log/redact.ts:9`."),
]
SHOW = {**mine(TASKS, "build-server")[0], "title": "7 finished items, checked against today's code", "file": "docs/ROADMAP.md", "check": "", "turn_list": [], "parsed": {"rows": CLAIMS, "gaps": ["No plan item covers what happens when the payment provider is down."]}}

LOAD = {n: {"state": "ok", "free": i["memFree"], "swap": i["swapUsedGB"], "moving": 0} for n, _, i in HOSTS}
DATA = {"status": STATUS, "cost": COST, "open": OPEN, "context": CONTEXT, "show": SHOW, "extras": EXTRAS, "load": LOAD, "chats": {n: mine(CHATS, n) for n, *_ in HOSTS},
        "ports": {"laptop": [{"port": 5173, "path": "/work/docs-site", "pid": 1, "inner": False, "app": "vite"}]}}

root = Path(sys.argv[1]).resolve(); root.mkdir(parents=True)

# Trang Plan: một repo thật, do chính idev-agent đọc và kiểm. Chỉ agent là giả.
home, real = root / "home", root / "home/work/payments-api"; real.mkdir(parents=True); (home / ".local/bin").mkdir(parents=True); (home / ".idev").mkdir()
env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig")}; env.pop("IDEV_IN_TASK", None)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who; f.write_text(f"""#!{sys.executable}
import json, subprocess
from pathlib import Path
f = Path({str(home)!r}) / "turns"; rows = json.loads(f.read_text()) if f.exists() else []; cmd, said = rows.pop(0) if rows else ["true", "Done."]; f.write_text(json.dumps(rows))
subprocess.run(cmd, shell=True)
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
"""); f.chmod(0o755)
run = root / "agent.py"; run.write_text(f"""import os, subprocess, sys
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
sys.dont_write_bytecode = True
l = SourceFileLoader("a", {str(Path(__file__).resolve().parents[2] / "bin/idev-agent")!r}); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
a.cage = lambda cwd: []
a.launch = lambda d, what="_run": subprocess.run([sys.executable, __file__, what, str(d)], env={{**os.environ}})
if sys.argv[1].startswith("_"): os.setpgrp = lambda: None
a.main()
""")
def idev(*a, text=""): return subprocess.run([sys.executable, str(run), a[0], str(real), *a[1:]], input=text, env=env, capture_output=True, text=True).stdout.strip()
def turns(*r): (home / "turns").write_text(json.dumps(r))
def sh(c): subprocess.run(["/bin/sh", "-ec", c], cwd=real, env=env, check=True, capture_output=True)
sh("git init -q -b main; git config --global user.name demo; git config --global user.email demo@example.com; mkdir -p docs/specs src test; echo x > src/a.js; echo x > test/a.js")
(real / "docs/specs/payments.md").write_text("# Payments\n\n## 3.1 Refunds\nA customer gets the money back within one day.\n")
(real / "docs/ROADMAP.md").write_text("""# Payments

## Checkout

- [ ] P1 Customers can pay by card and by bank transfer
  - from: docs/specs/payments.md
  - must: both methods reach the order page
    - check: `grep -q ok src/checkout.js`
- [ ] P2 An order is never credited twice
  - needs: P1
  - trust: the provider never reuses an event ID
  - must: the same event sent twice gives one credit
    - check: `grep -q ok src/webhook.js`
  - must: two events at the same moment give one credit
- [ ] P3 Receipts are sent in the customer's language
  - must: the locale comes from the order
    - check: `grep -q ok src/receipt.js`

## Refunds

- [x] P4 Refunds reach the customer within one day
  - from: docs/specs/payments.md#3-1-refunds
- [ ] P8 Partial refunds for split orders
  - needs: P4
  - must: a refund never exceeds what was paid
    - check: `grep -q ok src/refund.js`
- [ ] P9 Refund report for accounting
""")
sh("git add .; git commit -qm 0"); R = "docs/ROADMAP.md#"
def ship(ref, cmd, said="Done."):
    turns([cmd, said]); t = idev("task", "claude", "--plan", R + ref); turns(["true", "VERDICT: PASS"]); idev("review", "agy", t); idev("diff", t, "--seen"); idev("merge", t); idev("plan", "done", R + ref); sh("git add .; git commit -qm plan || true")
ship("P1", "echo ok > src/checkout.js; echo t > test/checkout.test.js")
ship("P2", "echo ok > src/webhook.js; echo t > test/webhook.test.js")
ship("P3", "echo ok > src/receipt.js; echo t > test/receipt.test.js"); sh("echo 'ok // new layout' > src/receipt.js; git add .; git commit -qm layout")
turns(["true", """CONDITION 1: FEW - one order paid by card and one by bank transfer
AT 1: test/checkout.test.js:1
BEYOND 1: a bank transfer that arrives after the order has expired
CONDITION 2: ALL - every order of 1 to 4 events, each sent once, twice or three times
AT 2: test/webhook.test.js:1"""]); idev("plan", "weigh", "agy")
turns(["echo ok > src/refund.js; echo t > test/refund.test.js", "Done."]); t = idev("task", "claude", "--plan", R + "P8"); turns(["true", "MUST 1: PASS - src/refund.js:1\nVERDICT: PASS"]); idev("review", "agy", t)
turns(["true", "The spec does not name a format.\nQUESTION: Should the report be a CSV file or a page in the admin area?"]); idev("task", "claude", "--plan", R + "P9")
(root / "data.json").write_text(json.dumps(DATA, ensure_ascii=False))
(root / "idev").write_text(f'''#!{sys.executable}
import json, os, subprocess, sys
a, data = sys.argv[1:], json.load(open({str(root / "data.json")!r}))
put = lambda x: print(json.dumps(x, ensure_ascii=False), flush=True)
if a[0] in ("status", "cost", "show", "extras"): put(data[a[0]])
elif a[0] == "hub":
    h = a[2]; put({{"ev": "hello"}}); put({{"ev": "accounts", "accounts": {{"claude": {{"in": True, "who": "team"}}, "agy": {{"in": True, "who": "team"}}, "codex": {{"in": True, "who": "team"}}}}}})
    put({{"ev": "load", **data["load"][h]}}); put({{"ev": "chats", "chats": data["chats"][h]}}); put({{"ev": "ports", "ports": [{{**p, "inner": False}} for p in data["ports"].get(h, [])]}})
    for l in sys.stdin:
        m = json.loads(l); op = m.get("op")
        put({{"id": m["id"], "ok": data[op]}} if op in ("open", "context") else {{"id": m["id"], "ok": {{"groups": [], "at": 0}} if op == "usage" else True}} if op in ("ping", "usage", "shut") else {{"id": m["id"], "error": "demo"}})
elif a[0] == "plan":
    if a[1] == "-H": a = [a[0], *a[3:]]
    sys.exit(subprocess.run([sys.executable, {str(run)!r}, "plan", {str(real)!r}, *a[2:]], env={{**os.environ, "HOME": {str(home)!r}, "GIT_CONFIG_GLOBAL": {str(home / ".gitconfig")!r}}}).returncode)
else: sys.exit("demo")
'''); (root / "idev").chmod(0o755)
