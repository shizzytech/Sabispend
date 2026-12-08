# SabiSpend Database Schema & System Design (OTP-Free)

This document outlines the Supabase PostgreSQL database schema, Row-Level Security (RLS) requirements, and identity/invitation architecture for **SabiSpend**, designed for an OTP-free, deep-link-based group expense-sharing and collection workflow.

## Core Principles

- **Group Creator / Owner**: A fully authenticated user in `auth.users` (e.g., via email/password or Google OAuth) linked to a canonical row in `public.users`. Authenticated users can create and manage groups.
- **Group Members (Guests)**: Lightweight identities in `public.users` created automatically when invited or when joining via an invite link—no password or OTP required.
- **Identifier**: A member's phone number is hashed deterministically (`sha256(phone)`) into `phone_hash` so raw phone numbers are not required as primary identifiers. For authenticated email/OAuth users without a phone number, `getCurrentUser()` falls back to `sha256(authUser.id)`.
- **Self-Healing Profile Linking**: When an authenticated user visits `/dashboard` or `/auth/callback`, `getCurrentUser()` links any existing `user_id` guest cookie or matching `phone_hash` row to their `auth_id`, or creates a new `public.users` row if none exists.
- **Two Expense Funding Models**:
  - **Expense Reimbursement (`funding_type = 'reimbursement'`)**: One member (`paid_by_user_id`) paid upfront; other participating members owe their shares to that payer.
  - **Group Collection (`funding_type = 'collection'`)**: Nobody has paid yet (`paid_by_user_id = null`); participating members contribute their agreed shares toward a shared bill before the group makes the payment.

---

## Data Model (Tables)

### 1. `auth.users` (Managed by Supabase Auth)

Managed internally by Supabase Auth for users who sign up or sign in with email/password or OAuth. Application tables reference `public.users.id`, which links to `auth.users.id` via `users.auth_id`.

| Column | Type | Description |
|---|---|---|
| `id` | `uuid` | **Primary Key.** Unique identifier from Supabase Auth (`auth.uid()`). |
| `email` | `varchar` | User's email address. |
| `phone` | `varchar` | User's phone number (if provided). |
| `raw_user_meta_data` | `jsonb` | Includes `full_name`, `avatar_url`, etc. |

### 2. `public.users`

Canonical record for every person in the system—both authenticated users and guest members.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | **Canonical App-Level ID.** Referenced by `groups`, `group_members`, `invites`, `expenses`, and `expense_splits`. |
| `auth_id` | `uuid` | `REFERENCES auth.users(id)`, `UNIQUE` | **Nullable.** Links to `auth.users(id)` for authenticated users; `null` for guest identities. |
| `phone_hash` | `text` | `UNIQUE`, `NOT NULL` | Deterministic SHA-256 hash of the phone number (or `sha256(auth_id)` fallback for email/OAuth signups without a phone). |
| `phone_number` | `text` | | Normalized WhatsApp / phone number (`+234...`) collected during signup, profile settings, or invite flows for direct WhatsApp reminders. |
| `share_contribution_history` | `boolean` | `NOT NULL DEFAULT true` | User consent flag for sharing anonymized cross-cycle reliability stats with rotational co-members. |
| `display_name` | `text` | | User's display name (from profile metadata, invite form, or settings). |
| `avatar_url` | `text` | | URL for the user's profile picture. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the user record was created. |

### 3. `public.groups`

Stores expense-sharing groups.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the group. |
| `name` | `text` | `NOT NULL` | Name of the group. |
| `icon_url` | `text` | | URL or identifier for the group's icon. |
| `group_kind` | `text` | `NOT NULL`, `DEFAULT 'shared_expense'`, `CHECK (group_kind IN ('shared_expense', 'rotational', 'accumulated_savings'))` | `'shared_expense'` for shared bills/collections; `'rotational'` for Ajo/Esusu/Adashe rotating contributions; `'accumulated_savings'` for individual or shared accumulated savings over time. |
| `owner_id` | `uuid` | `NOT NULL`, `REFERENCES public.users(id)` | Canonical `users.id` of the authenticated creator/owner. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the group was created. |

### 4. `public.invites`

