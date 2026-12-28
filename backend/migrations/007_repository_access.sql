-- TASK-017. A fresh restricted role per dedicated installation cluster.
-- No membership for the runtime. No privilege on the ledger or vault.
CREATE ROLE job_repository_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE SCHEMA repository;
REVOKE CREATE ON SCHEMA public FROM PUBLIC,job_runtime;
REVOKE ALL ON SCHEMA repository FROM PUBLIC;
GRANT USAGE ON SCHEMA repository TO job_runtime;
GRANT USAGE,CREATE ON SCHEMA repository TO job_repository_owner;
GRANT USAGE ON SCHEMA public TO job_repository_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE job_repository_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER TABLE profiles ADD COLUMN revision bigint NOT NULL DEFAULT 1 CHECK (revision>0);
ALTER TABLE provider_request_attempts ADD COLUMN settings_version integer,
  ADD COLUMN binding_version integer, ADD COLUMN authorization_bound numeric;
ALTER TABLE search_connection_modes ADD COLUMN expected_scopes positive_count;
ALTER TABLE provider_quota_scopes ADD COLUMN free_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN request_bound quota_amount CHECK(request_bound>0),
  ADD COLUMN permit_limit positive_count CHECK(permit_limit<=10);
ALTER TABLE quota_debits ADD COLUMN pricing_snapshot uuid;
CREATE INDEX repository_window ON quota_windows(scope_id,starts_at DESC);
CREATE INDEX repository_modes ON search_connection_modes(mode,connection_id,revision) WHERE qualified;

GRANT SELECT,INSERT,UPDATE ON profiles,website_sources,search_runs,search_queries,provider_operations,
  provider_request_attempts,quota_debits,quota_permits,discovered_urls,scheduler_settings,email_deliveries
  TO job_repository_owner;
GRANT SELECT,INSERT,UPDATE,DELETE ON website_search_domains,website_url_scopes TO job_repository_owner;
GRANT SELECT,INSERT,UPDATE ON website_registry_state TO job_repository_owner;
GRANT SELECT,INSERT ON dispatch_intents,schedule_occurrences,run_events,run_url_hits,query_url_hits,
  search_page_checkpoints,workbooks TO job_repository_owner;
GRANT UPDATE(results_count) ON search_page_checkpoints TO job_repository_owner;
GRANT INSERT ON workbook_blobs TO job_repository_owner;
GRANT UPDATE(status) ON workbooks TO job_repository_owner;
GRANT INSERT ON resumes TO job_repository_owner;
GRANT SELECT(id,profile_id,is_active),UPDATE(is_active,extracted_text,extracted_emails) ON resumes TO job_repository_owner;
GRANT SELECT ON search_settings,llm_settings,search_provider_connections,search_connection_modes,
  llm_connections,llm_routes,connection_scopes,mode_scopes,key_scopes,provider_quota_scopes,
  quota_windows,provider_keys,credential_versions TO job_repository_owner;
-- PostgreSQL locking clauses require UPDATE privilege on at least one column.
GRANT UPDATE(version) ON search_settings TO job_repository_owner;
GRANT UPDATE(revision) ON search_connection_modes TO job_repository_owner;
GRANT UPDATE(revision) ON search_provider_connections TO job_repository_owner;
GRANT UPDATE(config_version) ON provider_keys TO job_repository_owner;
GRANT UPDATE(cooldown_until) ON provider_quota_scopes TO job_repository_owner;
GRANT UPDATE(reserved,confirmed,uncertain,version) ON quota_windows TO job_repository_owner;
SET LOCAL ROLE job_repository_owner;

