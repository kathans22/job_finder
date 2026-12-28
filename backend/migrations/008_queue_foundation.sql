-- PH-03. No fixture enrollment, queue traffic or runtime table access by default.
CREATE SCHEMA execution;
REVOKE ALL ON SCHEMA execution FROM PUBLIC;
GRANT USAGE ON SCHEMA execution TO job_runtime,job_repository_owner;
GRANT CREATE ON SCHEMA execution TO job_repository_owner;

CREATE TABLE execution.fixture (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  namespace text UNIQUE NOT NULL CHECK(namespace ~ '^jfcheck[0-9a-f]{16}$'),
  binding uuid NOT NULL, profile uuid NOT NULL REFERENCES profiles,
  connection_id uuid NOT NULL REFERENCES search_provider_connections,
  window_id uuid NOT NULL REFERENCES quota_windows,
  CHECK(current_database()='job_finder_test')
);
CREATE TABLE execution.observation (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  incarnation uuid UNIQUE NOT NULL, heartbeat timestamptz, maintenance timestamptz,
  reconciled timestamptz, draining boolean NOT NULL DEFAULT false
);
CREATE TABLE execution.flow (
  run uuid PRIMARY KEY REFERENCES search_runs, epoch bigint NOT NULL DEFAULT 0,
  deadline timestamptz NOT NULL, wait_until timestamptz, poll_until timestamptz,
  polls integer NOT NULL DEFAULT 0 CHECK(polls BETWEEN 0 AND 3),
  operation uuid NOT NULL UNIQUE, attempt uuid NOT NULL UNIQUE, stream integer NOT NULL DEFAULT 1,
  orphan boolean NOT NULL DEFAULT false, receipt uuid UNIQUE, late_ref bytea,
  FOREIGN KEY(operation,run) REFERENCES provider_operations(id,run_id),
  FOREIGN KEY(operation,stream,attempt) REFERENCES provider_request_attempts(operation_id,stream_generation,id)
);
CREATE UNIQUE INDEX dispatch_kind_key ON dispatch_intents(id,kind);
CREATE TABLE execution.queue_actions (
  intent uuid PRIMARY KEY REFERENCES dispatch_intents, run uuid REFERENCES execution.flow,
  action text NOT NULL CHECK(action IN ('SUBMIT','POLL','FETCH','WAKE','SETTLE','DELIVERY','PULSE')),
  parent_kind text GENERATED ALWAYS AS (CASE WHEN action IN ('SUBMIT','FETCH') THEN 'SEARCH'
    WHEN action IN ('PULSE','SETTLE') THEN 'MAINTENANCE' WHEN action='WAKE' THEN 'RESUME' ELSE action END) STORED,
  FOREIGN KEY(intent,parent_kind) REFERENCES dispatch_intents(id,kind),
  dispatch_fence uuid,
  lane text GENERATED ALWAYS AS (CASE WHEN action='DELIVERY' THEN 'delivery'
    WHEN action IN ('SETTLE','WAKE','PULSE') THEN 'maintenance' ELSE 'search' END) STORED,
  inspect_at timestamptz NOT NULL DEFAULT now(), ticket uuid, ticket_until timestamptz,
  lease_until timestamptz, fence uuid, worker uuid, epoch bigint NOT NULL DEFAULT 0,
  tries int NOT NULL DEFAULT 0 CHECK(tries BETWEEN 0 AND 3), outcome text,
  CHECK((run IS NULL)=(action IN ('PULSE','DELIVERY'))),
  CHECK((fence IS NULL)=(lease_until IS NULL))
);
CREATE UNIQUE INDEX one_step ON execution.queue_actions(run)
  WHERE outcome IS NULL AND action<>'SETTLE';
CREATE UNIQUE INDEX one_settlement ON execution.queue_actions(run) WHERE action='SETTLE' AND outcome IS NULL;
CREATE UNIQUE INDEX one_pulse ON execution.queue_actions(action) WHERE action='PULSE' AND outcome IS NULL;
CREATE INDEX open_orphans ON execution.flow(run) WHERE orphan;
CREATE INDEX inspect_actions ON execution.queue_actions(lane,inspect_at,intent) WHERE outcome IS NULL;
CREATE INDEX expired_actions ON execution.queue_actions(lease_until) WHERE outcome IS NULL;
CREATE INDEX outstanding_acks ON dispatch_intents(available_at,id) WHERE state='ACKNOWLEDGED';
GRANT SELECT ON execution.fixture TO job_repository_owner;
GRANT SELECT,INSERT,UPDATE ON execution.flow,execution.queue_actions,execution.observation,
  maintenance_operations TO job_repository_owner;
GRANT UPDATE(state,attempts) ON dispatch_intents TO job_repository_owner;

-- Deny the UUID-only legacy writer for every enrolled run. Preserve 007 behavior elsewhere.
CREATE OR REPLACE FUNCTION repository.lease(p uuid,r uuid,f uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  PERFORM 1 FROM public.search_runs WHERE id=r AND profile_id=p AND status='RUNNING'
    AND execution_token=f AND lease_expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT FROM execution.flow WHERE run=r) THEN RAISE SQLSTATE 'JF001'; END IF;
