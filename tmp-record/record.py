#!/usr/bin/env python3
"""Records raw answers of a synced Parano1d node for tests. Only reads; needs nothing but Python 3.

Run next to the node: python3 record.py [http://127.0.0.1:9601] [out folder]
"""
import gzip, json, pathlib, sys, time, urllib.request

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:9601"
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "node-answers")
COUNT = 2880 + 36


def ask(method, *params):
    """The answer as text: numbers above 2^53 stay as the node wrote them."""
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "paranoid_" + method, "params": params}).encode()
    request = urllib.request.Request(URL, body, {"content-type": "application/json"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        return answer.read().decode()


def save(name, text):
    (OUT / f"{name}.json").write_text(text)


def address(raw):
    """bech32m with the prefix `o`"""
    bits = int.from_bytes(raw, "big") << 4
    words = [bits >> 5 * (51 - i) & 31 for i in range(52)]

    def polymod(values):
        c = 1
        for v in values:
            top = c >> 25
            c = (c & 0x1FFFFFF) << 5 ^ v
            for i, g in enumerate((0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3)):
                c ^= g if top >> i & 1 else 0
        return c

    check = polymod([ord("o") >> 5, 0, ord("o") & 31] + words + [0] * 6) ^ 0x2BC830A3
    return "o1" + "".join("qpzry9x8gf2tvdw0s3jn54khce6mua7l"[w] for w in words + [check >> 5 * (5 - i) & 31 for i in range(6)])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    info = ask("getChainInfo")
    save("chain-info", info)
    save("history-step-terminal", ask("getHistoryStepTerminal"))
    save("chain-info-after-terminal", ask("getChainInfo"))
    tip = json.loads(info)["result"]["height"]
    headers, miners = [], []
    for height in range(tip - COUNT + 1, tip + 1):
        header = bytes.fromhex(json.loads(ask("getHeaderByHeight", height))["result"])
        assert len(header) == 212 and int.from_bytes(header[104:112], "little") == height, height
        headers.append(header)
        if header[112:144] not in miners:
            miners.append(header[112:144])
    (OUT / "headers.bin.gz").write_bytes(gzip.compress(b"".join(headers), mtime=0))

    # the owner of the fewest coins, but of two at least: the answer stays small
    found = []
    for miner in miners[:40]:
        text = ask("getSlotsByOwner", address(miner))
        slots = [s["slot_index"] for s in json.loads(text).get("result") or [] if not s["empty"]]
        if len(slots) >= 2:
            found.append((len(slots), address(miner), text, slots))
    size, owner, text, slots = min(found, key=lambda f: f[0])
    save("slots-by-owner", text)
    indices = sorted(slots)[:3]
    save("chain-info-before-proof", ask("getChainInfo"))
    save("slot-proof", ask("getSlotProof", indices))  # the release 2.1.0 has no such call: then the error is saved
    about = {"recorded": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "first_height": tip - COUNT + 1,
             "last_height": tip, "owner": owner, "coins_of_owner": size, "proof_indices": indices}
    save("about", json.dumps(about, indent=1))
    print(json.dumps(about))


if __name__ == "__main__":
    main()