CREATE FUNCTION repository.owner(p uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.profiles WHERE active AND id=p FOR UPDATE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END;
$$;

CREATE FUNCTION repository.profile() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
SELECT jsonb_build_object('id',id,'revision',revision::text,'roles',roles,'locations',locations,
  'consent',consent_version,'confirmed',recipient_confirmed_at IS NOT NULL)
FROM public.profiles WHERE active
$$;
GRANT EXECUTE ON FUNCTION repository.profile() TO job_runtime;

CREATE FUNCTION repository.save_profile(p uuid,expected bigint,roles_ text[],locations_ text[],consent boolean,recipient_ text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  IF cardinality(roles_)>100 OR cardinality(locations_)>100 THEN RAISE check_violation; END IF;
  IF expected=0 THEN
    INSERT INTO public.profiles(id,roles,locations,recipient,consent_version,resume_context_consent_at)
    VALUES(p,roles_,locations_,recipient_,1,CASE WHEN consent THEN now() END);
  ELSE
    PERFORM repository.owner(p);
    UPDATE public.profiles SET roles=roles_,locations=locations_,revision=revision+1,
      consent_version=coalesce(consent_version,0)+1,resume_context_consent_at=CASE WHEN consent THEN now() END,
      recipient=recipient_,confirmed_recipient=CASE WHEN recipient=recipient_ THEN confirmed_recipient END,
      recipient_confirmed_at=CASE WHEN recipient=recipient_ THEN recipient_confirmed_at END
      WHERE id=p AND revision=expected;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  RETURN repository.profile();
END;
$$;
GRANT EXECUTE ON FUNCTION repository.save_profile(uuid,bigint,text[],text[],boolean,text) TO job_runtime;

CREATE FUNCTION repository.replace_resume(p uuid,expected bigint,file_id uuid,size_ integer,digest text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  UPDATE public.profiles SET revision=revision+1 WHERE id=p AND revision=expected;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  UPDATE public.resumes SET is_active=false,extracted_text=NULL,extracted_emails='{}'
    WHERE profile_id=p AND is_active;
  IF file_id IS NOT NULL THEN
    INSERT INTO public.resumes(id,profile_id,original_filename,mime_type,size_bytes,sha256,is_active)
    VALUES(file_id,p,'resume.pdf','application/pdf',size_,digest,true);
  END IF;
  RETURN file_id;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.replace_resume(uuid,bigint,uuid,integer,text) TO job_runtime;

CREATE FUNCTION repository.registry() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
SELECT jsonb_build_object('revision',r.revision::text,'sources',coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',s.id,'key',s.key,'name',s.name,'version',s.version,
      'enabled',s.enabled,'archived',s.archived_at IS NOT NULL,'verification',s.verification_status,
      'domains',coalesce((SELECT jsonb_agg(d.search_prefix ORDER BY d.sort_order,d.id)
        FROM public.website_search_domains d WHERE d.website_id=s.id),'[]'),
      'scopes',coalesce((SELECT jsonb_agg(jsonb_build_object('host',u.hostname,'path',u.path_prefix,
        'subdomains',u.allow_subdomains) ORDER BY u.hostname,u.path_prefix)
        FROM public.website_url_scopes u WHERE u.website_id=s.id),'[]')) ORDER BY s.sort_order,s.id)
    FROM public.website_sources s),'[]')) FROM public.website_registry_state r WHERE singleton
$$;
GRANT EXECUTE ON FUNCTION repository.registry() TO job_runtime;

