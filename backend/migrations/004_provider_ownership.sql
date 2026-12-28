-- TASK-016 / TEST-071. Bind a key to exactly one immutable destination.
CREATE TYPE provider_category AS ENUM ('SEARCH','LLM','RESEND');
CREATE TYPE provider_health AS ENUM ('ACTIVE','COOLDOWN','INVALID');
CREATE TYPE search_auth AS ENUM ('AUTHENTICATED','KEYLESS');
CREATE TABLE settings_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, version positive_count NOT NULL UNIQUE,
  reason varchar(128) NOT NULL, at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE search_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  version positive_count NOT NULL REFERENCES settings_audit(version),
  cost_mode text NOT NULL DEFAULT 'FREE_ONLY' CHECK(cost_mode='FREE_ONLY'),
  policy text NOT NULL DEFAULT 'PRIORITY_FAILOVER' CHECK(policy='PRIORITY_FAILOVER'),
  evidence_max_age interval NOT NULL DEFAULT '7 days' CHECK(evidence_max_age > interval '0'),
  max_attempts positive_count NOT NULL DEFAULT 6 CHECK(max_attempts <= 300),
  concurrency positive_count NOT NULL DEFAULT 3 CHECK(concurrency <= 10),
  timeout_ms positive_count NOT NULL DEFAULT 10000,
  wait_minutes nonnegative_count NOT NULL DEFAULT 30, permitted_modes text[] NOT NULL DEFAULT '{}'
);
INSERT INTO settings_audit(version,reason) VALUES(1,'Initial disabled configuration');
INSERT INTO search_settings(version) VALUES(1);
CREATE TABLE llm_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  cost_mode text NOT NULL DEFAULT 'FREE_ONLY' CHECK(cost_mode='FREE_ONLY'),
  generation_mode text NOT NULL DEFAULT 'HYBRID' CHECK(generation_mode IN ('HYBRID','DETERMINISTIC_ONLY')),
  wait_policy text NOT NULL DEFAULT 'FALLBACK_IMMEDIATELY' CHECK(wait_policy IN ('FALLBACK_IMMEDIATELY','WAIT_FOR_RECOVERY')),
  verification_max_age interval NOT NULL DEFAULT '7 days' CHECK(verification_max_age > interval '0'),
  run_attempt_cap positive_count NOT NULL DEFAULT 30, preview_attempt_cap positive_count NOT NULL DEFAULT 30,
  operation_attempt_cap positive_count NOT NULL DEFAULT 6, version positive_count NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO llm_settings DEFAULT VALUES;

CREATE TABLE search_provider_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), preset text NOT NULL CHECK(preset IN
    ('BRIGHT_DATA','LANGSEARCH','EXA','TAVILY','SEARXNG','SERPAPI','SERPER','BRAVE')),
  adapter text NOT NULL CHECK(adapter=preset), label varchar(96) NOT NULL,
  endpoint_ref uuid NOT NULL, auth_mode search_auth NOT NULL,
  billing_owner uuid NOT NULL, UNIQUE(id,billing_owner),
  destination_approved boolean NOT NULL DEFAULT false, priority positive_count NOT NULL,
  enabled boolean NOT NULL DEFAULT false, health provider_health NOT NULL DEFAULT 'ACTIVE',
  evidence_state verification_state NOT NULL DEFAULT 'PENDING', evidence_ref uuid,
  verified_at timestamptz, expires_at timestamptz, cooldown_until timestamptz, last_success_at timestamptz,
  error_class varchar(64), revision positive_count NOT NULL DEFAULT 1, archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(auth_mode <> 'KEYLESS' OR preset='SEARXNG'),
  CHECK(NOT enabled OR (archived_at IS NULL AND destination_approved AND evidence_state='VERIFIED')),
  CHECK(evidence_state <> 'VERIFIED' OR (evidence_ref IS NOT NULL AND verified_at IS NOT NULL
    AND expires_at IS NOT NULL AND expires_at > verified_at AND destination_approved)),
  UNIQUE(id,preset,endpoint_ref,auth_mode)
);
CREATE TRIGGER destination_identity BEFORE UPDATE ON search_provider_connections FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','billing_owner','adapter','preset','endpoint_ref','auth_mode');
CREATE INDEX live_sources ON search_provider_connections(priority,id) WHERE enabled AND archived_at IS NULL;
CREATE TABLE search_connection_modes (
  connection_id uuid NOT NULL, preset text NOT NULL, endpoint_ref uuid NOT NULL, auth_mode search_auth NOT NULL,
  mode text NOT NULL, revision positive_count NOT NULL, schema_version positive_count NOT NULL,
  FOREIGN KEY(connection_id,account_ref) REFERENCES search_provider_connections(id,billing_owner),
  UNIQUE(connection_id,mode,revision,account_ref),
  restrictions jsonb NOT NULL, capabilities jsonb NOT NULL, account_ref uuid NOT NULL,
  plan_ref uuid NOT NULL, region text NOT NULL, evidence_ref uuid, verified_at timestamptz, expires_at timestamptz,
  qualified boolean NOT NULL DEFAULT false, PRIMARY KEY(connection_id,mode,revision),
  UNIQUE(connection_id,mode,revision,auth_mode,qualified),
  CHECK(NOT qualified OR (evidence_ref IS NOT NULL AND verified_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at>verified_at)),
  FOREIGN KEY(connection_id,preset,endpoint_ref,auth_mode)
    REFERENCES search_provider_connections(id,preset,endpoint_ref,auth_mode)
);
CREATE FUNCTION guard_destination() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM search_provider_connections WHERE id=NEW.connection_id AND destination_approved
    AND archived_at IS NULL AND (NEW.auth_mode <> 'KEYLESS' OR
    (evidence_state='VERIFIED' AND expires_at>clock_timestamp() AND NEW.qualified AND NEW.expires_at>clock_timestamp()))
    FOR SHARE) THEN RAISE EXCEPTION 'unapproved destination' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER qualify_mode BEFORE INSERT OR UPDATE ON search_connection_modes FOR EACH ROW EXECUTE FUNCTION guard_destination();
