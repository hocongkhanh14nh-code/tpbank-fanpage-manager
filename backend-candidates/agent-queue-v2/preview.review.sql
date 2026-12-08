-- Dedicated isolated Preview schema, no grants to application roles. Never apply to main release automatically.
CREATE SCHEMA fanpage_agent_queue_v2_preview;
REVOKE ALL ON SCHEMA fanpage_agent_queue_v2_preview FROM PUBLIC, anon, authenticated;
CREATE TABLE fanpage_agent_queue_v2_preview.runs(
 id uuid PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 day_vn date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
 origin text NOT NULL CHECK (origin IN ('owner_preview','system_preview_setup'))
);
CREATE TABLE fanpage_agent_queue_v2_preview.tasks(
 run_id uuid NOT NULL REFERENCES fanpage_agent_queue_v2_preview.runs(id),
 seq smallint NOT NULL CHECK (seq BETWEEN 1 AND 14),
 agent text NOT NULL CHECK (agent IN ('director','analyst','planner','marketing','publisher','care','sales','compliance','monitor','auditor','rootcause','engineer','qa','security')),
 state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','inspected','review_required','blocked','cancelled')),
 result_code text CHECK (result_code IS NULL OR result_code ~ '^[A-Z_]{1,60}$'),
 metric bigint CHECK (metric IS NULL OR metric>=0),
 executed_at timestamptz,
 PRIMARY KEY(run_id,agent), UNIQUE(run_id,seq),
 CHECK ((state='queued' AND executed_at IS NULL AND result_code IS NULL) OR (state<>'queued' AND executed_at IS NOT NULL AND result_code IS NOT NULL))
);
ALTER TABLE fanpage_agent_queue_v2_preview.runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_agent_queue_v2_preview.tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA fanpage_agent_queue_v2_preview FROM PUBLIC, anon, authenticated;
CREATE FUNCTION fanpage_agent_queue_v2_preview.enqueue(p_id uuid,p_origin text) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE active_id uuid;
BEGIN
 IF p_id IS NULL OR p_origin IS NULL OR p_origin NOT IN ('owner_preview','system_preview_setup') THEN RAISE EXCEPTION 'invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND live_enabled=false AND simulation_master=true) THEN RAISE EXCEPTION 'preview_locked'; END IF;
 PERFORM pg_advisory_xact_lock(221402,1);
 IF EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.runs WHERE id=p_id) THEN RETURN p_id; END IF;
 SELECT r.id INTO active_id FROM fanpage_agent_queue_v2_preview.runs r WHERE EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.tasks t WHERE t.run_id=r.id AND t.state='queued') ORDER BY r.created_at DESC LIMIT 1;
 IF active_id IS NOT NULL THEN RETURN active_id; END IF;
 IF (SELECT count(*) FROM fanpage_agent_queue_v2_preview.runs WHERE day_vn=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)>=4 THEN RAISE EXCEPTION 'daily_limit'; END IF;
 INSERT INTO fanpage_agent_queue_v2_preview.runs(id,origin) VALUES(p_id,p_origin);
 INSERT INTO fanpage_agent_queue_v2_preview.tasks(run_id,seq,agent) SELECT p_id,ord::smallint,role FROM unnest(ARRAY['director','analyst','planner','marketing','publisher','care','sales','compliance','monitor','auditor','rootcause','engineer','qa','security']::text[]) WITH ORDINALITY AS x(role,ord);
 RETURN p_id;
