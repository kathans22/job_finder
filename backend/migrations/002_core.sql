-- TASK-015. Parent identities and historical provenance are retained.
CREATE DOMAIN positive_count AS integer CHECK (VALUE > 0);
CREATE DOMAIN nonnegative_count AS bigint CHECK (VALUE >= 0);
CREATE DOMAIN sha256_hex AS text CHECK (VALUE ~ '^[0-9a-f]{64}$');
CREATE TYPE verification_state AS ENUM ('PENDING','VERIFIED','REJECTED');

CREATE FUNCTION reject_identity_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE field text;
BEGIN
  FOREACH field IN ARRAY TG_ARGV LOOP
    IF to_jsonb(NEW)->field IS DISTINCT FROM to_jsonb(OLD)->field THEN
      RAISE EXCEPTION 'immutable field' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  active boolean NOT NULL DEFAULT true,
  roles text[] NOT NULL DEFAULT '{}', custom_roles text[] NOT NULL DEFAULT '{}',
  technologies text[] NOT NULL DEFAULT '{}', locations text[] NOT NULL DEFAULT '{}',
  seniority text[] NOT NULL DEFAULT '{}', employment_types text[] NOT NULL DEFAULT '{}',
  excluded_keywords text[] NOT NULL DEFAULT '{}',
  min_experience integer NOT NULL DEFAULT 0 CHECK (min_experience >= 0),
  max_experience integer CHECK (max_experience >= min_experience),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata', posted_within text,
  recipient text, confirmed_recipient text, recipient_confirmed_at timestamptz,
  resume_context_consent_at timestamptz, consent_version positive_count,
  CHECK ((confirmed_recipient IS NULL AND recipient_confirmed_at IS NULL) OR
    (recipient IS NOT NULL AND confirmed_recipient IS NOT NULL AND recipient = confirmed_recipient AND recipient_confirmed_at IS NOT NULL)),
  CHECK (resume_context_consent_at IS NULL OR consent_version IS NOT NULL)
);
CREATE UNIQUE INDEX one_current_profile ON profiles(active) WHERE active;

CREATE TABLE resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES profiles,
  original_filename text NOT NULL, mime_type text NOT NULL, size_bytes positive_count NOT NULL,
  sha256 sha256_hex NOT NULL, extracted_text text, extracted_emails text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_resume ON resumes(profile_id) WHERE is_active;
CREATE TRIGGER resume_owner BEFORE UPDATE ON resumes FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('profile_id');

CREATE TABLE website_registry_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL CHECK (revision > 0), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE website_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_-]*$'),
  name text NOT NULL CHECK (btrim(name) <> ''), enabled boolean NOT NULL DEFAULT false,
  archived_at timestamptz, verification_status verification_state NOT NULL DEFAULT 'PENDING',
  verified_at timestamptz, verification_evidence text,
  job_url_patterns text[] NOT NULL CHECK (cardinality(job_url_patterns) > 0),
  exclude_url_patterns text[] NOT NULL DEFAULT '{}', preserved_query_params text[] NOT NULL DEFAULT '{}',
  removable_query_params text[] NOT NULL DEFAULT '{}', max_queries positive_count CHECK(max_queries <= 10),
  max_pages positive_count CHECK(max_pages <= 10), sort_order integer NOT NULL DEFAULT 0,
  version positive_count NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,key),
  CHECK (archived_at IS NULL OR NOT enabled),
  CHECK (verification_status <> 'VERIFIED' OR (verified_at IS NOT NULL AND verification_evidence IS NOT NULL)),
  CHECK (NOT (preserved_query_params && removable_query_params))
);
CREATE TRIGGER source_identity BEFORE UPDATE ON website_sources FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','key');
CREATE TABLE website_search_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), website_id uuid NOT NULL REFERENCES website_sources,
  search_prefix text NOT NULL CHECK (search_prefix ~ '^[a-z0-9.-]+(/[^[:space:]?#]*)?$'),
  enabled boolean NOT NULL DEFAULT false, verification_status verification_state NOT NULL DEFAULT 'PENDING',
  verified_at timestamptz, verification_evidence text, sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (verification_status <> 'VERIFIED' OR (verified_at IS NOT NULL AND verification_evidence IS NOT NULL)),
  UNIQUE(website_id,search_prefix)
);
CREATE TABLE website_url_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), website_id uuid NOT NULL REFERENCES website_sources,
  hostname text NOT NULL CHECK (hostname ~ '^[a-z0-9.-]+$'),
  path_prefix text NOT NULL DEFAULT '/' CHECK (left(path_prefix,1)='/'),
  allow_subdomains boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(website_id,hostname,path_prefix)
);

