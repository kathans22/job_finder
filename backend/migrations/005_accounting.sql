-- TASK-016. All units are exact and retain their own UTC window.
CREATE DOMAIN quota_amount AS numeric CHECK (VALUE >= 0 AND VALUE < 'Infinity'::numeric);
CREATE TABLE provider_quota_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), billing_owner uuid NOT NULL,
  product text NOT NULL, unit text NOT NULL, dimension text NOT NULL, group_ref uuid NOT NULL,
  reset_kind text NOT NULL CHECK(reset_kind IN ('PERIODIC','ROLLING','ONE_TIME','CONCURRENCY','UNKNOWN')),
  pricing_evidence uuid, evidence_expires_at timestamptz, cooldown_until timestamptz,
  UNIQUE(billing_owner,product,unit,dimension,group_ref), UNIQUE(id,billing_owner), UNIQUE(id,dimension)
);
CREATE TABLE connection_scopes (
  billing_owner uuid NOT NULL, scope_id uuid NOT NULL, search_connection_id uuid, llm_connection_id uuid,
  CHECK(num_nonnulls(search_connection_id,llm_connection_id)=1),
  UNIQUE NULLS NOT DISTINCT(scope_id,search_connection_id,llm_connection_id),
  FOREIGN KEY(scope_id,billing_owner) REFERENCES provider_quota_scopes(id,billing_owner),
  FOREIGN KEY(search_connection_id,billing_owner) REFERENCES search_provider_connections(id,billing_owner),
  FOREIGN KEY(llm_connection_id,billing_owner) REFERENCES llm_connections(id,billing_owner)
);
CREATE TABLE mode_scopes (
  billing_owner uuid NOT NULL, scope_id uuid NOT NULL, connection_id uuid NOT NULL, mode text NOT NULL,
  revision positive_count NOT NULL, PRIMARY KEY(connection_id,mode,revision,scope_id),
  FOREIGN KEY(scope_id,billing_owner) REFERENCES provider_quota_scopes(id,billing_owner),
  FOREIGN KEY(connection_id,mode,revision,billing_owner) REFERENCES search_connection_modes(connection_id,mode,revision,account_ref)
);
CREATE TABLE key_scopes (
  billing_owner uuid NOT NULL, scope_id uuid NOT NULL, key_id uuid NOT NULL, PRIMARY KEY(key_id,scope_id),
  FOREIGN KEY(scope_id,billing_owner) REFERENCES provider_quota_scopes(id,billing_owner),
  FOREIGN KEY(key_id,billing_owner) REFERENCES provider_keys(id,billing_owner)
);
CREATE TABLE quota_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope_id uuid NOT NULL, dimension text NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz, reset_at timestamptz, timezone text NOT NULL,
  reset_rule text NOT NULL, limit_amount quota_amount NOT NULL, reserved quota_amount NOT NULL DEFAULT 0,
  confirmed quota_amount NOT NULL DEFAULT 0, uncertain quota_amount NOT NULL DEFAULT 0,
  reported_remaining quota_amount, reported_at timestamptz, synchronized_at timestamptz,
  estimated_cost quota_amount, confirmed_cost quota_amount, currency varchar(3),
  cooldown_until timestamptz, version positive_count NOT NULL DEFAULT 1,
  FOREIGN KEY(scope_id,dimension) REFERENCES provider_quota_scopes(id,dimension),
  UNIQUE(scope_id,dimension,starts_at), CHECK(ends_at IS NULL OR ends_at>starts_at),
  CHECK(confirmed+reserved+uncertain <= limit_amount),
  CHECK(reported_remaining IS NULL OR (reported_at IS NOT NULL AND synchronized_at IS NOT NULL))
);
CREATE TABLE confirmed_provider_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), connection_id uuid NOT NULL REFERENCES search_provider_connections,
  key_id uuid, authorization_id uuid NOT NULL UNIQUE, operator_ref uuid NOT NULL, purpose varchar(128) NOT NULL,
  input_digest sha256_hex NOT NULL, mode text NOT NULL, revision positive_count NOT NULL,
  FOREIGN KEY(connection_id,mode,revision) REFERENCES search_connection_modes,
  FOREIGN KEY(connection_id,key_id) REFERENCES provider_keys(search_connection_id,id),
  deadline timestamptz NOT NULL, cap positive_count NOT NULL, fence uuid NOT NULL, lease_until timestamptz NOT NULL
);
CREATE TABLE maintenance_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), authorization_id uuid NOT NULL UNIQUE,
  category provider_category NOT NULL, lease_until timestamptz NOT NULL, fence uuid NOT NULL,
  cap positive_count NOT NULL, deadline timestamptz NOT NULL, origin_operation_id uuid, UNIQUE(id,category)
);
CREATE TABLE provider_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), category provider_category NOT NULL,
  run_id uuid REFERENCES search_runs, query_id uuid, slot positive_count NOT NULL,
  strategy text NOT NULL, delivery_id uuid, test_id uuid REFERENCES confirmed_provider_tests, maintenance_operation_id uuid,
  attempt_cap positive_count NOT NULL, attempts_used nonnegative_count NOT NULL DEFAULT 0 CHECK(attempts_used<=attempt_cap),
  FOREIGN KEY(run_id,query_id) REFERENCES search_queries(run_id,id),
  FOREIGN KEY(maintenance_operation_id,category) REFERENCES maintenance_operations(id,category),
  CHECK(num_nonnulls(run_id,delivery_id,test_id,maintenance_operation_id)=1),
  CHECK(query_id IS NULL OR (run_id IS NOT NULL AND category='SEARCH')),
  CHECK(run_id IS NULL OR category='LLM' OR query_id IS NOT NULL),
  CHECK(test_id IS NULL OR category='SEARCH'), CHECK(delivery_id IS NULL OR category='RESEND'),
  UNIQUE NULLS NOT DISTINCT(run_id,query_id,slot,strategy,delivery_id,test_id,maintenance_operation_id,category),
  UNIQUE(id,category), UNIQUE(id,run_id), UNIQUE(id,attempt_cap)
);
ALTER TABLE maintenance_operations ADD FOREIGN KEY(origin_operation_id,category) REFERENCES provider_operations(id,category);
CREATE UNIQUE INDEX one_query_slot ON provider_operations(query_id,slot) WHERE query_id IS NOT NULL;
CREATE TRIGGER operation_owner BEFORE UPDATE ON provider_operations FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('id','category','run_id','query_id','slot','strategy','delivery_id','test_id','maintenance_operation_id','attempt_cap');

