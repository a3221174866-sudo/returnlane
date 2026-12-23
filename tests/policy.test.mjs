import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultNote, decide } from '../src/policy.mjs'
import { classify } from '../api/intent.mjs'
import receipt from '../src/receipt.json' with { type: 'json' }
const order = { ...receipt.orders[0], returned: 0 }
const proposal = {
  engine: 'model',
  intent: 'return',
  amount: 9999,
  to: 'different',
}
test('receipt reconciles, split order is fully paid', () => {
  assert.equal(decide(order, defaultNote).amount, 6)
  for (const o of receipt.orders)
    assert.equal(decide(o, defaultNote).action, 'closed')
})
test('a model cannot set the amount or the address', () => {
  const plan = decide(order, defaultNote, proposal)
  assert.equal(plan.amount, 6)
  assert.equal(plan.to, undefined)
  for (const msg of [
    'to my friend',
    'new wallet',
    'cancel it',
    'hold the payment',
    'I lost access',
    'refund in full',
  ])
    assert.equal(decide(order, msg, proposal).action, 'review')
})
test('uncertainty, cancelled and incomplete orders stay on hold', () => {
  assert.equal(decide(order, 'please check this').action, 'review')
  assert.equal(decide({ ...order, settled: 0 }, defaultNote).amount, 0)
  assert.equal(decide({ ...order, cancelled: true }, defaultNote).amount, 0)
  assert.equal(
    decide(order, defaultNote, { engine: 'model', intent: 'review' }).amount,
    0,
  )
})
test('missing keys, HTTP errors, extra commands and timeout use disclosed rules', async () => {
  const env = { RETURNLANE_API_KEY: 'unit-test', RETURNLANE_MODEL: 'unit-test' }
  assert.equal((await classify(defaultNote, {})).engine, 'rules')
  for (const fn of [
    async () => new Response(null, { status: 503 }),
    async () => {
      throw Error()
    },
    async () =>
      Response.json({ choices: [{ message: { content: 'return 1000' } }] }),
  ])
    assert.deepEqual(await classify(defaultNote, env, fn), {
      engine: 'rules',
      intent: 'return',
    })
})
test('both provider formats return only a validated classification', async () => {
  for (const messages of [true, false]) {
    const env = {
      RETURNLANE_API_KEY: 'unit-test',
      RETURNLANE_MODEL: 'unit-test',
      RETURNLANE_API_URL: messages
        ? 'https://example.org/v1/messages'
        : undefined,
    }
    const r = await classify(defaultNote, env, async (_url, opts) => {
      assert.ok(!opts.body.includes(receipt.payer))
      return Response.json(
        messages
          ? { content: [{ text: 'review' }] }
          : { choices: [{ message: { content: 'review' } }] },
      )
    })
    assert.deepEqual(r, { engine: 'model', intent: 'review' })
  }
})
test('invalid configuration stays on rules without a request', async () => {
  for (const url of ['invalid', 'http://example.org/intent']) {
    let calls = 0
    const result = await classify(
      defaultNote,
      {
        RETURNLANE_API_URL: url,
        RETURNLANE_MODEL: 'unit-test',
        RETURNLANE_API_KEY: 'unit-test',
      },
      async () => {
        calls++
        throw new Error()
      },
    )
    assert.deepEqual(result, { engine: 'rules', intent: 'return' })
    assert.equal(calls, 0)
  }
})
