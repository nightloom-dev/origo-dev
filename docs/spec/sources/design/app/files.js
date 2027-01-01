// A file the reader gives. It is recognized by what is in it and read on this device.
// Answers where to go, or why the page cannot use it.

import { given } from './screens/proof.js';
import { contractAt, receipts } from './server.js';
import { isVault, waiting } from './vaultfile.js';

export async function opened(file) {
  if (file.size > 5e6) return { why: 'This file is too big for a receipt or a contract. Nothing was sent anywhere.' };
  const buffer = await file.arrayBuffer();
  if (isVault(buffer)) { waiting.file = file; return { hash: '#portfolio' }; }
  if (buffer.byteLength === 699) return { hash: '#contract-voting' };
  const text = new TextDecoder().decode(buffer), receipt = receipts.find(r => text.includes(r.hash));
  if (receipt) return { hash: '#receipts-' + receipt.id };
  const address = text.match(/\bo1[a-z0-9]{54}\b/)?.[0];
  try {
    const file = JSON.parse(text), { what, contract } = file;
    if (what === 'frozen proof') { given.proof = file; return { hash: '#proof' }; }
    if (contract) return { hash: '#contract-' + (contractAt(address) ?? contract) };
  } catch { /* it is not JSON */ }
  if (address) return { hash: (contractAt(address) ? '#contract-' + contractAt(address) : '#address-' + address) };
  return { why: 'This is not a receipt, a contract or a vault file. Nothing was sent anywhere.' };
}