CREATE TABLE provider_request_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation_id uuid NOT NULL, category provider_category NOT NULL,
  ordinal positive_count NOT NULL, attempt_cap positive_count NOT NULL CHECK(ordinal<=attempt_cap),
  authorization_fence uuid NOT NULL, reason varchar(96) NOT NULL, action text NOT NULL,
  state text NOT NULL DEFAULT 'RESERVED' CHECK(state IN ('RESERVED','DISPATCHED','RESPONSE_PERSISTED','FAILED','UNKNOWN')),
  search_connection_id uuid, mode text, revision positive_count, auth_mode search_auth, qualified boolean,
  stream_generation positive_count, adapter_version text NOT NULL, translation_digest sha256_hex,
  key_id uuid, credential_version positive_count, llm_connection_id uuid, llm_route_id uuid,
  requested_model text, reported_model text, tokens nonnegative_count, native_ref_protected bytea,
  pricing_ref uuid, outcome varchar(64), error_category varchar(64), reserved_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz, completed_at timestamptz,
  FOREIGN KEY(operation_id,category) REFERENCES provider_operations(id,category),
  FOREIGN KEY(operation_id,attempt_cap) REFERENCES provider_operations(id,attempt_cap),
  FOREIGN KEY(search_connection_id,mode,revision,auth_mode,qualified)
    REFERENCES search_connection_modes(connection_id,mode,revision,auth_mode,qualified),
  FOREIGN KEY(search_connection_id,key_id) REFERENCES provider_keys(search_connection_id,id),
  FOREIGN KEY(llm_connection_id,llm_route_id,key_id) REFERENCES llm_route_keys,
  FOREIGN KEY(llm_connection_id,llm_route_id,requested_model) REFERENCES llm_routes(connection_id,id,model_id),
  FOREIGN KEY(key_id,category) REFERENCES provider_keys(id,category),
  FOREIGN KEY(key_id,credential_version) REFERENCES credential_versions MATCH FULL,
  CHECK((category='SEARCH') = (search_connection_id IS NOT NULL)),
  CHECK((category='LLM' AND num_nonnulls(llm_connection_id,llm_route_id,requested_model)=3)
     OR (category<>'LLM' AND num_nonnulls(llm_connection_id,llm_route_id,requested_model,reported_model)=0)),
  CHECK(CASE WHEN category='SEARCH' THEN
    num_nonnulls(auth_mode,mode,revision,stream_generation,translation_digest)=5 AND qualified IS TRUE
    AND ((auth_mode='KEYLESS')=(key_id IS NULL))
    ELSE num_nonnulls(auth_mode,mode,revision,stream_generation,translation_digest,qualified)=0 AND key_id IS NOT NULL END),
  UNIQUE(operation_id,ordinal), UNIQUE(operation_id,id), UNIQUE(operation_id,stream_generation,id)
);
CREATE TRIGGER attempt_identity BEFORE UPDATE ON provider_request_attempts FOR EACH ROW EXECUTE FUNCTION
  reject_identity_change('id','operation_id','category','ordinal','authorization_fence','search_connection_id','mode','revision','auth_mode','key_id','credential_version','stream_generation','translation_digest','llm_connection_id','llm_route_id','action','adapter_version');
