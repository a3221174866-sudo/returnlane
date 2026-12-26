// Emits only public transaction envelopes and contract events, never signing keys.
import { collect } from '../src/evidence.ts'
import { reconcile } from '../src/audit.ts'
import { readFileSync } from 'node:fs'
const run = JSON.parse(
  readFileSync(process.argv[2] || 'src/receipt.json', 'utf8'),
)
const frames = await collect(run)
reconcile(run, frames)
console.log(JSON.stringify(frames, null, 2))
