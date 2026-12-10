-- Preview-only upgrade: evidence from new isolated roster, never grants live assignment.
CREATE OR REPLACE FUNCTION fanpage_agent_queue_v2_preview.tick(p_id uuid) RETURNS integer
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
   WHEN 'sales' THEN
    SELECT count(*) INTO m FROM fanpage_care_v1.rbo_roster r JOIN fanpage.members a ON a.user_id=r.member_user_id WHERE r.available AND r.capacity>0 AND a.is_active AND a.role NOT IN ('owner','approver','admin');
    IF m>0 THEN code:='ROSTER_AND_SLA_REVIEW';
    ELSE
     SELECT count(*) INTO m FROM fanpage_rbo_link_preview_v1.verified_link v JOIN fanpage_rbo_link_preview_v1.candidate c USING(staff_code) WHERE v.revoked_at IS NULL AND c.state='pending_link' AND c.capacity=5;
     code:=CASE WHEN m>0 THEN 'RBO_PREVIEW_VERIFIED_LIVE_BLOCKED' ELSE 'RBO_MISSING' END;st:='blocked';
    END IF;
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
REVOKE ALL ON FUNCTION fanpage_agent_queue_v2_preview.tick(uuid) FROM PUBLIC,anon,authenticated;