CREATE FUNCTION repository.edit_source(source_id uuid,expected bigint,version_ integer,name_ text,archive boolean,domains text[],scopes jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE rev bigint;
BEGIN
  IF cardinality(domains)>100 OR jsonb_array_length(scopes)>100 OR length(name_)>120
    OR domains IS NULL OR scopes IS NULL THEN RAISE check_violation; END IF;
  UPDATE public.website_registry_state SET revision=revision+1,updated_at=now()
    WHERE singleton AND revision=expected RETURNING revision INTO rev;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  UPDATE public.website_sources SET version=version+1,name=name_,enabled=false,updated_at=now(),
    verification_status='PENDING',verification_evidence=NULL,verified_at=NULL,
    archived_at=CASE WHEN archive THEN now() END WHERE id=source_id AND version=version_;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  DELETE FROM public.website_search_domains WHERE website_id=source_id;
  DELETE FROM public.website_url_scopes WHERE website_id=source_id;
  INSERT INTO public.website_search_domains(website_id,search_prefix,sort_order)
    SELECT source_id,v,n FROM unnest(domains) WITH ORDINALITY AS d(v,n);
  INSERT INTO public.website_url_scopes(website_id,hostname,path_prefix,allow_subdomains)
    SELECT source_id,host,path,subdomains FROM jsonb_to_recordset(scopes) AS s(host text,path text,subdomains boolean);
  RETURN rev::text;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.edit_source(uuid,bigint,integer,text,boolean,text[],jsonb) TO job_runtime;

CREATE FUNCTION repository.lease(p uuid,r uuid,f uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  PERFORM 1 FROM public.search_runs WHERE id=r AND profile_id=p AND status='RUNNING'
    AND execution_token=f AND lease_expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
END;
$$;

CREATE FUNCTION repository.claim(p uuid,r uuid,f uuid,revision_ bigint,digest text,schedule_ uuid,instant timestamptz,schedule_version_ integer) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE s public.scheduler_settings%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.website_registry_state WHERE singleton AND revision=revision_ FOR SHARE;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM repository.owner(p);
  IF schedule_ IS NOT NULL THEN
    SELECT * INTO s FROM public.scheduler_settings WHERE id=schedule_ AND profile_id=p
      AND enabled AND version=schedule_version_ AND next_run_at=instant AND instant<=clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
    IF EXISTS(SELECT FROM public.schedule_occurrences WHERE schedule_id=s.id AND scheduled_for_utc=instant)
      THEN RETURN NULL; END IF;
    IF EXISTS(SELECT FROM public.search_runs WHERE profile_id=p AND status IN ('RUNNING','PENDING')) THEN
      INSERT INTO public.schedule_occurrences VALUES(p,s.id,instant,(instant AT TIME ZONE s.timezone)::date,
        s.run_time,s.timezone,s.version,'SKIPPED_ACTIVE',NULL);
      RETURN NULL;
    END IF;
  END IF;
  IF f IS NULL THEN RAISE check_violation; END IF;
  INSERT INTO public.search_runs(id,profile_id,trigger,status,execution_token,lease_expires_at,started_at,
    config_snapshot,intent_version,intent_hash,source_revision)
    SELECT r,p,CASE WHEN schedule_ IS NULL THEN 'MANUAL' ELSE 'SCHEDULED' END,'RUNNING',f,
      clock_timestamp()+interval '60 seconds',now(),jsonb_build_object('roles',roles,'locations',locations,
      'revision',revision::text,'registry',repository.registry()),1,digest,revision_ FROM public.profiles WHERE id=p;
  IF schedule_ IS NOT NULL THEN
    INSERT INTO public.schedule_occurrences VALUES(p,s.id,instant,(instant AT TIME ZONE s.timezone)::date,
      s.run_time,s.timezone,s.version,'CREATED',r);
  END IF;
  INSERT INTO public.dispatch_intents(logical_job_id,generation,kind,run_id,available_at)
    VALUES(r,1,'SEARCH',r,now());
  RETURN r;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.claim(uuid,uuid,uuid,bigint,text,uuid,timestamptz,integer) TO job_runtime;

CREATE FUNCTION repository.renew(p uuid,r uuid,f uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE expiry timestamptz;
BEGIN
  PERFORM repository.lease(p,r,f);
  UPDATE public.search_runs SET heartbeat_at=clock_timestamp(),lease_expires_at=clock_timestamp()+interval '60 seconds'
    WHERE id=r RETURNING lease_expires_at INTO expiry;
  RETURN expiry;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.renew(uuid,uuid,uuid) TO job_runtime;

CREATE FUNCTION repository.history(p uuid,before_ timestamptz,tie uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'started',started_at,'status',status,
  'found',found_count::text,'new',new_count::text) ORDER BY started_at DESC,id DESC),'[]')
  FROM (SELECT id,started_at,status,found_count,new_count FROM public.search_runs
    WHERE profile_id=p AND EXISTS(SELECT FROM public.profiles WHERE active AND id=p)
      AND started_at IS NOT NULL AND (before_ IS NULL OR (started_at,id)<(before_,tie))
    ORDER BY started_at DESC,id DESC LIMIT 50) t
$$;
GRANT EXECUTE ON FUNCTION repository.history(uuid,timestamptz,uuid) TO job_runtime;

CREATE FUNCTION repository.event(p uuid,r uuid,f uuid,code text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.lease(p,r,f);
  IF code NOT IN ('CLAIMED','PROCESSING','COMPLETED','FAILED') THEN RAISE check_violation; END IF;
  INSERT INTO public.run_events(run_id,level,stage,message) VALUES(r,'INFO','SEARCHING',code);
END;
$$;
GRANT EXECUTE ON FUNCTION repository.event(uuid,uuid,uuid,text) TO job_runtime;

CREATE FUNCTION repository.operation(p uuid,r uuid,f uuid,site uuid,domain_ text,query_ text,slot_ integer) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE q uuid; op uuid;
BEGIN
  PERFORM 1 FROM public.website_registry_state WHERE singleton FOR SHARE;
  PERFORM repository.lease(p,r,f);
  INSERT INTO public.search_queries(run_id,website_id,website_key,query_text,search_domain,strategy,query_source,generator_version)
  SELECT r,s.id,s.key,query_,domain_,'broad','DETERMINISTIC','1' FROM public.website_sources s
    JOIN public.website_search_domains d ON s.id=d.website_id
    JOIN public.search_runs u ON u.id=r JOIN public.website_registry_state w ON w.revision=u.source_revision
    WHERE s.id=site AND s.enabled AND d.enabled AND d.search_prefix=domain_
      AND s.verification_status='VERIFIED' AND d.verification_status='VERIFIED'
  ON CONFLICT(run_id,website_key,query_text) DO UPDATE SET status=search_queries.status
    WHERE search_queries.search_domain=excluded.search_domain RETURNING id INTO q;
  IF q IS NULL THEN RAISE insufficient_privilege; END IF;
  INSERT INTO public.provider_operations(category,run_id,query_id,slot,strategy,attempt_cap)
    VALUES('SEARCH',r,q,slot_,'broad',3) RETURNING id INTO op;
  RETURN op;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.operation(uuid,uuid,uuid,uuid,text,text,integer) TO job_runtime;

CREATE FUNCTION repository.finish_run(p uuid,r uuid,f uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.lease(p,r,f);
  IF EXISTS(SELECT FROM public.provider_operations o JOIN public.provider_request_attempts a ON a.operation_id=o.id
    WHERE o.run_id=r AND a.state IN ('RESERVED','DISPATCHED')) THEN RAISE SQLSTATE 'JF001'; END IF;
  UPDATE public.search_runs SET status='COMPLETED',stage='DONE',finished_at=now(),lease_expires_at=NULL WHERE id=r;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.finish_run(uuid,uuid,uuid) TO job_runtime;

CREATE FUNCTION repository.provider_settings() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
SELECT jsonb_build_object('mode',s.cost_mode,'version',s.version,'llm',l.cost_mode,
  'models',coalesce((SELECT jsonb_agg(t) FROM (SELECT c.id AS connection,r.id AS route,r.priority
    FROM public.llm_connections c JOIN public.llm_routes r ON r.connection_id=c.id
    WHERE c.enabled AND c.archived_at IS NULL AND r.enabled AND r.archived_at IS NULL
      AND c.destination_approval AND r.pricing='FREE_VERIFIED' ORDER BY r.priority,r.id LIMIT 50) t),'[]'))
  FROM public.search_settings s CROSS JOIN public.llm_settings l
$$;
GRANT EXECUTE ON FUNCTION repository.provider_settings() TO job_runtime;

CREATE FUNCTION repository.eligible(mode_ text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
SELECT coalesce(jsonb_agg(x),'[]') FROM (
  SELECT c.id,c.endpoint_ref,c.revision,c.auth_mode,m.mode,c.priority,k.id AS key_id,v.version
    FROM public.search_provider_connections c JOIN public.search_connection_modes m
    ON m.connection_id=c.id AND m.revision=c.revision CROSS JOIN public.search_settings s
    LEFT JOIN public.provider_keys k ON k.search_connection_id=c.id AND k.is_available
      AND NOT k.probe_required AND coalesce(k.cooldown_until,'-infinity')<=now()
    LEFT JOIN LATERAL (SELECT version FROM public.credential_versions WHERE key_id=k.id ORDER BY version DESC LIMIT 1) v ON true
    WHERE s.cost_mode='FREE_ONLY' AND c.enabled AND c.destination_approved AND c.archived_at IS NULL
      AND c.health='ACTIVE' AND coalesce(c.cooldown_until,'-infinity')<=now()
      AND c.evidence_state='VERIFIED' AND c.expires_at>now() AND m.expires_at>now()
      AND c.verified_at BETWEEN now()-s.evidence_max_age AND now()
      AND m.verified_at BETWEEN now()-s.evidence_max_age AND now()
      AND m.qualified AND m.expected_scopes IS NOT NULL AND m.mode=mode_ AND m.mode=ANY(s.permitted_modes)
      AND (c.auth_mode='KEYLESS' OR v.version IS NOT NULL)
    ORDER BY c.priority,c.id,k.priority,k.id LIMIT 50
  ) x
$$;
GRANT EXECUTE ON FUNCTION repository.eligible(text) TO job_runtime;

CREATE FUNCTION repository.admit(p uuid,r uuid,f uuid,op uuid,aid uuid,cid uuid,endpoint uuid,rev integer,mode_ text,kid uuid,cv integer,bound_ numeric,dispatch_ boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE
  o public.provider_operations%ROWTYPE;
  a public.provider_request_attempts%ROWTYPE;
  s public.search_settings%ROWTYPE;
  c public.search_provider_connections%ROWTYPE;
  sc public.provider_quota_scopes%ROWTYPE;
  w public.quota_windows%ROWTYPE;
  parents uuid[]; windows_ uuid[]:='{}'; window_ uuid; slot_ integer;
  key_version integer; b numeric; t timestamptz;
BEGIN
  PERFORM 1 FROM public.website_registry_state wr JOIN public.search_runs sr ON sr.source_revision=wr.revision
    WHERE sr.id=r FOR SHARE OF wr;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM repository.lease(p,r,f);
  SELECT * INTO o FROM public.provider_operations WHERE id=op AND run_id=r AND category='SEARCH' FOR UPDATE;
  IF NOT FOUND OR dispatch_ IS NULL OR aid IS NULL THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO a FROM public.provider_request_attempts WHERE id=aid FOR UPDATE;
  IF FOUND THEN
    IF (a.operation_id,a.authorization_fence,a.search_connection_id,a.revision,a.mode,a.key_id,
        a.credential_version,a.authorization_bound) IS DISTINCT FROM (op,f,cid,rev,mode_,kid,cv,bound_)
      OR a.state<>'RESERVED' THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSIF dispatch_ THEN RAISE SQLSTATE 'JF001';
  END IF;
  SELECT * INTO STRICT s FROM public.search_settings WHERE singleton FOR SHARE;
  SELECT * INTO c FROM public.search_provider_connections
    WHERE id=cid AND endpoint_ref=endpoint AND revision=rev FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.search_connection_modes WHERE connection_id=cid AND mode=mode_ AND revision=rev FOR SHARE;
  SELECT array_agg(scope_id ORDER BY scope_id) INTO parents FROM (
    SELECT scope_id FROM public.connection_scopes WHERE search_connection_id=cid
    UNION SELECT scope_id FROM public.mode_scopes WHERE connection_id=cid AND mode=mode_ AND revision=rev
    UNION SELECT scope_id FROM public.key_scopes WHERE key_id=kid) u;
  IF parents IS NULL OR NOT EXISTS(SELECT FROM public.search_connection_modes
      WHERE connection_id=cid AND revision=rev AND mode=mode_ AND expected_scopes=cardinality(parents))
    OR cardinality(parents)>32 OR bound_ IS NULL OR bound_<=0 THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM public.provider_quota_scopes WHERE id=ANY(parents) ORDER BY id FOR UPDATE;
  SELECT array_agg(id ORDER BY id) INTO windows_ FROM public.quota_windows
    WHERE scope_id=ANY(parents) AND starts_at<=clock_timestamp() AND (ends_at IS NULL OR ends_at>clock_timestamp());
  IF windows_ IS NULL OR cardinality(windows_)<>cardinality(parents) OR
     (SELECT count(DISTINCT scope_id) FROM public.quota_windows WHERE id=ANY(windows_))<>cardinality(parents)
    THEN RAISE SQLSTATE 'JF002'; END IF;
  PERFORM 1 FROM public.quota_windows WHERE id=ANY(windows_) ORDER BY id FOR UPDATE;
  IF kid IS NOT NULL THEN
    SELECT config_version INTO key_version FROM public.provider_keys WHERE id=kid
      AND search_connection_id=cid AND category='SEARCH' FOR SHARE;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  END IF;
  t:=clock_timestamp();
  PERFORM repository.lease(p,r,f);
  IF NOT EXISTS (SELECT FROM jsonb_to_recordset(repository.eligible(mode_))
      AS eligible(id uuid,key_id uuid,version integer) WHERE id=cid AND key_id IS NOT DISTINCT FROM kid
      AND version IS NOT DISTINCT FROM cv)
    OR c.expires_at<=t OR NOT EXISTS (SELECT FROM public.search_connection_modes
      WHERE connection_id=cid AND mode=mode_ AND revision=rev AND expires_at>t)
    OR (c.auth_mode='KEYLESS') IS DISTINCT FROM (kid IS NULL)
    OR (kid IS NULL) IS DISTINCT FROM (cv IS NULL)
    THEN RAISE insufficient_privilege; END IF;
  IF a.id IS NOT NULL THEN
    IF a.settings_version IS DISTINCT FROM s.version OR a.binding_version IS DISTINCT FROM key_version
       OR (SELECT array_agg(window_id ORDER BY window_id) FROM public.quota_debits WHERE attempt_id=aid)
          IS DISTINCT FROM windows_ THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSE
    UPDATE public.search_runs SET provider_requests_count=provider_requests_count+1
      WHERE id=r AND provider_requests_count<request_cap;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF002'; END IF;
    UPDATE public.provider_operations SET attempts_used=attempts_used+1
      WHERE id=op AND attempts_used<least(attempt_cap,s.max_attempts) RETURNING * INTO o;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF002'; END IF;
    INSERT INTO public.provider_request_attempts(id,operation_id,category,ordinal,attempt_cap,authorization_fence,
      reason,action,search_connection_id,mode,revision,auth_mode,qualified,stream_generation,adapter_version,
      translation_digest,key_id,credential_version,settings_version,binding_version,authorization_bound)
    SELECT aid,op,'SEARCH',o.attempts_used,o.attempt_cap,f,'search','FETCH',cid,mode_,rev,c.auth_mode,true,
      1,c.adapter,encode(sha256(convert_to(q.query_text,'UTF8')),'hex'),kid,cv,s.version,key_version,bound_
      FROM public.search_queries q WHERE q.id=o.query_id;
  END IF;
  FOREACH window_ IN ARRAY windows_ LOOP
    SELECT * INTO STRICT w FROM public.quota_windows WHERE id=window_;
    SELECT * INTO STRICT sc FROM public.provider_quota_scopes WHERE id=w.scope_id;
    IF NOT sc.free_verified OR sc.pricing_evidence IS NULL OR sc.evidence_expires_at IS NULL OR sc.evidence_expires_at<=t
       OR sc.billing_owner<>c.billing_owner OR sc.reset_kind='UNKNOWN' OR sc.request_bound IS NULL OR sc.permit_limit IS NULL
       OR sc.cooldown_until>t OR w.cooldown_until>t OR w.ends_at<=t OR w.reset_at<=t
       OR (sc.reset_kind='PERIODIC' AND w.ends_at IS NULL)
       OR coalesce(w.estimated_cost,0)>0 OR coalesce(w.confirmed_cost,0)>0
       THEN RAISE insufficient_privilege; END IF;
    b:=sc.request_bound;
    IF b>bound_ THEN RAISE SQLSTATE 'JF002'; END IF;
    IF a.id IS NOT NULL THEN
      IF NOT EXISTS(SELECT FROM public.quota_debits d JOIN public.quota_permits z
        ON z.attempt_id=d.attempt_id AND z.window_id=d.window_id
        WHERE d.attempt_id=aid AND d.window_id=window_ AND d.state='RESERVED' AND d.amount=b
          AND d.pricing_snapshot=sc.pricing_evidence AND z.fence=f AND z.released_at IS NULL AND z.lease_until>t
          AND z.slot<=least(s.concurrency,sc.permit_limit)) THEN RAISE SQLSTATE 'JF001'; END IF;
    ELSE
      IF w.confirmed+w.reserved+w.uncertain+b>w.limit_amount THEN RAISE SQLSTATE 'JF002'; END IF;
      SELECT n INTO slot_ FROM generate_series(1,least(s.concurrency,sc.permit_limit)) n
        WHERE NOT EXISTS (SELECT FROM public.quota_permits z WHERE z.window_id=window_ AND z.slot=n AND z.released_at IS NULL)
        ORDER BY n LIMIT 1;
      IF slot_ IS NULL THEN RAISE SQLSTATE 'JF002'; END IF;
      UPDATE public.quota_windows SET reserved=reserved+b,version=version+1 WHERE id=window_;
      INSERT INTO public.quota_debits(attempt_id,window_id,amount,pricing_snapshot) VALUES(aid,window_,b,sc.pricing_evidence);
      INSERT INTO public.quota_permits(window_id,attempt_id,slot,fence,lease_until)
        VALUES(window_,aid,slot_,f,t+interval '30 seconds');
    END IF;
    IF w.reported_remaining IS NOT NULL AND (w.synchronized_at>t OR w.reported_at>t OR
      w.reported_remaining<w.reserved+w.uncertain+w.confirmed+CASE WHEN a.id IS NULL THEN b ELSE 0 END)
      THEN RAISE SQLSTATE 'JF002'; END IF;
  END LOOP;
  PERFORM repository.lease(p,r,f);
  IF dispatch_ THEN
    UPDATE public.provider_request_attempts SET state='DISPATCHED',dispatched_at=clock_timestamp() WHERE id=aid;
  END IF;
  RETURN aid;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.admit(uuid,uuid,uuid,uuid,uuid,uuid,uuid,integer,text,uuid,integer,numeric,boolean) TO job_runtime;

CREATE FUNCTION repository.settle(p uuid,r uuid,f uuid,aid uuid,evidence integer,receipt uuid,result_ text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE a public.provider_request_attempts%ROWTYPE; d public.quota_debits%ROWTYPE;
BEGIN
  PERFORM repository.lease(p,r,f);
  PERFORM 1 FROM public.provider_operations o JOIN public.provider_request_attempts t ON t.operation_id=o.id
    WHERE t.id=aid AND o.run_id=r AND t.authorization_fence=f FOR UPDATE OF o;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO STRICT a FROM public.provider_request_attempts WHERE id=aid FOR UPDATE;
  IF receipt IS NULL OR evidence IS NULL OR result_ IS NULL OR result_ NOT IN ('CONFIRMED','UNCERTAIN','RELEASED')
    THEN RAISE check_violation; END IF;
  IF EXISTS(SELECT FROM public.quota_debits WHERE attempt_id=aid AND evidence_version>=evidence) THEN
    IF NOT EXISTS(SELECT FROM public.quota_debits WHERE attempt_id=aid AND
      (evidence_version<>evidence OR state<>result_ OR receipt_ref IS DISTINCT FROM receipt)) THEN RETURN false; END IF;
    RAISE SQLSTATE 'JF001';
  END IF;
  IF NOT ((a.state='RESERVED' AND result_='RELEASED') OR
    (a.state='DISPATCHED' AND result_ IN ('UNCERTAIN','CONFIRMED')) OR
    (a.state='UNKNOWN' AND result_='CONFIRMED')) THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM 1 FROM public.provider_quota_scopes sc WHERE sc.id IN
    (SELECT w.scope_id FROM public.quota_windows w JOIN public.quota_debits b ON b.window_id=w.id WHERE b.attempt_id=aid)
    ORDER BY sc.id FOR UPDATE;
  PERFORM 1 FROM public.quota_windows w JOIN public.quota_debits b ON b.window_id=w.id
    WHERE b.attempt_id=aid ORDER BY w.id FOR UPDATE OF w;
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  PERFORM repository.lease(p,r,f);
  FOR d IN SELECT * FROM public.quota_debits WHERE attempt_id=aid ORDER BY window_id FOR UPDATE LOOP
    UPDATE public.quota_windows SET
      reserved=reserved-(CASE WHEN d.state='RESERVED' THEN d.amount ELSE 0 END),
      uncertain=uncertain+(CASE WHEN result_='UNCERTAIN' THEN d.amount WHEN d.state='UNCERTAIN' THEN -d.amount ELSE 0 END),
      confirmed=confirmed+(CASE WHEN result_='CONFIRMED' THEN d.amount ELSE 0 END),version=version+1
      WHERE id=d.window_id;
    UPDATE public.quota_debits SET state=result_,actual=CASE WHEN result_='CONFIRMED' THEN d.amount END,
      receipt_ref=receipt,evidence_version=evidence WHERE attempt_id=aid AND window_id=d.window_id;
  END LOOP;
  IF result_<>'UNCERTAIN' THEN
    UPDATE public.quota_permits SET released_at=clock_timestamp() WHERE attempt_id=aid AND fence=f AND released_at IS NULL;
  END IF;
  UPDATE public.provider_request_attempts SET
    state=CASE result_ WHEN 'UNCERTAIN' THEN 'UNKNOWN' WHEN 'RELEASED' THEN 'FAILED' ELSE 'RESPONSE_PERSISTED' END,
    completed_at=CASE WHEN result_<>'UNCERTAIN' THEN clock_timestamp() END WHERE id=aid;
  PERFORM repository.lease(p,r,f);
  RETURN true;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.settle(uuid,uuid,uuid,uuid,integer,uuid,text) TO job_runtime;

CREATE FUNCTION repository.commit_batch(p uuid,r uuid,f uuid,aid uuid,batch text,urls text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE q public.search_queries%ROWTYPE; a public.provider_request_attempts%ROWTYPE;
  cp uuid; fresh integer; total integer; observed integer; seen text[];
BEGIN
  IF urls IS NULL OR cardinality(urls)>500 OR EXISTS(SELECT FROM unnest(urls) v
    WHERE v IS NULL OR v !~ '^https?://[^[:space:]#]+$' OR octet_length(v)>1800) THEN RAISE check_violation; END IF;
  PERFORM repository.lease(p,r,f);
  SELECT t.* INTO a FROM public.provider_request_attempts t JOIN public.provider_operations o ON t.operation_id=o.id
    WHERE t.id=aid AND o.run_id=r AND t.authorization_fence=f AND t.state='RESPONSE_PERSISTED' FOR UPDATE OF o;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT sq.* INTO STRICT q FROM public.search_queries sq JOIN public.provider_operations o ON o.query_id=sq.id
    WHERE o.id=a.operation_id AND sq.run_id=r FOR UPDATE OF sq;
  SELECT id INTO cp FROM public.search_page_checkpoints WHERE operation_id=a.operation_id AND completed
    AND attempt_id=aid AND batch_key=batch;
  IF FOUND THEN
    SELECT array_agg(u.normalized_url ORDER BY u.normalized_url) INTO seen FROM public.query_url_hits h
      JOIN public.discovered_urls u ON u.id=h.discovered_url_id WHERE h.checkpoint_id=cp;
    IF seen IS DISTINCT FROM (SELECT array_agg(DISTINCT v ORDER BY v) FROM unnest(urls) v)
      THEN RAISE SQLSTATE 'JF001'; END IF;
  ELSE
    INSERT INTO public.search_page_checkpoints(operation_id,run_id,stream_generation,batch_key,attempt_id,completed)
      VALUES(a.operation_id,r,a.stream_generation,batch,aid,true) RETURNING id INTO cp;
    INSERT INTO public.discovered_urls(profile_id,website_id,website_key,normalized_url,first_seen_run_id)
      SELECT p,q.website_id,q.website_key,v,r FROM (SELECT DISTINCT v FROM unnest(urls) v) t ORDER BY v
      ON CONFLICT(profile_id,normalized_url) DO NOTHING;
    WITH linked AS (
      INSERT INTO public.run_url_hits(profile_id,run_id,discovered_url_id,is_new)
        SELECT p,r,u.id,u.first_seen_run_id=r FROM public.discovered_urls u
        WHERE u.profile_id=p AND u.normalized_url=ANY(urls) ORDER BY u.normalized_url
        ON CONFLICT DO NOTHING RETURNING discovered_url_id,is_new
    ), changed AS (
      UPDATE public.discovered_urls u SET times_seen=times_seen+1,last_seen_at=greatest(last_seen_at,clock_timestamp())
      FROM linked l WHERE u.id=l.discovered_url_id AND NOT l.is_new
    ) SELECT count(*),count(*) FILTER(WHERE is_new) INTO total,fresh FROM linked;
    INSERT INTO public.query_url_hits(checkpoint_id,run_id,attempt_id,discovered_url_id)
      SELECT cp,r,aid,id FROM public.discovered_urls WHERE profile_id=p AND normalized_url=ANY(urls);
    GET DIAGNOSTICS observed=ROW_COUNT;
    UPDATE public.search_page_checkpoints SET results_count=observed WHERE id=cp;
    UPDATE public.search_queries SET pages_fetched=pages_fetched+1,results_count=results_count+observed WHERE id=q.id;
    UPDATE public.search_runs SET found_count=found_count+total,new_count=new_count+fresh,known_count=known_count+total-fresh
      WHERE id=r;
    PERFORM repository.lease(p,r,f);
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'url',u.normalized_url,'isNew',l.is_new)
      ORDER BY u.normalized_url),'[]') FROM public.query_url_hits h JOIN public.discovered_urls u ON u.id=h.discovered_url_id
      JOIN public.run_url_hits l ON l.discovered_url_id=u.id AND l.run_id=r WHERE h.checkpoint_id=cp);
END;
$$;
GRANT EXECUTE ON FUNCTION repository.commit_batch(uuid,uuid,uuid,uuid,text,text[]) TO job_runtime;

CREATE FUNCTION repository.schedule(p uuid,sid uuid,expected integer,tod time,zone_ text,due timestamptz,enabled_ boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
DECLARE ver integer;
BEGIN
  PERFORM repository.owner(p);
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_timezone_names WHERE name=zone_) OR (enabled_ AND due IS NULL)
    THEN RAISE check_violation; END IF;
  IF expected=0 THEN
    INSERT INTO public.scheduler_settings(id,profile_id,enabled,run_time,timezone,next_run_at)
    VALUES(sid,p,enabled_,tod,zone_,due) RETURNING version INTO ver;
  ELSE
    UPDATE public.scheduler_settings SET enabled=enabled_,run_time=tod,timezone=zone_,version=version+1,next_run_at=due
      WHERE id=sid AND profile_id=p AND version=expected RETURNING version INTO ver;
    IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
  END IF;
  RETURN ver;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.schedule(uuid,uuid,integer,time,text,timestamptz,boolean) TO job_runtime;

CREATE FUNCTION repository.attach(p uuid,r uuid,book uuid,content_ bytea,digest text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  IF digest IS DISTINCT FROM encode(sha256(content_),'hex') THEN RAISE check_violation; END IF;
  INSERT INTO public.workbooks(id,run_id,filename,storage_backend,size_bytes,sheet_count,total_urls,sha256,status)
    SELECT book,r,book::text||'.xlsx','postgres',octet_length(content_),1,found_count,digest,'VERIFIED'
    FROM public.search_runs WHERE profile_id=p AND id=r AND status IN ('COMPLETED','PARTIAL');
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  INSERT INTO public.workbook_blobs(workbook_id,content) VALUES(book,content_);
  RETURN book;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.attach(uuid,uuid,uuid,bytea,text) TO job_runtime;

CREATE FUNCTION repository.prepare_mail(p uuid,r uuid,book uuid,digest text,delivery uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  INSERT INTO public.email_deliveries(id,run_id,workbook_id,artifact_checksum,to_email,recipient_confirmed_at,delivery_key)
    SELECT delivery,r,book,digest,pr.confirmed_recipient,pr.recipient_confirmed_at,delivery
    FROM public.profiles pr JOIN public.search_runs sr ON sr.profile_id=pr.id JOIN public.workbooks w ON w.run_id=sr.id
    WHERE pr.id=p AND sr.id=r AND w.id=book AND w.sha256=digest AND w.status='VERIFIED'
      AND pr.confirmed_recipient IS NOT NULL AND sr.status IN ('COMPLETED','PARTIAL');
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  INSERT INTO public.dispatch_intents(logical_job_id,generation,kind,delivery_id,available_at)
    VALUES(delivery,1,'DELIVERY',delivery,now());
  RETURN delivery;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.prepare_mail(uuid,uuid,uuid,text,uuid) TO job_runtime;

CREATE FUNCTION repository.mail_state(p uuid,delivery uuid,f uuid,next_ text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM repository.owner(p);
  IF f IS NULL THEN RAISE check_violation; END IF;
  UPDATE public.email_deliveries d SET status=next_,fence=f,
    lease_until=CASE WHEN next_='SENDING' THEN clock_timestamp()+interval '60 seconds' END
    FROM public.search_runs sr WHERE d.id=delivery AND d.run_id=sr.id AND sr.profile_id=p
      AND ((next_='SENDING' AND d.status='PENDING') OR
           (next_ IN ('UNKNOWN','ACCEPTED','FAILED') AND d.status='SENDING' AND d.fence=f AND d.lease_until>clock_timestamp()));
  IF NOT FOUND THEN RAISE SQLSTATE 'JF001'; END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION repository.mail_state(uuid,uuid,uuid,text) TO job_runtime;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA repository FROM PUBLIC;
RESET ROLE;
DO $guard$
BEGIN
  IF pg_has_role('job_runtime','job_repository_owner','MEMBER') OR
     has_schema_privilege('job_runtime','public','CREATE') OR
     has_schema_privilege('job_runtime','repository','CREATE') THEN
    RAISE insufficient_privilege;
  END IF;
END $guard$;
REVOKE CREATE ON SCHEMA repository FROM job_repository_owner;
