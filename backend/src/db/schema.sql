CREATE TABLE IF NOT EXISTS districts (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS subdistricts (
  code TEXT PRIMARY KEY,
  district_code TEXT NOT NULL REFERENCES districts(code) ON DELETE CASCADE,
  name_th TEXT NOT NULL,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  village_count INTEGER NOT NULL DEFAULT 0,
  high_risk_villages INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'executive', 'admin', 'amphoe_officer', 'tambon_officer')),
  district_code TEXT REFERENCES districts(code),
  subdistrict_code TEXT REFERENCES subdistricts(code),
  organization TEXT NOT NULL,
  phone TEXT DEFAULT '',
  line_id TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS line_id TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('super_admin', 'executive', 'admin', 'amphoe_officer', 'tambon_officer'));

CREATE TABLE IF NOT EXISTS user_invites (
  token TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'executive', 'amphoe_officer', 'tambon_officer')),
  district_code TEXT REFERENCES districts(code),
  subdistrict_code TEXT REFERENCES subdistricts(code),
  organization TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 5,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drought_issues (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  district_code TEXT NOT NULL REFERENCES districts(code),
  subdistrict_code TEXT NOT NULL REFERENCES subdistricts(code),
  village_name TEXT NOT NULL DEFAULT '',
  water_days_remaining INTEGER NOT NULL CHECK (water_days_remaining >= 0),
  affected_households INTEGER NOT NULL DEFAULT 0 CHECK (affected_households >= 0),
  affected_people INTEGER NOT NULL DEFAULT 0 CHECK (affected_people >= 0),
  fragile_population INTEGER NOT NULL DEFAULT 0 CHECK (fragile_population >= 0),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'urgent', 'watch')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  reporter_name TEXT NOT NULL,
  reporter_phone TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT NOT NULL DEFAULT '',
  photo_data TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS photo_data TEXT;
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id);
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS verification_note TEXT NOT NULL DEFAULT '';
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS source_channel TEXT NOT NULL DEFAULT 'web';
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS reporter_line_user_id TEXT;
ALTER TABLE drought_issues ADD COLUMN IF NOT EXISTS reporter_line_id TEXT NOT NULL DEFAULT '';
UPDATE drought_issues
SET verification_status = 'verified', verified_at = COALESCE(verified_at, updated_at)
WHERE status IN ('in_progress', 'resolved') AND verification_status = 'pending';

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('water_source', 'pump', 'vehicle', 'machine', 'other')),
  kind TEXT NOT NULL,
  spec TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('available', 'in_use', 'borrowed', 'in_transit', 'maintenance')),
  owner_level TEXT NOT NULL CHECK (owner_level IN ('province', 'amphoe', 'tambon')),
  owner_name TEXT NOT NULL,
  owner_district_code TEXT REFERENCES districts(code),
  owner_subdistrict_code TEXT REFERENCES subdistricts(code),
  current_district_code TEXT REFERENCES districts(code),
  current_subdistrict_code TEXT REFERENCES subdistricts(code),
  current_location_label TEXT NOT NULL,
  is_borrowed BOOLEAN NOT NULL DEFAULT FALSE,
  borrowed_by_org TEXT,
  borrowed_issue_id INTEGER REFERENCES drought_issues(id) ON DELETE SET NULL,
  borrowed_at TIMESTAMPTZ,
  expected_return_at DATE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  water_capacity_m3 DOUBLE PRECISION,
  water_current_m3 DOUBLE PRECISION,
  water_percent INTEGER,
  photo_data TEXT,
  notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE resources ADD COLUMN IF NOT EXISTS water_capacity_m3 DOUBLE PRECISION;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS water_current_m3 DOUBLE PRECISION;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS water_percent INTEGER;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS photo_data TEXT;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS owner_contact_name TEXT;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS owner_contact_phone TEXT;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS owner_contact_line_id TEXT;

CREATE TABLE IF NOT EXISTS resource_assignments (
  id SERIAL PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  issue_id INTEGER REFERENCES drought_issues(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('assign', 'borrow', 'return', 'status_change')),
  from_district_code TEXT,
  from_subdistrict_code TEXT,
  to_district_code TEXT,
  to_subdistrict_code TEXT,
  borrowed_by_org TEXT,
  note TEXT NOT NULL DEFAULT '',
  acted_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issue_updates (
  id SERIAL PRIMARY KEY,
  issue_id INTEGER NOT NULL REFERENCES drought_issues(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL,
  acted_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS line_reporters (
  line_user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  line_id TEXT NOT NULL DEFAULT '',
  default_district_code TEXT REFERENCES districts(code),
  default_subdistrict_code TEXT REFERENCES subdistricts(code),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  key_prefix TEXT NOT NULL,
  key_hash TEXT UNIQUE NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['summary:read','areas:read','issues:read','resources:read'],
  allowed_district_code TEXT REFERENCES districts(code),
  rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  request_count BIGINT NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS api_access_logs (
  id BIGSERIAL PRIMARY KEY,
  api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '',
  response_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subdistricts_district ON subdistricts(district_code);
CREATE INDEX IF NOT EXISTS idx_resources_owner_dist ON resources(owner_district_code);
CREATE INDEX IF NOT EXISTS idx_resources_curr_dist ON resources(current_district_code);
CREATE INDEX IF NOT EXISTS idx_resources_status ON resources(status);
CREATE INDEX IF NOT EXISTS idx_issues_dist ON drought_issues(district_code);
CREATE INDEX IF NOT EXISTS idx_issues_subdist ON drought_issues(subdistrict_code);
CREATE INDEX IF NOT EXISTS idx_issues_status ON drought_issues(status);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_logs_key_created ON api_access_logs(api_key_id, created_at DESC);
