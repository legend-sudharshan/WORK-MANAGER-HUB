# Security Specification — SRI PERIYANAYAGI INDUSTRIES Work Manager

## 1. Core Data Invariants
1. Only a verified owner/administrator (`r.sudharshan4321@gmail.com` with `email_verified == true`, or a document in `/admins/{uid}`) can create, edit, deactivate, or list worker profiles in `/users` and `/workerCompensation`.
2. Daily wages and private notes in `/workerCompensation/{uid}` are strictly owner-only; workers receive `PERMISSION_DENIED` on any read or write.
3. Attendance records in `/attendance/{attendanceId}` use deterministic IDs (`{workerUid}_{YYYY-MM-DD}`), preventing duplicate check-ins per worker per day.
4. Workers can only create their own attendance check-in with `checkInAt == request.time` and `checkOutAt == null`, and can only update an open record to set `checkOutAt == request.time`. Workers can never alter `checkInAt`, past closed records, or other workers' attendance.
5. Tasks in `/tasks/{taskId}` can only be created, deleted, reassigned, approved, or rejected by the owner. Assigned workers can only update `status` to `accepted`, `in_progress`, or `completed`, along with `progressPercent`, `completionNotes`, `completedAt`, and `updatedAt`. Approved tasks are terminal-locked against worker edits.
6. `/auditLogs/{logId}` entries are strictly owner-created and immutable (`update` and `delete` denied for all clients).
7. Every `allow list` rule enforces ownership or admin scope directly in rules — never delegating filtering to the client.
8. Zero plaintext passwords or PINs are ever stored in Firestore.

## 2. The "Dirty Dozen" Malicious Payloads (All Must Return `PERMISSION_DENIED`)
1. **Self-Role Escalation**: Worker creates `/users/{uid}` with `role: "owner"`.
2. **Unverified Email Admin Spoof**: Caller with `email: "r.sudharshan4321@gmail.com"` and `email_verified: false` attempts to list `/users`.
3. **Worker Wage Snooping**: Worker calls `get /workerCompensation/{ownUid}` to read their daily wage or notes.
4. **Shadow Field Injection**: Worker updates `/users/{ownUid}` with extra key `{ language: "ta", active: true, isAdmin: true }`.
5. **Cross-Worker PII Read**: Worker A calls `get /users/{workerBUid}` to read Worker B's phone number.
6. **Blanket User List Scraping**: Worker calls `list /users`.
7. **Timestamp Forgery on Check-In**: Worker creates `/attendance/{uid}_2026-12-23` with a forged past `checkInAt` timestamp instead of `serverTimestamp()`.
8. **Retroactive Attendance Tampering**: Worker updates a closed attendance record (`checkOutAt != null`) or modifies `checkInAt`.
9. **Worker Self-Approval of Task**: Assigned worker updates `/tasks/{taskId}` setting `status: "approved"`.
10. **Editing Terminal Approved Task**: Assigned worker updates a task whose current `status` is `"approved"`.
11. **ID Poisoning**: Caller attempts `create /tasks/<150-char-invalid-id-with-symbols>`.
12. **Audit Log Tampering**: Even the owner attempts `update` or `delete` on `/auditLogs/{logId}`.
