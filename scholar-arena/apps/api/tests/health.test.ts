import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
async function withServer(connected: boolean, check: (url: string) => Promise<void>) {
  const server = createApp(() => connected).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try { await check(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())); }
}
test('health distinguishes database readiness from API availability', async () => {
  for (const connected of [true, false]) await withServer(connected, async url => {
    const response = await fetch(`${url}/api/health`);
    assert.equal(response.status, connected ? 200 : 503);
    assert.equal((await response.json()).database, connected ? 'connected' : 'disconnected');
  });
});
test('unimplemented endpoints do not report success', async () => {
  await withServer(true, async url => {
    const response = await fetch(`${url}/api/courses`);
    assert.equal(response.status, 404);
  });
});
