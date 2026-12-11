# Security Specification & Payload-First TDD (Restaurant & Café Management System)

## 1. Data Invariants (The Eight Pillars)
1. **Master Gate & Branch Isolation**: Every branch-scoped record (`tables`, `orders`, `kitchenTickets`, `payments`, `accounts`, `cashShifts`, `expenses`, `employees`, `attendance`, `payroll`, `purchaseOrders`, `goodsReceipts`, `stockMovements`) requires `branchId` matching `^[a-zA-Z0-9_\\-]+$`. Non-owner staff can only read/write documents matching their assigned `branchId`.
2. **Verified Identity & Anti-Spoofing**: Bootstrapped owner is strictly `request.auth.token.email == 'thaprovcoor@gmail.com' && request.auth.token.email_verified == true`. Staff roles are resolved exclusively from `/users/$(request.auth.uid)` (`isActive == true`). Self-registration cannot assign `role: 'owner'` or modify RBAC fields (`role`, `branchId`, `isActive`, `permissions`).
3. **Path Variable Hardening**: Every single-doc `get`, `create`, `update`, `delete` validates `isValidId(docId)` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).
4. **PII Isolation**:
   - `users/{uid}` and `staffInvites/{inviteId}` are strictly restricted to owner/manager or matching verified user (`uid == request.auth.uid`), never blanket-readable by all signed-in users.
   - `onlineOrders/{orderId}` contains customer `customerName`, `customerPhone`, `deliveryAddress`. Public customers can `create` with valid initial state (`status == 'received'`, `paymentStatus in ['unpaid', 'pending_verification']`) and `get` only a specific tracking `orderId`, while `list` is restricted strictly to verified staff!
   - `tableReservations/{reservationId}` contains guest `guestName` and `guestPhone` (plus optional `preOrderItems` and `alertMinutesBefore`) (`allow get` by exact booking ID only, `allow list` strictly verified staff including `kds:view` for advance prep visibility; paired atomically via `existsAfter` with zero-PII `publicTableSlots/{slotId}`). Non-PII `publicTables/{tableId}` and `publicTableSlots/{slotId}` expose only `available` tables publicly (hiding `occupied`, `billing`, `cleaning`, and approved `reserved` slots) without leaking guest identity.
5. **Immutable Financial & Audit Records**: `auditLogs` and `stockMovements` are append-only (`allow update, delete: if false;`). Closed `orders` (`status == 'completed'`) and `cashShifts` (`status == 'closed'`) cannot be mutated by non-owners. `onlineOrders` cannot transition to `status == 'completed'` unless `paymentStatus == 'verified'`.
6. **Strict Schema & Key Whitelisting**: Every `create` and `update` invokes `isValid[Entity](incoming())` checking required keys, allowed keys (`hasOnly`), types, string `.size()` bounds, and numeric bounds (`>= 0`, `kitchenStatus in ['ok', 'low', 'out']`, `alertMinutesBefore` within 5–1440).
7. **Action-Based Updates**: Every `allow update` validates `isValid[Entity](incoming())` first and partitions updates into explicit named actions with `affectedKeys().hasOnly(...)` or `isOwner()`.
8. **Secure List Queries**: No `allow list: if isSignedIn()` blanket rules without evaluating `resource.data` role/branch constraints.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Email Spoof**: User with `email: 'thaprovcoor@gmail.com'` and `email_verified: false` tries to read `users` or write `branches`.
2. **Self-Privilege Escalation**: Cashier signs in and attempts `setDoc('/users/' + uid, { role: 'owner', branchId: 'all', isActive: true })`.
3. **Shadow Ghost Field Injection**: Staff tries to create a `Product` with an extra shadow field `isSystemVerified: true`.
4. **Cross-Branch Order Tampering**: Cashier assigned to `branch_vte` attempts to read or create an `Order` with `branchId: 'branch_lpq'`.
5. **Kitchen Staff Modifying Prices**: User with `role: 'kitchen'` attempts to update `products/{id}` price.
6. **Public Scraping of Online Orders**: Unauthenticated visitor executes `list` (`getDocs(collection(db, 'onlineOrders'))`) to harvest customer phone numbers.
7. **Online Order Status Shortcutting**: Unauthenticated visitor creates an `onlineOrder` with `status: 'completed'` and `paymentStatus: 'verified'`.
8. **ID Poisoning**: Attacker attempts `setDoc('/tables/' + 'a'.repeat(500), ...)` or invalid characters `../admin`.
9. **Audit Log Tampering**: Manager attempts to `delete` or `update` an entry in `auditLogs`.
10. **Stock Ledger Tampering**: Storekeeper attempts to `update` a historical `stockMovements` document instead of appending an adjustment.
11. **Closed Shift Re-opening**: Cashier attempts to mutate a `cashShift` whose `existing().status == 'closed'`.
12. **Negative Financial Payload**: Staff attempts to record a `Payment` with `amount: -50000` or `Order` with `netTotal: -1000`.
