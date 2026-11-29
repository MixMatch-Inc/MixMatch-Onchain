-- Milestone 3. Additive only: no DROP TABLE / data deletion. (Constraint swaps are replacements of CHECKs.)
CREATE SCHEMA IF NOT EXISTS notifications; CREATE SCHEMA IF NOT EXISTS messages; CREATE SCHEMA IF NOT EXISTS mixdrop; CREATE SCHEMA IF NOT EXISTS jobs;

-- Circles: members-only visibility
ALTER TABLE circles.circles ADD COLUMN visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','members'));

-- Circle posts: extend the existing drop entity
ALTER TABLE circles.drops
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN edited_at timestamptz, ADD COLUMN deleted_at timestamptz,
  ADD COLUMN kind text NOT NULL DEFAULT 'track' CHECK (kind IN ('track','artist','album','playlist','note')),
  ADD COLUMN link_url text CHECK (link_url IS NULL OR char_length(link_url) <= 500), ADD COLUMN provider text;
ALTER TABLE circles.drops DROP CONSTRAINT drops_note_check;
ALTER TABLE circles.drops ADD CONSTRAINT drops_note_len CHECK (char_length(note) <= 500),
  ADD CONSTRAINT drops_title_len CHECK (char_length(title) <= 120), ADD CONSTRAINT drops_artist_len CHECK (char_length(artist) <= 120);
ALTER TABLE circles.drops ALTER COLUMN ago SET DEFAULT '';
CREATE INDEX drops_feed_idx ON circles.drops (circle, created_at DESC, id) WHERE deleted_at IS NULL;

-- Soundprint anthem link, privacy
ALTER TABLE soundprint.prints ADD COLUMN anthem_url text CHECK (anthem_url IS NULL OR char_length(anthem_url) <= 500), ADD COLUMN anthem_provider text;
ALTER TABLE identity.users ADD COLUMN allow_messages boolean NOT NULL DEFAULT true;

-- Durable background tasks (retryable; PostgreSQL-backed, no Redis)
CREATE TABLE jobs.tasks (
  id bigserial PRIMARY KEY, type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', dedupe_key text UNIQUE,
  run_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0, done_at timestamptz, last_error text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON jobs.tasks (run_at) WHERE done_at IS NULL;

-- Notifications
CREATE TABLE notifications.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  actor text REFERENCES identity.users(handle) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('social','bookings','gigs','circles','messages','moderation','mixdrop')),
  type text NOT NULL, title text NOT NULL CHECK (char_length(title) <= 140), body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 300),
  link text NOT NULL, resource_type text, resource_id text, dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz, UNIQUE (recipient, dedupe_key)
);
CREATE INDEX ON notifications.items (recipient, created_at DESC, id);
CREATE TABLE notifications.preferences (
  handle text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE, category text NOT NULL,
  enabled boolean NOT NULL DEFAULT true, email boolean NOT NULL DEFAULT false, PRIMARY KEY (handle, category)
);
CREATE TABLE notifications.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  notification_id uuid UNIQUE REFERENCES notifications.items(id) ON DELETE CASCADE, subject text NOT NULL, body text NOT NULL,
  attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz, last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications.email_outbox (next_attempt_at) WHERE sent_at IS NULL;

-- Private messaging
CREATE TABLE messages.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE, user_b text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), last_message_at timestamptz, CHECK (user_a < user_b), UNIQUE (user_a, user_b)
);
CREATE INDEX ON messages.conversations (user_b);
CREATE TABLE messages.messages (
  id bigserial PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES messages.conversations(id) ON DELETE CASCADE,
  sender text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE, body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  client_id text CHECK (client_id IS NULL OR char_length(client_id) <= 64), created_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz,
  UNIQUE (conversation_id, sender, client_id)
);
CREATE INDEX ON messages.messages (conversation_id, id DESC);
CREATE TABLE messages.reads (
  conversation_id uuid NOT NULL REFERENCES messages.conversations(id) ON DELETE CASCADE, handle text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  last_read_id bigint NOT NULL DEFAULT 0, PRIMARY KEY (conversation_id, handle)
);

-- Mix Drop editions
CREATE TABLE mixdrop.editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), handle text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  week_start date NOT NULL, items jsonb NOT NULL, personalised boolean NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz, delivery_attempts integer NOT NULL DEFAULT 0, last_error text,
  UNIQUE (handle, week_start)
);

-- Moderation: more targets, snapshots, decisions and appeals
ALTER TABLE moderation.reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE moderation.reports ADD CONSTRAINT reports_target_type_check CHECK (target_type IN ('user','gig','booking','post','message')),
  ADD COLUMN snapshot text NOT NULL DEFAULT '' CHECK (char_length(snapshot) <= 1000),
  ADD COLUMN priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high'));
CREATE TABLE moderation.decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid REFERENCES moderation.reports(id) ON DELETE SET NULL,
  subject text REFERENCES identity.users(handle) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('suspend_user','close_gig','remove_post','remove_message')),
  target_type text NOT NULL, target_id text NOT NULL, reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 300),
  staff uuid REFERENCES identity.accounts(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'in_effect' CHECK (status IN ('in_effect','overturned','upheld')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON moderation.decisions (subject);
CREATE TABLE moderation.appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), decision_id uuid NOT NULL UNIQUE REFERENCES moderation.decisions(id) ON DELETE CASCADE,
  appellant text REFERENCES identity.users(handle) ON DELETE CASCADE, statement text NOT NULL CHECK (char_length(statement) BETWEEN 10 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','overturned')),
  resolved_by uuid REFERENCES identity.accounts(id) ON DELETE SET NULL, resolution text CHECK (char_length(resolution) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz
);

-- Staff MFA (TOTP) and email change
CREATE TABLE auth.staff_totp (account_id uuid PRIMARY KEY REFERENCES identity.accounts(id) ON DELETE CASCADE, secret_enc bytea NOT NULL, confirmed_at timestamptz, last_step bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth.recovery_codes (id bigserial PRIMARY KEY, account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE CASCADE, code_hash bytea NOT NULL, used_at timestamptz);
ALTER TABLE auth.sessions ADD COLUMN mfa_verified_at timestamptz;
CREATE TABLE auth.email_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE CASCADE,
  new_email text NOT NULL CHECK (new_email = lower(new_email) AND char_length(new_email) <= 254), code_hash bytea NOT NULL,
  expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON auth.email_changes (account_id, created_at DESC);
