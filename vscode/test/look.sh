#!/bin/bash
# Thử giao diện trên dự án nháp, trong một VS Code riêng: look.sh <plan|now|built|deliver|cost|waiting|audit|shots|lang> THƯ_MỤC_RA. Ảnh chụp nằm trong THƯ_MỤC_RA.
set -u; which=$1 out=$2 here=$(cd "$(dirname "$0")" && pwd) label="" base=""
rm -rf "$out"; mkdir -p "$out"; demo=$out/demo
if [ "$which" = shots ]; then python3 "$here/shots-demo.py" "$demo" || exit 1; elif [ "$which" = deliver ]; then python3 "$here/deliver-demo.py" "$demo" >/dev/null || exit 1; else python3 "$here/plan-demo.py" "$demo" >/dev/null || exit 1; fi
[ "$which" = cost ] && { python3 "$here/cost-demo.py" "$demo" || exit 1; }
[ "$which" = now ] && { python3 "$here/now-demo.py" "$demo" >/dev/null || exit 1; }
[ "$which" = built ] && { python3 "$here/built-demo.py" "$demo" >/dev/null || exit 1; }
[ "$which" = audit ] && { python3 "$here/audit-demo.py" "$demo" || exit 1; }
[ "$which" = waiting ] && read -r label base < <(python3 "$here/waiting-demo.py" "$demo")
IDEV_TEST_IDEV=$demo/idev node "$here/look.js" "$which" "$out" >"$out/look.out" 2>&1 &
for _ in $(seq 240); do grep -q '^END' "$out/$which.log" 2>/dev/null && break; sleep 1; done
sleep 1; pkill -f "user-data-dir $out/user"; [ -n "$label" ] && { launchctl bootout "gui/$(id -u)/$label"; sleep 1; case "$base" in /private/tmp/thu-hub-*) rm -rf "$base";; esac; }
cat "$out/$which.log" 2>/dev/null || cat "$out/look.out"; echo LOOK-DONE