CREATE TABLE search_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES profiles,
  trigger text NOT NULL CHECK (trigger IN ('MANUAL','SCHEDULED')),
  status text NOT NULL CHECK (status IN ('DRAFT','PENDING','RUNNING','COMPLETED','PARTIAL','FAILED','CANCELLED')),
  stage text NOT NULL DEFAULT 'QUERY_GENERATION' CHECK(stage IN
    ('QUERY_GENERATION','SEARCHING','URL_PROCESSING','EXCEL_GENERATION','EMAIL_DELIVERY','DONE')),
  query_source text CHECK(query_source IN ('LLM','FALLBACK','DETERMINISTIC','MIXED')),
  substate text CHECK(substate IN ('WAITING_FOR_KEY','EXECUTING')),
  execution_token uuid, worker_id uuid, lease_expires_at timestamptz, heartbeat_at timestamptz,
  waiting_provider text, key_wait_started_at timestamptz, key_wait_deadline_at timestamptz, next_key_retry_at timestamptz,
  parent_run_id uuid, created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz,
  found_count nonnegative_count NOT NULL DEFAULT 0, new_count nonnegative_count NOT NULL DEFAULT 0,
  known_count nonnegative_count NOT NULL DEFAULT 0, provider_requests_count nonnegative_count NOT NULL DEFAULT 0,
  request_cap positive_count NOT NULL DEFAULT 300 CHECK(request_cap <= 300),
  source_revision bigint NOT NULL CHECK (source_revision > 0), config_snapshot jsonb NOT NULL,
  intent_version positive_count NOT NULL, intent_hash sha256_hex NOT NULL,
  required_semantics jsonb NOT NULL DEFAULT '{}', optional_semantics jsonb NOT NULL DEFAULT '{}',
  error_summary varchar(512), UNIQUE(profile_id,id),
  FOREIGN KEY(profile_id,parent_run_id) REFERENCES search_runs(profile_id,id),
  CHECK (jsonb_typeof(config_snapshot)='object' AND provider_requests_count <= request_cap),
  CHECK (substate <> 'WAITING_FOR_KEY' OR (status='RUNNING' AND key_wait_deadline_at IS NOT NULL AND lease_expires_at IS NULL))
);
CREATE UNIQUE INDEX one_active_run ON search_runs(profile_id) WHERE status IN ('PENDING','RUNNING');
CREATE INDEX run_history ON search_runs(profile_id,started_at DESC,id DESC);
CREATE INDEX lease_recovery ON search_runs(lease_expires_at) WHERE status='RUNNING';
CREATE INDEX key_wake ON search_runs(next_key_retry_at) WHERE substate='WAITING_FOR_KEY';
CREATE TRIGGER frozen_run BEFORE UPDATE ON search_runs FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('profile_id','source_revision','config_snapshot','intent_hash','intent_version','request_cap','required_semantics','optional_semantics');

CREATE TABLE search_queries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES search_runs,
  website_id uuid NOT NULL, website_key text NOT NULL, query_text text NOT NULL,
  search_domain text NOT NULL, strategy text NOT NULL, query_source text NOT NULL CHECK(query_source IN ('LLM','FALLBACK','DETERMINISTIC')),
  generator_version text NOT NULL, prompt_version text, llm_connection_id uuid, llm_route_id uuid,
  provider_key_id uuid, requested_model text, reported_model text,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','RUNNING','DONE','FAILED','SKIPPED')),
  pages_fetched nonnegative_count NOT NULL DEFAULT 0, results_count nonnegative_count NOT NULL DEFAULT 0, error varchar(256),
  FOREIGN KEY(website_id,website_key) REFERENCES website_sources(id,key) ON DELETE RESTRICT,
  UNIQUE(run_id,website_key,query_text), UNIQUE(run_id,id),
  CHECK ((query_source='LLM' AND llm_connection_id IS NOT NULL AND llm_route_id IS NOT NULL AND requested_model IS NOT NULL)
    OR (query_source<>'LLM' AND num_nonnulls(llm_connection_id,llm_route_id,provider_key_id,requested_model,reported_model)=0))
);
CREATE TRIGGER frozen_query BEFORE UPDATE ON search_queries FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('run_id','website_id','website_key','query_text','search_domain','strategy','query_source','llm_connection_id','llm_route_id','provider_key_id','requested_model','reported_model','generator_version','prompt_version');
CREATE TABLE discovered_urls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES profiles,
  website_id uuid NOT NULL, website_key text NOT NULL, normalized_url text NOT NULL, title_hint text,
  first_seen_run_id uuid NOT NULL, first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(), times_seen positive_count NOT NULL DEFAULT 1,
  CHECK(last_seen_at >= first_seen_at), UNIQUE(profile_id,normalized_url), UNIQUE(profile_id,id),
  FOREIGN KEY(profile_id,first_seen_run_id) REFERENCES search_runs(profile_id,id),
  FOREIGN KEY(website_id,website_key) REFERENCES website_sources(id,key) ON DELETE RESTRICT
);
CREATE TRIGGER discovery_identity BEFORE UPDATE ON discovered_urls FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('profile_id','normalized_url','first_seen_run_id','first_seen_at','website_id','website_key');
CREATE VIEW discovery_times AS SELECT profile_id,id,first_seen_at AS first_discovered_at FROM discovered_urls;
CREATE TABLE run_url_hits (
  profile_id uuid NOT NULL, run_id uuid NOT NULL, discovered_url_id uuid NOT NULL, is_new boolean NOT NULL,
  PRIMARY KEY(run_id,discovered_url_id),
  FOREIGN KEY(profile_id,run_id) REFERENCES search_runs(profile_id,id),
  FOREIGN KEY(profile_id,discovered_url_id) REFERENCES discovered_urls(profile_id,id)
);
CREATE INDEX hit_url ON run_url_hits(discovered_url_id);
CREATE TABLE run_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES search_runs,
  at timestamptz NOT NULL DEFAULT now(), level text NOT NULL, stage text NOT NULL,
  message varchar(512) NOT NULL, meta jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX event_cursor ON run_events(run_id,at,id);
