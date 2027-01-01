import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  JsonRpcTransport,
  ProtocolError,
  RpcError,
  StateChangedError,
  type JsonRpcOptions,
} from '../../src/modules/sdk/index';

/** The interface of @parano1d/sdk 0.1.1, copied: the package is not a dependency. */
interface UpstreamTransport {
  call(method: string, params: readonly unknown[], options?: { signal?: AbortSignal }): Promise<unknown>;
}

const URL_OK = 'https://node.example/rpc';
const answer = (result: string, id = '1') => `{"jsonrpc":"2.0","id":"${id}",${result}}`;
const transport = (body: BodyInit, options: JsonRpcOptions = {}): UpstreamTransport =>
  new JsonRpcTransport(URL_OK, { fetch: async () => new Response(body), ...options });
const call = (body: BodyInit, options?: JsonRpcOptions) => transport(body, options).call('paranoid_getSlot', [1]);

/** A server that never answers: only the signal ends the call. */
const silent: typeof fetch = (_, init) =>
  new Promise((_resolve, reject) => {
    const signal = init!.signal!;
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason));
  });

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe.each([
  ['with the source of a number', false],
  ['without it, as in Node.js 20', true],
])('numbers, %s', (_, old) => {
  const engine = () => {
    if (!old) return;
    const parse = JSON.parse;
    vi.spyOn(JSON, 'parse').mockImplementation((text, reviver) =>
      parse(text, reviver && ((key, value) => reviver.call(undefined, key, value))),
    );
  };

  test('large integers are exact, safe ones stay numbers', async () => {
    engine();
    const result = await call(
      answer(`"result":{"a":9007199254740993,"b":[18446744073709551615, -9007199254740993, 9007199254740992],
        "c":9007199254740991,"d":-7,"e":1.5,"f":1e300,"g":18446744073709551615.5,"h":null,"i":true}`),
    );
    expect(result).toEqual({
      a: 9007199254740993n,
      b: [18446744073709551615n, -9007199254740993n, 9007199254740992n],
      c: 9007199254740991,
      d: -7,
      e: 1.5,
      f: 1e300,
      g: 18446744073709552000,
      h: null,
      i: true,
    });
  });

  test('strings and keys are not touched', async () => {
    engine();
    const result = {
      '18446744073709551615': '18446744073709551615',
      quoted: 'a "9007199254740993": 9007199254740993 \\',
      n: 'n12',
      s: '',
      ['__proto__x']: 's',
    };
    const text = `"result":{"big":18446744073709551615,${JSON.stringify(result).slice(1)}`;
    expect(await call(answer(text))).toEqual({ ...result, big: 18446744073709551615n });
  });

  test('text that is not JSON stays an error', async () => {
    engine();
    for (const result of ['"result":09007199254740993', '"result":{9007199254740993:1}']) {
      await expect(call(answer(result))).rejects.toThrow(ProtocolError);
    }
  });
});

test('a request carries the method, the params and a new string id', async () => {
  const sent: unknown[] = [];
  const rpc = new JsonRpcTransport('http://127.0.0.1:1234', {
    fetch: async (_, init) => {
      const request = JSON.parse(init!.body as string) as { id: string };
      sent.push(request);
      return new Response(answer('"result":1', request.id));
    },
  });
  await rpc.call('paranoid_getSlot', [5]);
  await rpc.call('paranoid_getSlot', [6]);
  expect(sent).toEqual([
    { jsonrpc: '2.0', id: '1', method: 'paranoid_getSlot', params: [5] },
    { jsonrpc: '2.0', id: '2', method: 'paranoid_getSlot', params: [6] },
  ]);
});

test('only HTTPS or loopback HTTP, only paranoid_ methods, only sane limits', async () => {
  for (const url of ['http://localhost:1', 'http://[::1]:1', URL_OK]) new JsonRpcTransport(url);
  for (const url of ['http://node.example', 'http://127.0.0.1.example', 'ws://localhost', 'https://u:p@node.example']) {
    expect(() => new JsonRpcTransport(url)).toThrow(TypeError);
  }
  expect(() => new JsonRpcTransport(URL_OK, { timeoutMs: 0 })).toThrow(RangeError);
  expect(() => new JsonRpcTransport(URL_OK, { maxResponseBytes: 1.5 })).toThrow(RangeError);
  for (const method of ['eth_call', 'paranoid_', 'paranoid_1', 'paranoid_a b']) {
    await expect(transport('').call(method, [])).rejects.toThrow(TypeError);
  }
});

test('errors of the node', async () => {
  const changed = call(answer('"error":{"code":-32041,"message":"changed","data":18446744073709551615}'));
  await expect(changed).rejects.toBeInstanceOf(StateChangedError);
  await expect(changed).rejects.toMatchObject({ code: -32041, data: 18446744073709551615n });
  const other = await call(answer('"error":{"code":-32000,"message":"no"}')).catch((error: unknown) => error);
  expect(other).toBeInstanceOf(RpcError);
  expect(other).not.toBeInstanceOf(StateChangedError);
});

test.each([
  ['a foreign id', answer('"result":1', '2')],
  ['a numeric id', '{"jsonrpc":"2.0","id":1,"result":1}'],
  ['both result and error', answer('"result":1,"error":null')],
  ['neither', '{"jsonrpc":"2.0","id":"1"}'],
  ['a broken error', answer('"error":{"code":"1"}')],
  ['an array', '[]'],
  ['not JSON', '<html>'],
  ['not UTF-8', new Uint8Array([0x22, 0xff, 0x22])],
])('refuses %s', async (_, body) => {
  await expect(call(body)).rejects.toThrow(ProtocolError);
});

test('refuses an HTTP failure', async () => {
  const rpc = new JsonRpcTransport(URL_OK, { fetch: async () => new Response('', { status: 502 }) });
  await expect(rpc.call('paranoid_getSlot', [])).rejects.toThrow('RPC HTTP 502');
});

test('the byte limit counts the whole body', async () => {
  const body = answer('"result":"é"');
  const bytes = new TextEncoder().encode(body);
  const split = () =>
    new ReadableStream<Uint8Array>({
      start(stream) {
        for (const byte of bytes) stream.enqueue(Uint8Array.of(byte));
        stream.close();
      },
    });
  expect(await call(split(), { maxResponseBytes: bytes.length })).toBe('é');
  await expect(call(split(), { maxResponseBytes: bytes.length - 1 })).rejects.toThrow('byte limit');
});

test('the caller cancels, before or during the call', async () => {
  const rpc = new JsonRpcTransport(URL_OK, { fetch: silent });
  const reason = new Error('stop');
  await expect(rpc.call('paranoid_getSlot', [], { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
  const controller = new AbortController();
  const pending = rpc.call('paranoid_getSlot', [], { signal: controller.signal });
  controller.abort(reason);
  await expect(pending).rejects.toBe(reason);
});

test('a silent server times out', async () => {
  vi.useFakeTimers();
  const rpc = new JsonRpcTransport(URL_OK, { fetch: silent, timeoutMs: 1000 });
  const failed = expect(rpc.call('paranoid_getSlot', [])).rejects.toThrow('RPC timed out');
  await vi.advanceTimersByTimeAsync(1000);
  await failed;
});
