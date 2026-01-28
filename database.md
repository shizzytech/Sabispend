# Ajo Pal Database Schema (OTP-Free Design)

This document outlines the database schema for the Ajo Pal application, designed for an OTP-free, deep-link-based invitation system.

## Core Principle

- **Group Creator**: A fully authenticated user.
- **Group Members**: Lightweight "participant" identities, identified by a hashed phone number, who do not need a full account to join or participate.

---

## Tables

### 1. `users` (Managed by Auth Provider, e.g., Supabase Auth)

This table represents the authenticated users. In an OTP-less system for members, only group creators would typically have an entry here.

| Column | Type | Description |
|---|---|---|
| `id` | `uuid` | **Primary Key.** Unique identifier from the auth provider. |
| `email` | `varchar` | User's email address. |
| `phone` | `varchar` | User's phone number. |
| ... | ... | Other metadata provided by the auth provider. |

### 2. `participants`

Stores a privacy-safe record for every individual in the system, whether they are an authenticated group creator or a member who joined via a link.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the participant. |
| `phone_hash` | `text` | `UNIQUE`, `NOT NULL` | **Deterministic SHA-256 hash** of the participant's phone number (e.g., `sha256('+2348012345678')`). Prevents storing raw phone numbers. |
| `display_name`| `text` | | The participant's name, provided when they join a group. |
| `user_id` | `uuid` | `REFERENCES users(id)`, `UNIQUE` | **Nullable.** Links to the `users` table if the participant creates a full account. |
| `avatar_url`| `text` | | URL for the participant's profile picture. |
| `created_at`| `timestamptz` | `DEFAULT now()` | Timestamp when the participant was first created. |

### 3. `groups`

Stores information about each expense-sharing group.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the group. |
| `name` | `text` | `NOT NULL` | Name of the group. |
| `icon_url` | `text` | | URL for the group's icon. |
| `created_by` | `uuid` | `NOT NULL`, `REFERENCES users(id)` | The authenticated user (`id` from `users` table) who created the group. |
| `invite_code` | `text` | `UNIQUE`, `NOT NULL` | A short, unique code used to generate the `https://yourapp.com/join/{invite_code}` link. |
| `created_at`| `timestamptz` | `DEFAULT now()` | Timestamp when the group was created. |

### 4. `group_members`

Maps participants to the groups they are part of.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the membership record. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | Foreign key to the `groups` table. |
| `participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id) ON DELETE CASCADE` | Foreign key to the `participants` table. |
| `role` | `text` | `NOT NULL`, `CHECK (role IN ('owner', 'member'))` | The role of the participant in the group. |
| `joined_at` | `timestamptz` | `DEFAULT now()` | Timestamp when the participant joined the group. |
| **UNIQUE** (`group_id`, `participant_id`) |

### 5. `expenses`

Stores details about each expense logged in a group.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the expense. |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | The group this expense belongs to. |
| `description` | `text` | `NOT NULL` | A description of the expense. |
| `amount` | `numeric` | `NOT NULL`, `CHECK (amount > 0)` | Total amount of the expense. |
| `paid_by_participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id)` | The participant who paid for the expense. |
| `category` | `text` | | Category of the expense (e.g., 'food', 'utilities'). |
| `date` | `date` | `NOT NULL`, `DEFAULT now()` | The date the expense occurred. |
| `is_pay_when_you_can` | `boolean` | `DEFAULT false` | Flag for "pay when you can" expenses. |
| `created_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the expense was logged. |

### 6. `expense_splits`

Details how an expense is divided among group members.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the split. |
| `expense_id` | `uuid` | `NOT NULL`, `REFERENCES expenses(id) ON DELETE CASCADE` | The expense this split belongs to. |
| `participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id)` | The participant responsible for this share. |
| `amount` | `numeric` | `NOT NULL` | The amount this participant is responsible for. |
| `is_paid` | `boolean` | `NOT NULL`, `DEFAULT false` | Whether this share has been paid. |
| `paid_at` | `timestamptz`| | Timestamp when the share was paid. |

### 7. `payment_proofs`

Stores uploaded proof of payment for an expense split.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the proof. |
| `split_id` | `uuid` | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split this proof is for. |
| `uploader_participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id)` | The participant who uploaded the proof. |
| `file_url` | `text` | `NOT NULL` | URL of the uploaded proof file. |
| `note` | `text` | | An optional note with the proof. |
| `status` | `text` | `DEFAULT 'pending'` | Status of the proof (e.g., 'pending', 'confirmed'). |
| `uploaded_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the proof was uploaded. |

### 8. `reminders`

Logs reminders sent for pending expense shares.

| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `uuid` | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the reminder. |
| `split_id` | `uuid` | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split being reminded about. |
| `sender_participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id)` | The participant who sent the reminder. |
| `recipient_participant_id` | `uuid` | `NOT NULL`, `REFERENCES participants(id)` | The participant receiving the reminder. |
| `channel` | `text` | `NOT NULL` | How the reminder was sent ('WhatsApp', 'SabiSpend'). |
| `tone` | `text` | `NOT NULL` | The tone of the message sent. |
| `sent_at` | `timestamptz`| `DEFAULT now()` | Timestamp when the reminder was sent. |