END $fn$;
CREATE FUNCTION fanpage_agent_queue_v2_preview.tick(p_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE t record; n integer:=0; m bigint; code text; st text; recent boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND live_enabled=false AND simulation_master=true) THEN RAISE EXCEPTION 'preview_locked'; END IF;
 PERFORM 1 FROM fanpage_agent_queue_v2_preview.runs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_run'; END IF;
 FOR t IN SELECT agent,seq FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=p_id AND state='queued' ORDER BY seq LIMIT 4 FOR UPDATE LOOP
  m:=NULL; st:='review_required';
  CASE t.agent
   WHEN 'director' THEN SELECT count(*) INTO m FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=p_id; code:='QUEUE_INSPECTED'; st:='inspected';
   WHEN 'analyst' THEN code:='AUTHORIZED_IMPORT_REQUIRED';
   WHEN 'planner' THEN code:='TIMING_EVIDENCE_REQUIRED';
   WHEN 'marketing' THEN SELECT count(*) INTO m FROM fanpage_care_v52_preview.research_queue WHERE reason<>'covered'; code:='SOURCE_AND_CREATIVE_REVIEW';
   WHEN 'publisher' THEN SELECT count(*) INTO m FROM fanpage_publish_v45.jobs WHERE state IN ('scheduled','uncertain'); code:=CASE WHEN m>0 THEN 'LEGACY_RECONCILIATION_REQUIRED' ELSE 'INTERNAL_QUEUE_INSPECTED' END; IF m=0 THEN st:='inspected'; END IF;
   WHEN 'care' THEN SELECT count(*) INTO m FROM fanpage_care_v52_preview.research_queue WHERE reason<>'covered'; code:=CASE WHEN m>0 THEN 'KNOWLEDGE_REVIEW_REQUIRED' ELSE 'KNOWLEDGE_QUEUE_INSPECTED' END; IF m=0 THEN st:='inspected'; END IF;
   WHEN 'sales' THEN SELECT count(*) INTO m FROM fanpage_care_v1.rbo_roster r JOIN fanpage.members a ON a.user_id=r.member_user_id WHERE r.available AND r.capacity>0 AND a.is_active; code:=CASE WHEN m=0 THEN 'RBO_MISSING' ELSE 'ROSTER_AND_SLA_REVIEW' END; IF m=0 THEN st:='blocked'; END IF;
   WHEN 'compliance' THEN SELECT count(*) INTO m FROM fanpage_care_v1.controls WHERE id AND live_enabled=true; code:=CASE WHEN m>0 THEN 'LIVE_AI_ENABLED_REVIEW' ELSE 'LIVE_AI_DISABLED_INSPECTED' END; st:=CASE WHEN m>0 THEN 'blocked' ELSE 'inspected' END;
   WHEN 'monitor' THEN SELECT last_tick>=now()-interval '5 minutes' INTO recent FROM fanpage_publish_v45.settings WHERE singleton; code:=CASE WHEN recent IS TRUE THEN 'SCHEDULER_RECENT' ELSE 'SCHEDULER_REVIEW' END; st:=CASE WHEN recent IS TRUE THEN 'inspected' ELSE 'blocked' END;
   WHEN 'auditor' THEN SELECT count(*) INTO m FROM (SELECT content_id FROM fanpage_publish_v45.jobs WHERE state NOT IN ('cancelled','blocked') GROUP BY content_id HAVING count(*)>1) d; code:=CASE WHEN m=0 THEN 'DUPLICATE_CHECK_INSPECTED' ELSE 'DUPLICATE_REVIEW' END; st:=CASE WHEN m=0 THEN 'inspected' ELSE 'blocked' END;
   WHEN 'rootcause' THEN SELECT count(*) INTO m FROM fanpage_care_v52_preview.research_queue WHERE reason IN ('knowledge_gap','source_unavailable','source_changed'); code:='SOURCE_GAP_REVIEW';
   WHEN 'engineer' THEN code:='ISOLATED_PATCH_REVIEW_REQUIRED';
   WHEN 'qa' THEN code:='INDEPENDENT_HUMAN_QA_REQUIRED';
   WHEN 'security' THEN code:='RELEASE_LOCKED_REVIEW_REQUIRED';
   ELSE RAISE EXCEPTION 'unknown_role';
  END CASE;
  UPDATE fanpage_agent_queue_v2_preview.tasks SET state=st,result_code=code,metric=m,executed_at=clock_timestamp() WHERE run_id=p_id AND agent=t.agent AND state='queued';
  n:=n+1;
 END LOOP;
 RETURN n;
END $fn$;
CREATE FUNCTION fanpage_agent_queue_v2_preview.cancel(p_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE n integer;
BEGIN
 PERFORM 1 FROM fanpage_agent_queue_v2_preview.runs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_run'; END IF;
 UPDATE fanpage_agent_queue_v2_preview.tasks SET state='cancelled',result_code='OWNER_CANCELLED',executed_at=clock_timestamp() WHERE run_id=p_id AND state='queued';
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fanpage_agent_queue_v2_preview FROM PUBLIC, anon, authenticated;
