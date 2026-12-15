# WooCommerce backend connector

This connector links a merchant's existing WooCommerce orders to Ajolopeso's
Base native USDC API. It is a backend module, not an installable WordPress
payment gateway. A merchant must provide a checkout integration that creates
pending Woo orders with payment method `ajolopeso` and calls
`createWooCheckout` from a trusted server. Never expose API credentials or the
buyer checkout token in logs.

## Setup

1. Apply `woocommerce-schema.sql` to the merchant's PostgreSQL database.
2. Configure an HTTPS WooCommerce origin and REST API credentials with the
   required order permissions. See the [WooCommerce authentication guide](https://developer.woocommerce.com/docs/apis/rest-api/authentication/).
3. Configure the Ajolopeso API origin, checkout origin and merchant API key on
   the server. Provide a unique stable `storeId` of 12–64 safe characters.
4. This version supports USD orders only. Set `quote` to
   `USD_USDC_1_TO_1` only when the merchant has explicitly agreed to that
   conversion. Other currencies need a separate approved quote mechanism.
5. Call `createWooCheckout({ wooOrderId, config, pool })` and redirect the
   buyer to the returned checkout URL when it is present. The pool must be a
   PostgreSQL pool. The module reads the order total from WooCommerce.
6. In the webhook handler, pass the untouched request bytes and headers to
   `queueWooPayment` with the webhook signing secret, expected merchant
   recipient and pool. Return success only after the database update succeeds.
7. Run `reconcileNextWooPayment` in a supervised merchant worker. Monitor
   failures and pending rows. The worker checks the current order and records
   the transaction ID through WooCommerce's order API. Repeated attempts check
   the existing transaction ID before requesting payment completion again.

## Operational limits

The WooCommerce REST API does not provide an atomic compare-and-set operation
for order updates. Prevent concurrent edits to pending orders during payment
completion and investigate any mismatches manually. Handle refunds, expired
orders, downtime and webhook retries in the merchant's operating procedure.
No public store is configured by this module. Confirm the merchant's live
configuration and verify an authorized payment before enabling fulfillment.

Run the local checks with `node --test woocommerce.test.mjs`. These checks
exercise local behavior and do not establish that a store or production
payment service is live.
