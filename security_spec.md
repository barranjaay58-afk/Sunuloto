# Security Specification — SUNU LOTO

## 1. Data Invariants
1. **PII Isolation (`/users/{userId}`)**: A player's profile (email, WhatsApp, fullName, country) can ONLY be read (`get`) or modified by the owning user (`request.auth.uid == userId`) or a verified Admin. Blanket `list` on `/users` is forbidden for regular players.
2. **Ticket Ownership & Privacy (`/tickets/{ticketId}`)**: A player can only create tickets with `userId == request.auth.uid`, initial `status == 'pending'`, `priceFcfa == 500`, and `winnerRank == 0`. A player can only `get` or `list` tickets where `resource.data.userId == request.auth.uid`, unless `isAdmin()`.
3. **Immutable Ownership & Price**: `userId`, `ticketId`, `ticketNumber`, `ticketCode`, `priceFcfa`, `createdAt` can never be changed after ticket creation.
4. **Controlled Status Transition**: A regular owner can only transition a ticket from `'pending'` to `'paid'` via Wave confirmation (`affectedKeys().hasOnly(['status', 'paidAt', 'waveReference', 'updatedAt'])`). Only `isAdmin()` can toggle a ticket back to `'pending'` or assign `winnerRank` (`1`, `2`, `3`).
5. **Public Draw Counter Integrity (`/draws/{drawId}`)**: Public `get` is permitted (zero PII). Non-admin users may only atomically increment `nextTicketNumber` (+1 to +5) or `soldCount` (+1 to +5 within `maxTickets`).
6. **Verified Admin Only**: `isAdmin()` strictly requires `request.auth.token.email_verified == true` when matching the bootstrapped admin email (`barranjaay58@gmail.com`) or an `/admins/{uid}` document.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/users` or `/tickets`.
2. User A attempting to `get` or `list` User B's `/users/{userB}` or `/tickets` (`where('userId', '==', userB)`).
3. User creating `/users/{userId}` with a shadow field `isAdmin: true` or `role: 'admin'`.
4. User updating `/users/{userId}` with modified `uid` or `createdAt`.
5. User creating `/tickets/{ticketId}` with `userId` belonging to another player (identity spoofing).
6. User creating `/tickets/{ticketId}` already marked `status: 'paid'` or `winnerRank: 1` (state shortcutting).
7. User creating `/tickets/{ticketId}` with `priceFcfa: 0` or `whatsapp: '123'` (under 9 chars).
8. User updating their own ticket to set `winnerRank: 1` or `priceFcfa: 10`.
9. User updating their own ticket with a 5KB string in `ownerName` (resource poisoning).
10. Unverified email account attempting to spoof admin email `barranjaay58@gmail.com` (`email_verified: false`).
11. Regular user trying to `delete` a ticket or write to `/admins/{uid}`.
12. Regular user attempting to decrement `soldCount` or overwrite `lastDrawWinners` on `/draws/current`.
