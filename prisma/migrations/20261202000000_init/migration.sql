-- Jordan Scholarships Points Calculator — initial schema (PostgreSQL 16)
-- Stable text IDs from the master CSVs (INST-001, DIS-057, ...) are preserved as primary keys.
-- Every master/rule table carries verification metadata so UNCONFIRMED records can be kept
-- but never shown to students (spec §2).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────────────────── academic years ─────────────────────────
CREATE TABLE academic_years (
  id          TEXT PRIMARY KEY,
  label       TEXT NOT NULL UNIQUE,              -- '2026-2027'
  starts_on   DATE,
  ends_on     DATE,
  is_active   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX academic_years_single_active ON academic_years (is_active) WHERE is_active;

-- Shared column conventions (repeated per table; kept explicit for Prisma compatibility):
--   verification_status  CONFIRMED | UNCONFIRMED | NEEDS_REVIEW   (students only see CONFIRMED)
--   source_note / verified_at  provenance
--   is_active / is_archived   hide vs archive
--   created_at / updated_at

-- ───────────────────────── geography ─────────────────────────
CREATE TABLE regions (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, is_archived BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','UNCONFIRMED','NEEDS_REVIEW')),
  source_note TEXT, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE governorates (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  region_id TEXT NOT NULL REFERENCES regions(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE, is_archived BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','UNCONFIRMED','NEEDS_REVIEW')),
  source_note TEXT, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE districts (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  governorate_id TEXT REFERENCES governorates(id),
  is_honorary BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, is_archived BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','UNCONFIRMED','NEEDS_REVIEW')),
  source_note TEXT, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- the honorary district belongs to no governorate; every ordinary district must
  CONSTRAINT districts_honorary_chk CHECK ((is_honorary AND governorate_id IS NULL) OR (NOT is_honorary AND governorate_id IS NOT NULL))
);
CREATE UNIQUE INDEX districts_single_honorary ON districts (is_honorary) WHERE is_honorary;
CREATE INDEX districts_governorate_idx ON districts (governorate_id);

CREATE TABLE geographic_exceptions (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT, exception_type TEXT NOT NULL,
  related_district_id TEXT REFERENCES districts(id),
  related_governorate_id TEXT REFERENCES governorates(id),
  related_region_id TEXT REFERENCES regions(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE geographic_relationships (
  id TEXT PRIMARY KEY, source_entity_type TEXT NOT NULL, source_entity_id TEXT NOT NULL,
  relationship_type TEXT NOT NULL, target_entity_type TEXT NOT NULL, target_entity_id TEXT NOT NULL,
  effective_from DATE, effective_to DATE, is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────────────────── institutions ─────────────────────────
CREATE TABLE grading_systems (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT, scale_type TEXT NOT NULL,
  min_value NUMERIC(8,3) NOT NULL, max_value NUMERIC(8,3) NOT NULL, passing_value NUMERIC(8,3),
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (max_value > min_value)
);
CREATE TABLE institutions (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  institution_type TEXT NOT NULL,
  parent_institution_id TEXT REFERENCES institutions(id),
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, is_archived BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','UNCONFIRMED','NEEDS_REVIEW')),
  source_note TEXT, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (parent_institution_id IS NULL OR parent_institution_id <> id)
);
CREATE TABLE campuses (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  governorate_id TEXT NOT NULL REFERENCES governorates(id),
  district_id TEXT NOT NULL REFERENCES districts(id),
  campus_type TEXT NOT NULL DEFAULT 'MainCampus', is_main_campus BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, is_archived BOOLEAN NOT NULL DEFAULT FALSE, notes TEXT,
  verification_status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (verification_status IN ('CONFIRMED','UNCONFIRMED','NEEDS_REVIEW')),
  source_note TEXT, verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX campuses_institution_idx ON campuses (institution_id);
CREATE UNIQUE INDEX campuses_one_main_per_institution ON campuses (institution_id) WHERE is_main_campus AND is_active;

CREATE TABLE institution_grading_systems (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  campus_id TEXT REFERENCES campuses(id),
  grading_system_id TEXT NOT NULL REFERENCES grading_systems(id),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from DATE, effective_to DATE, is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- a mapping is EITHER the institution default (no campus) OR a campus override
  CHECK ((campus_id IS NULL AND is_default) OR (campus_id IS NOT NULL AND NOT is_default))
);
CREATE UNIQUE INDEX igs_one_default_per_institution ON institution_grading_systems (institution_id) WHERE campus_id IS NULL AND is_active;
CREATE UNIQUE INDEX igs_one_per_campus ON institution_grading_systems (campus_id) WHERE campus_id IS NOT NULL AND is_active;

-- Assumption A-01 (docs/DATA_AUDIT_REPORT.md): which academic-rule group each institution type uses.
CREATE TABLE institution_type_groups (
  institution_type TEXT PRIMARY KEY,
  rule_group TEXT NOT NULL CHECK (rule_group IN ('University','College')),
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT
);

-- ───────────────────────── scoring rules (versioned by academic year) ─────────────────────────
CREATE TABLE scoring_categories (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, max_points NUMERIC(8,2) NOT NULL CHECK (max_points >= 0),
  is_additional BOOLEAN NOT NULL DEFAULT FALSE, display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);
CREATE TABLE academic_scoring_rules (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT,
  student_status TEXT NOT NULL CHECK (student_status IN ('Freshman','NonFreshman')),
  institution_type TEXT NOT NULL CHECK (institution_type IN ('University','College','UniversityAndCollege')),
  average_type TEXT NOT NULL,
  grading_system_code TEXT NOT NULL CHECK (grading_system_code IN ('Percentage','GPA_4')),
  min_average NUMERIC(8,3) NOT NULL, max_average NUMERIC(8,3) NOT NULL,
  min_points NUMERIC(8,2) NOT NULL, max_points NUMERIC(8,2) NOT NULL,
  formula TEXT NOT NULL CHECK (char_length(formula) <= 200),
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code), CHECK (max_average > min_average)
);
CREATE TABLE sibling_scoring_rules (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, points_per_sibling NUMERIC(8,2) NOT NULL,
  max_siblings INTEGER NOT NULL CHECK (max_siblings >= 0), max_points NUMERIC(8,2) NOT NULL,
  eligible_institutions TEXT, enrollment_requirement TEXT, is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);
CREATE TABLE financial_support_rules (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, support_type TEXT NOT NULL, points NUMERIC(8,2) NOT NULL,
  max_category_points NUMERIC(8,2) NOT NULL, category_group TEXT NOT NULL, condition TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);
CREATE TABLE geographic_scoring_rules (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, comparison_level TEXT NOT NULL, points NUMERIC(8,2) NOT NULL,
  max_points NUMERIC(8,2) NOT NULL, reference_entity TEXT, comparison_entity TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);
-- Unresolved by the source data (spec §24.1). NULL points = rule not approved -> calculator reports PENDING.
CREATE TABLE honorary_district_rule (
  academic_year_id TEXT PRIMARY KEY REFERENCES academic_years(id),
  points NUMERIC(8,2) CHECK (points IS NULL OR points BETWEEN 0 AND 100),
  approved_by TEXT, approved_at TIMESTAMPTZ, notes TEXT,
  CHECK ((points IS NULL) = (approved_at IS NULL))
);
CREATE TABLE humanitarian_cases (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, description_ar TEXT, description_en TEXT,
  additional_points NUMERIC(8,2) NOT NULL, max_cases INTEGER NOT NULL DEFAULT 1,
  requires_official_verification BOOLEAN NOT NULL DEFAULT TRUE, display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);
-- Display-only content: it is deliberately NOT referenced by any scoring table.
CREATE TABLE eligibility_conditions (
  id TEXT PRIMARY KEY, academic_year_id TEXT NOT NULL REFERENCES academic_years(id),
  code TEXT NOT NULL, name_ar TEXT NOT NULL, name_en TEXT, description_ar TEXT, description_en TEXT,
  display_order INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, code)
);

-- ───────────────────────── website configuration & content ─────────────────────────
-- Generic key/value settings (SiteIdentity, Branding, Design, Calculator, Privacy, Security, ...).
CREATE TABLE settings (
  scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT, description TEXT,
  is_secret_free BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_secret_free),   -- guard: secrets live in env vars only
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_by UUID,
  PRIMARY KEY (scope, key)
);
-- Remaining list-like config CSVs (analytics widgets, admin menus, rate limits, ...), one row per record.
CREATE TABLE config_records (
  collection TEXT NOT NULL, record_key TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, data JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection, record_key)
);
CREATE TABLE site_content (
  content_key TEXT PRIMARY KEY, content_type TEXT NOT NULL,
  title_ar TEXT, body_ar TEXT, title_en TEXT, body_en TEXT,
  display_order INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE faq_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), question_ar TEXT NOT NULL, answer_ar TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Unlimited links: navigation, footer, social, contact ... (add/edit/delete/hide/reorder/placement/new tab)
CREATE TABLE site_links (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, link_key TEXT UNIQUE, name_ar TEXT NOT NULL,
  placement TEXT NOT NULL CHECK (placement IN ('HEADER','FOOTER','SOCIAL','CONTACT','HOME','RESULT')),
  target_type TEXT NOT NULL DEFAULT 'External' CHECK (target_type IN ('Internal','Section','External')),
  target TEXT NOT NULL, open_in_new_tab BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (target_type <> 'External' OR target ~* '^https?://')
);
CREATE TABLE partner_organizations (
  id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT, partnership_label_ar TEXT, logo_path TEXT, website_url TEXT,
  display_on_header BOOLEAN NOT NULL DEFAULT TRUE, display_on_footer BOOLEAN NOT NULL DEFAULT TRUE, display_on_result BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE form_fields (
  id TEXT PRIMARY KEY, field_key TEXT NOT NULL UNIQUE, label_ar TEXT NOT NULL, input_type TEXT NOT NULL,
  is_required TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE, display_order INTEGER NOT NULL,
  visibility_rule TEXT, data_source TEXT, notes TEXT
);
CREATE TABLE conditional_display_rules (
  id TEXT PRIMARY KEY, rule_key TEXT NOT NULL UNIQUE, trigger_field TEXT NOT NULL, condition TEXT NOT NULL,
  target_field TEXT NOT NULL, action TEXT NOT NULL, priority INTEGER NOT NULL DEFAULT 0, is_active BOOLEAN NOT NULL DEFAULT TRUE, notes TEXT
);
CREATE TABLE site_notifications (
  id TEXT PRIMARY KEY, notification_key TEXT NOT NULL UNIQUE, notification_type TEXT NOT NULL, message_ar TEXT NOT NULL,
  trigger TEXT NOT NULL, display_style TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE brand_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), asset_key TEXT NOT NULL UNIQUE,   -- COMMITTEE_LOGO_COLOR, ...
  file_path TEXT NOT NULL, mime_type TEXT NOT NULL, sha256 TEXT, uploaded_by UUID, uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────────────────── admin: users, roles, permissions ─────────────────────────
CREATE TABLE admin_roles (
  id TEXT PRIMARY KEY, role_key TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, description TEXT,
  access_level INTEGER NOT NULL, is_system_role BOOLEAN NOT NULL DEFAULT FALSE, is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE admin_permissions (
  id TEXT PRIMARY KEY, permission_key TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, module TEXT NOT NULL, description TEXT
);
CREATE TABLE admin_role_permissions (
  role_id TEXT NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES admin_permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL, email TEXT NOT NULL, username TEXT NOT NULL,
  password_hash TEXT NOT NULL CHECK (password_hash LIKE '$argon2id$%'),     -- only Argon2id hashes are storable
  account_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (account_status IN ('ACTIVE','SUSPENDED','PENDING')),
  role_id TEXT NOT NULL REFERENCES admin_roles(id),
  email_verified_at TIMESTAMPTZ,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE, mfa_secret_encrypted TEXT, mfa_last_step BIGINT,   -- last accepted TOTP step (replay protection)
  failed_login_count INTEGER NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ, password_changed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_by UUID REFERENCES admin_users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT mfa_enabled OR mfa_secret_encrypted IS NOT NULL),                    -- decision A-13: TOTP is mandatory for admins
  CHECK (account_status <> 'ACTIVE' OR mfa_enabled)
);
CREATE UNIQUE INDEX admin_users_email_lower ON admin_users (lower(email));
CREATE UNIQUE INDEX admin_users_username_lower ON admin_users (lower(username));
CREATE TABLE admin_password_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,                 -- SHA-256 of the cookie token; the raw token is never stored
  csrf_secret TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, mfa_verified BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX admin_sessions_user_idx ON admin_sessions (user_id);
CREATE TABLE admin_login_attempts (
  id BIGSERIAL PRIMARY KEY, username_or_email TEXT, ip_hash TEXT,  -- HMAC of IP, never the raw address
  succeeded BOOLEAN NOT NULL, reason TEXT, attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX admin_login_attempts_time_idx ON admin_login_attempts (attempted_at);

-- ───────────────────────── audit, history, approvals ─────────────────────────
CREATE TABLE admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES admin_users(id),
  action_type TEXT NOT NULL, module TEXT NOT NULL, target_id TEXT, description TEXT,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS','FAILURE')), session_id UUID,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX admin_activity_logs_time_idx ON admin_activity_logs (occurred_at DESC);
-- Versioned history of every editable entity; supports "who/when/previous value/rollback".
CREATE TABLE change_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, version_number INTEGER NOT NULL,
  previous_value JSONB, new_value JSONB,
  changed_by UUID REFERENCES admin_users(id), changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','APPROVED','REJECTED','ROLLED_BACK')),
  approved_by UUID REFERENCES admin_users(id), approved_at TIMESTAMPTZ, change_reason TEXT,
  rolled_back_from UUID REFERENCES change_history(id),
  UNIQUE (entity_type, entity_id, version_number),
  CHECK (approved_by IS NULL OR approved_by <> changed_by)           -- no self-approval (RST-009)
);
-- append-only: history and audit rows can never be updated/deleted (RST-008 / RST-010)
CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER admin_activity_logs_immutable BEFORE UPDATE OR DELETE ON admin_activity_logs FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE FUNCTION change_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'change_history rows cannot be deleted'; END IF;
  IF OLD.entity_type <> NEW.entity_type OR OLD.entity_id <> NEW.entity_id OR OLD.version_number <> NEW.version_number
     OR OLD.previous_value IS DISTINCT FROM NEW.previous_value OR OLD.new_value IS DISTINCT FROM NEW.new_value
     OR OLD.changed_by IS DISTINCT FROM NEW.changed_by OR OLD.changed_at <> NEW.changed_at THEN
    RAISE EXCEPTION 'change_history content is immutable; only approval fields may change';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER change_history_immutable BEFORE UPDATE OR DELETE ON change_history FOR EACH ROW EXECUTE FUNCTION change_history_guard();

-- ───────────────────────── analytics (anonymous, aggregated; no personal data columns exist) ─────────────────────────
CREATE TABLE analytics_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anon_visitor_id TEXT NOT NULL,                  -- random id, rotated every 30 days; never derived from IP/fingerprint
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), ended_at TIMESTAMPTZ,
  device_type TEXT CHECK (device_type IN ('MOBILE','DESKTOP','TABLET','UNKNOWN')),
  browser TEXT, os TEXT, traffic_source TEXT, entry_page TEXT, exit_page TEXT,
  is_new_visitor BOOLEAN
);
CREATE INDEX analytics_sessions_started_idx ON analytics_sessions (started_at);
CREATE TABLE analytics_events (
  id BIGSERIAL PRIMARY KEY, session_id UUID NOT NULL REFERENCES analytics_sessions(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL, page TEXT, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- allow-listed, categorical only (institution id, status, category buckets). Never grades, names or exact results.
  props JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(props) = 'object' AND pg_column_size(props) < 1024)
);
CREATE INDEX analytics_events_name_time_idx ON analytics_events (event_name, occurred_at);
CREATE TABLE analytics_daily (
  day DATE NOT NULL, metric TEXT NOT NULL, dimension TEXT NOT NULL DEFAULT '', dimension_value TEXT NOT NULL DEFAULT '',
  count BIGINT NOT NULL CHECK (count >= 0), PRIMARY KEY (day, metric, dimension, dimension_value)
);

-- ───────────────────────── system: import, backups, data quality ─────────────────────────
CREATE TABLE import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), source_name TEXT NOT NULL, sha256 TEXT,
  status TEXT NOT NULL CHECK (status IN ('VALIDATING','REJECTED','APPLIED','FAILED')),
  row_counts JSONB, errors JSONB, started_by UUID REFERENCES admin_users(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ
);
CREATE TABLE data_corrections (            -- structural repairs applied to source files during import (never silent)
  id TEXT NOT NULL, batch_id UUID NOT NULL REFERENCES import_batches(id), file TEXT NOT NULL, description TEXT NOT NULL,
  PRIMARY KEY (batch_id, id, file, description)
);
CREATE TABLE data_quality_issues (
  id TEXT PRIMARY KEY, severity TEXT NOT NULL CHECK (severity IN ('ERROR','WARNING','INFO')), area TEXT NOT NULL, message_ar TEXT NOT NULL,
  affects TEXT, status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED','ACCEPTED')),
  resolved_by UUID REFERENCES admin_users(id), resolved_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE backup_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), kind TEXT NOT NULL CHECK (kind IN ('MANUAL','AUTOMATIC','PRE_DEPLOY')),
  status TEXT NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED')), encrypted BOOLEAN NOT NULL DEFAULT TRUE,
  storage_ref TEXT, size_bytes BIGINT, sha256 TEXT, initiated_by UUID REFERENCES admin_users(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ, error TEXT
);
CREATE TABLE restore_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), backup_id UUID NOT NULL REFERENCES backup_runs(id),
  status TEXT NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED')), requested_by UUID NOT NULL REFERENCES admin_users(id),
  approved_by UUID REFERENCES admin_users(id), started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ, error TEXT,
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
