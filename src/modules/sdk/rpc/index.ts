// JSON-RPC to a Parano1d node. Behaves as `JsonRpcTransport` of @parano1d/sdk 0.1.1, but keeps large integers exact.
import { parseJson } from './json';

export interface CallOptions {
  signal?: AbortSignal;
}

export interface RpcTransport {
  call(method: string, params: readonly unknown[], options?: CallOptions): Promise<unknown>;
}

/** The node answered with an error. */
export class RpcError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.data = data;
  }
}

/** Error -32041: the state of the node changed, so read it again and repeat the request. */
export class StateChangedError extends RpcError {
  constructor(message: string, data?: unknown) {
    super(-32041, message, data);
    this.name = 'StateChangedError';
  }
}

/** The answer is not a usable JSON-RPC answer. */
export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProtocolError';
  }
}

export interface JsonRpcOptions {
  fetch?: typeof globalThis.fetch;
  /** For the whole call, the body included. 30 seconds by default. */
  timeoutMs?: number;
  /** 8 MiB by default. */
  maxResponseBytes?: number;
  headers?: HeadersInit;
}

export class JsonRpcTransport implements RpcTransport {
  readonly url: string;
  private nextId = 0n;
  private readonly fetcher: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly headers: Headers;

  constructor(url: string | URL, options: JsonRpcOptions = {}) {
    const parsed = new URL(url);
    const loopback = /^(localhost|\[::1\]|127(\.\d{1,3}){3})$/.test(parsed.hostname);
    const secure = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && loopback);
    if (!secure || parsed.username || parsed.password) {
      throw new TypeError('Use HTTPS, or loopback HTTP for a local node');
    }
    this.url = parsed.href;
    this.fetcher = (options.fetch ?? globalThis.fetch).bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxResponseBytes = options.maxResponseBytes ?? 8 * 1024 * 1024;
    for (const limit of [this.timeoutMs, this.maxResponseBytes]) {
      if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid transport resource limits');
    }
    this.headers = new Headers(options.headers);
    this.headers.set('Content-Type', 'application/json');
    this.headers.set('Accept', 'application/json');
  }

  /** Integers in the result that a `number` cannot hold exactly are `bigint`. */
  async call(method: string, params: readonly unknown[], options: CallOptions = {}): Promise<unknown> {
    if (!/^paranoid_[A-Za-z][A-Za-z0-9]*$/.test(method)) throw new TypeError('Invalid RPC method');
    const id = (++this.nextId).toString();
    const controller = new AbortController();
    const cancel = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) cancel();
    else options.signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => controller.abort(new Error('RPC timed out')), this.timeoutMs);
    try {
      const response = await this.fetcher(this.url, {
        method: 'POST',
        headers: this.headers,
        credentials: 'omit',
        redirect: 'error',
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: controller.signal,
      });
      if (!response.ok) throw new ProtocolError(`RPC HTTP ${response.status}`);
      return resultOf(await this.read(response), id);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', cancel);
    }
  }

  private async read(response: Response): Promise<string> {
    if (!response.body) throw new ProtocolError('Empty RPC response');
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let length = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > this.maxResponseBytes) {
        await reader.cancel();
        throw new ProtocolError('RPC response exceeds its byte limit');
      }
      text += decode(decoder, value);
    }
    return text + decode(decoder);
  }
}

function decode(decoder: TextDecoder, bytes?: Uint8Array): string {
  try {
    return decoder.decode(bytes, { stream: bytes !== undefined });
  } catch {
    throw new ProtocolError('Invalid JSON RPC response');
  }
}

function resultOf(text: string, id: string): unknown {
  let envelope: unknown;
  try {
    envelope = parseJson(text);
  } catch {
    throw new ProtocolError('Invalid JSON RPC response');
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new ProtocolError('Invalid RPC envelope');
  }
  const answer = envelope as { jsonrpc?: unknown; id?: unknown; result?: unknown; error?: unknown };
  if (answer.jsonrpc !== '2.0' || answer.id !== id || 'error' in answer === 'result' in answer) {
    throw new ProtocolError('RPC envelope does not match its request');
  }
  if (!('error' in answer)) return answer.result;
  const error = answer.error as { code?: unknown; message?: unknown; data?: unknown } | null;
  if (!error || !Number.isSafeInteger(error.code) || typeof error.message !== 'string') {
    throw new ProtocolError('Invalid RPC error');
  }
  if (error.code === -32041) throw new StateChangedError(error.message, error.data);
  throw new RpcError(error.code as number, error.message, error.data);
}