END $$;
CREATE OR REPLACE FUNCTION repository.mail_state(p uuid,delivery uuid,f uuid,next_ text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  IF EXISTS(SELECT FROM execution.queue_actions a JOIN public.dispatch_intents i ON i.id=a.intent
    WHERE i.delivery_id=delivery) THEN RAISE insufficient_privilege; END IF;
  IF f IS NULL THEN RAISE check_violation; END IF;
  UPDATE public.email_deliveries d SET status=next_,fence=f,
    lease_until=CASE WHEN next_='SENDING' THEN clock_timestamp()+interval '60 seconds' END
    FROM public.search_runs sr WHERE d.id=delivery AND d.run_id=sr.id AND sr.profile_id=p
      AND ((next_='SENDING' AND d.status='PENDING') OR
           (next_ IN ('UNKNOWN','ACCEPTED','FAILED') AND d.status='SENDING' AND d.fence=f AND d.lease_until>clock_timestamp()));
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION repository.lease(uuid,uuid,uuid) FROM PUBLIC,job_runtime;

-- 007 creates both rows in one transaction. Only generation one of enrolled deliveries enters the lane.
CREATE FUNCTION execution.enroll_delivery() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF EXISTS(SELECT FROM public.email_deliveries d JOIN execution.flow x ON x.run=d.run_id
      WHERE d.id=NEW.delivery_id) THEN
    INSERT INTO execution.queue_actions(intent,action) VALUES(NEW.id,'DELIVERY');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER enroll_fixture_delivery AFTER INSERT ON dispatch_intents
  FOR EACH ROW WHEN (NEW.kind='DELIVERY' AND NEW.generation=1) EXECUTE FUNCTION execution.enroll_delivery();
ALTER FUNCTION execution.enroll_delivery() OWNER TO job_repository_owner;
SET LOCAL ROLE job_repository_owner;
CREATE FUNCTION execution.worker_ok(w uuid,accepting boolean DEFAULT true) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM execution.observation WHERE incarnation=w AND (NOT accepting OR NOT draining)
    AND heartbeat>clock_timestamp()-interval '60 seconds' FOR SHARE;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
END $$;

CREATE FUNCTION execution.register(ns text,b uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE w uuid:=gen_random_uuid();
BEGIN
  IF NOT EXISTS(SELECT FROM execution.fixture WHERE namespace=ns AND binding=b) THEN RAISE insufficient_privilege; END IF;
  INSERT INTO execution.observation(incarnation,heartbeat) VALUES(w,clock_timestamp())
    ON CONFLICT(singleton) DO UPDATE SET incarnation=w,heartbeat=clock_timestamp(),
    maintenance=NULL,reconciled=NULL,draining=false;
  -- Reinspect lost acknowledgements immediately without stealing live actions.
  UPDATE execution.queue_actions SET inspect_at=clock_timestamp(),ticket=NULL,ticket_until=NULL
    WHERE intent IN (SELECT intent FROM execution.queue_actions WHERE outcome IS NULL AND fence IS NULL
      ORDER BY inspect_at,intent LIMIT 96 FOR UPDATE SKIP LOCKED);
  RETURN w;
END $$;

CREATE FUNCTION execution.observe(w uuid,mode text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  UPDATE execution.observation SET heartbeat=CASE WHEN mode='beat' THEN clock_timestamp() ELSE heartbeat END,
    reconciled=CASE WHEN mode='complete' THEN clock_timestamp() ELSE reconciled END,
    draining=draining OR mode='drain' WHERE incarnation=w AND mode IN ('beat','sweep','complete','drain');
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  IF mode='sweep' AND NOT EXISTS(SELECT FROM execution.queue_actions WHERE action='PULSE' AND outcome IS NULL)
    AND EXISTS(SELECT FROM execution.observation WHERE NOT draining AND
      (maintenance IS NULL OR maintenance<=clock_timestamp()-interval '25 seconds')) THEN
    PERFORM execution.schedule(NULL,'PULSE',clock_timestamp());
  END IF;
END $$;

CREATE FUNCTION execution.schedule(r uuid,k text,due timestamptz,logical uuid DEFAULT gen_random_uuid(),
  gen integer DEFAULT 1,tries_ integer DEFAULT 0,mail uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql AS $$
DECLARE i uuid; m uuid;
BEGIN
  IF k IN ('PULSE','SETTLE') THEN
    INSERT INTO maintenance_operations(authorization_id,category,lease_until,fence,cap,deadline,origin_operation_id)
      VALUES(gen_random_uuid(),'SEARCH',now(),gen_random_uuid(),1,now()+interval '2 hours',
        (SELECT operation FROM execution.flow WHERE run=r)) RETURNING id INTO m;
  END IF;
  INSERT INTO dispatch_intents(logical_job_id,generation,kind,run_id,maintenance_operation_id,delivery_id,available_at)
    VALUES(logical,gen,CASE WHEN m IS NOT NULL THEN 'MAINTENANCE' WHEN k='WAKE' THEN 'RESUME'
      WHEN k IN ('SUBMIT','FETCH') THEN 'SEARCH' ELSE k END,
      CASE WHEN m IS NULL THEN r END,m,mail,due) RETURNING id INTO i;
  INSERT INTO execution.queue_actions(intent,run,action,tries) VALUES(i,r,k,tries_);
  RETURN i;
END $$;

CREATE FUNCTION execution.submit(p uuid,r uuid,rev bigint,digest text,sid uuid,instant timestamptz,ver integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE cfg execution.fixture%ROWTYPE; s scheduler_settings%ROWTYPE; q uuid; op uuid; a uuid;
  f uuid:=gen_random_uuid(); prior search_runs%ROWTYPE;
BEGIN
  SELECT * INTO STRICT cfg FROM execution.fixture WHERE profile=p;
  PERFORM 1 FROM website_registry_state WHERE singleton AND revision=rev FOR SHARE;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM repository.owner(p);
  SELECT * INTO prior FROM search_runs WHERE id=r;
  IF FOUND THEN
    IF prior.profile_id=p AND prior.intent_hash=digest AND prior.source_revision=rev
      AND EXISTS(SELECT FROM execution.flow WHERE run=r)
      AND ((prior.trigger='MANUAL' AND num_nonnulls(sid,instant,ver)=0) OR EXISTS(
        SELECT FROM schedule_occurrences WHERE run_id=r AND schedule_id=sid AND scheduled_for_utc=instant AND schedule_version=ver))
      THEN RETURN r; END IF;
    RAISE unique_violation;
  END IF;
  IF num_nonnulls(sid,instant,ver) NOT IN (0,3) THEN RAISE check_violation; END IF;
  IF sid IS NOT NULL THEN
    SELECT * INTO STRICT s FROM scheduler_settings WHERE id=sid AND profile_id=p AND enabled
      AND version=ver AND next_run_at=instant AND instant<=clock_timestamp() FOR UPDATE;
    IF EXISTS(SELECT FROM schedule_occurrences WHERE schedule_id=sid AND scheduled_for_utc=instant) THEN RETURN NULL; END IF;
    IF EXISTS(SELECT FROM search_runs WHERE profile_id=p AND status IN ('PENDING','RUNNING')) THEN
      INSERT INTO schedule_occurrences VALUES(p,sid,instant,(instant AT TIME ZONE s.timezone)::date,
        s.run_time,s.timezone,s.version,'SKIPPED_ACTIVE',NULL);
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO search_runs(id,profile_id,trigger,status,config_snapshot,intent_version,intent_hash,source_revision,provider_requests_count)
    SELECT r,p,CASE WHEN sid IS NULL THEN 'MANUAL' ELSE 'SCHEDULED' END,'PENDING',
      jsonb_build_object('roles',roles,'locations',locations,'registry',repository.registry()),1,digest,rev,1
      FROM profiles WHERE id=p;
  IF sid IS NOT NULL THEN
    INSERT INTO schedule_occurrences VALUES(p,sid,instant,(instant AT TIME ZONE s.timezone)::date,
      s.run_time,s.timezone,s.version,'CREATED',r);
  END IF;
  -- An inert test binding only. No enabled destination, credential or provider transport.
  INSERT INTO search_queries(run_id,website_id,website_key,query_text,search_domain,strategy,query_source,generator_version)
    SELECT r,id,key,'fixture','fixture.invalid','fixture','DETERMINISTIC','fixture' FROM website_sources
    WHERE archived_at IS NULL ORDER BY id LIMIT 1 RETURNING id INTO STRICT q;
  INSERT INTO provider_operations(category,run_id,query_id,slot,strategy,attempt_cap,attempts_used)
    VALUES('SEARCH',r,q,1,'fixture',6,1) RETURNING id INTO op;
  INSERT INTO provider_request_attempts(operation_id,category,ordinal,attempt_cap,authorization_fence,reason,action,
    search_connection_id,mode,revision,auth_mode,qualified,stream_generation,adapter_version,translation_digest)
    SELECT op,'SEARCH',1,6,f,'fixture','SUBMIT',id,'web',1,'KEYLESS',true,1,'fixture',digest
    FROM search_provider_connections WHERE id=cfg.connection_id AND NOT enabled AND auth_mode='KEYLESS'
    RETURNING id INTO STRICT a;
  UPDATE quota_windows SET reserved=reserved+1 WHERE id=cfg.window_id AND confirmed+reserved+uncertain<limit_amount;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF002'; END IF;
  INSERT INTO quota_debits(attempt_id,window_id,amount) VALUES(a,cfg.window_id,1);
  INSERT INTO quota_permits(window_id,attempt_id,slot,fence,lease_until) VALUES(cfg.window_id,a,1,f,now()+interval '60 seconds');
  INSERT INTO execution.flow(run,deadline,operation,attempt) VALUES(r,now()+interval '120 minutes',op,a);
  PERFORM execution.schedule(r,'SUBMIT',clock_timestamp(),r);
  RETURN r;
END $$;

-- A locked action is the sole local transition authority. No I/O in these functions.
CREATE FUNCTION execution.resolve(r uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE x execution.flow%ROWTYPE; a provider_request_attempts%ROWTYPE; d quota_debits%ROWTYPE; target text;
BEGIN
  SELECT * INTO STRICT x FROM execution.flow WHERE run=r FOR UPDATE;
  PERFORM 1 FROM provider_operations WHERE id=x.operation FOR UPDATE;
  SELECT * INTO STRICT a FROM provider_request_attempts WHERE id=x.attempt FOR UPDATE;
  target:=CASE WHEN a.state='RESERVED' AND a.dispatched_at IS NULL THEN 'RELEASED'
    WHEN x.receipt IS NOT NULL AND a.native_ref_protected IS NOT NULL THEN 'CONFIRMED'
    ELSE 'UNCERTAIN' END;
  PERFORM 1 FROM quota_windows WHERE id IN (SELECT window_id FROM quota_debits WHERE attempt_id=a.id) ORDER BY id FOR UPDATE;
  FOR d IN SELECT * FROM quota_debits WHERE attempt_id=a.id ORDER BY window_id FOR UPDATE LOOP
    IF d.state<>'RESERVED' THEN CONTINUE; END IF;
    UPDATE quota_windows SET reserved=reserved-d.amount,
      confirmed=confirmed+CASE WHEN target='CONFIRMED' THEN d.amount ELSE 0 END,
      uncertain=uncertain+CASE WHEN target='UNCERTAIN' THEN d.amount ELSE 0 END,
      version=version+1 WHERE id=d.window_id;
    UPDATE quota_debits SET state=target,evidence_version=evidence_version+1,
      receipt_ref=coalesce(x.receipt,a.id),actual=CASE WHEN target='CONFIRMED' THEN amount END
      WHERE attempt_id=a.id AND window_id=d.window_id;
  END LOOP;
  UPDATE quota_permits SET released_at=clock_timestamp() WHERE attempt_id=a.id AND fence=a.authorization_fence
    AND released_at IS NULL;
  UPDATE provider_request_attempts SET state=CASE target WHEN 'RELEASED' THEN 'FAILED'
    WHEN 'CONFIRMED' THEN 'RESPONSE_PERSISTED' ELSE 'UNKNOWN' END,completed_at=clock_timestamp()
    WHERE id=a.id AND state IN ('RESERVED','DISPATCHED');
  IF target='UNCERTAIN' THEN UPDATE execution.flow SET orphan=true WHERE run=r; END IF;
END $$;

CREATE FUNCTION execution.retire(i uuid,reason text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE execution.queue_actions SET outcome=reason,lease_until=NULL,fence=NULL,ticket=NULL,ticket_until=NULL
    WHERE intent=i AND outcome IS NULL;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  UPDATE dispatch_intents SET state='CANCELLED' WHERE id=i AND reason<>'DONE';
END $$;

CREATE FUNCTION execution.stop_run(r uuid,reason text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE execution.flow SET epoch=epoch+1 WHERE run=r;
  UPDATE search_runs SET status=reason,substate=NULL,execution_token=NULL,worker_id=NULL,lease_expires_at=NULL,
    finished_at=clock_timestamp(),stage=CASE WHEN reason='COMPLETED' THEN 'DONE' ELSE stage END
    WHERE id=r AND status IN ('PENDING','RUNNING');
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM execution.schedule(r,'SETTLE',clock_timestamp());
END $$;

CREATE FUNCTION execution.control(p uuid,r uuid,mode text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE i uuid; k text; old_ dispatch_intents%ROWTYPE;
BEGIN
  PERFORM repository.owner(p);
  PERFORM 1 FROM search_runs WHERE id=r AND profile_id=p AND status IN ('PENDING','RUNNING') FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  SELECT intent,action INTO STRICT i,k FROM execution.queue_actions WHERE run=r AND outcome IS NULL AND action<>'SETTLE' FOR UPDATE;
  PERFORM execution.retire(i,'CANCELLED');
  IF mode='cancel' THEN PERFORM execution.stop_run(r,'CANCELLED');
  ELSIF mode='signal' AND k='WAKE' THEN
    SELECT * INTO STRICT old_ FROM dispatch_intents WHERE id=i;
    PERFORM execution.schedule(r,k,clock_timestamp(),old_.logical_job_id,old_.generation+1);
  ELSE RAISE check_violation; END IF;
END $$;

CREATE FUNCTION execution.recover(i uuid,replaced boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE a execution.queue_actions%ROWTYPE; d dispatch_intents%ROWTYPE;
BEGIN
  SELECT * INTO STRICT a FROM execution.queue_actions WHERE intent=i FOR UPDATE;
  SELECT * INTO STRICT d FROM dispatch_intents WHERE id=i;
  IF a.outcome IS NOT NULL OR a.lease_until>clock_timestamp() THEN RETURN; END IF;
  PERFORM execution.retire(i,'SUPERSEDED');
  IF a.action='DELIVERY' AND a.fence IS NOT NULL THEN
    UPDATE email_deliveries SET status='UNKNOWN',lease_until=NULL WHERE id=d.delivery_id AND fence=a.fence AND status='SENDING';
    RETURN;
  END IF;
  IF a.run IS NOT NULL AND a.action<>'SETTLE' THEN
    UPDATE execution.flow SET epoch=epoch+1 WHERE run=a.run;
    UPDATE search_runs SET lease_expires_at=NULL,worker_id=NULL,execution_token=NULL WHERE id=a.run;
    IF a.tries>=3 OR EXISTS(SELECT FROM execution.flow x JOIN provider_request_attempts t ON t.id=x.attempt
      WHERE x.run=a.run AND (x.deadline<=clock_timestamp() OR
        (a.action='SUBMIT' AND t.state<>'RESERVED') OR
        (a.action='WAKE' AND x.wait_until<=clock_timestamp()) OR
        (a.action IN ('POLL','FETCH') AND x.poll_until<=clock_timestamp()))) THEN
      IF a.action IN ('POLL','FETCH') THEN UPDATE execution.flow SET orphan=true WHERE run=a.run; END IF;
      PERFORM execution.stop_run(a.run,'FAILED');
      RETURN;
    END IF;
  END IF;
  IF a.action='SETTLE' AND a.tries>=3 THEN
    UPDATE execution.flow SET orphan=true WHERE run=a.run;
  END IF;
  IF a.tries<3 THEN
    PERFORM execution.schedule(a.run,a.action,greatest(d.available_at,clock_timestamp()+
      CASE WHEN replaced THEN interval '0 seconds' ELSE (CASE WHEN a.tries<=1 THEN 1 ELSE 4 END)
        *(1+random()*0.2)*interval '1 second' END),d.logical_job_id,d.generation+1,a.tries,d.delivery_id);
  END IF;
END $$;

CREATE FUNCTION execution.due(w uuid,l text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a execution.queue_actions%ROWTYPE; d dispatch_intents%ROWTYPE; result jsonb:='[]'; t uuid;
BEGIN
  PERFORM execution.worker_ok(w);
  FOR a IN SELECT * FROM execution.queue_actions WHERE lane=l AND outcome IS NULL AND inspect_at<=clock_timestamp()
      ORDER BY inspect_at,intent LIMIT 32 LOOP
    EXIT WHEN jsonb_array_length(result)>=16;
    SELECT * INTO STRICT d FROM dispatch_intents WHERE id=a.intent;
    IF a.run IS NOT NULL THEN
      PERFORM 1 FROM search_runs WHERE id=a.run FOR UPDATE SKIP LOCKED;
      IF NOT FOUND THEN CONTINUE; END IF;
    END IF;
    SELECT * INTO a FROM execution.queue_actions WHERE intent=d.id AND outcome IS NULL AND inspect_at<=clock_timestamp()
      FOR UPDATE SKIP LOCKED;
    IF NOT FOUND OR a.lease_until>clock_timestamp() OR a.ticket_until>clock_timestamp() THEN CONTINUE; END IF;
    IF a.fence IS NOT NULL OR EXISTS(SELECT FROM execution.flow WHERE run=a.run AND a.action<>'SETTLE'
        AND (deadline<=clock_timestamp() OR (a.action='WAKE' AND wait_until<=clock_timestamp())
        OR (a.action IN ('POLL','FETCH') AND poll_until<=clock_timestamp()))) THEN
      PERFORM execution.recover(a.intent,false);
      CONTINUE;
    END IF;
    t:=gen_random_uuid();
    UPDATE execution.queue_actions SET ticket=t,ticket_until=clock_timestamp()+interval '10 seconds',
      inspect_at=clock_timestamp()+interval '10 seconds' WHERE intent=a.intent;
    result:=result||jsonb_build_object('id',a.intent,'generation',d.generation,'logical',d.logical_job_id,
      'action',a.action,'ticket',t,'delay',greatest(0,ceil(extract(epoch FROM d.available_at-clock_timestamp())*1000)));
  END LOOP;
  RETURN result;
END $$;

CREATE FUNCTION execution.ack(w uuid,i uuid,g integer,t uuid,replace_ boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM execution.worker_ok(w);
  PERFORM 1 FROM search_runs WHERE id=(SELECT run FROM execution.queue_actions WHERE intent=i) FOR UPDATE;
  UPDATE execution.queue_actions SET ticket=NULL,ticket_until=NULL,inspect_at=clock_timestamp()+interval '25 seconds'
    WHERE intent=i AND ticket=t AND ticket_until>clock_timestamp() AND outcome IS NULL AND fence IS NULL
    AND EXISTS(SELECT FROM dispatch_intents WHERE id=i AND generation=g AND state<>'CANCELLED');
  IF NOT FOUND THEN RETURN false; END IF;
  IF replace_ THEN PERFORM execution.recover(i,true);
  ELSE UPDATE dispatch_intents SET state='ACKNOWLEDGED',attempts=attempts+1 WHERE id=i; END IF;
  RETURN true;
END $$;

CREATE FUNCTION execution.claim(w uuid,i uuid,g integer,k text,l text,logical uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a execution.queue_actions%ROWTYPE; d dispatch_intents%ROWTYPE; x execution.flow%ROWTYPE;
  f uuid:=gen_random_uuid(); e bigint; expiry timestamptz; native bytea;
  maintenance_deadline timestamptz;
BEGIN
  PERFORM execution.worker_ok(w);
  SELECT * INTO d FROM dispatch_intents WHERE id=i AND generation=g AND logical_job_id=logical
    AND state<>'CANCELLED' AND available_at<=clock_timestamp();
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM search_runs WHERE id=(SELECT run FROM execution.queue_actions WHERE intent=i) FOR UPDATE;
  SELECT * INTO a FROM execution.queue_actions WHERE intent=i AND lane=l AND action=k
    AND outcome IS NULL AND fence IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT FROM dispatch_intents WHERE id=i AND generation=g
    AND logical_job_id=logical AND state<>'CANCELLED' AND available_at<=clock_timestamp()) THEN RETURN NULL; END IF;
  expiry:=clock_timestamp()+interval '60 seconds';
  e:=a.epoch+1;
  IF d.run_id IS NOT NULL THEN
    IF d.run_id IS DISTINCT FROM a.run THEN RAISE insufficient_privilege; END IF;
    SELECT * INTO STRICT x FROM execution.flow WHERE run=a.run FOR UPDATE;
    IF x.deadline<=clock_timestamp() OR (k='WAKE' AND x.wait_until<=clock_timestamp()) OR
      (k IN ('POLL','FETCH') AND x.poll_until<=clock_timestamp()) THEN
      PERFORM execution.recover(i,false); RETURN NULL;
    END IF;
    UPDATE execution.flow SET epoch=epoch+1 WHERE run=a.run RETURNING epoch INTO e;
    UPDATE search_runs SET status='RUNNING',substate='EXECUTING',started_at=coalesce(started_at,clock_timestamp()),
      worker_id=w,execution_token=f,lease_expires_at=expiry,heartbeat_at=clock_timestamp()
      WHERE id=a.run AND status IN ('PENDING','RUNNING') AND execution_token IS NULL
      AND profile_id=(SELECT profile FROM execution.fixture);
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
    SELECT native_ref_protected INTO native FROM provider_request_attempts WHERE id=x.attempt;
  ELSIF d.delivery_id IS NOT NULL THEN
    UPDATE email_deliveries SET status='SENDING',lease_until=expiry,fence=f,attempt=attempt+1
      WHERE id=d.delivery_id AND status='PENDING';
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSE
    UPDATE maintenance_operations SET lease_until=expiry,fence=f WHERE id=d.maintenance_operation_id
      AND category='SEARCH' AND cap=1 AND deadline>clock_timestamp()
      AND origin_operation_id IS NOT DISTINCT FROM (SELECT operation FROM execution.flow WHERE run=a.run)
      RETURNING deadline INTO maintenance_deadline;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  UPDATE execution.queue_actions SET worker=w,fence=f,epoch=e,lease_until=expiry,inspect_at=expiry,
    ticket=NULL,ticket_until=NULL,tries=tries+1 WHERE intent=i;
  -- A claim can wait for the operation lock after the initial eligibility read.
  IF d.maintenance_operation_id IS NOT NULL AND
      (maintenance_deadline<=clock_timestamp() OR expiry<=clock_timestamp()) THEN
    RAISE SQLSTATE 'JF001';
  END IF;
  RETURN jsonb_build_object('id',i,'epoch',e::text,'fence',f,'action',k,'attempt',x.attempt,
    'context',concat_ws('/',a.run,x.operation,x.stream,x.attempt),'native',encode(native,'hex'));
END $$;

CREATE FUNCTION execution.transition(w uuid,i uuid,e bigint,f uuid,mode text,ref bytea DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a execution.queue_actions%ROWTYPE; d dispatch_intents%ROWTYPE; x execution.flow%ROWTYPE;
  expiry timestamptz:=clock_timestamp()+interval '60 seconds'; until_ timestamptz;
  held public.maintenance_operations%ROWTYPE;
BEGIN
  PERFORM execution.worker_ok(w,false);
  SELECT * INTO STRICT d FROM dispatch_intents WHERE id=i;
  IF d.run_id IS NOT NULL AND mode IN ('dispatch','pending','finish') THEN
    PERFORM 1 FROM profiles WHERE id=(SELECT profile FROM execution.fixture) AND active FOR SHARE;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  PERFORM 1 FROM search_runs WHERE id=(SELECT run FROM execution.queue_actions WHERE intent=i) FOR UPDATE;
  SELECT * INTO a FROM execution.queue_actions WHERE intent=i AND outcome IS NULL AND worker=w AND fence=f AND epoch=e FOR UPDATE;
  IF NOT FOUND OR a.lease_until<=clock_timestamp() THEN RAISE SQLSTATE 'JF001'; END IF;
  IF d.run_id IS NOT NULL THEN
    SELECT * INTO x FROM execution.flow WHERE run=d.run_id AND epoch=e FOR UPDATE;
    IF NOT FOUND OR x.deadline<=clock_timestamp() OR NOT EXISTS(SELECT FROM search_runs WHERE id=x.run AND
      status='RUNNING' AND execution_token=f AND worker_id=w AND lease_expires_at>clock_timestamp())
      OR (a.action='WAKE' AND x.wait_until<=clock_timestamp())
      OR (a.action IN ('POLL','FETCH') AND x.poll_until<=clock_timestamp()) THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSIF d.maintenance_operation_id IS NOT NULL THEN
    SELECT * INTO held FROM public.maintenance_operations WHERE id=d.maintenance_operation_id FOR UPDATE;
    IF NOT FOUND OR held.fence IS DISTINCT FROM f OR held.category<>'SEARCH' OR held.cap<>1
      OR held.origin_operation_id IS DISTINCT FROM (SELECT operation FROM execution.flow WHERE run=a.run)
      OR held.deadline<=clock_timestamp() OR held.lease_until<=clock_timestamp() THEN
      RAISE SQLSTATE 'JF001';
    END IF;
  ELSE
    PERFORM 1 FROM email_deliveries WHERE id=d.delivery_id AND status='SENDING' AND fence=f
      AND lease_until>clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  IF d.run_id IS NOT NULL AND (mode='dispatch' OR
      (a.action IN ('POLL','FETCH') AND mode IN ('finish','pending'))) THEN
    PERFORM 1 FROM search_settings WHERE cost_mode='FREE_ONLY' FOR SHARE;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
    PERFORM 1 FROM provider_request_attempts t
      JOIN search_provider_connections c ON c.id=t.search_connection_id
      JOIN search_connection_modes cm ON cm.connection_id=c.id AND cm.mode=t.mode
      WHERE t.id=x.attempt AND t.operation_id=x.operation AND t.stream_generation=x.stream
        AND c.id=(SELECT connection_id FROM execution.fixture) AND NOT c.enabled AND c.archived_at IS NULL
        AND c.auth_mode='KEYLESS' AND c.destination_approved AND c.revision=t.revision AND cm.revision=t.revision
        AND c.evidence_state='VERIFIED' AND c.expires_at>clock_timestamp() AND cm.qualified
        AND cm.expires_at>clock_timestamp() FOR SHARE OF c,cm FOR UPDATE OF t;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  IF mode='beat' THEN
    UPDATE execution.queue_actions SET lease_until=expiry,inspect_at=expiry WHERE intent=i;
    UPDATE search_runs SET lease_expires_at=expiry,heartbeat_at=clock_timestamp() WHERE id=d.run_id;
    UPDATE maintenance_operations SET lease_until=expiry WHERE id=d.maintenance_operation_id;
    UPDATE email_deliveries SET lease_until=expiry WHERE id=d.delivery_id;
  ELSIF mode='dispatch' AND a.action='SUBMIT' THEN
    PERFORM execution.worker_ok(w);
    PERFORM 1 FROM quota_windows h JOIN quota_debits b ON b.window_id=h.id
      JOIN quota_permits z ON z.window_id=b.window_id AND z.attempt_id=b.attempt_id
      WHERE b.attempt_id=x.attempt AND b.state='RESERVED' AND z.released_at IS NULL AND h.reserved>=b.amount
      FOR UPDATE OF h,b,z;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
    -- Extend only the outstanding local hold of the exact reserved attempt.
    UPDATE quota_permits z SET lease_until=a.lease_until FROM provider_request_attempts t
      WHERE t.id=x.attempt AND t.state='RESERVED' AND t.dispatched_at IS NULL AND z.attempt_id=t.id
        AND z.window_id=(SELECT window_id FROM execution.fixture) AND z.fence=t.authorization_fence
        AND z.released_at IS NULL;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
    UPDATE execution.queue_actions SET dispatch_fence=f WHERE intent=i;
    UPDATE provider_request_attempts t SET state='DISPATCHED',dispatched_at=clock_timestamp()
      FROM search_provider_connections c JOIN search_connection_modes m ON m.connection_id=c.id
      WHERE t.id=x.attempt AND t.state='RESERVED' AND c.id=t.search_connection_id AND NOT c.enabled
        AND c.archived_at IS NULL AND c.destination_approved AND c.revision=t.revision AND m.mode=t.mode
        AND m.revision=t.revision AND c.evidence_state='VERIFIED' AND c.expires_at>clock_timestamp()
        AND m.qualified AND m.expires_at>clock_timestamp() AND EXISTS(SELECT FROM quota_permits z
          WHERE z.attempt_id=t.id AND z.fence=t.authorization_fence AND z.lease_until>clock_timestamp()
            AND z.released_at IS NULL) AND EXISTS(SELECT FROM search_settings WHERE cost_mode='FREE_ONLY');
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSIF mode='retry' AND d.run_id IS NOT NULL THEN
    UPDATE execution.queue_actions SET lease_until=clock_timestamp() WHERE intent=i;
    PERFORM execution.recover(i,false);
  ELSE
    PERFORM execution.retire(i,'DONE');
    UPDATE search_runs SET execution_token=NULL,lease_expires_at=NULL,worker_id=NULL,substate=NULL WHERE id=d.run_id;
    IF mode='fail' AND d.run_id IS NOT NULL THEN
      IF a.action IN ('POLL','FETCH') THEN UPDATE execution.flow SET orphan=true WHERE run=x.run; END IF;
      PERFORM execution.stop_run(x.run,'FAILED');
    ELSIF mode='defer' AND a.action='SUBMIT' AND EXISTS(
      SELECT FROM provider_request_attempts WHERE id=x.attempt AND state='RESERVED') THEN
      until_:=least(x.deadline,coalesce(x.wait_until,clock_timestamp()+interval '30 minutes'));
      UPDATE execution.flow SET wait_until=until_ WHERE run=x.run;
      UPDATE search_runs SET substate='WAITING_FOR_KEY',key_wait_deadline_at=until_,
        key_wait_started_at=coalesce(key_wait_started_at,clock_timestamp()),next_key_retry_at=until_ WHERE id=x.run;
      PERFORM execution.schedule(x.run,'WAKE',until_);
    ELSIF mode='pending' AND a.action='POLL' THEN
      UPDATE execution.flow SET polls=polls+1 WHERE run=x.run;
      IF x.polls+1>=3 THEN
        UPDATE execution.flow SET orphan=true WHERE run=x.run;
        PERFORM execution.stop_run(x.run,'FAILED');
      ELSE
        PERFORM execution.schedule(x.run,'POLL',clock_timestamp()+interval '5 seconds',d.logical_job_id,d.generation+1);
      END IF;
    ELSIF mode='finish' THEN
      CASE a.action
      WHEN 'WAKE' THEN
        PERFORM execution.schedule(x.run,'SUBMIT',clock_timestamp(),x.run,
          (SELECT max(generation)+1 FROM dispatch_intents WHERE logical_job_id=x.run));
      WHEN 'SUBMIT' THEN
        IF ref IS NULL OR octet_length(ref) NOT BETWEEN 29 AND 256 THEN RAISE check_violation; END IF;
        UPDATE provider_request_attempts SET native_ref_protected=ref WHERE id=x.attempt AND
          state='DISPATCHED' AND native_ref_protected IS NULL;
        IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
        UPDATE execution.flow SET receipt=gen_random_uuid(),poll_until=clock_timestamp()+interval '60 seconds' WHERE run=x.run;
        INSERT INTO search_page_checkpoints(operation_id,run_id,stream_generation,batch_key,attempt_id,
          native_operation_protected,next_due_at) VALUES(x.operation,x.run,x.stream,repeat('0',64),x.attempt,
          ref,clock_timestamp()+interval '5 seconds');
        PERFORM execution.schedule(x.run,'POLL',clock_timestamp()+interval '5 seconds');
      WHEN 'POLL' THEN
        UPDATE execution.flow SET polls=polls+1 WHERE run=x.run;
        PERFORM execution.schedule(x.run,'FETCH',clock_timestamp());
      WHEN 'FETCH' THEN
        INSERT INTO search_page_checkpoints(operation_id,run_id,stream_generation,batch_key,attempt_id,completed)
          VALUES(x.operation,x.run,x.stream,repeat('1',64),x.attempt,true);
        PERFORM execution.stop_run(x.run,'COMPLETED');
      WHEN 'SETTLE' THEN PERFORM execution.resolve(a.run);
      WHEN 'PULSE' THEN
        UPDATE execution.observation SET maintenance=clock_timestamp() WHERE incarnation=w;
      WHEN 'DELIVERY' THEN
        PERFORM 1 FROM email_deliveries m JOIN workbooks b ON b.id=m.workbook_id
          JOIN search_runs sr ON sr.id=m.run_id JOIN profiles p ON p.id=sr.profile_id
          WHERE m.id=d.delivery_id AND b.status='VERIFIED' AND b.sha256=m.artifact_checksum
          AND p.active AND p.confirmed_recipient=m.to_email AND p.recipient_confirmed_at=m.recipient_confirmed_at FOR SHARE;
        IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
        UPDATE email_deliveries SET status='ACCEPTED',lease_until=NULL WHERE id=d.delivery_id AND fence=f;
      END CASE;
    ELSE RAISE check_violation; END IF;
  END IF;
  -- Settlement can block on quota rows. Check the original lease even on renewal.
  IF d.maintenance_operation_id IS NOT NULL THEN
    PERFORM 1 FROM public.maintenance_operations mo
      WHERE mo.id=d.maintenance_operation_id AND mo.authorization_id=held.authorization_id
        AND mo.fence=f AND mo.category=held.category AND mo.cap=held.cap
        AND mo.origin_operation_id IS NOT DISTINCT FROM held.origin_operation_id
        AND mo.deadline=held.deadline AND mo.deadline>clock_timestamp()
        AND mo.lease_until>clock_timestamp() AND held.lease_until>clock_timestamp();
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  IF a.lease_until<=clock_timestamp() OR x.deadline<=clock_timestamp()
    OR (a.action IN ('POLL','FETCH') AND x.poll_until<=clock_timestamp()) THEN RAISE SQLSTATE 'JF001'; END IF;
END $$;

-- Late evidence is quarantined for review. It cannot authorize a refund or resume execution.
CREATE FUNCTION execution.late(i uuid,w uuid,f uuid,attempt_ uuid,ref bytea) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  UPDATE execution.flow x SET late_ref=ref FROM execution.queue_actions a,provider_request_attempts t
    WHERE a.intent=i AND a.action='SUBMIT' AND x.run=a.run AND x.attempt=attempt_ AND t.id=x.attempt
    AND a.outcome IS NOT NULL AND a.worker=w AND a.dispatch_fence=f AND t.state IN ('DISPATCHED','UNKNOWN')
    AND x.receipt IS NULL AND x.late_ref IS NULL AND octet_length(ref) BETWEEN 29 AND 256;
  RETURN FOUND;
END $$;

CREATE FUNCTION execution.status() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object('now',clock_timestamp(),'heartbeat',o.heartbeat,'maintenance',o.maintenance,
    'reconciled',o.reconciled,'draining',coalesce(o.draining,false),'queued',q.n,'oldest',q.oldest,
    'orphan',EXISTS(SELECT FROM execution.flow WHERE orphan))
  FROM (SELECT count(*)::int n,min(due) oldest FROM (
    SELECT d.available_at due FROM execution.queue_actions a JOIN dispatch_intents d ON d.id=a.intent
    WHERE a.outcome IS NULL AND a.fence IS NULL AND a.action<>'PULSE' ORDER BY d.available_at,d.id LIMIT 1001
  ) bounded) q LEFT JOIN execution.observation o ON true
$$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA execution FROM PUBLIC,job_runtime;
GRANT EXECUTE ON FUNCTION execution.register(text,uuid),execution.observe(uuid,text),
  execution.submit(uuid,uuid,bigint,text,uuid,timestamptz,integer),execution.control(uuid,uuid,text),
  execution.due(uuid,text),execution.ack(uuid,uuid,integer,uuid,boolean),
  execution.claim(uuid,uuid,integer,text,text,uuid),execution.transition(uuid,uuid,bigint,uuid,text,bytea),
  execution.late(uuid,uuid,uuid,uuid,bytea),execution.status() TO job_runtime;
RESET ROLE;
REVOKE CREATE ON SCHEMA execution FROM job_repository_owner;
