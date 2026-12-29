import https from 'node:https';

import { neonConfig } from '@neondatabase/serverless';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ws from 'ws';
import { createDb, describeDbError } from './client';

describe('createDb', () => {
  it('survives an idle-client error on the pool instead of crashing the process', () => {
    // No query is issued, so no connection is attempted.
    const db = createDb('postgresql://user:pass@localhost:5432/db');
    const pool = db.$client;
    expect(pool.listenerCount('error')).toBeGreaterThan(0);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // An EventEmitter with no 'error' listener throws here — that throw is
    // what became an uncaught exception in prod.
    expect(() => pool.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Connection terminated unexpectedly'));
    warn.mockRestore();
  });
});

describe('WebSocket constructor', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function constructorWith(flag: string | undefined) {
    vi.stubEnv('NODE_USE_ENV_PROXY', flag);
    vi.resetModules();
    await import('./client');
    const { neonConfig: fresh } = await import('@neondatabase/serverless');
    return fresh.webSocketConstructor;
  }

  it('is plain ws unless Node env-proxy support is on', async () => {
    expect(neonConfig.webSocketConstructor).toBe(ws);
    expect(await constructorWith(undefined)).toBe(ws);
  });

  it('goes through the global https agent when NODE_USE_ENV_PROXY=1', async () => {
    const Ctor = (await constructorWith('1')) as unknown as typeof ws;
    expect(Ctor).not.toBe(ws);

    const addRequest = vi
      .spyOn(https.globalAgent as unknown as { addRequest: () => void }, 'addRequest')
      .mockImplementation(() => {});
    const socket = new Ctor('wss://db.invalid/v2');
    socket.on('error', () => {});
    expect(addRequest).toHaveBeenCalledOnce();
    socket.terminate();
    addRequest.mockRestore();
  });
});

describe('describeDbError', () => {
  it('includes the driver message drizzle hides in .cause', () => {
    const driver = new Error('Connection terminated unexpectedly');
    const wrapped = new Error('Failed query: select 1', { cause: driver });
    expect(describeDbError(wrapped)).toBe(
      'Failed query: select 1 — caused by: Connection terminated unexpectedly',
    );
  });

  it('handles non-Error values and plain errors', () => {
    expect(describeDbError('boom')).toBe('boom');
    expect(describeDbError(new Error('x'))).toBe('x');
  });

  it('stops on a cyclic cause chain', () => {
    const a = new Error('a');
    const b = new Error('b', { cause: a });
    (a as Error & { cause?: unknown }).cause = b;
    expect(describeDbError(a).split(' — caused by: ')).toHaveLength(5);
  });
});
