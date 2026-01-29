
# Ajo Pal Database Schema & System Design (OTP-Free)

This document outlines the database schema and system architecture for the Ajo Pal application, designed for an OTP-free, deep-link-based invitation system.

## Core Principles

- **Group Creator**: A fully authenticated user who signs in (e.g., via email/Google). They have full permissions over the groups they create.
- **Group Members**: Lightweight "user" identities, created automatically when they join via an invite link. They do not need a full account to participate.
- **Identifier**: A user's phone number is used as their unique identifier, but it is never stored directly. Instead, a deterministic hash of the phone number is used.
- **No Friction for Members**: No OTP, no passwords, and no traditional sign-up process for members.

---

## Data Model (Tables)

### 1. `auth.users` (Managed by Supabase Auth)

This is the table managed by the authentication provider. It contains the secure authentication information for users who have created a full account. Our application's `users` table (see below) links to this one.

| Column | Type | Description |
|---|---|---|
| `id` | `uuid` | **Primary Key.** Unique identifier from the auth provider. |
| `email` | `varchar` | User's email address. |
| `phone` | `varchar` | User's phone number. |
| ... | ... | Other metadata from the auth provider. |


### 2. `users`

Stores a canonical record for every individual in the system, whether they are a fully authenticated group creator or a guest member who joined via a link. This table is the single source of truth for a person's identity within the app.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | **Canonical App-Level ID.** A unique, stable identifier for every person. All other tables in the application reference this ID. |
| `auth_id` | `uuid` | `REFERENCES auth.users(id)`, `UNIQUE` | **Nullable.** Links to the `auth.users` table if the person has created a full account. This is the key to unifying guest and authenticated identities. |
| `phone_hash` | `text` | `UNIQUE`, `NOT NULL` | **Deterministic SHA-256 hash** of the user's phone number (e.g., `sha256('+2348012345678')`). Prevents storing raw phone numbers. |
| `display_name`| `text` | | The user's name, provided when they join a group or sign up. |
| `avatar_url`| `text` | | URL for the user's profile picture. |
| `created_at`| `timestamptz` | `DEFAULT now()` | Timestamp when the user record was first created. |

### 3. `groups`

Stores information about each expense-sharing group.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the group. |
| `name` | `text` | `NOT NULL` | Name of the group. |
| `icon_url` | `text` | | URL for the group's icon. |
| `owner_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user from the `users` table who created and owns the group. This user must be a fully authenticated user. |
| `created_at`| `timestamptz` | `DEFAULT now()` | Timestamp when the group was created. |

### 4. `invites`

This table manages all invitation tokens, unifying direct, group, and community invites. Each token corresponds to a unique URL.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY` | The unique identifier for the invite record (token_id). |
| `token` | `text` | `UNIQUE`, `NOT NULL` | The unique, shareable string used in the invite URL. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | The group this invite is for. |
| `group_name`| `text` | | **Denormalized.** The name of the group at the time of invite creation. |
| `invited_by` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user who created the invite (inviter_id). |
| `inviter_name`| `text` | | **Denormalized.** The name of the user who created the invite. |
| `invite_type`| `text` | `NOT NULL`, `DEFAULT 'direct'`, `CHECK (invite_type IN ('direct', 'group'))` | `direct` for single-use invites to a specific person, `group` for multi-use broadcast links. |
| `max_uses` | `integer`| | The maximum number of times this invite can be used. `1` for 'direct' invites. Can be `null` for unlimited. |
| `used_count` | `integer`| `NOT NULL`, `DEFAULT 0` | The number of times this invite has been successfully used. |
| `target_user_id` | `uuid` | `REFERENCES users(id)` | **Nullable.** For 'direct' invites, this specifies the intended recipient. |
| `invited_phone_number` | `text` | | **Nullable.** For 'direct' invites, stores the raw phone number to generate a direct WhatsApp link. |
| `role` | `text` | `NOT NULL`, `DEFAULT 'member'` | The role assigned to the user upon joining (e.g., 'member', 'owner'). |
| `status` | `text` | `NOT NULL`, `DEFAULT 'active'`, `CHECK (status IN ('active', 'accepted', 'declined', 'expired', 'revoked'))` | The current status of the invite token. |
| `expires_at`| `timestamptz`| | **Nullable.** Timestamp when the invite becomes invalid. `null` means it never expires. |


### 5. `group_members`

Maps users to the groups they are part of. An entry in this table signifies a confirmed membership.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the membership record. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | Foreign key to the `groups` table. |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id) ON DELETE CASCADE` | Foreign key to the `users` table. |
| `role` | `text` | `NOT NULL`, `CHECK (role IN ('owner', 'member'))` | The role of the user in the group. |
| `joined_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the user joined the group. |
| **UNIQUE** (`group_id`, `user_id`) |

