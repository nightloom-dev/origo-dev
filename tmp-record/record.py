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


def result(text):
    return json.loads(text).get("result")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tip = result(ask("getChainInfo"))["height"]
    miners = []
    for height in range(tip - 400, tip + 1):
        miner = bytes.fromhex(result(ask("getHeaderByHeight", height)))[112:144]
        if miner not in miners:
            miners.append(miner)
    # the owner of the fewest coins, but of two at least: the answer stays small
    found = []
    for miner in miners[:60]:
        slots = [s["slot_index"] for s in result(ask("getSlotsByOwner", address(miner))) or [] if not s["empty"]]
        if len(slots) >= 2:
            found.append((len(slots), address(miner), sorted(slots)))
    size, owner, slots = min(found)
    taken = slots[:3]
    empty = next(i for i in range(taken[0] + 1, taken[0] + 5000) if (result(ask("getSlot", i)) or {}).get("empty"))

    # Everything against one tip: a new block in between, and it starts again.
    for attempt in range(40):
        before = ask("getChainInfo")
        answers = {
            "chain-info": before,
            "slots-by-owner": ask("getSlotsByOwner", owner),
            "slot-proof": ask("getSlotProof", taken),
            "slot-proof-empty": ask("getSlotProof", [empty]),
            "slot-proof-mixed": ask("getSlotProof", sorted([*taken, empty])),
            "slot-empty": ask("getSlot", empty),
            "history-step-terminal": ask("getHistoryStepTerminal"),
        }
        if result(before)["height"] == result(ask("getChainInfo"))["height"]:
            break
        time.sleep(2)
    else:
        sys.exit("the tip moved on every attempt")
    for name, text in answers.items():
        save(name, text)
    tip = result(before)["height"]
    headers = []
    for height in range(tip - COUNT + 1, tip + 1):
        header = bytes.fromhex(result(ask("getHeaderByHeight", height)))
        assert len(header) == 212 and int.from_bytes(header[104:112], "little") == height, height
        headers.append(header)
    (OUT / "headers.bin.gz").write_bytes(gzip.compress(b"".join(headers), mtime=0))
    about = {"recorded": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "first_height": tip - COUNT + 1,
             "last_height": tip, "owner": owner, "coins_of_owner": size, "proof_indices": taken, "empty_index": empty}
    save("about", json.dumps(about, indent=1))
    print(json.dumps(about))
    for name, text in answers.items():
        print(name, len(text), text[:300])


if __name__ == "__main__":
    main()