CREATE TRIGGER frozen_mode BEFORE UPDATE ON search_connection_modes FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('connection_id','mode','revision','restrictions','capabilities','schema_version','account_ref','plan_ref','region','qualified','evidence_ref','verified_at','expires_at');

CREATE TABLE llm_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE, label varchar(96) NOT NULL,
  billing_owner uuid NOT NULL, UNIQUE(id,billing_owner),
  adapter_type text NOT NULL, provider_preset text NOT NULL, base_url text NOT NULL,
  enabled boolean NOT NULL DEFAULT false, archived_at timestamptz, verification_status verification_state NOT NULL DEFAULT 'PENDING',
  evidence_ref uuid, verified_at timestamptz, destination_approval boolean NOT NULL DEFAULT false,
  context_consent_at timestamptz, consent_version positive_count, pricing_policy text NOT NULL DEFAULT 'FREE_ONLY' CHECK(pricing_policy='FREE_ONLY'),
  config_version positive_count NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(NOT enabled OR (archived_at IS NULL AND verification_status='VERIFIED' AND destination_approval AND verified_at IS NOT NULL AND evidence_ref IS NOT NULL))
);
CREATE TRIGGER llm_identity BEFORE UPDATE ON llm_connections FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','billing_owner','key','base_url','adapter_type','provider_preset');
CREATE TABLE llm_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), connection_id uuid NOT NULL REFERENCES llm_connections,
  model_id text NOT NULL CHECK(btrim(model_id)<>''), priority positive_count NOT NULL, enabled boolean NOT NULL DEFAULT false,
  verification_status verification_state NOT NULL DEFAULT 'PENDING', evidence_ref uuid, verified_at timestamptz,
  pricing text NOT NULL DEFAULT 'UNKNOWN' CHECK(pricing IN ('FREE_VERIFIED','PAID','UNKNOWN')),
  pricing_checked_at timestamptz, capability_mode text NOT NULL CHECK(capability_mode IN ('JSON_SCHEMA','JSON_MODE','PROMPT_JSON')),
  supports_temperature boolean NOT NULL DEFAULT false, timeout_ms positive_count NOT NULL, max_output_tokens positive_count NOT NULL,
  request_cap positive_count, token_cap positive_count, config_version positive_count NOT NULL DEFAULT 1, archived_at timestamptz,
  CHECK(NOT enabled OR (archived_at IS NULL AND verification_status='VERIFIED' AND pricing='FREE_VERIFIED'
    AND pricing_checked_at IS NOT NULL AND verified_at IS NOT NULL AND evidence_ref IS NOT NULL)),
  UNIQUE(connection_id,id), UNIQUE(connection_id,id,model_id)
);
CREATE UNIQUE INDEX llm_model ON llm_routes(connection_id,model_id) WHERE archived_at IS NULL;
CREATE INDEX llm_priority ON llm_routes(priority,id) WHERE enabled AND archived_at IS NULL;
CREATE TRIGGER llm_model_binding BEFORE UPDATE ON llm_routes FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','connection_id','model_id');

