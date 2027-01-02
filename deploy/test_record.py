"""The recorder against a stand-in relay with a short chain."""

import hashlib
import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import record

COUNT = 40
BIG = str(2**64 - 1)
# Coins of four miners: several over nine segments, two with one coin, one with none.
COINS = [[segment * record.SEGMENT_SLOTS for segment in range(9)], [5], [7], []]
MINERS = [bytes([number]) * 32 for number in range(1, 5)]
OWNED = {record.address(miner): coins for miner, coins in zip(MINERS, COINS)}


class Chain:
    def __init__(self, height):
        self.headers, self.asked, self.grow, self.lose = [], [], True, True
        for _ in range(height + 1):
            self.add()

    def add(self):
        height = len(self.headers)
        previous = self.hash(height - 1) if height else bytes(32)
        header = previous + bytes(72) + height.to_bytes(8, "little") + MINERS[height % 4]
        self.headers.append(header.ljust(record.HEADER_BYTES, b"\0"))

    def hash(self, height):
        return hashlib.sha256(self.headers[height]).digest()

    def tip(self):
        height = len(self.headers) - 1
        return {"height": str(height), "hash": self.hash(height).hex(), "logSlots": 24}

    def answer(self, path):
        self.asked.append(path)
        route, _, query = path.partition("?")
        values = dict(pair.split("=") for pair in query.split("&") if pair)
        if route == "/v1/tip":
            return self.tip()
        if route == "/v1/headers":
            start = int(values["from"])
            return b"".join(self.headers[start : start + int(values["count"])])
        if route.startswith("/v1/headers/"):
            # The first time the tip is replaced before it is asked for by its hash, which is then unknown.
            if self.lose:
                self.lose = False
                return None
            return next(h for i, h in enumerate(self.headers) if self.hash(i).hex() == route.rsplit("/", 1)[1])
        if route.startswith("/v1/owners/"):
            return {"slots": [{"slotIndex": i, "value": BIG} for i in OWNED[route.split("/")[3]]]}
        # A block arrives between the first proof of the recording and the next one.
        if self.grow and any("slot-proofs" in earlier for earlier in self.asked[:-1]):
            self.grow = False
            self.add()
        return {"blockHash": self.tip()["hash"], "indices": values["indices"]}


def serve(chain):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            answer = chain.answer(self.path)
            self.send_response(404 if answer is None else 200)
            self.end_headers()
            self.wfile.write(answer if isinstance(answer, bytes) else json.dumps(answer).encode())

        def log_message(self, *arguments):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class Recording(unittest.TestCase):
    def test_a_block_in_the_middle_still_gives_files_of_one_tip(self):
        chain = Chain(60)
        server = serve(chain)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            record.record(f"http://127.0.0.1:{server.server_port}", folder, COUNT)
            about = json.loads((folder / "about.json").read_text())
            headers = (folder / "headers.bin").read_bytes()
            files = {path.stem: json.loads(path.read_text()) for path in (folder / "addresses").iterdir()}

        self.assertFalse(chain.grow or chain.lose)
        self.assertEqual(about["tip"], chain.tip())
        self.assertEqual(about["firstHeight"], "22")
        self.assertRegex(about["recordedAt"], r"^[0-9]+$")
        self.assertEqual(headers, b"".join(chain.headers[-COUNT:]))
        self.assertEqual({a["address"]: a["coins"] for a in about["addresses"]}, {k: len(v) for k, v in OWNED.items()})
        self.assertEqual(files.keys(), OWNED.keys())
        for name, answer in files.items():
            self.assertEqual([slot["value"] for slot in answer["slots"]], [BIG] * len(OWNED[name]))
            self.assertEqual({p["blockHash"] for p in answer["proofs"]} - {chain.tip()["hash"]}, set())
        # Nine segments do not fit one request.
        self.assertEqual(len(files[record.address(MINERS[0])]["proofs"]), 2)
        # The attempt that lost its tip kept nothing. The next one looks for miners down to the first block.
        # After the new block only the headers that could have been replaced are asked again.
        ranges = [path for path in chain.asked if path.startswith("/v1/headers?")]
        asked = ["from=21&count=40", "from=21&count=40", "from=0&count=21", "from=43&count=19"]
        self.assertEqual(ranges, ["/v1/headers?" + query for query in asked])

    def test_miners_are_looked_for_below_the_recorded_headers(self):
        chain = Chain(60)
        server = serve(chain)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        chosen = record.choose(f"http://127.0.0.1:{server.server_port}", chain.headers[-1])
        self.assertEqual(set(chosen), set(OWNED))

    def test_a_batch_holds_at_most_128_slots(self):
        self.assertEqual([len(batch) for batch in record.batches(range(300))], [128, 128, 44])


if __name__ == "__main__":
    unittest.main()
