import test from 'node:test'
import assert from 'node:assert/strict'
import saved from '../src/receipt.json' with { type: 'json' }
import frames from '../src/archive.json' with { type: 'json' }
import { assignments, csv, reconcile } from '../src/audit.ts'

test('recorded RPC envelopes and eight native transfers reconcile', () => {
  const proof = reconcile(saved, frames)
  assert.equal(proof.transfers, 8)
  assert.deepEqual(proof.counts, [6, 1])
  assert.equal(new Set(proof.examples.map(String)).size, 6)
  assert.deepEqual(
    proof.deposits.map((d) => d.amount),
    [30, 24, 8, 16],
  )
  assert.equal(proof.deposits[2].id, proof.deposits[3].id)
  for (const [a, b, c, d] of proof.examples) {
    assert.equal(new Set([a, b, c]).size, 3)
    assert.equal(c, d)
  }
})
test('sweep the demo range, including every presented preset', () => {
  for (let extra = 1; extra <= 50; extra++) {
    const ids = ['0', '1', '2']
    const legs = [24 + extra, 24, 8, 16].map((amount, i) => ({
      amount,
      id: ids[Math.min(2, i)],
    }))
    assert.equal(assignments(legs, ids, false).length, 6)
    assert.deepEqual(assignments(legs, ids, true), [[0, 1, 2, 2]])
    legs[3].amount = 15
    assert.equal(assignments(legs, ids, true).length, 0)
    assert.equal(assignments(legs, ids, false).length, 0)
  }
})
test('CSV retains 64-bit order numbers and identifies the sole refund', () => {
  const sheet = csv(saved, reconcile(saved, frames), 'archive')
  const [header, ...rows] = sheet
    .trim()
    .split('\r\n')
    .map((line) => line.split(','))
  assert.equal(rows.length, 3)
  for (const [i, row] of rows.entries()) {
    assert.equal(row.length, header.length)
    assert.equal(row[0], 'archive')
    assert.equal(row[2], 'id-' + saved.orders[i].id)
    assert.equal(row[10], '0')
    assert.equal(row[12], i === 0 ? saved.refund.hash : '')
  }
  assert.equal(rows[2][6], '8 + 16')
})
for (const [label, mutate] of Object.entries({
  'different ledger': (r) => r.payment.ledger++,
  'missing order': (r) => r.orders.pop(),
  'repeated order': (r) => (r.orders[2] = r.orders[1]),
  'incorrect ticket amount': (r) => r.orders[1].received++,
  'wrong return': (r) => r.orders[0].returned++,
  'changed payer': (r) => (r.payer = r.orders[0].lane),
  'swapped W address': (r) => (r.orders[0].lane = r.orders[2].lane),
  'cancelled order': (r) => (r.orders[0].cancelled = true),
  'checkout in place of refund': (r, f) => (f[1].envelope = f[0].envelope),
  'unrelated event': (r, f) => (f[0].events[0] = f[1].events[1]),
  'missing deposit': (r, f) => f[0].events.shift(),
  'extra payout': (r, f) => f[1].events.push(...f[1].events),
  'wrong recipient': (r, f) => (f[1].events = [f[0].events[1]]),
})) {
  test('rejects ' + label, () => {
    const r = structuredClone(saved),
      f = structuredClone(frames)
    mutate(r, f)
    assert.throws(() => reconcile(r, f), /Mismatch/)
  })
}

test('the submitted CSV matches the eight events in the film', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (name) =>
    readFileSync(new URL('../docs/' + name, import.meta.url), 'utf8').replace(
      /\r\n/g,
      '\n',
    )
  const run = JSON.parse(read('recording.json'))
  const proof = reconcile(run, JSON.parse(read('recording-events.json')))
  assert.deepEqual(proof.counts, [6, 1])
  assert.deepEqual(
    run.checks.map((v) => v.code),
    [6, 8, 7],
  )
  assert.equal(
    csv(run, proof, 'rpc').replace(/\r\n/g, '\n'),
    read('reconciliation.csv'),
  )
})
