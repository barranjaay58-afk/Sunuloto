# Security Specification — SUNU LOTO (Wave, Parrainage & Fidélité 5+1)

## 1. Data Invariants
1. **PII Isolation (`/users/{userId}`)**: A player's profile can ONLY be read (`get`) by the owning user (`request.auth.uid == userId`) or a verified Admin. Blanket `list` on `/users` is forbidden for regular players.
2. **Wallet, Referral & Loyalty Integrity (`/users/{userId}`)**:
   - New accounts MUST start with `balanceFcfa == 0`, `referralProgress == 0`, `totalReferrals == 0`, `referralCreditAwarded == false`, `referralHistory.size() == 0`, `loyaltyCount == 0`, and `freeTicketsAvailable == 0`.
   - Regular users can NEVER arbitrarily increase `balanceFcfa`, `loyaltyCount`, or `freeTicketsAvailable`.
   - On Wave ticket validation (`isAdmin()`), the admin atomically increments the buyer's `loyaltyCount` (and unlocks `+1 freeTicketsAvailable` every 5 paid tickets) and awards referral credit (`+150 FCFA` per 3 referred friends).
   - On Balance purchase (`500 FCFA` deducted from `balanceFcfa` in 1-to-1 atomic transaction with `lastBalanceTicketId`), `loyaltyCount` advances by +1 (unlocking `+1 freeTicketsAvailable` at 5).
   - On Loyalty Free Ticket redemption, `freeTicketsAvailable` decrements by 1 in a 1-to-1 atomic transaction paired with `lastLoyaltyTicketId == ticketId` creating a `0 FCFA` `paid` ticket (`paymentMethod == 'loyalty'`). Loyalty free tickets do NOT increment `loyaltyCount`.
3. **Ticket Ownership & Anti-Fraud (`/tickets/{ticketId}`)**:
   - Wave tickets start `'pending'` (`500 FCFA`) and can only move `'pending' -> 'verifying'` by the owner, and `'paid'` or `'rejected'` ONLY by `isAdmin()`.
   - Balance tickets (`500 FCFA`) and Loyalty free tickets (`0 FCFA`) require exact atomic balance or `freeTicketsAvailable` decrements on `/users/{uid}`.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/users` or `/tickets`.
2. User creating `/users/{userId}` with `loyaltyCount: 5`, `freeTicketsAvailable: 1`, or `balanceFcfa: 500`.
3. User updating `/users/{userId}` to inflate `loyaltyCount` or `freeTicketsAvailable` or `balanceFcfa`.
4. User redeeming a `loyalty` free ticket (`priceFcfa: 0, status: 'paid'`) when `freeTicketsAvailable == 0`.
5. User minting two free tickets using a single `freeTicketsAvailable` decrement (blocked by `lastLoyaltyTicketId == ticketId`).
6. User creating a `wave` or `balance` ticket with `priceFcfa: 0`.
7. User updating `/tickets/{ticketId}` to set `status: 'paid'` without `isAdmin()`.
8. User registering with their own referral code (`referredByUid == request.auth.uid`).
9. User updating their own ticket to set `winnerRank: 1`.
10. User updating a `'rejected'` ticket back to `'verifying'` or `'pending'`.
11. Unverified email spoofing admin email `barranjaay58@gmail.com`.
12. Regular user attempting to increment `soldCount` on `/draws/current` without a valid balance or loyalty deduction.
