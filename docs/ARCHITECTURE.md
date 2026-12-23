# Checkout protocol and trust boundaries

A ticket operator can receive four deposits for three equal-price orders. Matching by value loses the association between the two installments. Protocol 30 lets one contract accept the same native asset at distinct muxed contract addresses. The W address encodes a contract and a 64-bit identifier. A W address has no separate token balance.

```mermaid
sequenceDiagram
    participant B as Browser buyer
    participant C as ReturnLane
    participant S as Stellar Asset Contract
    participant M as Merchant
    participant A as Intent classifier
    B->>C: pay(payer, four signed installments)
    loop Each W address and amount
        C->>C: Check base address, order ID, payer and status
        C->>S: transfer(payer, W address, amount)
        S-->>B: Transfer event carries to_muxed_id
        opt Order reaches the price
            C->>S: transfer(contract, merchant, price)
            S->>M: 24 XLM
        end
    end
    B->>C: Read order records from ledger
    B->>A: Classify a short support note
    A-->>B: return, redirect or review
    B->>C: Simulate, approve and submit exact refund
    C->>C: Recompute excess and check original payer
    C->>S: Transfer once to the payer
    B->>C: Re-read the order and simulate replay
```

## Contract invariants

1. The asset, merchant and price are constructor settings with no setter. The public instance uses native Testnet XLM. The UI accepts whole test XLM. The contract works in stroops.
2. A batch holds one to six installments. The payer signs the full invocation. Each destination must multiplex this contract. Zero, negative and overflowing deposits fail. An invalid leg rolls back all prior transfers within the batch.
3. The first accepted installment binds the ID to its payer. Another payer cannot top up that order. The price settles once when deposits reach it. A closed order rejects further deposits. A partial order can be cancelled only with the original payer's authorization.
4. The liability per order is `received - settled - returned`. Only a completed order with positive excess permits an excess refund. The contract checks the destination and requires the full remaining difference. Any account can cover the fee. Even a direct caller can only return that amount to that buyer.
5. Redirect, replay and amount mismatch return errors 6, 7 and 8 respectively. Negative checks in the UI are RPC simulations with ledger numbers. They are unsigned and have no inclusion hash.

## Trust boundaries

- Raw token transfers bypass the checkout method. A W transfer emits an event but never calls the destination contract. Use the signed checkout method exclusively. An unsolicited transfer can strand funds and creates no credit or refund right.
- The note is a test input. It does not authenticate a customer. A rules engine or a hosted model classifies the intent, and the browser can pause a proposal. A manual-review flag is a UI safeguard. It cannot block a permissionless on-chain return of an exact excess to the payer.
- The UI shows one buyer acting through three orders. The contract supports independent payers on different orders. This demo does not issue admission credentials, handle chargebacks, reverse the merchant's share or redeem XLM for fiat.
- The stock app is Testnet only. Public keys, amounts and order IDs are visible. Ten recent receipts at most are retained in local browser storage. Signing keys stay in memory. After a reload a fresh sponsor can cover the fee for a pending excess. Clearing browser data removes the local receipt list.
- Random order IDs reduce accidental collisions. Production needs merchant-authorized reservations, admission inventory, origin verification, an indexer for interrupted checkouts, archival monitoring, audited upgrades and a policy for unsolicited transfers. An observer can reserve an unused public ID first. Never use this demo for real sales.
