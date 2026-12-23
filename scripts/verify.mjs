// Re-read the deployed instance, order entries and transactions. No keys required.
import { Contract, StrKey, scValToNative } from '@stellar/stellar-sdk'
import { config } from '../src/network.ts'
import { server, read, challenge } from '../src/chain.ts'
import { checkEnvelope } from './check-envelope.mjs'
import reference from '../src/receipt.json' with { type: 'json' }
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const run = process.argv[2]
  ? JSON.parse(readFileSync(process.argv[2], 'utf8'))
  : reference
assert.ok(
  run.orders?.length === 3 && run.refund?.hash,
  'Export the three orders after the refund is confirmed.',
)
if (process.argv[2]) {
  assert.equal(run.network, 'Stellar Testnet')
  for (const [k, v] of Object.entries(config))
    assert.equal(run[k], v, 'Unexpected ' + k)
}
assert.equal(
  new Set([
    run.funding,
    run.payment.hash,
    run.refund.hash,
    config.upload,
    config.deploy,
  ]).size,
  5,
)
for (const receipt of [run.payment, run.refund]) {
  assert.ok(Number.isSafeInteger(receipt.ledger) && receipt.ledger > 0)
  assert.ok(Number.isSafeInteger(receipt.time) && receipt.time > 0)
}
assert.ok(StrKey.isValidEd25519PublicKey(run.payer))
for (const o of run.orders) {
  assert.match(o.id, /^[0-9]{1,20}$/)
  assert.equal(o.payer, run.payer)
  assert.equal(o.settled, config.price)
}
const excess = run.orders[0].received - config.price
assert.ok(Number.isSafeInteger(excess) && excess > 0 && excess <= 50)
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
assert.deepEqual(
  rows.map((o) => o.parts),
  [1, 1, 2],
)
assert.equal(new Set(rows.map((o) => o.lane)).size, 3)
assert.equal(rows[0].returned, excess)
assert.equal(
  rows.reduce((n, o) => n + o.received - o.settled - o.returned, 0),
  0,
)
console.log('Three distinct W addresses. Orders and residual balance match.')
async function verifyTx(hash, receipt) {
  assert.match(hash, /^[a-f0-9]{64}$/)
  const r = await server.getTransaction(hash)
  if (
    r.status === 'NOT_FOUND' ||
    process.env.RETURNLANE_CHECK_HORIZON === '1'
  ) {
    const response = await fetch(
      'https://horizon-testnet.stellar.org/transactions/' + hash,
    )
    assert.ok(response.ok, 'No transaction found on RPC or Horizon: ' + hash)
    const body = await response.json()
    assert.ok(body.successful && body.hash === hash)
    checkEnvelope(body.envelope_xdr, hash, run)
    if (receipt) {
      assert.equal(receipt.ledger, body.ledger)
      assert.equal(receipt.time, Date.parse(body.created_at) / 1000)
    }
    console.warn(
      hash,
      'Horizon confirmed the transaction envelope. This check omits RPC events.',
    )
    return
  }
  assert.equal(r.status, 'SUCCESS')
  checkEnvelope(r.envelopeXdr, hash, run)
  if (receipt) {
    assert.equal(receipt.ledger, r.ledger)
    assert.equal(receipt.time, Number(r.createdAt))
  }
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
  verifyTx(run.payment.hash, run.payment),
  verifyTx(run.refund.hash, run.refund),
  verifyTx(config.deploy),
  verifyTx(config.upload),
  verifyTx(run.funding),
])
const dep = (i, amount) => [run.payer, config.contract, amount, rows[i].id]
const sale = [config.contract, config.merchant, 24, undefined]
if (incoming)
  assert.deepEqual(incoming, [
    dep(0, config.price + excess),
    sale,
    dep(1, 24),
    sale,
    dep(2, 8),
    dep(2, 16),
    sale,
  ])
if (outgoing)
  assert.deepEqual(outgoing, [[config.contract, run.payer, excess, undefined]])
if (incoming && outgoing)
  console.log(
    'Verified four W-address deposits, three merchant settlements and the original-payer refund.',
  )
for (const kind of ['Redirect', 'Replay'])
  console.log('Fresh RPC rejection', await challenge(rows[0], kind))
console.log(
  'Verification complete. Overclaim before refund is tested by npm run smoke and the Rust suite.',
)