Manages both direct (1-to-1) invites and shareable community/group invite links.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the invite record. |
| `token` | `text` | `UNIQUE`, `NOT NULL` | Shareable token used in `/i/{token}` and `/decline/{token}`. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES public.groups(id) ON DELETE CASCADE` | Target group. |
| `group_name` | `text` | | **Denormalized** group name for fast invite landing rendering. |
| `invited_by` | `uuid` | `NOT NULL`, `REFERENCES public.users(id)` | Canonical `users.id` of the inviter. |
| `inviter_name` | `text` | | **Denormalized** display name of the inviter. |
| `invite_type` | `text` | `NOT NULL`, `DEFAULT 'direct'`, `CHECK (invite_type IN ('direct', 'group'))` | `'direct'` for single-use personal invites; `'group'` for reusable community join links. |
| `max_uses` | `integer` | | `1` for `'direct'` invites; `null` for unlimited `'group'` invites. |
| `used_count` | `integer` | `NOT NULL`, `DEFAULT 0` | Number of times the invite has been accepted/used. |
| `target_user_id` | `uuid` | `REFERENCES public.users(id)` | **Nullable.** Target guest/user ID for `'direct'` invites. |
| `invited_phone_number` | `text` | | **Nullable.** Raw phone number on `'direct'` invites used to build WhatsApp share links. |
| `role` | `text` | `NOT NULL`, `DEFAULT 'member'`, `CHECK (role IN ('owner', 'member'))` | Role granted upon joining. |
| `status` | `text` | `NOT NULL`, `DEFAULT 'active'`, `CHECK (status IN ('active', 'accepted', 'declined', 'expired', 'revoked'))` | Lifecycle status of the invite. |
| `expires_at` | `timestamptz` | | **Nullable.** Expiration timestamp; `null` means no expiration. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the invite was created. |

### 5. `public.group_members`

Maps users to the groups they belong to.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique membership record ID. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES public.groups(id) ON DELETE CASCADE` | Group ID. |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES public.users(id) ON DELETE CASCADE` | Member's canonical `users.id`. |
| `role` | `text` | `NOT NULL`, `CHECK (role IN ('owner', 'member'))` | Member role within the group. |
| `joined_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the user joined. |
| **Constraint** | | `UNIQUE (group_id, user_id)` | Prevents duplicate memberships. |

### 6. `public.expenses`

Stores all three expense funding arrangements (`reimbursement`, `group_collection`, and `partial_advance`).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the expense. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES public.groups(id) ON DELETE CASCADE` | Group this expense belongs to. |
| `title` | `text` | | Short expense title (e.g., `'NEPA Electricity'`). |
| `description` | `text` | `NOT NULL` | Expense description or notes. |
| `amount` | `numeric` | `NOT NULL`, `CHECK (amount > 0)` | Total expense amount. |
| `advance_amount` | `numeric` | `NOT NULL`, `DEFAULT 0` | Upfront amount already paid to the provider (`amount` for `'reimbursement'`, partial amount for `'partial_advance'`, `0` for `'group_collection'`). |
| `funding_type` | `text` | `NOT NULL`, `DEFAULT 'reimbursement'`, `CHECK (funding_type IN ('reimbursement', 'collection', 'group_collection', 'partial_advance'))` | Funding arrangement (`'reimbursement'`, `'group_collection'`, or `'partial_advance'`). |
| `status` | `text` | `NOT NULL`, `DEFAULT 'pending'` | Expense lifecycle status (`'awaiting_reimbursement'`, `'awaiting_contributions'`, `'partially_funded'`, `'partially_collected'`, `'fully_collected'`, `'paid_to_provider'`, `'settled'`). |
| `paid_by_user_id` | `uuid` | `REFERENCES public.users(id)` (FK: `expenses_paid_by_user_id_fkey`) | **Nullable.** Canonical `users.id` of the upfront payer (`null` for `'group_collection'`). |
| `created_by` | `uuid` | `REFERENCES public.users(id)` | Canonical `users.id` of the member who created the expense. |
| `provider_paid` | `boolean` | `NOT NULL`, `DEFAULT false` | Whether the service provider / bill itself has been paid in full. |
| `provider_paid_at` | `timestamptz` | | Timestamp when the bill was paid in full to the service provider. |
| `category` | `text` | | Expense category (e.g., `'utilities'`, `'contribution'`, `'food'`). |
| `date` | `date` | `NOT NULL`, `DEFAULT now()` | Date the expense occurred or was scheduled. |
| `is_pay_when_you_can` | `boolean` | `DEFAULT false` | Flag for flexible "pay when you can" expenses. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the expense was logged. |

### 7. `public.expense_splits`

Details each participating member's agreed share and running payment progress.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the split. |
| `expense_id` | `uuid` | `NOT NULL`, `REFERENCES public.expenses(id) ON DELETE CASCADE` | Parent expense ID. |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES public.users(id)` | Canonical `users.id` responsible for this share/contribution. |
| `amount` | `numeric` | `NOT NULL` | Agreed share / amount owed for this member. |
| `amount_paid` | `numeric` | `NOT NULL`, `DEFAULT 0` | Cumulative amount paid so far by this member across all `expense_payments`. |
| `status` | `text` | `NOT NULL`, `DEFAULT 'pending'`, `CHECK (status IN ('pending', 'partially_paid', 'paid'))` | Payment status of this member's share. |
| `is_paid` | `boolean` | `NOT NULL`, `DEFAULT false` | `true` once `amount_paid >= amount`. |
| `paid_at` | `timestamptz` | | Timestamp when the share/contribution was fully settled. |

