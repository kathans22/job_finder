-- Scheduled executions, artifacts and delivery preserve the same owner through the run.
CREATE TABLE scheduler_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL UNIQUE REFERENCES profiles,
  enabled boolean NOT NULL DEFAULT false, run_time time NOT NULL, timezone text NOT NULL,
  version positive_count NOT NULL DEFAULT 1, last_triggered_at timestamptz, next_run_at timestamptz,
  UNIQUE(profile_id,id)
);
CREATE INDEX due_schedules ON scheduler_settings(next_run_at) WHERE enabled;
CREATE TABLE schedule_occurrences (
  profile_id uuid NOT NULL, schedule_id uuid NOT NULL, scheduled_for_utc timestamptz NOT NULL,
  local_date date NOT NULL, local_time time NOT NULL, timezone text NOT NULL, schedule_version positive_count NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('CREATED','SKIPPED_ACTIVE','SKIPPED_MISSED','FAILED')),
  run_id uuid UNIQUE, PRIMARY KEY(schedule_id,scheduled_for_utc),
  CHECK((outcome='CREATED')=(run_id IS NOT NULL)),
  FOREIGN KEY(profile_id,schedule_id) REFERENCES scheduler_settings(profile_id,id),
  FOREIGN KEY(profile_id,run_id) REFERENCES search_runs(profile_id,id)
);
CREATE TABLE workbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES search_runs,
  filename text NOT NULL, storage_backend text NOT NULL CHECK(storage_backend IN ('filesystem','postgres')),
  storage_path text, size_bytes positive_count NOT NULL, sheet_count positive_count NOT NULL,
  total_urls nonnegative_count NOT NULL, sha256 sha256_hex NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK(status IN ('PENDING','VERIFIED','UNAVAILABLE','FAILED')),
  CHECK(storage_backend <> 'postgres' OR (storage_path IS NULL AND size_bytes<=10485760)),
  CHECK(storage_backend <> 'filesystem' OR status<>'VERIFIED' OR storage_path IS NOT NULL),
  UNIQUE(run_id,id,sha256), UNIQUE(id,storage_backend,size_bytes)
);
CREATE TABLE workbook_blobs (
  workbook_id uuid PRIMARY KEY, content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 10485760),
  storage_backend text NOT NULL DEFAULT 'postgres' CHECK(storage_backend='postgres'),
  size_bytes integer GENERATED ALWAYS AS (octet_length(content)) STORED,
  FOREIGN KEY(workbook_id,storage_backend,size_bytes) REFERENCES workbooks(id,storage_backend,size_bytes)
);
CREATE TABLE email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL, workbook_id uuid NOT NULL,
  artifact_checksum sha256_hex NOT NULL, to_email text NOT NULL, recipient_confirmed_at timestamptz NOT NULL,
  delivery_key uuid NOT NULL UNIQUE, status text NOT NULL DEFAULT 'PENDING'
    CHECK(status IN ('PENDING','SENDING','ACCEPTED','FAILED','UNKNOWN','DELIVERED','BOUNCED')),
  attempt nonnegative_count NOT NULL DEFAULT 0, provider_message_id text, error varchar(256), sent_at timestamptz,
  lease_until timestamptz, fence uuid, idempotency_expires_at timestamptz,
  FOREIGN KEY(run_id,workbook_id,artifact_checksum) REFERENCES workbooks(run_id,id,sha256)
);
CREATE FUNCTION verify_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.status='UNKNOWN' AND NEW.status IN ('SENDING','PENDING') THEN
    RAISE EXCEPTION 'ambiguous delivery' USING ERRCODE='23514';
  END IF;
  IF NEW.status IN ('PENDING','SENDING') AND NOT EXISTS (
    SELECT FROM workbooks w JOIN search_runs r ON r.id=w.run_id JOIN profiles p ON p.id=r.profile_id
    WHERE w.id=NEW.workbook_id AND w.run_id=NEW.run_id AND w.status='VERIFIED'
      AND r.status IN ('COMPLETED','PARTIAL') AND p.confirmed_recipient=NEW.to_email
      AND p.recipient_confirmed_at=NEW.recipient_confirmed_at FOR SHARE
  ) THEN RAISE EXCEPTION 'delivery not eligible' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER safe_delivery BEFORE INSERT OR UPDATE ON email_deliveries FOR EACH ROW EXECUTE FUNCTION verify_delivery();
CREATE TRIGGER delivery_identity BEFORE UPDATE ON email_deliveries FOR EACH ROW
  EXECUTE FUNCTION reject_identity_change('id','run_id','workbook_id','artifact_checksum','to_email','recipient_confirmed_at','delivery_key');
ALTER TABLE provider_operations ADD FOREIGN KEY(delivery_id) REFERENCES email_deliveries;
CREATE TABLE dispatch_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), logical_job_id uuid NOT NULL, generation positive_count NOT NULL,
  kind text NOT NULL CHECK(kind IN ('SEARCH','RESUME','POLL','DELIVERY','MAINTENANCE','TEST')),
  run_id uuid REFERENCES search_runs, delivery_id uuid REFERENCES email_deliveries,
  maintenance_operation_id uuid REFERENCES maintenance_operations, test_id uuid REFERENCES confirmed_provider_tests,
  available_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'PENDING'
    CHECK(state IN ('PENDING','ACKNOWLEDGED','CANCELLED')),
  attempts nonnegative_count NOT NULL DEFAULT 0, UNIQUE(logical_job_id,generation),
  CHECK(num_nonnulls(run_id,delivery_id,maintenance_operation_id,test_id)=1),
  CHECK((kind='DELIVERY')=(delivery_id IS NOT NULL) AND (kind='TEST')=(test_id IS NOT NULL)
    AND (kind='MAINTENANCE')=(maintenance_operation_id IS NOT NULL))
);
CREATE INDEX due_dispatch ON dispatch_intents(available_at,id) WHERE state='PENDING';
