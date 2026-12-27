-- TASK-020. Additive registry operations. Existing worker projections are unchanged.
GRANT CREATE ON SCHEMA repository TO job_repository_owner;
SET LOCAL ROLE job_repository_owner;

CREATE FUNCTION repository.website_eligible(s public.website_sources) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
  SELECT s.enabled AND s.archived_at IS NULL AND s.verification_status='VERIFIED'
    AND s.verification_evidence ~ '^fixture-v1-[a-f0-9]{64}$'
    AND cardinality(s.job_url_patterns)>0
    AND EXISTS (SELECT FROM public.website_url_scopes u WHERE u.website_id=s.id)
    AND EXISTS (SELECT FROM public.website_search_domains d WHERE d.website_id=s.id
                AND d.enabled AND d.verification_status='VERIFIED'
                AND d.verification_evidence ~ '^fixture-v1-[a-f0-9]{64}$')
$$;

CREATE FUNCTION repository.website_data(s public.website_sources) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
  SELECT jsonb_build_object(
    'id',s.id,'key',s.key,'name',s.name,'sortOrder',s.sort_order,'version',s.version,
    'enabled',s.enabled,'eligible',repository.website_eligible(s),'archivedAt',s.archived_at,
    'createdAt',s.created_at,'updatedAt',s.updated_at,'verificationStatus',s.verification_status,
    'verifiedAt',s.verified_at,'verificationEvidence',CASE WHEN s.verification_evidence
         ~ '^fixture-v1-[a-f0-9]{64}$' THEN s.verification_evidence END,
    'jobUrlPatterns',s.job_url_patterns,'excludeUrlPatterns',s.exclude_url_patterns,
    'preservedQueryParams',s.preserved_query_params,'removableQueryParams',s.removable_query_params,
    'maxQueries',s.max_queries,'maxPages',s.max_pages,
    'searchDomains',coalesce((SELECT jsonb_agg(jsonb_build_object(
       'id',d.id,'searchPrefix',d.search_prefix,'enabled',d.enabled,'sortOrder',d.sort_order,
       'verificationStatus',d.verification_status,'verifiedAt',d.verified_at,
       'verificationEvidence',CASE WHEN d.verification_evidence ~ '^fixture-v1-[a-f0-9]{64}$'
         THEN d.verification_evidence END) ORDER BY d.sort_order,d.id)
       FROM public.website_search_domains d WHERE d.website_id=s.id),'[]'),
    'allowedUrlScopes',coalesce((SELECT jsonb_agg(jsonb_build_object(
       'id',u.id,'hostname',u.hostname,'pathPrefix',u.path_prefix,'allowSubdomains',u.allow_subdomains)
       ORDER BY u.hostname,u.path_prefix,u.id)
       FROM public.website_url_scopes u WHERE u.website_id=s.id),'[]'))
$$;

-- Fixture review identity is computed over the exact locked projection and revision.
-- Only the owner service performs the offline positive and negative example checks.
CREATE FUNCTION repository.website_review(s public.website_sources,rev bigint) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
  WITH binding AS (SELECT jsonb_build_array('offline-v1',rev,repository.website_data(s))::text AS doc)
  SELECT jsonb_build_object(
    'reference','fixture-v1-'||encode(sha256(convert_to(doc,'UTF8')),'hex'),
    'prefixes',coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,
      'reference','fixture-v1-'||encode(sha256(convert_to(doc||':'||d.id::text,'UTF8')),'hex'))
      ORDER BY d.sort_order,d.id) FROM public.website_search_domains d WHERE d.website_id=s.id),'[]'))
  FROM binding
$$;

