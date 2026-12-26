# Checkout protocol and trust boundaries

A ticket operator can receive four deposits for three equal-price orders. The amounts alone cannot identify which order received the two installments. Protocol 30 lets one contract accept the same native asset at distinct muxed contract addresses. The W address encodes a contract and a 64-bit identifier. A W address has no separate token balance.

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

## What does “six” measure?

The operator has three distinct order numbers, one buyer and a fixed price of 24. Consider the four inbound values in event order. A ticket can accept installments until it reaches 24. Every ticket must settle, no deposit can be reused, and the model omits any other allocation convention. Without IDs, 30 and 24 must each stand alone, leaving 8 and 16 together. Assigning those three groups to three named tickets has six solutions. With the recorded IDs, only one survives. This is a property of the example. A merchant with a separate assignment channel has more information than the amounts-only baseline.

The browser enumerates up to 3⁴ combinations in `src/audit.ts`. It stops branches on settlement. **Next example** cycles through the solutions, with A, B and C as hypothetical labels. The comparison only affects presentation. It never constructs a payment. The 1–50 XLM sweep runs locally on synthetic inputs. Only the receipts linked in the README constitute evidence of the corresponding live runs.

## Scope of verification

- **Verify on Stellar** asks the configured RPC for two successful transactions and three persistent records. It checks Testnet envelope hashes, closing metadata, asset events, muxed IDs, payer, merchant and amounts. The browser only accepts this demo's three-order pattern. It trusts the RPC server for status, state and event data.
- **Replay archive** decodes previously captured XDR for a shipped example. It checks internal consistency only. It cannot establish current chain state or authenticate a history supplied by an untrusted publisher. Its CSV carries the source label `archive`. Local browser history contains receipts only.
- **npm run verify** also checks the executable, settings, funding, contract arguments and fresh simulations. With expired RPC events it can use a reduced Horizon check for transactions. This still requires live contract storage. The browser explicitly reports a failed live check before offering archive replay.
- The CSV has one row per order and excludes network fees. The ID has an `id-` prefix to avoid rounding in spreadsheets. The refund hash is populated on the overpaid row only. Buyer notes never appear in the export. Unfinished historical orders require a new note review after a reload.
