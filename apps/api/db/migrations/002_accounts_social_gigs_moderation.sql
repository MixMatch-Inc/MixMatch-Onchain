-- Milestone 2: accounts, sessions, ownership, social graph, gig applications, moderation.
-- destructive-ok: this early (pre-release) migration deletes rows that were anonymous and unattributable.
-- Everything seeded before this migration is fictional demo data and is tagged kind='demo'.
CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA IF NOT EXISTS social; CREATE SCHEMA IF NOT EXISTS moderation;

-- Private account record (never exposed by public endpoints). Public profile lives in identity.users.
CREATE TABLE identity.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) <= 254),
  age_confirmed_at timestamptz NOT NULL, terms_version text NOT NULL,
  is_staff boolean NOT NULL DEFAULT false, disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_email_key ON identity.accounts (email);

ALTER TABLE identity.users
  ADD COLUMN account_id uuid UNIQUE REFERENCES identity.accounts(id) ON DELETE CASCADE,
  ADD COLUMN kind text NOT NULL DEFAULT 'real' CHECK (kind IN ('real','demo')),
  ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  ADD COLUMN discoverable boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE identity.users SET kind = 'demo';
ALTER TABLE identity.users ADD CONSTRAINT real_users_have_account CHECK (kind = 'demo' OR account_id IS NOT NULL);
ALTER TABLE identity.users ADD CONSTRAINT bio_len CHECK (char_length(bio) <= 280);
ALTER TABLE identity.users ADD CONSTRAINT name_len CHECK (char_length(name) BETWEEN 1 AND 60);
ALTER TABLE identity.users ADD CONSTRAINT rate_sane CHECK (rate_from IS NULL OR (rate_from >= 0 AND rate_to >= rate_from AND rate_to <= 100000000));

ALTER TABLE soundprint.prints ADD COLUMN intent text[] NOT NULL DEFAULT '{}',
  ALTER COLUMN anthem_title SET DEFAULT '', ALTER COLUMN anthem_artist SET DEFAULT '', ALTER COLUMN obsession SET DEFAULT '',
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- Circles: launch content is real; counts are computed. Leads/events/baseline counts are demo-only.
ALTER TABLE circles.circles RENAME COLUMN members TO demo_members;
ALTER TABLE circles.circles ALTER COLUMN demo_members SET DEFAULT 0, ALTER COLUMN lead DROP NOT NULL;
ALTER TABLE circles.circles DROP CONSTRAINT circles_lead_fkey, ADD CONSTRAINT circles_lead_fkey FOREIGN KEY (lead) REFERENCES identity.users(handle) ON DELETE SET NULL;
ALTER TABLE circles.members ADD COLUMN joined_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE circles.drops RENAME COLUMN saves TO demo_saves;

CREATE TABLE social.follows (
  follower text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  followee text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (follower, followee), CHECK (follower <> followee)
);
CREATE INDEX ON social.follows (followee);
CREATE TABLE social.saved_drops (
  handle text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  drop_id text NOT NULL REFERENCES circles.drops(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (handle, drop_id)
);
CREATE TABLE social.blocks (
  blocker text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  blocked text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (blocker, blocked), CHECK (blocker <> blocked)
);
CREATE INDEX ON social.blocks (blocked);

-- Gigs
ALTER TABLE opps.opportunities RENAME COLUMN applicants TO demo_applicants;
ALTER TABLE opps.opportunities ALTER COLUMN demo_applicants SET DEFAULT 0,
  ADD COLUMN status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','filled')),
  ADD COLUMN event_date date, ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT title_len CHECK (char_length(title) BETWEEN 3 AND 100), ADD CONSTRAINT blurb_len CHECK (char_length(blurb) <= 600),
  ADD CONSTRAINT fee_cap CHECK (fee_min >= 0 AND fee_max <= 100000000);
ALTER TABLE opps.opportunities DROP CONSTRAINT opportunities_by_fkey, ADD CONSTRAINT opportunities_by_fkey FOREIGN KEY (by) REFERENCES identity.users(handle) ON DELETE CASCADE;
CREATE TABLE opps.applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id text NOT NULL REFERENCES opps.opportunities(id) ON DELETE CASCADE,
  applicant text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 600), ask integer CHECK (ask IS NULL OR (ask >= 0 AND ask <= 100000000)),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','shortlisted','accepted','declined','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, applicant)
);
CREATE INDEX ON opps.applications (applicant);

-- Booking inquiries: previous rows were anonymous and unattributable; remove them.
DELETE FROM bookings.requests;
ALTER TABLE bookings.requests DROP COLUMN from_name,
  ADD COLUMN requester text NOT NULL REFERENCES identity.users(handle) ON DELETE CASCADE,
  ADD COLUMN status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  ADD COLUMN responded_at timestamptz, ADD COLUMN response_note text CHECK (char_length(response_note) <= 300),
  ADD CONSTRAINT no_self_booking CHECK (requester <> handle);
ALTER TABLE bookings.requests DROP CONSTRAINT requests_handle_fkey, ADD CONSTRAINT requests_handle_fkey FOREIGN KEY (handle) REFERENCES identity.users(handle) ON DELETE CASCADE;
CREATE UNIQUE INDEX one_pending_per_pair ON bookings.requests (requester, handle) WHERE status = 'pending';
CREATE INDEX ON bookings.requests (requester, created_at DESC);

-- Auth
CREATE TABLE auth.login_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, code_hash bytea NOT NULL,
  consent boolean NOT NULL, expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), ip text
);
CREATE INDEX ON auth.login_codes (email, created_at DESC);
CREATE TABLE auth.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, ip text, user_agent text, revoked_at timestamptz
);
CREATE INDEX ON auth.sessions (account_id);
CREATE TABLE auth.rate_limits (key text NOT NULL, window_start timestamptz NOT NULL, count integer NOT NULL DEFAULT 1, PRIMARY KEY (key, window_start));
CREATE TABLE auth.audit_events (
  id bigserial PRIMARY KEY, account_id uuid REFERENCES identity.accounts(id) ON DELETE SET NULL,
  type text NOT NULL, ip text, meta jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL DEFAULT now()
);

-- Moderation
CREATE TABLE moderation.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter text REFERENCES identity.users(handle) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('user','gig','booking')), target_id text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('spam','harassment','impersonation','scam','inappropriate','other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(), resolved_by uuid REFERENCES identity.accounts(id) ON DELETE SET NULL,
  resolved_at timestamptz, resolution text CHECK (char_length(resolution) <= 300)
);
CREATE UNIQUE INDEX one_open_report_per_target ON moderation.reports (reporter, target_type, target_id) WHERE status = 'open';
CREATE INDEX ON moderation.reports (status, created_at);
