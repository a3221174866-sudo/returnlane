// Opt-in browser test. Uses a fresh Chromium context and real Stellar Testnet XLM.
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { txLink } from '../src/network.ts'
import saved from '../src/receipt.json' with { type: 'json' }

const url = process.argv[2] ?? 'http://127.0.0.1:5173'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click({ timeout: 12000 })
let start
const wait = async (text) => {
  await page
    .getByText(text, { exact: false })
    .first()
    .waitFor({ timeout: 65000 })
  console.log(text, ((Date.now() - start) / 1000).toFixed(2), 's')
}
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 })
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 })
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      'Horizontal overflow at ' + width,
    )
  }
  start = Date.now()
  await click('Run live checkout')
  await wait('Approve 6 XLM refund')
  await click('Review buyer note')
  await click('Try a redirect')
  await click('Review request')
  await wait('Manual review')
  assert.ok(await button('Approve 6 XLM refund').isDisabled())
  await click('Receipts')
  const selector = page.getByLabel('Choose checkout')
  await selector.selectOption({ index: 1 })
  await selector.selectOption({ index: 0 })
  await click('Workspace')
  assert.ok(await button('Approve 6 XLM refund').isDisabled())
  await click('Review buyer note')
  await click('Original request')
  await click('Review request')
  await wait('Refund ready')
  await click('Safeguards')
  await click('Simulate redirect')
  await wait('Redirect blocked')
  await click('Simulate overclaim')
  await wait('Overclaim blocked')
  await click('Workspace')
  await click('Approve 6 XLM refund')
  await wait('Refund complete')
  await click('Test duplicate refund')
  await wait('Replay blocked')
  await click('Receipts')
  await click('Verify on Stellar')
  await wait('Live RPC')
  await click('Amounts only')
  assert.equal(await page.locator('.audit-count strong').textContent(), '6')
  await click('With order IDs')
  assert.equal(await page.locator('.audit-count strong').textContent(), '1')
  const sheet = page.waitForEvent('download')
  await click('Export CSV')
  const csv = await readFile(await (await sheet).path(), 'utf8')
  assert.match(csv, /rpc,Stellar Testnet,id-\d+/)
  const downloaded = page.waitForEvent('download')
  await click('Download JSON')
  const file = await downloaded
  const r = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.notEqual(r.payment.hash, saved.payment.hash)
  assert.ok(csv.includes(r.refund.hash) && csv.includes(r.payment.hash))
  assert.equal(r.network, 'Stellar Testnet')
  assert.deepEqual(
    r.orders.map((o) => o.received),
    [30, 24, 24],
  )
  assert.deepEqual(
    r.orders.map((o) => o.returned),
    [6, 0, 0],
  )
  assert.deepEqual(
    r.checks.map((c) => c.code),
    [6, 8, 7],
  )
  for (const { hash } of [r.payment, r.refund]) {
    assert.match(hash, /^[a-f0-9]{64}$/)
    const href = txLink(hash)
    assert.equal(await page.locator('a[href="' + href + '"]').count(), 1)
    console.log(href)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified a fresh checkout, review, simulations, refund and receipt export.',
  )
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(0, 1100))
  throw error
} finally {
  await browser.close()
}
