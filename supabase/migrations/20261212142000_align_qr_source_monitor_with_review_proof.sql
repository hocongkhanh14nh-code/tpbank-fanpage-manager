create or replace function fanpage_care_v1.qr_portal_digest_v1(html text)
returns text language plpgsql immutable strict security invoker set search_path='' as $$
declare
 marker constant text := '<script type="text/javascript">i$.merge({"ibmCfg":{"themeConfig":{"themeUniqueName":"custom.portal.theme.TPBThemev1"';
 pattern constant text := '("contentHandlerURI":"/wps/contenthandler/!ut/p/digest!)[A-Za-z0-9_-]{22}(/")';
 start_at integer;
 end_at integer;
 block text;
 normalized text;
begin
 if octet_length(html) not between 1 and 2000000 then return null; end if;
 start_at := strpos(html, marker);
 if start_at = 0 or strpos(substr(html, start_at + 1), marker) > 0 then return null; end if;
 end_at := strpos(substr(html, start_at), '</script>');
 if end_at = 0 then return null; end if;
 block := substr(html, start_at, end_at - 1);
 if (select count(*) from regexp_matches(block, pattern, 'g')) <> 1 then return null; end if;
 normalized := left(html, start_at - 1)
   || regexp_replace(block, pattern, '\1{portal-digest}\2')
   || substr(html, start_at + end_at - 1);
 return encode(sha256(convert_to(normalized, 'UTF8')), 'hex');
end;
$$;
revoke all on function fanpage_care_v1.qr_portal_digest_v1(text) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION fanpage_care_v1.collect_source_checks()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s record; r record; h text; prev text; next_state text; reason text; have_response boolean; qr_proof text;
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found then return;end if;
 for s in select x.day_vn,x.source_id,x.request_id,x.created_at,m.source_url,m.marker from fanpage_care_v1.source_checks x join fanpage_care_v1.monitored_sources() m using(source_id) where x.state='requested' order by x.day_vn,x.source_id limit 35 for update of x loop
  select status_code,content_type,content,timed_out,error_msg into r from net._http_response where id=s.request_id;
  have_response:=found;
  if not have_response and s.created_at>=now()-interval '30 minutes' then continue;end if;
  h:=null;prev:=null;qr_proof:=null;
  if have_response and r.status_code=200 and not coalesce(r.timed_out,false) and r.error_msg is null and coalesce(r.content_type,'') ilike '%text/html%' and octet_length(coalesce(r.content,'')) between 1 and 2000000 and coalesce(r.content,'') ~* s.marker then
   h:=encode(sha256(convert_to(r.content,'UTF8')),'hex');
   if s.source_url='https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang' then
    qr_proof:=fanpage_care_v1.qr_portal_digest_v1(r.content);
   end if;
   select content_hash into prev from fanpage_care_v1.source_checks where day_vn<s.day_vn and source_id=s.source_id and content_hash is not null order by day_vn desc limit 1;
   next_state:=case when prev is null then 'baseline' when prev=h then 'unchanged' else 'changed_review' end;
  else next_state:='unavailable';end if;
  update fanpage_care_v1.source_checks set state=next_state,http_status=case when have_response then r.status_code else null end,content_hash=h,checked_at=now() where day_vn=s.day_vn and source_id=s.source_id;
  if next_state in ('changed_review','unavailable') then
   reason:=case when next_state='changed_review' then 'source_snapshot_changed' else 'source_monitor_unavailable' end;
   insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code)
   select k.category,k.id,reason from fanpage_care_v1.knowledge k
   where k.source_url=s.source_url and k.status='approved' and (qr_proof is null or k.scope->>'qr_portal_digest_v1' is distinct from qr_proof)
     and not exists(select 1 from fanpage_care_v1.learning_proposals l where l.source_id=k.id and l.status='pending' and l.reason_code=reason);
   -- Do not alter answer, version or human approval. Hold existing answers until new version reviewed.
   update fanpage_care_v1.knowledge k set scope=k.scope||jsonb_build_object('conditions_verified',false,'source_monitor_hold',true,'review_required',true)
   where k.source_url=s.source_url and k.status='approved' and k.scope->>'source_monitor_hold' is distinct from 'true'
     and (qr_proof is null or k.scope->>'qr_portal_digest_v1' is distinct from qr_proof);
  end if;
 end loop;
end $function$;
