#!/usr/bin/env python3
"""Cho dự án nháp của plan-demo.py một hub thật với agent giả: python3 waiting-demo.py THƯ_MỤC. In ra tên dịch vụ launchd phải gỡ sau khi thử."""
import hashlib, os, sys, tempfile
from pathlib import Path
old, here = Path(sys.argv[1]).resolve() / "idev", Path(__file__).resolve()
base = Path(tempfile.mkdtemp(dir="/private/tmp", prefix="thu-hub-")) / "h"  # ngắn, vì socket của macOS giới hạn độ dài đường dẫn
base.mkdir()
plan = old.with_name("idev-plan")
if not plan.exists():
    old.rename(plan)
old.write_text(f"""#!{sys.executable}
import os, sys
a = sys.argv[1:]
if "air" not in a and a[:1] in (["hub"], ["plan"]):
    if os.path.exists({str(old.with_name("down"))!r}):  # máy kia chưa lên
        sys.exit("ssh: connect to host m1 port 22: Operation timed out")
if a[:1] == ["hub"] and "air" not in a:
    os.execve({str(here.parents[2] / "bin/idev-hub")!r}, ["idev-hub", "bridge"], {{**os.environ, "IDEV_HOME": {str(base)!r}, "IDEV_FAKE_ACP": {str(here.with_name("fake-acp.py"))!r}}})
os.execv({str(plan)!r}, [{str(plan)!r}, *a])
""")
old.chmod(0o755)
label = "vn.idev.hub." + hashlib.sha256(str(base).encode()).hexdigest()[:6]
old.with_name("label").write_text(label)
print(label, base.parent)
