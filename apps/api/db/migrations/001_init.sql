-- MixMatch core schema. Stellar/payments intentionally absent: see docs/03-architecture.md.
CREATE SCHEMA IF NOT EXISTS geo; CREATE SCHEMA IF NOT EXISTS identity; CREATE SCHEMA IF NOT EXISTS soundprint;
CREATE SCHEMA IF NOT EXISTS circles; CREATE SCHEMA IF NOT EXISTS opps; CREATE SCHEMA IF NOT EXISTS bookings;

CREATE TABLE geo.cities (slug text PRIMARY KEY, name text NOT NULL, blurb text NOT NULL);

CREATE TABLE identity.users (
  handle text PRIMARY KEY CHECK (handle ~ '^[a-z0-9._]{3,30}$'),
  name text NOT NULL, city text NOT NULL REFERENCES geo.cities(slug),
  roles text[] NOT NULL DEFAULT '{fan}', bio text NOT NULL DEFAULT '',
  available boolean, rate_from integer, rate_to integer, rate_unit text,
  seed integer NOT NULL, joined text NOT NULL, tracks jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE soundprint.artists (id text PRIMARY KEY, name text UNIQUE NOT NULL, scenes text[] NOT NULL, popularity real NOT NULL CHECK (popularity BETWEEN 0 AND 1));
CREATE TABLE soundprint.prints (
  handle text PRIMARY KEY REFERENCES identity.users(handle) ON DELETE CASCADE,
  artists text[] NOT NULL, moods text[] NOT NULL, scenes text[] NOT NULL,
  anthem_title text NOT NULL, anthem_artist text NOT NULL, obsession text NOT NULL
);
CREATE TABLE circles.circles (
  slug text PRIMARY KEY, name text NOT NULL, city text NOT NULL REFERENCES geo.cities(slug), sound text NOT NULL,
  blurb text NOT NULL, members integer NOT NULL, rules text[] NOT NULL, next_event jsonb, seed integer NOT NULL,
  lead text NOT NULL REFERENCES identity.users(handle)
);
CREATE TABLE circles.members (circle text REFERENCES circles.circles(slug) ON DELETE CASCADE, handle text REFERENCES identity.users(handle) ON DELETE CASCADE, PRIMARY KEY (circle, handle));
CREATE TABLE circles.drops (
  id text PRIMARY KEY, circle text NOT NULL REFERENCES circles.circles(slug) ON DELETE CASCADE,
  by text NOT NULL REFERENCES identity.users(handle), title text NOT NULL, artist text NOT NULL,
  note text NOT NULL CHECK (char_length(note) <= 280), saves integer NOT NULL DEFAULT 0, ago text NOT NULL
);
CREATE TABLE opps.opportunities (
  id text PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('DJ set','Feature','Session','Performance')),
  title text NOT NULL, city text NOT NULL REFERENCES geo.cities(slug), date text NOT NULL,
  fee_min integer NOT NULL, fee_max integer NOT NULL CHECK (fee_max >= fee_min), by text NOT NULL REFERENCES identity.users(handle),
  wants text[] NOT NULL, applicants integer NOT NULL DEFAULT 0, blurb text NOT NULL
);
CREATE TABLE bookings.requests (
  id bigserial PRIMARY KEY, handle text NOT NULL REFERENCES identity.users(handle),
  from_name text NOT NULL CHECK (char_length(from_name) BETWEEN 1 AND 80),
  event_date date NOT NULL, budget integer NOT NULL CHECK (budget >= 0),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 600), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON identity.users (city); CREATE INDEX ON circles.drops (circle, saves DESC); CREATE INDEX ON bookings.requests (handle, created_at DESC);
