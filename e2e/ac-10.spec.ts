import { expect, test } from '@playwright/test';

test('the relay refuses everything that is not a read', async ({ request }) => {
  for (const method of ['paranoid_walletSend', 'paranoid_submitTxIntent', 'paranoid_unknown']) {
    const response = await request.post(`${process.env.E2E_RELAY_URL}/rpc`, { data: { jsonrpc: '2.0', id: 1, method, params: [] } });
    expect(response.status(), method).toBe(403);
  }
});
