import {
  Address,
  Contract,
  encodeMuxedContractAddress,
  Keypair,
  Networks,
  nativeToScVal,
  scValToNative,
  rpc,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { config, type Order, type Run, type Receipt } from './network.ts'

export const server = new rpc.Server(config.rpc, { timeout: 18000 })
const contract = new Contract(config.contract)
const addr = (v: string) => Address.fromString(v).toScVal()
const idVal = (v: string) => nativeToScVal(BigInt(v), { type: 'u64' })
const amount = (n: number) =>
  nativeToScVal(BigInt(n) * 10_000_000n, { type: 'i128' })
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const testnet = Networks.TESTNET
export const newBuyer = () => Keypair.random()

export async function fund(key: Keypair) {
  const res = await fetch(
    'https://friendbot.stellar.org/?addr=' + key.publicKey(),
    { signal: AbortSignal.timeout(32000) },
  )
  if (!res.ok)
    throw Error(
      'Friendbot is unavailable (' + res.status + '). Try again in a minute.',
    )
  const result = await res.json()
  if (!/^[0-9a-f]{64}$/.test(result.hash))
    throw Error('Friendbot did not confirm funding.')
  return String(result.hash)
}
async function account(payer: string) {
  for (let i = 0; ; i++)
    try {
      return await server.getAccount(payer)
    } catch (err) {
      if (i >= 4) throw err
      await wait(900)
    }
}
async function transaction(source: string, method: string, args: xdr.ScVal[]) {
  return new TransactionBuilder(await account(source), {
    fee: '10000',
    networkPassphrase: testnet,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(90)
    .build()
}
export async function confirm(hash: string): Promise<Receipt> {
  for (let i = 0; i < 25; i++) {
    const r = await server.getTransaction(hash)
    if (r.status === 'SUCCESS')
      return { hash, ledger: r.ledger, time: Number(r.createdAt) }
    if (r.status === 'FAILED')
      throw Error('Testnet rejected transaction ' + hash)
    await wait(1000)
  }
  throw Error(
    'Confirmation is still pending. Check the transaction before retrying: ' +
      hash,
  )
}
async function submit(
  key: Keypair,
  method: string,
  args: xdr.ScVal[],
  onHash: (s: string) => void,
) {
  const tx = await transaction(key.publicKey(), method, args)
  const sim = await server.simulateTransaction(tx)
  if (rpc.Api.isSimulationError(sim)) throw Error(sim.error.slice(0, 210))
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim))
    throw Error('A ledger entry requires restoration.')
  const ready = rpc.assembleTransaction(tx, sim).build()
  if (BigInt(ready.fee) > 10_000_000n)
    throw Error(
      'Testnet fee exceeds the 1 XLM safety limit. Stroops: ' + ready.fee,
    )
  ready.sign(key)
  const r = await server.sendTransaction(ready)
  if (!['PENDING', 'DUPLICATE'].includes(r.status))
    throw Error('Submission failed: ' + r.status)
  onHash(r.hash)
  return confirm(r.hash)
}
export function makeIds() {
  const start =
    crypto.getRandomValues(new BigUint64Array(1))[0] & 0x7fffffffffffffffn
  return [0n, 1n, 2n].map((n) => String(start + n))
}
export async function read(id: string): Promise<Order> {
  const result = await server.getContractData(config.contract, idVal(id))
  if (result.val.type !== 'contractData') throw Error('No order data')
  const value = scValToNative(result.val.contractData.val)
  // The checkout UI uses whole test XLM only. Reject lossy conversions.
  const units = (s: bigint) => {
    if (s % 10_000_000n !== 0n || s < 0n || s > BigInt(Number.MAX_SAFE_INTEGER))
      throw Error('Unsupported amount')
    return Number(s) / 1e7
  }
  return {
    id,
    lane: encodeMuxedContractAddress(config.contract, id),
    payer: value.payer,
    received: units(value.received),
    settled: units(value.settled),
    returned: units(value.returned),
    parts: value.parts,
    cancelled: value.cancelled,
  }
}
export async function pay(
  key: Keypair,
  extra: number,
  ids: string[],
  onHash = (s: string) => {
    void s
  },
) {
  if (
    !Number.isSafeInteger(extra) ||
    extra < 1 ||
    extra > 50 ||
    new Set(ids).size !== 3 ||
    ids.length !== 3
  )
    throw Error('Invalid checkout terms')
  const leg = (i: number, n: number) =>
    xdr.ScVal.scvVec([
      addr(encodeMuxedContractAddress(config.contract, ids[i])),
      amount(n),
    ])
  const payments = xdr.ScVal.scvVec([
    leg(0, config.price + extra),
    leg(1, config.price),
    leg(2, 8),
    leg(2, config.price - 8),
  ])
  return submit(key, 'pay', [addr(key.publicKey()), payments], onHash)
}
export async function recover(
  payer: string,
  funding: string,
  ids: string[],
  payment: Receipt,
): Promise<Run> {
  const orders = await Promise.all(ids.map(read))
  if (orders.some((o) => o.payer !== payer || o.settled !== config.price))
    throw Error('The contract state did not match this run.')
  return { payer, funding, orders, payment, checks: [] }
}
const refundArgs = (order: Order, to: string, n: number) => [
  idVal(order.id),
  addr(to),
  amount(n),
]
export async function refund(
  key: Keypair,
  order: Order,
  onHash = (s: string) => {
    void s
  },
) {
  if (order.returned !== 0 || order.received <= order.settled)
    throw Error('No eligible excess for this buyer.')
  return submit(
    key,
    'refund',
    refundArgs(order, order.payer, order.received - order.settled),
    onHash,
  )
}
export type Probe = 'Redirect' | 'Overclaim' | 'Replay'
export async function challenge(order: Order, kind: Probe) {
  const dest = kind === 'Redirect' ? config.merchant : order.payer
  const n = order.received - order.settled + (kind === 'Overclaim' ? 1 : 0)
  const tx = await transaction(
    order.payer,
    'refund',
    refundArgs(order, dest, n),
  )
  // No signing, submitting, fee or transaction hash for a negative test.
  const sim = await server.simulateTransaction(tx)
  if (!rpc.Api.isSimulationError(sim))
    throw Error('The contract did not reject this simulation.')
  const code = Number(sim.error.match(/Error\(Contract,\s*#(\d+)\)/)?.[1])
  const expected = { Redirect: 6, Overclaim: 8, Replay: 7 }[kind]
  if (code !== expected)
    throw Error('Unexpected simulation response: ' + sim.error.slice(0, 160))
  return { kind, code, ledger: sim.latestLedger }
}