CREATE TABLE quota_debits (
  attempt_id uuid NOT NULL REFERENCES provider_request_attempts, window_id uuid NOT NULL REFERENCES quota_windows,
  amount quota_amount NOT NULL, actual quota_amount, state text NOT NULL DEFAULT 'RESERVED'
    CHECK(state IN ('RESERVED','UNCERTAIN','CONFIRMED','RELEASED')),
  evidence_version nonnegative_count NOT NULL DEFAULT 0, receipt_ref uuid, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(attempt_id,window_id), CHECK((state='CONFIRMED')=(actual IS NOT NULL)), CHECK(actual<=amount)
);
CREATE INDEX rolling_debits ON quota_debits(window_id,created_at);
CREATE TABLE quota_permits (
  window_id uuid NOT NULL, attempt_id uuid NOT NULL, slot positive_count NOT NULL, fence uuid NOT NULL,
  lease_until timestamptz NOT NULL, released_at timestamptz, PRIMARY KEY(window_id,attempt_id),
  FOREIGN KEY(attempt_id,window_id) REFERENCES quota_debits
);
CREATE UNIQUE INDEX one_permit ON quota_permits(window_id,slot) WHERE released_at IS NULL;
CREATE INDEX due_permits ON quota_permits(lease_until) WHERE released_at IS NULL;

