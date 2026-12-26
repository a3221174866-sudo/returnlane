# Closing a ticket batch

Imagine the operator at the end of a show. Three seats cost the same. One buyer used four transfers. A message has just arrived asking for a different refund wallet. The operator needs two decisions before closing the batch. Which order was overpaid? Can the sender of a support message change who gets the difference?

[Stripe's refund documentation](https://docs.stripe.com/refunds) describes returning a refund to the original payment method. For a direct Stellar checkout, ReturnLane demonstrates a narrower rule. The contract releases **only the excess**, in full, to the recorded payer. A return cannot reverse the merchant's settled share. This is a prototype for direct wallet payments. A pooled exchange address may not identify its individual customer.

## Reconcile the recorded batch

1. In **Receipts**, select **Video run #6446754**. Select **Verify on Stellar** while events are retained. For a local check of the published data use **Replay archive**.
2. Select **Amounts only**. All three prices are 24. The 8 and 16 have to be grouped, but any of the three tickets could have received them. Try **Next example**.
3. Restore **With order IDs**. Compare the table with [the exported CSV](reconciliation.csv). The first row lists the only refund hash. The final row lists both installments. Keep the complete order ID when importing. The screen uses the final six digits to save space.
4. Sum the three received values. Subtract the merchant amounts and the returns. This batch closes at 78 − 72 − 6 = 0 XLM before fees. The column for funds held is order-specific. It says nothing about the balance of the entire contract.

If an amount, destination or record disagrees, pause the reconciliation and review the two transaction hashes with the operator who ran the checkout. An unavailable RPC is an inconclusive check. The exported archive alone cannot prove current network state.

## What to test with a venue

A first pilot would give a venue operator the same small batch, first with a transfer statement alone and then with order IDs. Record the number of unresolved orders, wrong destinations and time to a balanced export. The pilot has not been run. The six possible assignments in this example measure ambiguity under stated assumptions, not time saved, customer adoption or loss prevention.