### 8. `public.expense_payments`

Immutable ledger of individual member payments (supporting partial installments such as ₦2,000 today + ₦3,000 tomorrow without overwriting prior payments).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique payment ID. |
| `expense_id` | `uuid` | `NOT NULL`, `REFERENCES public.expenses(id) ON DELETE CASCADE` | Related expense. |
| `split_id` | `uuid` | `REFERENCES public.expense_splits(id) ON DELETE CASCADE` | Related member split record. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES public.groups(id) ON DELETE CASCADE` | Group this payment belongs to. |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES public.users(id)` | Member making the payment. |
| `amount` | `numeric` | `NOT NULL`, `CHECK (amount > 0)` | Amount paid in this transaction. |
| `payment_date` | `date` | `NOT NULL`, `DEFAULT now()` | Date of payment. |
| `payment_method` | `text` | `NOT NULL`, `DEFAULT 'bank_transfer'` | Payment method (`'bank_transfer'`, `'cash'`, `'mobile_money'`, `'card'`, `'other'`). |
| `recorded_by` | `uuid` | `REFERENCES public.users(id)` | Canonical `users.id` of the person who recorded the payment. |
| `reference` | `text` | | Optional transaction reference. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the payment was recorded. |

### 9. `public.expense_disbursements`

Records money paid out to an external service provider (both upfront advances and subsequent payouts from collected group funds).

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique disbursement ID. |
| `expense_id` | `uuid` | `NOT NULL`, `REFERENCES public.expenses(id) ON DELETE CASCADE` | Related expense. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES public.groups(id) ON DELETE CASCADE` | Group this disbursement belongs to. |
| `amount` | `numeric` | `NOT NULL`, `CHECK (amount > 0)` | Amount paid to the provider. |
| `paid_by` | `uuid` | `NOT NULL`, `REFERENCES public.users(id)` | Member who made the payment. |
| `paid_to` | `text` | `NOT NULL` | Service provider or recipient (e.g., `'NEPA'`). |
| `payment_date` | `date` | `NOT NULL`, `DEFAULT now()` | Date the payout occurred. |
| `reference` | `text` | | Optional payment reference or receipt note. |
| `created_by` | `uuid` | `REFERENCES public.users(id)` | Canonical `users.id` of the person who recorded the disbursement. |
| `created_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the disbursement was recorded. |

### 10. Rotational Contribution Tables (`group_kind = 'rotational'`)

