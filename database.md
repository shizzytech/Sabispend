# SabiSpend Database Schema

This document outlines the database schema for the SabiSpend application.

## Tables

### 1. `users`

Stores information about individual users.

| Column      | Type      | Constraints                | Description                               |
|-------------|-----------|----------------------------|-------------------------------------------|
| `id`        | `uuid`    | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the user.           |
| `phone`     | `varchar` | `UNIQUE`, `NOT NULL`       | User's phone number (used for auth).      |
| `name`      | `varchar` |                            | User's full name.                         |
| `avatar_url`| `text`    |                            | URL for the user's profile picture.     |
| `created_at`| `timestamptz` | `DEFAULT now()`          | Timestamp when the user was created.      |

### 2. `groups`

Stores information about each expense-sharing group.

| Column      | Type      | Constraints                | Description                               |
|-------------|-----------|----------------------------|-------------------------------------------|
| `id`        | `uuid`    | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the group.          |
| `name`      | `varchar` | `NOT NULL`                 | Name of the group.                        |
| `icon_url`  | `text`    |                            | URL for the group's icon.                 |
| `type`      | `varchar` |                            | Type of group (e.g., 'house', 'event').   |
| `creator_id`| `uuid`    | `REFERENCES users(id)`     | The user who created the group.           |
| `created_at`| `timestamptz` | `DEFAULT now()`          | Timestamp when the group was created.       |

### 3. `group_members`

Maps users to the groups they are part of (many-to-many relationship).

| Column      | Type      | Constraints                | Description                               |
|-------------|-----------|----------------------------|-------------------------------------------|
| `group_id`  | `uuid`    | `REFERENCES groups(id) ON DELETE CASCADE` | Foreign key to the `groups` table.      |
| `user_id`   | `uuid`    | `REFERENCES users(id) ON DELETE CASCADE`  | Foreign key to the `users` table.       |
| `joined_at` | `timestamptz` | `DEFAULT now()`          | Timestamp when the user joined the group. |
| **PRIMARY KEY** (`group_id`, `user_id`) |

### 4. `expenses`

Stores details about each expense logged in a group.

| Column            | Type        | Constraints                | Description                               |
|-------------------|-------------|----------------------------|-------------------------------------------|
| `id`              | `uuid`      | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the expense.        |
| `group_id`        | `uuid`      | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | The group this expense belongs to.      |
| `description`     | `text`      | `NOT NULL`                 | A description of the expense.             |
| `amount`          | `numeric`   | `NOT NULL`, `CHECK (amount > 0)` | Total amount of the expense.            |
| `paid_by_user_id` | `uuid`      | `NOT NULL`, `REFERENCES users(id)` | The user who paid for the expense.      |
| `category`        | `varchar`   |                            | Category of the expense (e.g., 'food').   |
| `date`            | `date`      | `NOT NULL`, `DEFAULT now()` | The date the expense occurred.            |
| `is_pay_when_you_can` | `boolean`   | `DEFAULT false`            | Flag for "pay when you can" expenses.     |
| `created_at`      | `timestamptz`| `DEFAULT now()`            | Timestamp when the expense was logged.    |

### 5. `expense_splits`

Details how an expense is divided among group members.

| Column          | Type      | Constraints                | Description                               |
|-----------------|-----------|----------------------------|-------------------------------------------|
| `id`            | `uuid`    | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the split.        |
| `expense_id`    | `uuid`    | `NOT NULL`, `REFERENCES expenses(id) ON DELETE CASCADE` | The expense this split belongs to.      |
| `user_id`       | `uuid`    | `NOT NULL`, `REFERENCES users(id)` | The user responsible for this share.      |
| `amount`        | `numeric` | `NOT NULL`                 | The amount this user is responsible for.  |
| `is_paid`       | `boolean` | `NOT NULL`, `DEFAULT false` | Whether this share has been paid.       |
| `paid_at`       | `timestamptz`|                           | Timestamp when the share was paid.        |

### 6. `payment_proofs`

Stores uploaded proof of payment for an expense split.

| Column          | Type      | Constraints                | Description                               |
|-----------------|-----------|----------------------------|-------------------------------------------|
| `id`            | `uuid`    | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the proof.        |
| `split_id`      | `uuid`    | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split this proof is for.    |
| `uploader_id`   | `uuid`    | `NOT NULL`, `REFERENCES users(id)` | The user who uploaded the proof.        |
| `file_url`      | `text`    | `NOT NULL`                 | URL of the uploaded proof file.           |
| `note`          | `text`    |                            | An optional note with the proof.          |
| `uploaded_at`   | `timestamptz`| `DEFAULT now()`           | Timestamp when the proof was uploaded.    |
| `status`        | `varchar` | `DEFAULT 'pending'`        | Status of the proof (e.g., 'pending', 'confirmed'). |

### 7. `reminders`

Logs reminders sent for pending expense shares.

| Column          | Type      | Constraints                | Description                               |
|-----------------|-----------|----------------------------|-------------------------------------------|
| `id`            | `uuid`    | `PRIMARY KEY`, `DEFAULT gen_random_uuid()` | Unique identifier for the reminder.     |
| `split_id`      | `uuid`    | `NOT NULL`, `REFERENCES expense_splits(id)` | The expense split being reminded about. |
| `sender_id`     | `uuid`    | `NOT NULL`, `REFERENCES users(id)` | The user who sent the reminder.         |
| `recipient_id`  | `uuid`    | `NOT NULL`, `REFERENCES users(id)` | The user receiving the reminder.        |
| `channel`       | `varchar` | `NOT NULL`                 | How the reminder was sent ('WhatsApp', 'SabiSpend'). |
| `tone`          | `varchar` | `NOT NULL`                 | The tone of the message sent.             |
| `sent_at`       | `timestamptz`| `DEFAULT now()`           | Timestamp when the reminder was sent.     |
