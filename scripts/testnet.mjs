import {
  newBuyer,
  fund,
  makeIds,
  pay,
  recover,
  challenge,
  refund,
  read,
} from '../src/chain.ts'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const key = newBuyer()
console.error('Ephemeral payer', key.publicKey())
const funding = await fund(key)
console.error('Friendbot', funding)
const ids = makeIds()
console.error('Order IDs', ids)
const payment = await pay(key, 6, ids, console.error)
const run = await recover(key.publicKey(), funding, ids, payment)
const [order] = run.orders
console.error('Received', JSON.stringify(run.orders))
assert.equal(order.received, 30)
assert.equal(order.settled, 24)
run.checks = await Promise.all(
  ['Redirect', 'Overclaim'].map((kind) => challenge(order, kind)),
)
console.error('Simulations', run.checks)
run.refund = await refund(key, order, console.error)
run.orders[0] = await read(order.id)
assert.equal(run.orders[0].returned, 6)
run.checks.push(await challenge(order, 'Replay'))
const record = JSON.stringify(run, null, 2) + '\n'
console.log(record)
if (process.argv.includes('--save'))
  await writeFile(new URL('../src/receipt.json', import.meta.url), record)
