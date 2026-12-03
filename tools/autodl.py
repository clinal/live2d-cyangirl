"""AutoDL power control via the developer API.

Token: console -> 设置 -> 开发者Token (passed as $AUTODL_TOKEN, never committed).
Instance: $AUTODL_INSTANCE, e.g. pro-79632cc17541.

usage:
  AUTODL_TOKEN=... AUTODL_INSTANCE=pro-... python tools/autodl.py list
  ... status | power_on | power_off | balance
"""
import json
import os
import sys
import urllib.request

BASE = "https://api.autodl.com"
TOKEN = os.environ.get("AUTODL_TOKEN", "")
INSTANCE = os.environ.get("AUTODL_INSTANCE", "")


def call(path, body=None, method="POST"):
    data = json.dumps(body or {}).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Authorization": TOKEN, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def instances():
    r = call("/api/v1/dev/instance/pro/list", {"page_index": 1, "page_size": 20})
    return (r.get("data") or {}).get("list", [])


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd == "balance":
        d = call("/api/v1/dev/wallet/balance")["data"]
        print(f"assets ¥{d['assets']/1000:.2f}  accumulated ¥{d['accumulate']/1000:.2f}")
    elif cmd == "list":
        for it in instances():
            print(it["uuid"], it["status"], it.get("region_name"), it.get("charge_type"),
                  it.get("req_gpu_amount"), "cards")
    elif cmd == "status":
        print(call("/api/v1/dev/instance/pro/status", {"instance_uuid": INSTANCE}))
    elif cmd == "power_on":
        print(call("/api/v1/dev/instance/pro/power_on",
                   {"instance_uuid": INSTANCE, "payload": "gpu", "start_command": "sleep 1"}))
    elif cmd == "power_off":
        print(call("/api/v1/dev/instance/pro/power_off", {"instance_uuid": INSTANCE}))
    else:
        print(__doc__)
        sys.exit(2)


if __name__ == "__main__":
    main()