### 6. `expenses`

Stores details about each expense logged in a group.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the expense. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | The group this expense belongs to. |
| `description` | `text` | `NOT NULL` | A description of the expense. |
| `amount` | `numeric` | `NOT NULL`, `CHECK (amount > 0)` | Total amount of the expense. |
| `paid_by_user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user who paid for the expense. |
| `category` | `text` | | Category of the expense (e.g., 'food', 'utilities'). |
| `date` | `date` | `NOT NULL`, `DEFAULT now()` | The date the expense occurred. |
| `is_pay_when_you_can` | `boolean` | `DEFAULT false` | Flag for "pay when you can" expenses. |
| `created_at`| `timestamptz`| `DEFAULT now()` | Timestamp when the expense was logged. |

### 7. `expense_splits`

Details how an expense is divided among group members.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the split. |
| `expense_id` | `uuid` | `NOT NULL`, `REFERENCES expenses(id) ON DELETE CASCADE` | The expense this split belongs to. |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user responsible for this share. |
| `amount` | `numeric` | `NOT NULL` | The amount this user is responsible for. |
| `is_paid` | `boolean` | `NOT NULL`, `DEFAULT false` | Whether this share has been paid. |
| `paid_at` | `timestamptz`| | Timestamp when the share was paid. |

### 8. `payment_proofs`

Stores uploaded proof of payment for an expense split.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the proof. |
| `split_id` | `uuid` | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split this proof is for. |
| `uploader_user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user who uploaded the proof. |
| `file_url` | `text` | `NOT NULL` | URL of the uploaded proof file. |
| `note` | `text` | | An optional note with the proof. |
| `status` | `text` | `DEFAULT 'pending'` | Status of the proof (e.g., 'pending', 'confirmed'). |
| `uploaded_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the proof was uploaded. |

### 9. `reminders`

Logs reminders sent for pending expense shares.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the reminder. |
| `split_id` | `uuid` | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split being reminded about. |
| `sender_user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user who sent the reminder. |
| `recipient_user_id` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The user receiving the reminder. |
| `channel` | `text` | `NOT NULL` | How the reminder was sent ('WhatsApp', 'SabiSpend'). |
| `tone` | `text` | `NOT NULL` | The tone of the message sent. |
| `sent_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the reminder was sent. |

---

## User Flows & Logic

### Invite Link Design

- **Format**: `https://yourapp.com/invite/{token}`
- **Function**: The `token` is a unique string that maps to the `invites` table. It's designed to be easily shared via messaging apps like WhatsApp and can be configured for single or multiple uses.

### Member Join Flow

1.  **Click Invite Link**: User clicks a link like `https://yourapp.com/invite/{token}`. The app opens and validates the token from the `invites` table.
2.  **Enter Details**: If it's a group/broadcast invite, the UI shows a page to join the group, asking for a **phone number** and an optional display name. There is no password or OTP step. For a direct invite, this step is skipped as the identity is already known.
3.  **Backend Creates Identity**: On submission, the backend performs an atomic transaction:
    - It calculates the `phone_hash` from the provided phone number.
    - It searches the `users` table for an existing record with that hash.
    - If a user record does **not** exist, it creates a new one.
    - It then checks if the user is already a member of the target group.
    - If not, it creates a new entry in the `group_members` table, linking the `user_id` and `group_id`.
    - It updates the `invites` table (e.g., increments `used_count`, changes `status`).
4.  **Local Session**: The app stores the `user_id` (from the `users` table) in the user's local device storage. This ID acts as their session, allowing them to view balances, upload proof, and see history without logging in again.

### Auto Sign-In for Returning Participants

This is the key to the seamless, OTP-free experience.

- **How it works**: If a person who has previously joined a group re-opens the app or clicks another invite link and enters the same phone number, the system uses the `phone_hash` to find their existing identity.
- **The Logic**: `same phone number -> same phone_hash -> same user_id`
- **The Result**: The user is automatically reconnected to their profile, instantly seeing all groups they belong to, their balances, and their entire transaction history. This happens without any explicit "sign-in" action from the user.

### Owner vs. Member Permissions

- **Owner**: A fully authenticated user who has an entry in the `auth.users` table and is linked to a record in our `users` table. They can create groups, manage members, send reminders, and edit expenses.
- **Member**: A lightweight user identity tied only to a `phone_hash`. Their permissions are limited to actions within the groups they are part of, such as viewing expenses and uploading payment proof.

    