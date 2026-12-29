# Myntrazon Security Specification

## 1. Data Invariants
1. **Product–QR Binding**: Every `/product_qrs/{productId}` document maps 1:1 to its product ID. Every `/orders/{orderId}` document MUST satisfy `incoming().qrProductId == incoming().productId` and `exists(/databases/$(database)/documents/products/$(incoming().productId))`.
2. **Online Payment Only (No COD)**: `orders.paymentMethod` is strictly constrained to `'UPI_QR'`. Cash On Delivery payloads are rejected at the Firestore rule layer.
3. **Manual Verification Gate**: Customers creating an order MUST set `status == 'Payment Verification Pending'` and `adminNote == ''`. Only a verified admin (`isAdmin()`) can transition an order to `Payment Verified`, `Order Confirmed`, `Processing`, `Shipped`, `Out for Delivery`, `Delivered`, or `Payment Rejected`.
4. **PII & Financial Proof Isolation**: Customer profiles (`/users/{userId}`), saved addresses, orders (`/orders/{orderId}`), payment screenshots (`/payment_proofs/{orderId}`), and live chats (`/chats/{chatId}`) are readable strictly by the owning user or an admin. Blanket `isSignedIn()` reads are forbidden.
5. **Admin Spoof Resistance**: `isAdmin()` checks either an existing `/admins/{uid}` document OR `request.auth.token.email == 'kamalsumlanlgh28@gmail.com' && request.auth.token.email_verified == true`.
6. **Temporal & Structural Integrity**: `createdAt` and `updatedAt` are validated against `request.time`. All strings and arrays have bounded lengths. Every create validates `hasAll` and `hasOnly` keys; every customer update uses `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Auto-Approve Order**: Customer creates order with `"status": "Payment Verified"` -> DENIED.
2. **COD Injection**: Customer creates order with `"paymentMethod": "COD"` -> DENIED.
3. **QR Swap Attack**: Customer creates order with `"productId": "prod_A", "qrProductId": "prod_B"` -> DENIED.
4. **Identity Spoofing on Order**: Customer A creates order with `"userId": "user_B"` -> DENIED.
5. **Shadow Admin Field on Profile**: Customer creates `/users/me` with `"isAdmin": true` -> DENIED.
6. **Email Spoof Admin**: Unverified account with `email: "kamalsumlanlgh28@gmail.com", email_verified: false` attempts to write `/products/p1` -> DENIED.
7. **PII Scrape List**: Customer A runs list query on `/orders` without `where('userId', '==', uid)` -> DENIED.
8. **Screenshot Theft**: Customer A reads `/payment_proofs/order_of_user_B` -> DENIED.
9. **Chat Hijack**: Customer A writes message inside `/chats/user_B/messages/m1` -> DENIED.
10. **Fake Admin Chat Reply**: Customer A writes message with `"senderRole": "admin"` inside own chat -> DENIED.
11. **ID Poisoning**: Attacker writes document ID of 500 chars with invalid characters -> DENIED.
12. **Client Timestamp Forgery**: Customer creates order with backdated `"createdAt"` instead of `request.time` -> DENIED.

## 3. Verification
Rules are validated statically via `@firebase/eslint-plugin-security-rules` and audited against every invariant above before deployment via `fax.DeployRules`.
