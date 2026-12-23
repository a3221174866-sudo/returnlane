export const config = {
  rpc: 'https://soroban-testnet.stellar.org',
  contract: 'CAIG35XZBEZQKUJQHHUXL7AIEWEOK3RFUVVFGLZJLVBAZD2B2QRINWH2',
  merchant: 'GAV2GMWOCEVMAKMEU4KYOWZEGC2FZSRJNF253Z3ZFX5YZICYZGGTXWNN',
  asset: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  price: 24,
  wasm: '47329780db23bc9d8c4d96eb8ca4da2672be89df9a25d57ebe0af6a54bcbfbae',
  upload: '69e673c791cac92da157d1dbc547a242823ad11391965e8687580c201ed60fa3',
  deploy: '9fba52d1b2e9ae8facc9e65e13ce1150681f79153fc97069f5f2d15d51d7c606',
}
export const explorer = 'https://stellar.expert/explorer/testnet/'
export const txLink = (hash: string) => explorer + 'tx/' + hash
export type Order = {
  id: string
  lane: string
  payer: string
  received: number
  settled: number
  returned: number
  parts: number
  cancelled: boolean
}
export type Receipt = { hash: string; ledger: number; time: number }
export type Run = {
  payer: string
  funding: string
  payment: Receipt
  orders: Order[]
  refund?: Receipt
  checks: { kind: string; code: number; ledger: number }[]
}