CREATE TABLE provider_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), category provider_category NOT NULL, provider provider_category NOT NULL,
  search_connection_id uuid, llm_connection_id uuid REFERENCES llm_connections, preset text, endpoint_ref uuid,
  billing_owner uuid NOT NULL, UNIQUE(id,billing_owner),
  FOREIGN KEY(search_connection_id,billing_owner) REFERENCES search_provider_connections(id,billing_owner),
  FOREIGN KEY(llm_connection_id,billing_owner) REFERENCES llm_connections(id,billing_owner),
  key_auth search_auth GENERATED ALWAYS AS ('AUTHENTICATED'::search_auth) STORED,
  label varchar(96) NOT NULL, priority positive_count NOT NULL, enabled boolean NOT NULL DEFAULT false,
  health_status provider_health NOT NULL DEFAULT 'ACTIVE',
  is_available boolean GENERATED ALWAYS AS (enabled AND health_status='ACTIVE') STORED,
  probe_required boolean NOT NULL DEFAULT false, probe_lease_until timestamptz, probe_fence uuid,
  cooldown_until timestamptz, quota_reset_at timestamptz, revoked_at timestamptz, archived_at timestamptz,
  failure_count nonnegative_count NOT NULL DEFAULT 0, last_error_code varchar(64), last_used_at timestamptz,
  requests_total nonnegative_count NOT NULL DEFAULT 0, requests_today nonnegative_count NOT NULL DEFAULT 0,
  counter_date date, daily_request_limit positive_count, config_version positive_count NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(category=provider AND (NOT enabled OR (archived_at IS NULL AND revoked_at IS NULL))),
  CHECK(CASE category
    WHEN 'SEARCH' THEN search_connection_id IS NOT NULL AND llm_connection_id IS NULL AND preset IS NOT NULL AND endpoint_ref IS NOT NULL
    WHEN 'LLM' THEN llm_connection_id IS NOT NULL AND num_nonnulls(search_connection_id,preset,endpoint_ref)=0
    WHEN 'RESEND' THEN num_nonnulls(search_connection_id,llm_connection_id,preset,endpoint_ref)=0 ELSE false END),
  FOREIGN KEY(search_connection_id,preset,endpoint_ref,key_auth) REFERENCES search_provider_connections(id,preset,endpoint_ref,auth_mode),
  UNIQUE(search_connection_id,id), UNIQUE(llm_connection_id,id), UNIQUE(id,category)
);
CREATE FUNCTION check_key_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP='UPDATE' AND OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
    OR ((TG_OP='INSERT' OR NEW.enabled) AND NEW.category='SEARCH' AND NOT EXISTS (SELECT FROM search_provider_connections
       WHERE id=NEW.search_connection_id AND destination_approved AND archived_at IS NULL FOR SHARE))
    OR ((TG_OP='INSERT' OR NEW.enabled) AND NEW.category='LLM' AND NOT EXISTS (SELECT FROM llm_connections
       WHERE id=NEW.llm_connection_id AND destination_approval AND archived_at IS NULL FOR SHARE))
  THEN RAISE EXCEPTION 'invalid credential binding' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bound_key BEFORE INSERT OR UPDATE ON provider_keys FOR EACH ROW EXECUTE FUNCTION check_key_binding();
CREATE TRIGGER key_identity BEFORE UPDATE ON provider_keys FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','billing_owner','category','search_connection_id','llm_connection_id','preset','endpoint_ref');
CREATE INDEX search_key_order ON provider_keys(search_connection_id,priority,id) WHERE enabled;
CREATE INDEX llm_key_order ON provider_keys(llm_connection_id,priority,id) WHERE enabled;
CREATE INDEX due_key ON provider_keys(cooldown_until) WHERE enabled AND health_status='COOLDOWN';
CREATE TABLE credential_versions (
  key_id uuid NOT NULL REFERENCES provider_keys, version positive_count NOT NULL,
  last_four varchar(4) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(key_id,version)
);
CREATE TABLE credential_material (
  key_id uuid NOT NULL, version positive_count NOT NULL, encryption_version positive_count NOT NULL,
  encrypted_key bytea NOT NULL CHECK(octet_length(encrypted_key)>0),
  encryption_iv bytea NOT NULL CHECK(octet_length(encryption_iv)=12),
  encryption_tag bytea NOT NULL CHECK(octet_length(encryption_tag)=16),
  PRIMARY KEY(key_id,version), UNIQUE(encryption_version,encryption_iv),
  FOREIGN KEY(key_id,version) REFERENCES credential_versions
);
CREATE TABLE llm_route_keys (
  connection_id uuid NOT NULL, route_id uuid NOT NULL, key_id uuid NOT NULL,
  PRIMARY KEY(connection_id,route_id,key_id),
  FOREIGN KEY(connection_id,route_id) REFERENCES llm_routes(connection_id,id),
  FOREIGN KEY(connection_id,key_id) REFERENCES provider_keys(llm_connection_id,id)
);
ALTER TABLE search_queries ADD FOREIGN KEY(llm_connection_id,llm_route_id,requested_model)
  REFERENCES llm_routes(connection_id,id,model_id),
  ADD FOREIGN KEY(llm_connection_id,llm_route_id,provider_key_id) REFERENCES llm_route_keys;
CREATE VIEW masked_credentials AS
  SELECT k.id,k.category,k.label,k.search_connection_id,k.llm_connection_id,k.priority,k.enabled,
    k.health_status,k.revoked_at,k.archived_at,k.cooldown_until,k.config_version,v.version,v.last_four
  FROM provider_keys k LEFT JOIN LATERAL
    (SELECT version,last_four FROM credential_versions WHERE key_id=k.id ORDER BY version DESC LIMIT 1) v ON true;
GRANT SELECT ON masked_credentials TO job_runtime;
CREATE TRIGGER version_identity BEFORE UPDATE ON credential_versions FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('key_id','version','last_four','created_at');
CREATE TRIGGER material_identity BEFORE UPDATE ON credential_material FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('key_id','version','encrypted_key','encryption_version','encryption_iv','encryption_tag');
