# EasyPay Payment Reconciliation Fix

## Symptom

EasyPay showed a successful payment, but the recharge dialog remained pending and the user balance was not credited.

## Root cause

SanHub stores the EasyPay system order number in `payment_orders.out_trade_no`. EasyPay requires `type=2` when `/api/findorder` receives this system order number. The reconciliation code sent `type=1`, so EasyPay returned `code=201` with an invalid-order response even for a paid order.

## Fix

- Updated `lib/easypay.ts` to query EasyPay with `type=2`.
- Updated `scripts/payments.test.cjs` to assert the corrected query parameter.
- Kept amount, merchant, payment type, and trade status checks unchanged.
- Kept the transactional and idempotent credit path unchanged.

## Verification

- TypeScript compilation passed.
- Payment regression tests passed.
- Local Docker health check passed.
- Real order `SH1798441687048KCD4JD` reconciled to `succeeded`.
- Provider trade number `Y2026122815080774805` was recorded.
- The 100-point credit was applied once. Repeated status checks did not increase the balance again.

## Environment note

When testing on localhost, EasyPay cannot call a `127.0.0.1` notify URL from its server. The client status poll and server reconciliation must therefore be able to query EasyPay. Production must use a public HTTPS `payment_server_base_url` for asynchronous notifications.