-- Single statement, including unfiltered setup cardinality. take_=0 is status only.
CREATE FUNCTION repository.website_read(target_ uuid, filters_ jsonb, ord_ integer,
  after_ uuid, take_ integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
  SELECT jsonb_build_object('revision',r.revision::text,
    'binding',CASE WHEN target_ IS NOT NULL THEN (
      SELECT repository.website_review(s,r.revision) FROM public.website_sources s WHERE s.id=target_) END,
    'eligibleCount',(SELECT count(*) FROM public.website_sources s WHERE repository.website_eligible(s)),
    'items',coalesce((SELECT jsonb_agg(repository.website_data(p.item) ORDER BY p.ord,p.id)
      FROM (SELECT s AS item,s.sort_order AS ord,s.id FROM public.website_sources s
       WHERE (target_ IS NULL OR s.id=target_)
         AND (target_ IS NOT NULL OR s.archived_at IS NULL OR filters_->>'includeArchived'='true')
         AND (after_ IS NULL OR (s.sort_order,s.id)>(ord_,after_))
         AND (NOT (filters_ ? 'enabled') OR s.enabled=(filters_->>'enabled')::boolean)
         AND (NOT (filters_ ? 'eligible') OR repository.website_eligible(s)=(filters_->>'eligible')::boolean)
         AND (NOT (filters_ ? 'verification') OR s.verification_status::text=filters_->>'verification')
         AND (NOT (filters_ ? 'q') OR strpos(lower(s.key||' '||s.name),lower(filters_->>'q'))>0)
       ORDER BY s.sort_order,s.id LIMIT least(51,greatest(0,take_))) p),'[]'))
  FROM public.website_registry_state r WHERE singleton
$$;

CREATE FUNCTION repository.website_lock(expected_ bigint, writing_ boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
DECLARE rev bigint;
BEGIN
  IF writing_ THEN
    SELECT revision INTO STRICT rev FROM public.website_registry_state WHERE singleton FOR UPDATE;
  ELSE
    SELECT revision INTO STRICT rev FROM public.website_registry_state WHERE singleton FOR SHARE;
  END IF;
  IF (writing_ OR expected_ IS NOT NULL) AND rev IS DISTINCT FROM expected_ THEN
    RAISE SQLSTATE 'JF001';
  END IF;
  RETURN rev::text;
END;
$$;

-- The service supplies a validated full configuration only for create/edit.
CREATE FUNCTION repository.website_write(action_ text, target_ uuid, expected_ bigint,
  ver_ integer, doc jsonb, confirmed_ boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
DECLARE
  src public.website_sources%ROWTYPE;
  sid uuid := target_;
  item jsonb;
  child uuid;
  shared_change boolean := false;
  prefix_change boolean := false;
  was_eligible boolean := false;
  stamp timestamptz;
  domains jsonb := doc->'searchDomains';
  scopes jsonb := doc->'allowedUrlScopes';
  includes_ text[]; excludes_ text[]; keep_ text[]; remove_ text[];
  verdict public.verification_state;
  binding jsonb;
BEGIN
  IF doc IS NULL OR jsonb_typeof(doc)<>'object' OR octet_length(doc::text)>65536
     OR action_ IS NULL OR action_ NOT IN ('create','edit','enabled','archive','restore','verify')
     OR (action_='create') IS DISTINCT FROM (target_ IS NULL) THEN RAISE check_violation; END IF;
  PERFORM repository.website_lock(expected_,true);
  IF target_ IS NOT NULL THEN
    SELECT * INTO src FROM public.website_sources WHERE id=sid FOR UPDATE;
    IF NOT FOUND OR src.version IS DISTINCT FROM ver_ THEN RAISE SQLSTATE 'JF001'; END IF;
    IF (src.archived_at IS NOT NULL) IS DISTINCT FROM (action_='restore') THEN RAISE SQLSTATE 'JF001'; END IF;
    PERFORM 1 FROM public.website_search_domains WHERE website_id=sid ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.website_url_scopes WHERE website_id=sid ORDER BY id FOR UPDATE;
    was_eligible := repository.website_eligible(src);
  END IF;
  stamp := clock_timestamp();
  IF action_ IN ('create','edit') THEN
    IF NOT coalesce(jsonb_array_length(domains) BETWEEN 1 AND 16 AND
      jsonb_array_length(scopes) BETWEEN 1 AND 16 AND length(doc->>'name') BETWEEN 1 AND 120 AND
      jsonb_array_length(doc->'jobUrlPatterns') BETWEEN 1 AND 8 AND
      jsonb_array_length(doc->'excludeUrlPatterns')<=8 AND
      jsonb_array_length(doc->'preservedQueryParams')<=32 AND
      jsonb_array_length(doc->'removableQueryParams')<=32,false)
      OR (action_='edit' AND src.key IS DISTINCT FROM doc->>'key')
      OR length(doc->>'key')>64 THEN RAISE check_violation; END IF;
    includes_ := ARRAY(SELECT jsonb_array_elements_text(doc->'jobUrlPatterns'));
    excludes_ := ARRAY(SELECT jsonb_array_elements_text(doc->'excludeUrlPatterns'));
    keep_ := ARRAY(SELECT jsonb_array_elements_text(doc->'preservedQueryParams'));
    remove_ := ARRAY(SELECT jsonb_array_elements_text(doc->'removableQueryParams'));
    IF EXISTS(SELECT FROM unnest(includes_||excludes_) x WHERE length(x) NOT BETWEEN 1 AND 256 OR x IS NULL)
      THEN RAISE check_violation; END IF;
    IF action_='create' THEN
      INSERT INTO public.website_sources(key,name,sort_order,job_url_patterns,exclude_url_patterns,
        preserved_query_params,removable_query_params,max_queries,max_pages,created_at,updated_at)
      VALUES(doc->>'key',doc->>'name',(doc->>'sortOrder')::integer,includes_,excludes_,keep_,remove_,
        (doc->>'maxQueries')::integer,(doc->>'maxPages')::integer,stamp,stamp) RETURNING id INTO sid;
    END IF;
    IF EXISTS(SELECT FROM jsonb_array_elements(domains) x WHERE x ? 'id'
      AND NOT EXISTS(SELECT FROM public.website_search_domains WHERE website_id=sid AND id=(x->>'id')::uuid))
      OR EXISTS(SELECT FROM jsonb_array_elements(scopes) x WHERE x ? 'id'
      AND NOT EXISTS(SELECT FROM public.website_url_scopes WHERE website_id=sid AND id=(x->>'id')::uuid))
      OR EXISTS(SELECT FROM jsonb_array_elements(domains) x WHERE x ? 'id' GROUP BY (x->>'id')::uuid HAVING count(*)>1)
      OR EXISTS(SELECT FROM jsonb_array_elements(scopes) x WHERE x ? 'id' GROUP BY (x->>'id')::uuid HAVING count(*)>1)
      THEN RAISE insufficient_privilege; END IF;

    -- Free old unique keys for simultaneous swaps. Markers never leave this transaction.
    IF EXISTS(SELECT FROM jsonb_array_elements(domains) d WHERE split_part(d->>'searchPrefix','/',1) LIKE '%.invalid')
      OR EXISTS(SELECT FROM jsonb_array_elements(scopes) u WHERE u->>'hostname' LIKE '%.invalid')
      THEN RAISE check_violation; END IF;
    UPDATE public.website_url_scopes u SET hostname=u.id::text||'.invalid'
      FROM jsonb_array_elements(scopes) x WHERE u.website_id=sid AND u.id=(x->>'id')::uuid
      AND (u.hostname,u.path_prefix) IS DISTINCT FROM (x->>'hostname',x->>'pathPrefix');
    UPDATE public.website_search_domains d SET search_prefix=d.id::text||'.invalid'
      FROM jsonb_array_elements(domains) x WHERE d.website_id=sid AND d.id=(x->>'id')::uuid
      AND d.search_prefix IS DISTINCT FROM x->>'searchPrefix';
    DELETE FROM public.website_url_scopes u WHERE website_id=sid
      AND NOT EXISTS(SELECT FROM jsonb_array_elements(scopes) x WHERE (x->>'id')::uuid=u.id);
    shared_change := FOUND OR includes_ IS DISTINCT FROM src.job_url_patterns
      OR excludes_ IS DISTINCT FROM src.exclude_url_patterns OR keep_ IS DISTINCT FROM src.preserved_query_params
      OR remove_ IS DISTINCT FROM src.removable_query_params;
    FOR item IN SELECT jsonb_array_elements(scopes) LOOP
      child := (item->>'id')::uuid;
      IF child IS NULL THEN
        INSERT INTO public.website_url_scopes(website_id,hostname,path_prefix,allow_subdomains,created_at,updated_at)
          VALUES(sid,item->>'hostname',item->>'pathPrefix',(item->>'allowSubdomains')::boolean,stamp,stamp);
        shared_change := true;
      ELSE
        UPDATE public.website_url_scopes SET hostname=item->>'hostname',path_prefix=item->>'pathPrefix',
          allow_subdomains=(item->>'allowSubdomains')::boolean,updated_at=stamp
          WHERE id=child AND website_id=sid AND (hostname,path_prefix,allow_subdomains) IS DISTINCT FROM
            (item->>'hostname',item->>'pathPrefix',(item->>'allowSubdomains')::boolean);
        shared_change := shared_change OR FOUND;
      END IF;
    END LOOP;
    DELETE FROM public.website_search_domains d WHERE website_id=sid
      AND NOT EXISTS(SELECT FROM jsonb_array_elements(domains) x WHERE (x->>'id')::uuid=d.id);
    prefix_change := FOUND;
    FOR item IN SELECT jsonb_array_elements(domains) LOOP
      child := (item->>'id')::uuid;
      IF child IS NULL THEN
        INSERT INTO public.website_search_domains(website_id,search_prefix,enabled,sort_order,created_at,updated_at)
          VALUES(sid,item->>'searchPrefix',(item->>'enabled')::boolean,(item->>'sortOrder')::integer,stamp,stamp);
        prefix_change := true;
      ELSE
        UPDATE public.website_search_domains SET verification_status='PENDING',verified_at=NULL,
          verification_evidence=NULL,updated_at=stamp WHERE website_id=sid AND id=child
          AND (shared_change OR search_prefix IS DISTINCT FROM item->>'searchPrefix');
        prefix_change := prefix_change OR FOUND;
        UPDATE public.website_search_domains SET search_prefix=item->>'searchPrefix',
          enabled=(item->>'enabled')::boolean,sort_order=(item->>'sortOrder')::integer,updated_at=stamp
          WHERE website_id=sid AND id=child AND (search_prefix,enabled,sort_order) IS DISTINCT FROM
            (item->>'searchPrefix',(item->>'enabled')::boolean,(item->>'sortOrder')::integer);
      END IF;
    END LOOP;
    IF action_='edit' THEN
      UPDATE public.website_sources SET name=doc->>'name',sort_order=(doc->>'sortOrder')::integer,
        job_url_patterns=includes_,exclude_url_patterns=excludes_,preserved_query_params=keep_,
        removable_query_params=remove_,max_queries=(doc->>'maxQueries')::integer,
        max_pages=(doc->>'maxPages')::integer WHERE id=sid;
      IF shared_change OR prefix_change THEN
        UPDATE public.website_sources SET verification_status='PENDING',verified_at=NULL,
          verification_evidence=NULL WHERE id=sid;
      END IF;
    END IF;
  ELSIF action_='enabled' THEN
    UPDATE public.website_sources SET enabled=(doc->>'enabled')::boolean WHERE id=sid;
  ELSIF action_ IN ('archive','restore') THEN
    UPDATE public.website_sources SET enabled=false,archived_at=CASE WHEN action_='archive' THEN stamp END WHERE id=sid;
  ELSE
    IF NOT coalesce(doc->>'decision' IN ('VERIFIED','REJECTED')
      AND doc->>'reference' ~ '^fixture-v1-[a-f0-9]{64}$'
      AND jsonb_array_length(doc->'prefixes') BETWEEN 1 AND 16,false)
      OR EXISTS(SELECT FROM jsonb_array_elements(doc->'prefixes') x GROUP BY (x->>'id')::uuid HAVING count(*)>1)
      THEN RAISE check_violation; END IF;
    binding := repository.website_review(src,expected_);
    IF (binding->>'reference') IS DISTINCT FROM (doc->>'reference') THEN RAISE insufficient_privilege; END IF;
    FOR item IN SELECT jsonb_array_elements(doc->'prefixes') LOOP
      IF NOT coalesce(item->>'decision' IN ('VERIFIED','REJECTED')
        AND item->>'reference' ~ '^fixture-v1-[a-f0-9]{64}$',false) THEN RAISE check_violation; END IF;
      IF NOT EXISTS(SELECT FROM jsonb_array_elements(binding->'prefixes') x
        WHERE x->>'id'=item->>'id' AND x->>'reference'=item->>'reference')
        THEN RAISE insufficient_privilege; END IF;
      verdict := (item->>'decision')::public.verification_state;
      UPDATE public.website_search_domains SET verification_status=verdict,
        verified_at=CASE WHEN verdict='VERIFIED' THEN stamp END,
        verification_evidence=item->>'reference',updated_at=stamp
        WHERE website_id=sid AND id=(item->>'id')::uuid;
      IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
    END LOOP;
    verdict := (doc->>'decision')::public.verification_state;
    UPDATE public.website_sources SET verification_status=verdict,
      verified_at=CASE WHEN verdict='VERIFIED' THEN stamp END,
      verification_evidence=doc->>'reference' WHERE id=sid;
  END IF;
  IF was_eligible AND confirmed_ IS NOT TRUE AND NOT EXISTS(
    SELECT FROM public.website_sources s WHERE repository.website_eligible(s))
    THEN RAISE SQLSTATE 'JF001'; END IF;
  IF action_<>'create' THEN
    UPDATE public.website_sources SET version=version+1,updated_at=stamp WHERE id=sid;
  END IF;
  UPDATE public.website_registry_state SET revision=revision+1,updated_at=stamp WHERE singleton;
  RETURN sid;
END;
$$;

-- Preserve the old ABI without allowing configuration edits through the incomplete DTO.
CREATE OR REPLACE FUNCTION repository.edit_source(source_id uuid,expected bigint,version_ integer,
  name_ text,archive boolean,domains text[],scopes jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pg_temp SET timezone = 'UTC' AS $$
DECLARE src public.website_sources%ROWTYPE; rev bigint;
BEGIN
  PERFORM repository.website_lock(expected,true);
  SELECT * INTO src FROM public.website_sources WHERE id=source_id FOR UPDATE;
  IF NOT FOUND OR src.version IS DISTINCT FROM version_ THEN RAISE SQLSTATE 'JF001'; END IF;
  IF archive IS NULL OR length(name_)>120 OR domains IS NULL OR scopes IS NULL OR
    cardinality(domains)>100 OR jsonb_array_length(scopes)>100 THEN RAISE check_violation; END IF;
  IF EXISTS(SELECT FROM unnest(domains) v GROUP BY v HAVING count(*)>1) THEN RAISE unique_violation; END IF;
  IF domains IS DISTINCT FROM ARRAY(SELECT d.search_prefix FROM public.website_search_domains d
      WHERE d.website_id=source_id ORDER BY d.sort_order,d.id)
    OR scopes IS DISTINCT FROM coalesce((SELECT jsonb_agg(jsonb_build_object(
      'host',u.hostname,'path',u.path_prefix,'subdomains',u.allow_subdomains)
      ORDER BY u.hostname,u.path_prefix) FROM public.website_url_scopes u WHERE u.website_id=source_id),'[]')
    OR (src.archived_at IS NOT NULL AND (archive OR name_<>src.name))
    OR (archive AND repository.website_eligible(src) AND NOT EXISTS(
      SELECT FROM public.website_sources s WHERE s.id<>source_id AND repository.website_eligible(s)))
    THEN RAISE insufficient_privilege; END IF;
  UPDATE public.website_sources SET name=name_,version=version+1,updated_at=clock_timestamp(),
    enabled=CASE WHEN archive OR archived_at IS NOT NULL THEN false ELSE enabled END,
    archived_at=CASE WHEN archive THEN clock_timestamp() END WHERE id=source_id;
  UPDATE public.website_registry_state SET revision=revision+1,updated_at=clock_timestamp()
    WHERE singleton RETURNING revision INTO rev;
  RETURN rev::text;
END;
$$;

REVOKE EXECUTE ON FUNCTION repository.website_eligible(public.website_sources),
  repository.website_review(public.website_sources,bigint),
  repository.website_data(public.website_sources) FROM PUBLIC,job_runtime;
REVOKE EXECUTE ON FUNCTION repository.website_read(uuid,jsonb,integer,uuid,integer),
  repository.website_lock(bigint,boolean),repository.website_write(text,uuid,bigint,integer,jsonb,boolean),
  repository.edit_source(uuid,bigint,integer,text,boolean,text[],jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION repository.website_read(uuid,jsonb,integer,uuid,integer),
  repository.website_lock(bigint,boolean),repository.website_write(text,uuid,bigint,integer,jsonb,boolean),
  repository.edit_source(uuid,bigint,integer,text,boolean,text[],jsonb) TO job_runtime;
RESET ROLE;
REVOKE CREATE ON SCHEMA repository FROM job_repository_owner;