- **`public.rotational_cycles`**: `id` (`uuid PK`), `group_id` (`uuid UNIQUE REFERENCES groups(id)`), `description` (`text`), `contribution_amount` (`numeric > 0`), `commitment_deposit_amount` (`numeric NOT NULL DEFAULT 0`), `protection_level` (`'trusted' | 'family_association' | 'enhanced' DEFAULT 'family_association'`), `require_guarantor` (`boolean NOT NULL DEFAULT false`), `grace_period_days` (`integer NOT NULL DEFAULT 3`), `contact_window_days` (`integer NOT NULL DEFAULT 3`), `late_fee_amount` (`numeric NOT NULL DEFAULT 0`), `default_round_policy` (`'strict_continuous' | 'hold_until_resolved' | 'use_deposit_reserve' | 'allow_partial_payout' DEFAULT 'strict_continuous'`), `history_visibility` (`'consented_summary' | 'cycle_only' | 'hidden' DEFAULT 'consented_summary'`), `early_slot_policy` (`'open_to_all' | 'require_verified_history' | 'require_guarantor_early' | 'require_history_or_guarantor' DEFAULT 'open_to_all'`), `early_slot_cutoff` (`integer NOT NULL DEFAULT 0`), `frequency` (`'daily' | 'weekly' | 'biweekly' | 'twice_monthly' | 'monthly' | 'quarterly' | 'custom'`), `custom_interval_days` (`integer`), `start_date` (`date`), `target_members` (`integer`), `deadline_day` (`integer`), `payout_day` (`integer`), `payout_offset_days` (`integer DEFAULT 2`), `require_full_collection` (`boolean DEFAULT true`), `current_round` (`integer DEFAULT 1`), `total_rounds` (`integer`), `status` (`'draft' | 'active' | 'completed'`), `created_by` (`uuid REFERENCES users(id)`), `created_at`.
- **`public.rotational_defaults`** (6-Stage Default escalation & formal recovery log): `id` (`uuid PK`), `cycle_id`, `round_id`, `contribution_id`, `group_id`, `user_id`, `amount_owed` (`numeric` — original contribution debt), `late_fee_applied` (`numeric NOT NULL DEFAULT 0` — flat non-compounding fee kept separate from debt), `grace_deadline` (`date`), `status` (`'recorded' | 'defaulted' | 'group_notified' | 'dispute_resolution' | 'recovery_in_progress' | 'formal_recovery' | 'resolved'`), `notes` (`text`), `recorded_by` (`uuid REFERENCES users(id)`), `created_at`, `resolved_at`.
- **`public.rotational_slots`**: `id` (`uuid PK`), `cycle_id`, `group_id`, `user_id`, `slot_order` (`integer >= 1`), `has_collected` (`boolean DEFAULT false`), `collected_at` (`timestamptz`), `confirmed` (`boolean DEFAULT false`), `confirmed_at` (`timestamptz`), `agreement_version` (`text DEFAULT 'v1.0'`), `deposit_expected` (`numeric DEFAULT 0`), `deposit_paid` (`numeric DEFAULT 0`), `deposit_applied` (`numeric DEFAULT 0`), `deposit_refunded` (`numeric DEFAULT 0`), `deposit_status` (`'not_required' | 'pending' | 'submitted' | 'held' | 'partially_applied' | 'applied_to_default' | 'refunded'`), `deposit_reference` (`text`), `deposit_refunded_at` (`timestamptz`), `guarantor_name` (`text`), `guarantor_contact` (`text`), `guarantor_status` (`'none' | 'pending_confirmation' | 'confirmed' | 'declined'`), `guarantor_terms_accepted` (`boolean DEFAULT false`), `guarantor_confirmed_at` (`timestamptz`), `guarantor_token` (`text UNIQUE`), `sponsor_user_id` (`uuid REFERENCES users(id)`), `sponsor_status` (`'none' | 'requested' | 'confirmed' | 'declined' DEFAULT 'none'`), `sponsor_confirmed_at` (`timestamptz`), `UNIQUE (cycle_id, user_id)`, `UNIQUE (cycle_id, slot_order)`.
- **`public.rotational_rounds`**: `id` (`uuid PK`), `cycle_id`, `group_id`, `round_number` (`integer >= 1`), `recipient_user_id` (`uuid REFERENCES users(id)`), `contribution_deadline` (`date`), `due_date` (`date` — payout date), `expected_total` (`numeric`), `payout_status` (`'collecting' | 'ready_for_payout' | 'paid_out'`), `paid_out_amount` (`numeric`), `paid_out_at`, `paid_out_by`, `payout_reference`, `payout_proof_url` (`text`), `UNIQUE (cycle_id, round_number)`, `UNIQUE (cycle_id, recipient_user_id)`.
- **`public.rotational_contributions`**: `id` (`uuid PK`), `round_id`, `cycle_id`, `group_id`, `user_id`, `amount_due` (`numeric`), `amount_paid` (`numeric DEFAULT 0` — derived from confirmed transactions in `rotational_payment_claims`), `status` (`'pending' | 'payment_submitted' | 'verification_pending' | 'confirmed' | 'partially_paid' | 'overdue' | 'paid'`), `paid_at`, `payment_method`, `reference`, `extended_deadline` (`date`), `recorded_by`, `UNIQUE (round_id, user_id)`.
- **`public.rotational_payment_claims`** (Individual payment transactions ledger): `id` (`uuid PK`), `contribution_id` (`REFERENCES rotational_contributions(id)`), `round_id`, `cycle_id`, `group_id`, `user_id`, `amount` (`numeric > 0`), `payment_method`, `payment_date`, `reference`, `status` (`'verification_pending' | 'confirmed' | 'rejected'`), `rejection_reason`, `verified_by` (`REFERENCES users(id)`), `verified_at`, `created_at`. Every installment (e.g. ₦2,000 + ₦3,000) is stored as an individual row rather than overwriting `amount_paid`.
- **`public.rotational_payouts`** (Dedicated payout disbursements ledger): `id` (`uuid PK`), `cycle_id`, `round_id` (`UNIQUE REFERENCES rotational_rounds(id)`), `group_id`, `recipient_user_id` (`uuid REFERENCES users(id)`), `amount` (`numeric > 0`), `paid_by` (`uuid REFERENCES users(id)`), `paid_at` (`timestamptz`), `reference` (`text`), `proof_url` (`text`), `status` (`'pending' | 'confirmed'`), `UNIQUE (cycle_id, recipient_user_id)`.
- **`public.rotational_order_history`**: `id` (`uuid PK`), `cycle_id`, `group_id`, `changed_by` (`uuid REFERENCES users(id)`), `reason` (`text`), `previous_order` (`jsonb`), `new_order` (`jsonb`), `created_at`.
- **`public.member_payout_accounts`** (Private bank details for guest & authenticated members — only revealed server-side during the recipient's active scheduled collection turn controlled by round payout status): `user_id` (`uuid PK REFERENCES users(id) ON DELETE CASCADE`), `bank_name` (`text NOT NULL`), `account_number` (`text NOT NULL`), `account_name` (`text NOT NULL`), `account_type` (`text`), `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
- **`public.payout_account_access_logs`** (Audit trail for active-round bank detail reveals and automatic revocation on payout): `id` (`uuid PK DEFAULT gen_random_uuid()`), `cycle_id` (`uuid REFERENCES rotational_cycles(id)`), `round_id` (`uuid REFERENCES rotational_rounds(id)`), `round_number` (`integer NOT NULL`), `group_id` (`uuid REFERENCES groups(id)`), `account_owner_user_id` (`uuid REFERENCES users(id)`), `accessed_by_user_id` (`uuid REFERENCES users(id)`), `accessor_role` (`'admin' | 'member' | 'owner'`), `accessed_at` (`timestamptz NOT NULL DEFAULT now()`), `revoked_at` (`timestamptz`).
- **`public.member_commitment_declarations`** (Electronic commitment declarations accepted before cycle activation): `id` (`uuid PK DEFAULT gen_random_uuid()`), `cycle_id` (`uuid NOT NULL REFERENCES rotational_cycles(id)`), `group_id` (`uuid NOT NULL REFERENCES groups(id)`), `user_id` (`uuid NOT NULL REFERENCES users(id)`), `agreed_amount` (`numeric NOT NULL`), `collection_position` (`integer NOT NULL`), `agreement_version` (`text NOT NULL`), `accepted_at` (`timestamptz NOT NULL DEFAULT now()`), `UNIQUE (cycle_id, user_id)`.

### 11. Planned / Reserved Tables (Not Yet Queried in `src/`)

The following tables are part of the target design for payment verification and reminders:

- **`public.payment_proofs`**: `id` (`uuid PK`), `split_id` (`REFERENCES expense_splits(id)`), `uploader_user_id` (`REFERENCES users(id)`), `file_url` (`text`), `note` (`text`), `status` (`text DEFAULT 'pending'`), `uploaded_at` (`timestamptz DEFAULT now()`).
- **`public.reminders`**: `id` (`uuid PK`), `split_id` (`REFERENCES expense_splits(id)`), `sender_user_id` (`REFERENCES users(id)`), `recipient_user_id` (`REFERENCES users(id)`), `channel` (`text` — `'WhatsApp'` / `'SabiSpend'`), `tone` (`text`), `sent_at` (`timestamptz DEFAULT now()`).

---

## Row-Level Security (RLS) Requirements

The Next.js server actions and client components query Supabase using the anon key + user session cookies (`@supabase/ssr`), without a service-role key. RLS policies must support both **authenticated users** and **anonymous (`anon`) guest invite flows**:

### `public.users`
- **Authenticated self-heal & profile management** (`src/lib/auth/require-user.ts`, `src/components/settings-form.tsx`):
  - `INSERT` (`TO authenticated`): `WITH CHECK (auth_id = auth.uid())` — required so `getCurrentUser()` can create the user's `public.users` row after first login (without this, Postgres returns `42501: new row violates row-level security policy for table "users"`).
  - `UPDATE` (`TO authenticated`): `USING (auth_id = auth.uid() OR auth_id IS NULL)` and `WITH CHECK (auth_id = auth.uid())` — allows linking an unlinked guest profile (`auth_id IS NULL`) during self-heal and updating `display_name` in Settings.
  - `SELECT` (`TO authenticated, anon`): allows looking up member names/avatars across groups and checking `phone_hash` during invite/join flows.
- **Anonymous guest creation** (`joinGroup()` and `inviteMember()` in `src/app/actions.ts`):
  - `INSERT` (`TO anon`): `WITH CHECK (auth_id IS NULL)` — `inviteMember()` explicitly uses an unauthenticated `anonSupabase` client to create a guest `users` row for the invited phone number.

### `public.groups`, `public.group_members`, `public.invites`, `public.expenses`, `public.expense_splits`
- **`groups`**: `authenticated` users can `INSERT` where the group's `owner_id` belongs to their `users.id` (`auth_id = auth.uid()`), `DELETE` (rollback on failed setup) if owner, and `SELECT` for members/invite lookups.
- **`invites`**: `SELECT` and `UPDATE` (`status`, `used_count`) must allow both `anon` and `authenticated` for `/i/{token}`, `/decline/{token}`, `joinGroup`, `acceptInvite`, and `declineInvite`; `INSERT`/`DELETE` allowed for group owners/admins.
- **`group_members`**: `INSERT` allowed for group owners (`createGroup`) and invite acceptance (`joinGroup`, `acceptInvite`) up to `MAX_GROUP_MEMBERS = 100`; `SELECT` for group views; `DELETE` for leaving a group (`SettingsForm`).
- **`expenses` & `expense_splits`**: `SELECT`, `INSERT`, `UPDATE` (`expense_splits.is_paid`, `paid_at`), and rollback `DELETE` (on failed split creation in `addExpense`) allowed for participants/group members.

---

## User Flows & Logic

### Invite Link Design
- **Universal Invite Route**: `/i/{token}` (`src/app/i/[token]/page.tsx`) handles both `'group'` (community broadcast) and `'direct'` (single-use) invites.
- **Decline Route**: `/decline/{token}` (`src/app/decline/[token]/page.tsx`) marks a direct invite as `'declined'`.

### Member Join & Guest Session Flow
1. **Open Invite Link**: `/i/{token}` loads the `invites` row, marks expired invites as `'expired'`, and rejects non-`'active'` invites.
2. **Join Group (`invite_type = 'group'`)**: Guest submits their phone number (`joinGroup()` in `src/app/actions.ts`):
   - Computes `phone_hash = sha256(phoneNumber)`.
   - Finds or creates a row in `public.users`.
   - Inserts into `group_members` (if not already a member) and increments `invites.used_count`.
   - Sets an `httpOnly` cookie `user_id` (`maxAge`: 1 year) to persist the guest session across visits.
3. **Accept Direct Invite (`invite_type = 'direct'`)**: `acceptInvite()` inserts `invite.target_user_id` into `group_members`, sets `invites.status = 'accepted'` and increments `used_count`, and sets the `httpOnly` `user_id` cookie.
4. **Guest-to-Authenticated Upgrade**: If a guest later signs up or signs in via Supabase Auth, `getCurrentUser()` merges their `user_id` cookie row (or matching `phone_hash` row) by setting `auth_id = auth.uid()`.

### 10B. Accumulated Savings Contribution Model
Separate from rotational contributions and shared expenses so members can build cumulative savings without collection order risk:
- `public.savings_plans`:
  - `id` (uuid, PK)
  - `group_id` (uuid, FK -> `public.groups.id`, unique)
  - `description` (text, nullable)
  - `contribution_amount` (numeric, `> 0`)
  - `frequency` (`daily`, `weekly`, `biweekly`, `twice_monthly`, `monthly`, `quarterly`, `custom`)
  - `custom_interval_days` (integer, nullable)
  - `start_date` (date)
  - `total_periods` (integer, `>= 1`)
  - `maturity_date` (date)
  - `custody_mode` (`individual_balances`, `shared_group_goal`)
  - `withdrawal_rule` (`at_maturity_only`, `admin_approved`, `anytime_own_balance`)
  - `custodian_name` (text, nullable)
  - `status` (`active`, `matured`, `completed`)
  - `created_by` (uuid, FK -> `public.users.id`)
  - `created_at` (timestamptz)
  - `completed_at` (timestamptz, nullable)
- `public.savings_contributions`:
  - `id` (uuid, PK), `plan_id` (uuid, FK -> `public.savings_plans.id`), `group_id` (uuid, FK -> `public.groups.id`), `user_id` (uuid, FK -> `public.users.id`), `period_number` (integer), `amount` (numeric `> 0`), `status` (`verification_pending`, `verified`, `rejected`), `payment_method` (text, nullable), `note` (text, nullable), `submitted_by` (uuid), `submitted_at` (timestamptz), `verified_by` (uuid, nullable), `verified_at` (timestamptz, nullable)
- `public.savings_withdrawals`:
  - `id` (uuid, PK), `plan_id` (uuid, FK -> `public.savings_plans.id`), `group_id` (uuid, FK -> `public.groups.id`), `user_id` (uuid, FK -> `public.users.id`), `amount` (numeric `> 0`), `reason` (text, nullable), `status` (`pending`, `approved`, `rejected`), `requested_at` (timestamptz), `reviewed_by` (uuid, nullable), `reviewed_at` (timestamptz, nullable), `review_note` (text, nullable)

### Owner vs. Member Permissions
- **Owner / Admin**: Authenticated via `auth.users`, linked to `public.users`, owns `groups.owner_id` or holds `group_members.role = 'owner'`. Can create groups, add/invite members, revoke direct invites, regenerate community invite tokens, confirm group collection contributions, and manage profile settings.
- **Member (Guest or Authenticated)**: Identified by `public.users.id` (via `auth_id` or `user_id` cookie). Can view group balances, log reimbursement or group collection expenses with selected participants, view history/pending shares, and leave groups.

### Secure Payout Accounts & Verification Codes (Rotational Ajo)
- **`public.member_payout_accounts`**: Stores private encrypted bank accounts per member (`id` uuid PK, `user_id` FK -> `public.users.id`, `bank_name`, `account_number_encrypted`, `account_number` backward-compatible mirror, `account_name`, `account_type`, `verification_status` `'Pending' | 'Verified' | 'Unverified'`, `is_active` boolean, `account_last4`, `encryption_version`, `last_verified_at`, `created_at`, `updated_at`).
  - Supports multiple saved payout accounts per member while `public.rotational_cycle_payout_accounts` (`cycle_id`, `user_id`, `payout_account_id`) enforces a single active selected payout account per cycle.
  - Sensitive fields are AES-256-GCM encrypted (`enc:v1:...`) before insert/update; plaintext account numbers are never stored at rest or serialized in initial SSR props.
- **`public.payout_access_logs`** (alongside `public.payout_account_access_logs`): Records authorized accesses to payout accounts (`id`, `payout_account_id`, `accessed_by`, `cycle_id`, `round_id`, `accessed_at`, `access_reason` defaulting to `'Payout processing'`).
- **`public.contribution_defaults`** (synced with `public.rotational_defaults`): Records missed contributions (`id`, `cycle_id`, `round_id`, `user_id`, `expected_amount`, `unpaid_amount`, `default_date`, `status` `'Open' | 'Under Review' | 'Resolved'`).
- **`public.default_resolutions`**: Records how defaults are resolved (`id`, `default_id`, `resolution_type` `'Recovery' | 'Reserve' | 'Replacement' | 'Extension'`, `amount_resolved`, `approved_by`, `resolution_date`, `notes`).
- **`public.member_verification_codes`**: Stores short-lived, single-use 6-digit verification codes (`purpose`: `'update_payout_account' | 'guest_account_recovery' | 'change_phone_number'`, `code_hash` HMAC-SHA256 only, `delivery_channel` `'webhook' | 'whatsapp_admin'`, `status` `'pending_admin_dispatch' | 'sent' | 'verified' | 'expired' | 'locked' | 'superseded'`, `attempts`, `max_attempts`, `expires_at`, `consumed_at`, `issued_by_user_id`), enforcing step-up verification on payout edits, phone changes, and recovery.
- **`public.guest_sessions`**: Separates active browser device sessions (`id`, `user_id` FK -> `public.users.id`, `session_token_hash`, `device_label`, `recovery_source` `'invite' | 'recovery_link' | 'phone_otp' | 'legacy_migrated'`, `recovery_notice_dismissed_at`, `last_seen_at`, `expires_at`, `revoked_at`, `created_at`) from permanent user identity (`public.users.id`), gradually replacing raw `user_id` cookies and powering in-app recovery notifications and remote session revocation.
- **`public.guest_recovery_credentials`**: Stores long-lived, revocable, replaceable recovery credentials (`id`, `user_id` FK -> `public.users.id`, `token_hash` HMAC-SHA256 only, `token_prefix`, `created_at`, `last_used_at`, `revoked_at`, `expires_at`, `failed_attempts`, `updated_at`) so guests can recover access on a new device via `/recover/<token>` or `/login` without storing plaintext secrets or disconnecting active device sessions.
- **`public.security_audit_logs`**: Records security-sensitive events (`id`, `user_id`, `actor_user_id`, `event_type`, `session_id`, `metadata`, `created_at`) for credential generation/replacement/revocation, recovery redemptions, failed attempts, session revocations, phone changes, and bank detail reveals.
- **`public.users` identity & phone recovery**: Stores canonical E.164 `phone_number`, normalized SHA-256 `phone_hash`, and `phone_verified` (`boolean DEFAULT false`). Multi-format matching (`findExistingUserByPhone`) prevents duplicate guest rows on `joinGroup`/`createInvite`, and unlinked Supabase Auth logins route through `/link-account` instead of auto-creating disconnected profiles.

### Platform Control Centre (`/platform-admin`) Tables (`supabase/migrations/20261208_platform_control_centre.sql`)
- **`public.platform_admins`**: Stores authorized platform operators (`id`, `auth_user_id`, `email`, `display_name`, `role` `'super_admin' | 'support' | 'finance_ops' | 'auditor'`, `is_active`, `granted_by`, `created_at`, `updated_at`), strictly isolated from `groups.owner_id` and `group_members.role`. Bootstrap super admins can also be configured via server-only `PLATFORM_ADMIN_EMAILS` / `PLATFORM_ADMIN_AUTH_IDS`.
- **`public.support_tickets`**: Tracks member support inquiries & escalations (`id`, `ticket_number`, `user_id`, `group_id`, `category`, `subcategory`, `priority`, `status` `'new' | 'assigned' | 'investigating' | 'awaiting_member' | 'resolved' | 'closed'`, `subject`, `description`, `attachments`, `assigned_admin_email`, `resolution_summary`, `resolution_notes`, `created_at`, `updated_at`, `resolved_at`).
- **`public.support_ticket_messages`**: Stores Support Desk communications (`id`, `ticket_id`, `author_type`, `author_email`, `author_name`, `visibility` `'internal' | 'member_visible'`, `message`, `attachment_urls`, `created_at`), isolating internal investigation notes from member-visible responses.
- **`public.platform_settings`**: Key/value JSONB operational settings (`key`, `value`, `description`, `updated_by`, `updated_at`).
- **`public.platform_admin_audit_logs`**: Immutable audit log of administrative actions taken inside `/platform-admin` (`id`, `admin_auth_id`, `admin_email`, `admin_role`, `action`, `target_type`, `target_id`, `reason`, `metadata`, `created_at`).
- **`public.user_moderation_states`**: Persists Control Centre member status overrides (`user_id` PK FK -> `public.users.id`, `account_status` `'active' | 'restricted' | 'suspended'`, `duplicate_flagged`, `status_reason`, `updated_by`, `updated_at`).
- **`public.group_moderation_states`**: Persists Control Centre group governance states (`group_id` PK FK -> `public.groups.id`, `group_status` `'active' | 'suspended' | 'archived' | 'restricted'`, `suspicious_activity_flagged`, `restricted_operations`, `status_reason`, `updated_by`, `updated_at`).
- **`public.financial_adjustments`**: Immutable adjustment/correction/reversal request log (`id`, `target_type`, `target_id`, `group_id`, `user_id`, `adjustment_type`, `amount_delta`, `reason`, `status` `'pending_approval' | 'approved' | 'rejected'`, `requested_by_email`, `approved_by_email`, `approved_at`, `approval_notes`, `created_at`) so historical financial records are never directly mutated.
- **`public.identity_reconciliation_cases`**: Tracks controlled identity recovery, duplicate ownership checks, and reconciliation approval requests (`id`, `case_number`, `primary_user_id`, `secondary_user_ids`, `case_type`, `status`, `reconciliation_checklist`, `reason`, `requested_by_email`, `approved_by_email`, `approved_at`, `approval_notes`, `created_at`, `updated_at`) without one-click account merging.
- **`public.dispute_cases` & `public.dispute_timeline_entries`**: Records Control Centre dispute investigations, member explanations, requested information, escalations, documented resolutions, and targeted operation restrictions (`under_review`, `overdue`, `awaiting_info`, `partially_resolved`, `escalated`, `resolved`) without making SabiSpend a financial guarantor or mutating ledger balances.
