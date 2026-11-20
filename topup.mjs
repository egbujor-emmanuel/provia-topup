// Keeps the Provia agent wallet funded on Base Sepolia from the free Coinbase Developer Platform
// faucet. Checks balances first and only claims when a balance is below its floor.
// Env: CDP_API_KEY_ID, CDP_API_KEY_SECRET (free key from portal.cdp.coinbase.com).
import { CdpClient } from '@coinbase/cdp-sdk';

const WALLET = '0x1755E7CA81a3a907bB15637fD40Eb874ADb9815f';
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';
const RPC = 'https://sepolia.base.org';
const ETH_FLOOR_WEI = 3_000_000_000_000_000n; // 0.003 ETH
const USDC_FLOOR = 10_000_000n; // 10 USDC (6 decimals)
const MAX_ETH_CLAIMS = 10;
const MAX_USDC_CLAIMS = 5;

async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return BigInt(body.result);
}

const ethBalance = () => rpc('eth_getBalance', [WALLET, 'latest']);
const usdcBalance = () =>
  rpc('eth_call', [{ to: USDC, data: `0x70a08231${WALLET.slice(2).toLowerCase().padStart(64, '0')}` }, 'latest']);

async function claim(cdp, token, times) {
  let ok = 0;
  for (let i = 0; i < times; i++) {
    try {
      const { transactionHash } = await cdp.evm.requestFaucet({ address: WALLET, network: 'base-sepolia', token });
      console.log(`${token} claim ${i + 1}: ${transactionHash}`);
      ok++;
    } catch (e) {
      console.log(`${token} claim ${i + 1} stopped: ${e.message}`); // usually the daily faucet limit
      break;
    }
  }
  return ok;
}

const eth = await ethBalance();
const usdc = await usdcBalance();
console.log(`before: ${Number(eth) / 1e18} ETH, ${Number(usdc) / 1e6} USDC`);
if (eth >= ETH_FLOOR_WEI && usdc >= USDC_FLOOR) {
  console.log('both above floor, nothing to do');
  process.exit(0);
}
if (!process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) throw new Error('CDP_API_KEY_ID / CDP_API_KEY_SECRET not set');
const cdp = new CdpClient();
if (eth < ETH_FLOOR_WEI) await claim(cdp, 'eth', MAX_ETH_CLAIMS);
if (usdc < USDC_FLOOR) await claim(cdp, 'usdc', MAX_USDC_CLAIMS);
