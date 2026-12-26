// Read-only regression with no new account. Force a disconnected RPC, then try the archive.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch()
const page = await browser.newPage()
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
try {
  await page.route('https://soroban-testnet.stellar.org/**', (r) => r.abort())
  await page.goto(process.argv[2] || 'http://127.0.0.1:5173/')
  await click('Verify receipt')
  await page.getByText(/No match confirmed/).waitFor()
  assert.equal(await page.locator('.audit-source').count(), 0)
  await click('Replay archive')
  await page.getByText(/Archive only/).waitFor()
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 })
    for (const [mode, value] of [
      ['Amounts only', '6'],
      ['With order IDs', '1'],
    ]) {
      await click(mode)
      assert.equal(
        await page.locator('.audit-count strong').textContent(),
        value,
      )
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      )
      if (value === '6') {
        const variants = new Set()
        for (let i = 0; i < 6; i++) {
          variants.add(await page.locator('.audit-rows').innerText())
          await click('Next example')
        }
        assert.equal(variants.size, 6)
        assert.equal(await button('Export CSV').count(), 0)
      }
    }
  }
  const pending = page.waitForEvent('download')
  await click('Export CSV')
  const csv = await readFile(await (await pending).path(), 'utf8')
  assert.match(csv, /archive,Stellar Testnet,id-\d+/)
  await page
    .getByLabel('Choose checkout')
    .selectOption({ label: 'Video run #6446754' })
  await click('Replay archive')
  await page.getByText(/Archive only/).waitFor()
  await page.getByText('#582025', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS  RPC interruption, archive labels, all six alternatives, unique ID match, CSV and five widths.',
  )
} finally {
  await browser.close()
}
