# Multi-Tenant Migration Guide — SRI PERIYANAYAGI INDUSTRIES

This guide explains how to safely upgrade the existing single-business **SRI PERIYANAYAGI INDUSTRIES** dataset into the new isolated multi-tenant workspace structure (`/businesses/sri-periyanayagi-industries/...`) without deleting or modifying any original data.

## Safety Guarantees

- **Zero hardcoded owner emails**: Migration access is gated solely by the existing `/admins/{uid}` marker document in Firestore.
- **Non-destructive copy**: Original root collections (`/admins`, `/users`, `/workerCompensation`, `/workerInvites`, `/attendance`, `/tasks`, `/notifications`, `/announcements`, `/settings`, `/auditLogs`) are preserved **read-only** in `firestore.rules`. No legacy document or Auth account is deleted.
- **Idempotent**: Re-running the migration skips creating an already-present workspace root or existing `userIndex` entry.
- **Backup first**: Step 1 exports a complete JSON snapshot before any write occurs.

## Step-by-Step Instructions

1. **Deploy Updated Application & Security Rules**
   - Deploy `firestore.rules` and the updated web build.
   - Verify **Authentication → Sign-in method** in Firebase Console has **Google** enabled (and **Email/Password** enabled if you want password-based registration and Worker ID logins).

2. **Sign In as the Existing Owner**
   - Open `/login` and click **Sign in with Google** using the existing owner account whose UID already has a marker document at `/admins/{uid}`.
   - Because `/userIndex/{uid}` does not exist yet for that UID, the app automatically detects `/admins/{uid}` and shows the **Upgrade Existing Workspace** screen.

3. **Step 1: Download Backup JSON**
   - Click **Step 1: Download Backup JSON**.
   - Store the downloaded `spi-legacy-backup-YYYY-MM-DD.json` file securely offline.

4. **Step 2: Run Workspace Copy Migration**
   - Click **Step 2: Migrate SRI PERIYANAYAGI INDUSTRIES**.
   - The client performs:
     1. Atomic creation of `/businesses/sri-periyanayagi-industries`, `/businesses/sri-periyanayagi-industries/members/{ownerUid}`, and `/userIndex/{ownerUid}`.
     2. Copy of workers, `workerCompensation`, pending `workerInviteIndex` entries, and `userIndex` entries for active Auth UIDs.
     3. Copy of `attendance`, `tasks` (+ `voiceNotes`), `notifications`, `announcements`, and `auditLogs`.
   - You are automatically redirected to `/owner`.

5. **Post-Migration Validation Checklist**
   - [ ] Total workers and designations match your backup JSON.
   - [ ] Today's attendance and historical attendance records appear under **Attendance**.
   - [ ] Assigned tasks and attached voice notes play correctly under **Tasks**.
   - [ ] Existing workers can sign in via Google (verified invite claim) or Email/Password and see only `SRI PERIYANAYAGI INDUSTRIES`.
   - [ ] Registering a second test business from `/register` produces an isolated workspace with zero visibility into `sri-periyanayagi-industries`.

## Rollback Plan

Because legacy root collections are never deleted or overwritten:
- If any issue is found during validation, redeploy the previous frontend build and prior `firestore.rules` revision.
- All original records remain intact inside the legacy root collections.
