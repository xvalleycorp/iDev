#!/usr/bin/env python3
"""Agent giả nói Agent Client Protocol, cho các bài thử hub: trả lời bằng chính tin nhận được; tin có chữ slow thì chạy ba giây."""
import json, os, sys, threading, time
MODES = {"claude": [("default", "Manual", "Always ask before making changes"), ("acceptEdits", "Accept edits", "Automatically accept all file edits"), ("plan", "Plan", "Create a plan before making changes"), ("auto", "Auto", "Claude handles permission decisions"), ("bypassPermissions", "Bypass permissions", "Accepts all permissions")],
         "agy": [("default", "Default", "Ask before edits and commands, per your permission settings."), ("accept-edits", "Accept edits", "Approve file edits in the workspace without asking."), ("auto", "Auto", "Approve edits and safe commands; ask before irreversible actions."), ("plan", "Plan", "Plan carefully before executing a task.")]}
who, n, stop, steered = sys.argv[1], 0, threading.Event(), []
now = {"mode": "default", "model": "a", "effort": "medium"}
opts = lambda: [{"id": "mode", "name": "Mode", "type": "select", "currentValue": now["mode"], "options": [{"value": v, "name": a, "description": b} for v, a, b in MODES[who]]}, {"id": "model", "name": "Model", "type": "select", "currentValue": now["model"], "options": [{"value": "a", "name": {"claude": "Claude", "agy": "Gemini"}[who] + " Model A"}, {"value": "b", "name": "Model B"}]}, {"id": "effort", "name": "Effort", "type": "select", "currentValue": now["effort"], "options": [{"value": v, "name": v.capitalize()} for v in ("low", "medium", "high")]}]
put = lambda **m: (sys.stdout.write(json.dumps({"jsonrpc": "2.0", **m}) + "\n"), sys.stdout.flush())
say = lambda s, t: put(method="session/update", params={"sessionId": s, "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": t}}})
def turn(i, p):
    t = "".join(b.get("text", "[img]") for b in p["prompt"]); say(p["sessionId"], f"<{t}>")
    end = time.time() + (3 if "slow" in t else 0.05)
    while time.time() < end and not stop.is_set(): time.sleep(0.02)
    was = stop.is_set(); stop.clear(); put(method="session/update", params={"sessionId": p["sessionId"], "update": {"sessionUpdate": "usage_update", "used": 150000 if "long" in t else 84000, "size": 1000000 if "long" in t else 200000}}); put(id=i, result={"stopReason": "cancelled" if was else "end_turn"})
    if takes and "đoán" in t: time.sleep(0.1); guess(p["sessionId"], "Ừ,\n sửa đi", "câu thứ hai")
guess = lambda s, *t: put(method="session/update", params={"sessionId": s, "update": {"sessionUpdate": "prompt_suggestions_update", "suggestions": [{"prompt": [{"type": "text", "text": x}]} for x in t]}})
takes = False
for l in sys.stdin:
    d = json.loads(l); m, i, p = d.get("method"), d.get("id"), d.get("params") or {}
    if os.environ.get("IDEV_HOME"): open(os.environ["IDEV_HOME"] + "/fake.log", "a").write(json.dumps([who, m, p], ensure_ascii=False) + "\n")  # để bài thử xem hub đã gửi gì
    if m == "initialize": takes = who == "claude" and "promptSuggestions" in (p["clientCapabilities"].get("session") or {}); put(id=i, result={"agentCapabilities": {}, **({"_meta": {"steering": {"supported": True}}} if who == "claude" else {})})
    elif m == "session/new": n += 1; put(id=i, result={"sessionId": f"s{n}", "configOptions": opts()})
    elif m == "session/prompt": threading.Thread(target=turn, args=(i, p), daemon=True).start()
    elif m == "session/set_config_option": now[p["configId"]] = p["value"]; put(id=i, result={"configOptions": opts()})
    elif m == "session/cancel": stop.set()
    elif m == "_session/steering": say(p["sessionId"], "{" + p["prompt"][0]["text"] + "}"); put(id=i, result={"outcome": "injected"})
    elif i: put(id=i, result={})
