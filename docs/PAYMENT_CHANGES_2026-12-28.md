# Payment Changes on December 28, 2026

## Scope

This document records the payment-related changes completed in the local project on December 28, 2026. The implementation supports EasyPay and ZPAY as independent payment providers while retaining the existing official Alipay integration.

## Provider configuration

- Added independent ZPAY configuration with its own enable switch, gateway URL, merchant ID, API key, and minimum recharge amount.
- Kept EasyPay configuration independent from ZPAY.
- Added provider-qualified payment method keys so identical payment types from different providers do not collide.
- A global payment switch remains required for EasyPay and ZPAY. ZPAY also has its own provider switch.
- Added provider-specific callback and return routes.

The callback routes are:

```text
/api/payments/notify/easypay
/api/payments/return/easypay
/api/payments/notify/zpay
/api/payments/return/zpay
```

When the callback setting is empty, the application derives the correct provider route from `serverBaseUrl`.

## Checkout flow

- EasyPay and ZPAY can both be enabled at the same time.
- Each frontend payment method carries its provider identity, so the backend selects the matching gateway configuration.
- Added EasyPay API QR creation through `mapi.php`.
- Added ZPAY API QR creation through `mapi.php`.
- Added validation for returned order number, amount, merchant, payment type, and secure HTTPS checkout URLs.
- Preserved redirect checkout as a fallback when QR creation is unavailable.
- Added client IP forwarding where supported by the gateway protocol.

## Payment confirmation and reconciliation

- Added provider-specific callback handling for EasyPay and ZPAY.
- Callback verification checks the signature, merchant ID, trade status, order number, payment type, amount, and provider identity before crediting points.
- Added active order reconciliation for pending orders.
- EasyPay order lookup uses `type=2` because SanHub stores the gateway system order number in `out_trade_no`.
- Added ZPAY order lookup through its order API.
- Reconciliation remains idempotent. Repeated callbacks or status checks cannot credit the same order twice.
- Added a background reconciliation sweep for pending payment orders.

## Recharge dialog improvements

- Added an elapsed payment wait timer.
- Added automatic payment status checks every four seconds while the dialog is open.
- Added a manual “check payment now” action.
- Added QR code display for providers returning a QR reference or QR image.
- Kept the dialog open after successful payment.
- Added a success panel showing credited points and current balance.
- The user can continue recharging, continue creating, or close the dialog.
- Fixed the light-theme custom amount input so entered text remains visible on the light background.

## Admin configuration

The payment administration page now exposes:

- EasyPay enable switch and credentials.
- EasyPay redirect or API QR payment method configuration.
- ZPAY enable switch and credentials.
- Provider-specific minimum recharge amounts.
- Payment method ordering and provider-qualified JSON configuration.
- Existing official Alipay settings remain available separately.

Example payment method configuration:

```json
[
  {
    "name": "EasyPay",
    "type": "alipay",
    "provider": "easypay",
    "qrCode": false,
    "color": "#0EA0D3"
  },
  {
    "name": "ZPAY",
    "type": "alipay",
    "provider": "zpay",
    "qrCode": false,
    "color": "#1677FF"
  }
]
```

Set `qrCode` to `true` for a provider when its API QR flow should be used. The array order controls the default frontend order.

## Database and migration

- Added persistent ZPAY configuration columns.
- Added migration `core-006-zpay-config` for existing installations.
- No payment order data is deleted or rewritten by this change.
- API keys are not returned by the admin settings response. Existing masked-key behavior is preserved.

## Verification completed

- TypeScript compilation passed.
- Payment regression tests passed, including EasyPay, ZPAY, callback verification, active order lookup, and idempotent credit behavior.
- Local Docker image was rebuilt.
- Local application health endpoint returned `status: ok`.
- Local MySQL container remained healthy.
- Local test orders included successful EasyPay and ZPAY payments with one-time point crediting.

Recommended commands for future verification:

```text
npx tsc --noEmit --pretty false
node --test scripts/payments.test.cjs

docker compose -p sanhub-local ps
curl http://127.0.0.1:3178/api/health
```

## Operational notes

- Production callback URLs must use a publicly reachable HTTPS domain. A `127.0.0.1` callback cannot be reached by a remote payment provider.
- Test EasyPay and ZPAY separately with small amounts before enabling both for users.
- Do not reuse the same provider value for both channels. Use `easypay` and `zpay` explicitly.
- The EasyPay and ZPAY API protocols are similar, but their gateway URLs, credentials, callback endpoints, and active order APIs remain separate.