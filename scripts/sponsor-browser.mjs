// Opt-in regression. Two free Testnet accounts. Nothing is written to Mainnet.
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { server } from '../src/chain.ts'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
const p = await browser.newPage()
const button = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const wait = (text) =>
  p.getByText(text, { exact: false }).first().waitFor({ timeout: 75000 })
try {
  await p.goto(process.argv[2] || 'http://127.0.0.1:5173')
  await click('Checkout settings')
  await click('+12 XLM')
  await click('Pay 84 test XLM')
  await wait('Approve 12 XLM refund')
  await click('Review buyer note')
  await click('Try a redirect')
  await click('Review request')
  await wait('Manual review')
  // Only public receipt data survives the refresh. No cached approval.
  await p.reload()
  await click('Receipts')
  await p.getByLabel('Choose checkout').selectOption({ index: 0 })
  await click('Workspace')
  await wait('Manual review')
  assert.ok(await button('Approve 12 XLM refund').isDisabled())
  await click('Review buyer note')
  await click('Original request')
  await click('Review request')
  await click('Approve 12 XLM refund')
  await wait('Refund complete')
  await click('Verify receipt')
  await wait('Live RPC')
  const downloading = p.waitForEvent('download')
  await click('Download JSON')
  const r = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  assert.equal(r.orders[0].returned, 12)
  const tx = await server.getTransaction(r.refund.hash)
  assert.equal(tx.status, 'SUCCESS')
  const sponsor = TransactionBuilder.fromXDR(
    tx.envelopeXdr,
    Networks.TESTNET,
  ).source
  assert.ok(sponsor && sponsor !== r.payer)
  console.log(
    'PASS  Excess 12 XLM. Approval remained paused after reload. A distinct sponsor paid the fee.',
  )
  console.log(
    'Checkout',
    r.payment.hash,
    '\nRefund',
    r.refund.hash,
    '\nPayer',
    r.payer,
    '\nSponsor',
    sponsor,
  )
} catch (e) {
  console.error((await p.locator('body').innerText()).slice(0, 950))
  throw e
} finally {
  await browser.close()
}
