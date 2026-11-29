# Security Specification: Bitácora Cloud Storage, Telemetry & Support

## 1. Data Invariants
- **Private Notebooks (`/users/{userId}`)**:
  - Strictly one root document per authenticated user (`request.auth.uid == userId`).
  - Listing `/users` is strictly denied (`allow list: if false`) so no user—not even admin—can enumerate or inspect private notes.
- **Anonymous Activity Counters (`/user_stats/{userId}`)**:
  - Contains strictly numeric counters and server timestamps (`uid`, `tasksCount`, `completedCount`, `contextsCount`, `pagesCount`, `createdAt`, `lastActiveAt`); zero PII and zero note contents.
  - Only the verified owner can create/update/delete their own stats doc with server timestamps (`request.time`); only the verified admin (`fedeolivera93@gmail.com` with `email_verified == true`) can `list` all stats.
- **Support Tickets (`/support_tickets/{ticketId}`)**:
  - Only verified signed-in Google users (`email_verified == true`) can create tickets; guests/unauthenticated requests are denied.
  - On creation, `authorUid == request.auth.uid`, `authorEmail == request.auth.token.email`, `status == 'open'`, `adminReply == ''`, and `createdAt == request.time && updatedAt == request.time`.
  - Users can only `get` or `list` their own tickets (`authorUid == request.auth.uid`).
  - Only verified admin (`fedeolivera93@gmail.com`) can read all tickets or update `status` and `adminReply` (keeping `authorUid`, `authorEmail`, `subject`, `message`, `createdAt` immutable).

## 2. Dirty Dozen Payloads & Attack Scenarios
1. **Unauthenticated Ticket Creation**: Guest/unauthenticated user attempts `CREATE /support_tickets/t1` -> Denied.
2. **Unverified Email Admin Spoof**: Token claiming `email: 'fedeolivera93@gmail.com'` with `email_verified: false` attempts `LIST /support_tickets` or `LIST /user_stats` -> Denied.
3. **Cross-User Ticket Snooping**: Non-admin user B attempts `GET /support_tickets/ticketA` or `LIST /support_tickets` without `where('authorUid', '==', uidB)` -> Denied.
4. **Author Impersonation**: User B creates a ticket setting `authorUid: userA` or `authorEmail: a@example.com` -> Denied.
5. **Pre-Resolved / Spoofed Admin Reply on Create**: User creates ticket with `status: 'resolved'` or `adminReply: 'Approved'` -> Denied.
6. **Shadow Field Injection**: Ticket or stats payload contains extra ghost field (`isAdmin: true`) -> Denied by strict `keys().hasOnly(...)`.
7. **Non-Admin Ticket Status Tampering**: Ticket author attempts `UPDATE /support_tickets/t1` changing `status` or `adminReply` -> Denied.
8. **Admin Immutable Field Tampering**: Update attempts to rewrite `message`, `subject`, `authorUid`, or `createdAt` -> Denied.
9. **Client Timestamp Forgery**: Creating/updating `user_stats` or `support_tickets` with backdated client timestamp instead of `request.time` -> Denied.
10. **Non-Admin User Stats Enumeration**: Regular signed-in user attempts `LIST /user_stats` -> Denied.
11. **Private Notebook Enumeration**: Admin or user attempts `LIST /users` or `GET /users/otherUid` -> Denied.
12. **Resource / ID Poisoning**: Creating document with 500-char ID or 50KB message exceeding `size() <= 2000` -> Denied.
