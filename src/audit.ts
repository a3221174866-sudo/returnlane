// Check this checkout's fixed three-ticket format. All ledger amounts stay in
// stroops until we have matched them against a bounded whole-XLM order.
import {
  Networks,
  TransactionBuilder,
  StrKey,
  encodeMuxedContractAddress,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { config, type Run, type Receipt } from './network.ts'

export type Frame = Receipt & { envelope: string; events: string[] }
export type Leg = { amount: number; id: string }
export type Proof = {
  deposits: Leg[]
  counts: [number, number]
  examples: number[][]
  transfers: number
}

function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw Error('Mismatch in ' + what + '.')
}
export function assignments(deposits: Leg[], ids: string[], tagged: boolean) {
  check(
    deposits.length === 4 && ids.length === 3 && new Set(ids).size === 3,
    'batch size',
  )
  const totals = [0, 0, 0]
  const examples: number[][] = []
  const allocation: number[] = []
  function place(i: number) {
    if (i === deposits.length) {
      if (totals.every((n) => n >= config.price)) examples.push([...allocation])
      return
    }
    const { amount, id } = deposits[i]

    ids.forEach((ticket, j) => {
      if (totals[j] >= config.price || (tagged && id !== ticket)) return
      totals[j] += amount
      allocation[i] = j
      place(i + 1)
      totals[j] -= amount
    })
  }
  place(0)
  return examples
}

function transfers(frame: Frame, receipt: Receipt) {
  const tx = TransactionBuilder.fromXDR(frame.envelope, Networks.TESTNET)
  const digest = Array.from(tx.hash(), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  check(
    receipt.hash === frame.hash &&
      digest === receipt.hash &&
      frame.ledger === receipt.ledger &&
      frame.time === receipt.time,
    'transaction or ledger',
  )
  return frame.events
    .map((s) => xdr.ContractEvent.fromXDR(s, 'base64'))
    .filter(
      (e) =>
        e.contractId &&
        StrKey.encodeContract(e.contractId.value) === config.asset,
    )
    .map((e) => {
      const [name, from, to, token] = e.body.v0.topics.map((v) =>
        scValToNative(v),
      )
      const data = scValToNative(e.body.v0.data)
      check(name === 'transfer' && token === 'native', 'asset')
      const value = data.amount ?? data
      check(
        typeof value === 'bigint' &&
          value % 10000000n === 0n &&
          value > 0n &&
          value <= 740000000n,
        'stroops',
      )
      return {
        from,
        to,
        amount: Number(value / 10000000n),
        id: data.to_muxed_id?.toString(),
      }
    })
}

export function reconcile(run: Run, frames: Frame[]): Proof {
  check(
    run.refund && frames.length === 2 && run.payment.hash !== run.refund.hash,
    'completed receipt',
  )
  check(
    run.orders.length === 3 && StrKey.isValidEd25519PublicKey(run.payer),
    'payer or order count',
  )
  const ids = run.orders.map((o) => o.id)
  const incoming = transfers(frames[0], run.payment)
  const outgoing = transfers(frames[1], run.refund)
  check(incoming.length === 7 && outgoing.length === 1, 'asset transfer count')
  const deposits: Leg[] = []
  let saleDue = false
  const paid = new Map<string, number>()
  for (const e of incoming) {
    if (saleDue) {
      check(
        e.from === config.contract &&
          e.to === config.merchant &&
          e.amount === config.price &&
          e.id === undefined,
        'merchant payout',
      )
      saleDue = false
    } else {
      check(
        e.from === run.payer &&
          e.to === config.contract &&
          typeof e.id === 'string' &&
          ids.includes(e.id),
        'deposit ID or payer',
      )
      const before = paid.get(e.id) ?? 0
      check(before < config.price, 'closed order')
      paid.set(e.id, before + e.amount)
      saleDue = before + e.amount >= config.price
      deposits.push({ amount: e.amount, id: e.id })
    }
  }
  check(!saleDue && deposits.length === 4, 'settlement')
  run.orders.forEach((o, i) => {
    const parts = deposits.filter((d) => d.id === o.id).map((d) => d.amount)
    check(
      o.lane === encodeMuxedContractAddress(config.contract, o.id) &&
        o.payer === run.payer &&
        o.cancelled === false,
      'order identity',
    )
    check(
      o.parts === parts.length &&
        o.received === paid.get(o.id) &&
        o.received >= config.price &&
        o.settled === config.price &&
        o.received === o.returned + o.settled,
      'order balance',
    )
    check(
      i === 0
        ? parts.length === 1 && o.returned > 0 && o.returned <= 50
        : i === 1
          ? parts.length === 1 && o.returned === 0
          : parts.length === 2 && parts[0] === 8 && parts[1] === 16,
      'installments',
    )
  })
  const refund = outgoing[0]
  check(
    refund.from === config.contract &&
      refund.to === run.payer &&
      refund.amount === run.orders[0].returned &&
      refund.id === undefined,
    'refund recipient or amount',
  )
  const examples = assignments(deposits, ids, false)
  const counts: [number, number] = [
    examples.length,
    assignments(deposits, ids, true).length,
  ]
  check(counts[1] === 1, 'order attribution')
  return {
    deposits,
    counts,
    examples,
    transfers: incoming.length + outgoing.length,
  }
}

// Use prefixed IDs to preserve every digit in spreadsheet software.
export function csv(run: Run, proof: Proof, source: 'rpc' | 'archive') {
  const rows = run.orders.map((o) => [
    source,
    'Stellar Testnet',
    'id-' + o.id,
    o.lane,
    run.payer,
    config.merchant,
    proof.deposits
      .filter((d) => d.id === o.id)
      .map((d) => d.amount)
      .join(' + '),
    o.received,
    o.settled,
    o.returned,
    o.received - o.settled - o.returned,
    run.payment.hash,
    o.returned ? run.refund!.hash : '',
  ])
  return (
    [
      'source,network,order,w_address,payer,merchant,deposits_xlm,received_xlm,settled_xlm,returned_xlm,held_xlm,checkout_tx,refund_tx',
      ...rows.map((row) => row.join(',')),
    ].join('\r\n') + '\r\n'
  )
}
