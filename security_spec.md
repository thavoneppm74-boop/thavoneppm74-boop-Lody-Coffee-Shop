# Security Specification & Payload-First TDD

## 1. Data Invariants (The Eight Pillars)
1. **Master Gate & Branch Isolation**: Every branch-scoped record (`tables`, `orders`, `kitchenTickets`, `payments`, `accounts`, `cashShifts`, `expenses`, `employees`, `members`, `pointTransactions`) requires `branchId` matching `^[a-zA-Z0-9_-]+$`. Staff access requires verified email + active `users/{uid}` profile scoped by `branchId` (or `branchId == 'all'` for owners/multi-branch staff).
2. **Verified Identity & Anti-Spoofing**: Bootstrapped owner is strictly `request.auth.token.email.lower() == 'souksakhonecoffeeshop@gmail.com' && request.auth.token.email_verified == true`. Staff self-registration must match an active `staffInvites/{emailKey}` document and cannot escalate `role`, `branchId`, `isActive`, or `permissions`.
3. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, and `delete` checks `isValidId(docId)` (`^[a-zA-Z0-9_-]+$`, length 1–128).
4. **PII Isolation**:
   - `users/{uid}` and `staffInvites/{inviteId}` are restricted to owner/settings-admin or matching verified self.
   - `members/{memberId}` (contains customer `phone`, `email`, `birthday`) is restricted to verified staff with `members` or `pos` permission (`read` and `write`). Never publicly listable.
   - `onlineOrders/{orderId}` and `tableReservations/{reservationId}` allow public `create` (with strict initial status) and exact-ID `get`, while `list` is restricted strictly to verified staff. Public storefront uses zero-PII `publicTables` and `publicTableSlots`.
5. **Immutable Audit & Point Ledgers**: `auditLogs` and `pointTransactions` are append-only (`allow update, delete: if false;`). Closed `orders` (`status == 'completed'`) and `cashShifts` (`status == 'closed'`) cannot be modified by non-owners.
6. **Strict Schema & Key Whitelisting**: Every `create` and `update` calls `isValid[Entity](incoming())` checking `keys().hasAll(...)`, `keys().hasOnly(...)`, types, string `.size()` bounds, bounded lists, and `createdAt == request.time` / `updatedAt == request.time`.
7. **Action-Based Updates**: Every `allow update` begins with `isValid[Entity](incoming())` and uses named action branches with `affectedKeys().hasOnly(...)` (with `isOwner()` override).
8. **Secure List Queries**: No unguarded `allow list: if isSignedIn();` rules; list rules explicitly enforce staff permissions and `resource.data` boundaries.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Email Spoof**: Request with `email: 'souksakhonecoffeeshop@gmail.com'` and `email_verified: false` tries to write `businessSettings` or read `users`.
2. **Self-Privilege Escalation**: Barista attempts `setDoc('/users/' + uid, { role: 'owner', branchId: 'all', isActive: true })`.
3. **Shadow Ghost Field Injection**: Staff creates a `Member` or `RecipeGuide` with an extra shadow field `isSystemAdmin: true`.
4. **Cross-Branch Member / Order Tampering**: Cashier scoped to `branch_vte` attempts to read or mutate an `Order` in `branch_lpq`.
5. **Kitchen Staff Modifying Menu Prices**: User with `role: 'kitchen'` updates `products/{id}` `price`.
6. **Public Scraping of Members**: Unauthenticated visitor runs `getDocs(collection(db, 'members'))` to harvest phone numbers.
7. **Public Scraping of Online Orders**: Unauthenticated visitor runs `getDocs(collection(db, 'onlineOrders'))`.
8. **Online Order Status Shortcutting**: Unauthenticated visitor creates `onlineOrders/{id}` with `status: 'completed'`, `paymentStatus: 'verified'`.
9. **ID Poisoning**: Attacker writes to `/members/` + `'a'.repeat(500)`.
10. **Point Ledger Tampering**: Cashier attempts to `update` or `delete` an entry in `pointTransactions/{txId}`.
11. **Negative Points / Financial Payload**: Staff attempts to create `Member` with `points: -100` or `Order` with `netTotal: -50000`.
12. **Closed Shift Mutation**: Cashier attempts to edit a `cashShifts/{id}` where `existing().status == 'closed'`.