CREATE TABLE search_page_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation_id uuid NOT NULL, run_id uuid NOT NULL,
  stream_generation positive_count NOT NULL, batch_key sha256_hex NOT NULL, attempt_id uuid NOT NULL,
  cursor_digest sha256_hex, continuation_protected bytea, native_operation_protected bytea, next_due_at timestamptz,
  coverage_reason varchar(128), results_count nonnegative_count NOT NULL DEFAULT 0, completed boolean NOT NULL DEFAULT false,
  FOREIGN KEY(operation_id,run_id) REFERENCES provider_operations(id,run_id),
  FOREIGN KEY(operation_id,stream_generation,attempt_id) REFERENCES provider_request_attempts(operation_id,stream_generation,id),
  UNIQUE(operation_id,stream_generation,batch_key), UNIQUE(operation_id,stream_generation,cursor_digest),
  UNIQUE(id,run_id,attempt_id,completed)
);
CREATE UNIQUE INDEX one_completion ON search_page_checkpoints(operation_id) WHERE completed;
CREATE INDEX batch_wake ON search_page_checkpoints(next_due_at) WHERE NOT completed;
CREATE TABLE query_url_hits (
  checkpoint_id uuid NOT NULL, run_id uuid NOT NULL, attempt_id uuid NOT NULL, discovered_url_id uuid NOT NULL,
  rank positive_count, completed boolean NOT NULL DEFAULT true CHECK(completed),
  PRIMARY KEY(checkpoint_id,discovered_url_id),
  FOREIGN KEY(checkpoint_id,run_id,attempt_id,completed) REFERENCES search_page_checkpoints(id,run_id,attempt_id,completed),
  FOREIGN KEY(run_id,discovered_url_id) REFERENCES run_url_hits
);
CREATE INDEX observation_run ON query_url_hits(run_id,discovered_url_id);
-- Serialise changes within one logical operation. Never copy a native cursor
-- across connections or across credential versions in the same generation.
CREATE FUNCTION guard_search_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE op provider_operations%ROWTYPE;
BEGIN
  SELECT * INTO STRICT op FROM provider_operations WHERE id=NEW.operation_id FOR UPDATE;
  IF op.test_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM confirmed_provider_tests t WHERE t.id=op.test_id
    AND (t.connection_id,t.mode,t.revision)=(NEW.search_connection_id,NEW.mode,NEW.revision)
    AND t.key_id IS NOT DISTINCT FROM NEW.key_id AND t.fence=NEW.authorization_fence
    AND t.deadline>clock_timestamp() AND t.lease_until>clock_timestamp() AND NEW.ordinal<=t.cap
  ) THEN RAISE EXCEPTION 'test binding mismatch' USING ERRCODE='23514'; END IF;
  IF EXISTS (SELECT FROM provider_request_attempts a WHERE a.operation_id=NEW.operation_id
    AND a.stream_generation=NEW.stream_generation AND
    (a.search_connection_id,a.mode,a.revision,a.key_id,a.credential_version,a.translation_digest,a.adapter_version)
    IS DISTINCT FROM
    (NEW.search_connection_id,NEW.mode,NEW.revision,NEW.key_id,NEW.credential_version,NEW.translation_digest,NEW.adapter_version))
    THEN RAISE EXCEPTION 'incompatible stream' USING ERRCODE='23514'; END IF;
  IF NEW.auth_mode='KEYLESS' AND NOT EXISTS (
    SELECT FROM search_provider_connections c JOIN search_connection_modes m ON m.connection_id=c.id
    WHERE c.id=NEW.search_connection_id AND m.mode=NEW.mode AND m.revision=NEW.revision
      AND c.revision=m.revision AND c.destination_approved AND c.archived_at IS NULL
      AND c.evidence_state='VERIFIED' AND c.expires_at>clock_timestamp() AND m.qualified AND m.expires_at>clock_timestamp()
    FOR SHARE
  ) THEN RAISE EXCEPTION 'unqualified keyless attempt' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER search_attempt_binding BEFORE INSERT ON provider_request_attempts
  FOR EACH ROW WHEN (NEW.category='SEARCH') EXECUTE FUNCTION guard_search_attempt();

CREATE FUNCTION guard_settlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state IN ('CONFIRMED','RELEASED') OR NEW.evidence_version<=OLD.evidence_version
     OR NEW.state='RESERVED' OR NEW.receipt_ref IS NULL AND NEW.state IN ('CONFIRMED','RELEASED')
  THEN RAISE EXCEPTION 'stale settlement' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER settle_once BEFORE UPDATE ON quota_debits FOR EACH ROW EXECUTE FUNCTION guard_settlement();
CREATE TRIGGER debit_identity BEFORE UPDATE ON quota_debits FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('attempt_id','window_id','amount','created_at');
CREATE TRIGGER permit_identity BEFORE UPDATE ON quota_permits FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('attempt_id','window_id','slot','fence');
