#!/usr/bin/env python3
"""Thêm lịch sử nháp của Claude Code vào dự án nháp do plan-demo.py dựng: python3 cost-demo.py THƯ_MỤC"""
import json as J, sys, time
from pathlib import Path


class json:  # Claude Code ghi JSON không có khoảng trắng
    dumps = staticmethod(lambda x, **_: J.dumps(x, separators=(",", ":"), ensure_ascii=False))


home = Path(sys.argv[1]).resolve() / "home"; p = home / "Labs/dat-lich"
# Lịch sử nháp của Claude Code: phiên dài dần, phiên quay lại sau khi cache hết hạn, subagent, phiên trả bằng API key, model tự chạy
NOW = time.time(); RESET = int(NOW // 3600 * 3600 + 2 * 86400)


def call(s, n, ago, model, fresh, load, read, out, side=False, cwd=p):
    return json.dumps({"type": "assistant", "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(NOW - ago)), "cwd": str(cwd), "sessionId": s, "isSidechain": side,
                       "message": {"id": f"msg-{s}-{n}", "model": model, "usage": {"input_tokens": fresh, "cache_creation_input_tokens": load, "cache_creation": {"ephemeral_1h_input_tokens": load}, "cache_read_input_tokens": read, "output_tokens": out}}})


way = lambda s, *how: [json.dumps({"type": "api-request-route", "provider": "customEndpoint" if h == "token" else "anthropic", "credential": h, "sessionId": s}, separators=(",", ":")) for h in how]
log = home / ".claude/projects/x"
(log / "sub/subagents").mkdir(parents=True)
put = lambda name, *rows: (log / name).write_text("\n".join(rows) + "\n")
put("a.jsonl", json.dumps({"type": "ai-title", "sessionId": "phien-a", "aiTitle": "Đặt lịch theo bác sĩ"}, separators=(",", ":")), *way("phien-a", "login"), *(call("phien-a", n, 86400 * 9 - n * 7000, "claude-opus-5-5", 5, 60000 if n % 20 == 0 else 4000, 40000 + n * 3000, 2500) for n in range(100)))
put("b.jsonl", *way("phien-b", "login"), call("phien-b", 0, 90000, "claude-opus-4-8", 5, 140000, 0, 900), call("phien-b", 1, 80000, "claude-opus-4-8", 5, 150000, 0, 4000), call("phien-b", 1, 80000, "claude-opus-4-8", 5, 150000, 0, 9000))
put("sub/subagents/c.jsonl", *(call("phien-a", 1000 + n, 50000 - n * 60, "claude-fable-5-2", 5, 30000, 60000, 3000, True) for n in range(20)))
put("d.jsonl", *way("phien-d", "key"), *(call("phien-d", n, 70000 - n * 60, "claude-opus-5-6", 5, 20000, 50000, 2000) for n in range(9)))
put("e.jsonl", *way("phien-e", "login", "key"), *(call("phien-e", n, 60000 - n * 60, "claude-opus-5-6", 5, 9000, 30000, 1000) for n in range(9)))
put("f.jsonl", *way("phien-f", "token"), *(call("phien-f", n, 40000 - n * 60, "qwen4-35b", 30000, 0, 0, 1000) for n in range(9)))
iso = lambda t: time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(t))
(home / ".claude.json").write_text(json.dumps({"oauthAccount": {"accountUuid": "nhap", "organizationRateLimitTier": "default_claude_max_5x"}, "cachedUsageUtilization": {"accountUuid": "nhap", "fetchedAtMs": (NOW - 240) * 1000, "utilization": {"limits": [
    {"kind": "session", "group": "session", "percent": 12, "resets_at": iso(NOW + 7200), "scope": None}, {"kind": "weekly_all", "group": "weekly", "percent": 41, "percent_precise": 40.6, "resets_at": iso(RESET), "scope": None},
    {"kind": "weekly_scoped", "group": "weekly", "percent": 18, "resets_at": iso(RESET), "scope": {"model": {"display_name": "Fable"}}}]}}}))

# Lệnh idev giả của plan-demo.py không biết `cost`: bọc nó lại, gọi idev-cost thật qua đủ các bước.
old, real = Path(sys.argv[1]).resolve() / "idev", Path(__file__).resolve().parents[2] / "bin/idev-cost"
if not (old.with_name("idev-plan")).exists():
    old.rename(old.with_name("idev-plan"))
old.write_text(f"""#!{sys.executable}
import json, os, subprocess, sys, tempfile
a, env = sys.argv[1:], {{**os.environ, "HOME": {str(home)!r}, "IDEV_HOME": {str(home / ".idev")!r}}}
if a[:1] != ["cost"]:
    os.execv({str(old.with_name("idev-plan"))!r}, [{str(old.with_name("idev-plan"))!r}, *a])
run = lambda *x, say="": subprocess.run([sys.executable, {str(real)!r}, *x], env=env, input=say, capture_output=True, text=True, check=True).stdout
days = next(("0" if x == "week" else x for x in a if x == "week" or x.isdigit()), "0")
only = next((x for n, x in enumerate(a) if n and x[0] != "-" and x != "week" and not x.isdigit() and a[n - 1] != "-H"), "")
with tempfile.TemporaryDirectory() as t:
    open(t + "/ids", "w").write(run("ids", "m1", days)); run("share", t + "/ids")
    open(t + "/m1", "w").write(run("report", "m1", days, say=open(t + "/ids.drop").read()))
    print(run("merge", only, *(["--json"] if "--json" in a else []), t + "/m1"), end="")
""")
old.chmod(0o755)
