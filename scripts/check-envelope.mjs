// Compare the transaction embedded in Stellar's response to the local checkout.
import { Address, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { scValToNative } from '@stellar/stellar-sdk'
import assert from 'node:assert/strict'
import { config } from '../src/network.ts'

export function checkEnvelope(xdr, hash, run) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
  assert.equal(Buffer.from(tx.hash()).toString('hex'), hash)
  const ops = tx.innerTransaction?.operations ?? tx.operations
  if (hash === run.funding) {
    assert.ok(
      ops.some(
        (o) => o.type === 'createAccount' && o.destination === run.payer,
      ),
      'The funding transaction did not create this payer.',
    )
    return
  }
  if (hash !== run.payment.hash && hash !== run.refund.hash) return
  assert.equal(ops.length, 1)
  const call = ops[0].func.invokeContract
  assert.equal(
    Address.fromScAddress(call.contractAddress).toString(),
    config.contract,
  )
  const args = call.args.map((a) => scValToNative(a))
  const [first, second, third] = run.orders
  const stroops = (n) => BigInt(n) * 10000000n
  if (hash === run.payment.hash) {
    assert.equal(String(call.functionName), 'pay')
    assert.deepEqual(args, [
      run.payer,
      [
        [first.lane, stroops(first.received)],
        [second.lane, stroops(config.price)],
        [third.lane, stroops(8)],
        [third.lane, stroops(config.price - 8)],
      ],
    ])
  } else {
    assert.equal(String(call.functionName), 'refund')
    assert.deepEqual(args, [
      BigInt(first.id),
      run.payer,
      stroops(first.received - first.settled),
    ])
  }
}
