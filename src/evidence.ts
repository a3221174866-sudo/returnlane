import { server, read } from './chain.ts'
import { reconcile, type Frame } from './audit.ts'
import type { Run } from './network.ts'

export async function collect(run: Run): Promise<Frame[]> {
  if (!run.refund) throw Error('A completed refund is required.')
  return Promise.all(
    [run.payment, run.refund].map(async (receipt) => {
      const r = await server.getTransaction(receipt.hash)
      if (r.status !== 'SUCCESS')
        throw Error(
          'RPC transaction history unavailable. Try a fresh checkout.',
        )
      return {
        hash: r.txHash,
        ledger: r.ledger,
        time: Number(r.createdAt),
        envelope: r.envelopeXdr.toXDR('base64'),
        events: r.events.contractEventsXdr.flat().map((e) => e.toXDR('base64')),
      }
    }),
  )
}
export async function verifyLive(run: Run) {
  if (run.orders.length !== 3) throw Error('Expected three orders.')
  const [frames, orders] = await Promise.all([
    collect(run),
    Promise.all(run.orders.map((o) => read(o.id))),
  ])
  const proof = reconcile(run, frames)
  reconcile({ ...run, orders }, frames)
  return proof
}
