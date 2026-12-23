// Re-read the deployed instance, order entries and transactions. No keys required.
import { Contract, StrKey, scValToNative } from '@stellar/stellar-sdk'
import { config } from '../src/network.ts'
import { server, read, challenge } from '../src/chain.ts'
import run from '../src/receipt.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const instance = await server.getLedgerEntries(
  new Contract(config.contract).getFootprint(),
)
const { executable, storage } =
  instance.entries[0].val.contractData.val.instance
assert.equal(
  Buffer.from(executable.wasmHash.value).toString('hex'),
  config.wasm,
)
const file = 'contract/target/wasm32v1-none/release/returnlane.wasm'
if (existsSync(file))
  assert.equal(
    createHash('sha256').update(readFileSync(file)).digest('hex'),
    config.wasm,
    'Local WASM differs from deployed WASM. Check tool versions.',
  )
const settings = scValToNative(storage[0].val)
assert.deepEqual(settings, {
  merchant: config.merchant,
  token: config.asset,
  price: BigInt(config.price) * 10000000n,
})
console.log('Instance, executable and settings match.', config.contract)
const rows = await Promise.all(run.orders.map((o) => read(o.id)))
assert.deepEqual(rows, run.orders)
assert.equal(new Set(rows.map((o) => o.lane)).size, 3)
assert.equal(rows[0].returned, 6)
assert.equal(
  rows.reduce((n, o) => n + o.received - o.settled - o.returned, 0),
  0,
)
console.log('Three distinct W addresses. Orders and residual balance match.')
async function verifyTx(hash, expectedLedger) {
  const r = await server.getTransaction(hash)
  if (r.status === 'NOT_FOUND') {
    const response = await fetch(
      'https://horizon-testnet.stellar.org/transactions/' + hash,
    )
    assert.ok(response.ok, 'No transaction found on RPC or Horizon: ' + hash)
    const body = await response.json()
    assert.ok(body.successful && body.hash === hash)
    if (expectedLedger) assert.equal(expectedLedger, body.ledger)
    console.warn(
      hash,
      'Horizon confirms inclusion. RPC event history expired, skipping event checks for this hash.',
    )
    return
  }
  assert.equal(r.status, 'SUCCESS')
  if (expectedLedger) assert.equal(r.ledger, expectedLedger)
  console.log('Confirmed', hash, 'in ledger', r.ledger)
  return r.events.contractEventsXdr
    .flat()
    .filter(
      (e) =>
        e.contractId &&
        StrKey.encodeContract(e.contractId.value) === config.asset,
    )
    .map((e) => {
      const t = e.body.v0.topics.map((v) => scValToNative(v))
      const data = scValToNative(e.body.v0.data)
      assert.equal(t[0], 'transfer')
      return [
        t[1],
        t[2],
        Number(data.amount ?? data) / 1e7,
        data.to_muxed_id?.toString(),
      ]
    })
}
const [incoming, outgoing] = await Promise.all([
  verifyTx(run.payment.hash, run.payment.ledger),
  verifyTx(run.refund.hash, run.refund.ledger),
  verifyTx(config.deploy),
  verifyTx(config.upload),
  verifyTx(run.funding),
])
const dep = (i, amount) => [run.payer, config.contract, amount, rows[i].id]
const sale = [config.contract, config.merchant, 24, undefined]
if (incoming)
  assert.deepEqual(incoming, [
    dep(0, 30),
    sale,
    dep(1, 24),
    sale,
    dep(2, 8),
    dep(2, 16),
    sale,
  ])
if (outgoing)
  assert.deepEqual(outgoing, [[config.contract, run.payer, 6, undefined]])
for (const kind of ['Redirect', 'Replay'])
  console.log('Fresh RPC rejection', await challenge(rows[0], kind))
console.log(
  'Verified. Overclaim before settlement is tested by npm run smoke and the Rust suite.',
)
