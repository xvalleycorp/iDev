#!/usr/bin/env python3
"""Dựng spec từ mã cho dự án nháp do plan-demo.py tạo, có điều lạ và điều đã đổi: python3 built-demo.py THƯ_MỤC"""
import json, os, subprocess, sys
from pathlib import Path
root = Path(sys.argv[1]).resolve(); home = root / "home"; p = home / "Labs/dat-lich"
env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig")}; env.pop("IDEV_IN_TASK", None)
def idev(*a):
    r = subprocess.run([sys.executable, str(root / "agent.py"), a[0], str(p), *a[1:]], env=env, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout
sh = lambda c: subprocess.run(["/bin/sh", "-ec", c], cwd=p, env=env, check=True, capture_output=True)
(p / "src/coc.js").write_text("".join(f"// dòng {n}\n" for n in range(1, 61))); (p / "src/nhac.js").write_text("".join(f"// dòng {n}\n" for n in range(1, 41))); (p / "src/ho-so.js").write_text("".join(f"// dòng {n}\n" for n in range(1, 41)))
sh("git add src; git commit -qm 'dat coc, nhac lich, ho so'")
(home / "turns").write_text(json.dumps([["true", """AREA: Đặt cọc và hoàn tiền
WHAT: Khách trả cọc để giữ lịch, và được hoàn khi huỷ sớm.
PATHS: src/coc.js
AREA: Hồ sơ khám
WHAT: Ai xem và sửa được hồ sơ của khách.
PATHS: src/ho-so.js
AREA: Nhắc lịch
WHAT: Tin nhắn trước giờ khám.
PATHS: src/nhac.js"""], ["true", """PART: Giữ lịch
DOES: Khách trả cọc 100.000 đồng thì khung giờ được giữ trong 15 phút.
AT: src/coc.js:12
DOES: Khách đã huỷ ba lần trong tháng thì phải trả cọc gấp đôi.
AT: src/coc.js:20
AT: src/ho-so.js:7
ODD: HIGH - Mức cọc gấp đôi chỉ áp ở máy chủ, màn hình đặt lịch vẫn hiện 100.000 đồng. Khách thấy một giá và bị trừ giá khác, có đúng ý không?
PART: Hoàn tiền
DOES: Khách huỷ trước giờ khám 24 giờ thì được hoàn đủ tiền cọc.
AT: src/coc.js:31
DOES: Trang xác nhận ghi giờ theo múi giờ của máy chủ.
AT: src/ho-so.js:21
ODD: LOW - Phần lớn trang khác ghi giờ Việt Nam. Có phải cố ý không?
DOES: Tiền hoàn về trong ngày.
AT: src/ho-so.js:30"""], ["true", """ITEM 1: AGREE - đúng
ITEM 2: AGREE - đúng
ITEM 3: AGREE - đúng
ITEM 4: AGREE - đúng
ITEM 5: DISAGREE - mã chỉ gửi yêu cầu hoàn, không biết bao giờ tiền về"""], ["true", "ITEM 5: KEEP - có hẹn giờ trong ngày"]]))
print(idev("plan", "built", "read", "1")); F = "docs/specs/built/dat-coc-va-hoan-tien.md"
print(idev("plan", "built", "fine", F + "#B3")); sh("git add docs; git commit -qm spec; sed -i '' '31s/dòng/giờ/' src/coc.js; git commit -qam 'sua man hinh huy'")
(home / "turns").write_text(json.dumps([["true", "ITEM B1: SAME\nITEM B2: SAME\nITEM B3: CHANGED - Khách huỷ trước giờ khám 12 giờ thì được hoàn đủ tiền cọc.\nAT: src/coc.js:31"], ["true", "ITEM 1: AGREE\nITEM 2: AGREE\nITEM 3: AGREE - đúng là 12"]]))
print(idev("plan", "built", "read", "dat-coc-va-hoan-tien"))
