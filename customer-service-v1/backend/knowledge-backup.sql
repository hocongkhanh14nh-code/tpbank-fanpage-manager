-- Isolated public-knowledge backup only; exclude authentication, providers, secrets, leads, live delivery and budget.
create table fanpage_care_v1.knowledge_backups (
 id uuid primary key default gen_random_uuid(),
 day_vn date not null unique,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=26214400),
 payload_sha text not null check(payload_sha ~ '^[a-f0-9]{64}$' and payload_sha=encode(sha256(convert_to(payload::text,'UTF8')),'hex')),
 created_at timestamptz not null default now()
);
alter table fanpage_care_v1.knowledge_backups enable row level security;
revoke all on fanpage_care_v1.knowledge_backups from public,anon,authenticated,service_role;
create function fanpage_care_v1.backup_public_knowledge() returns uuid language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; j jsonb; ident uuid;
begin
 perform 1 from fanpage_care_v1.controls where id and not live_enabled for update;
 if not found then return null; end if;
 select id into ident from fanpage_care_v1.knowledge_backups where day_vn=d;
 if found then return ident;end if;
 if (select count(*) from fanpage_care_v1.knowledge_backups)>=7 then return null;end if;
 select jsonb_build_object('schema_version',1,'knowledge',coalesce((select jsonb_agg(to_jsonb(k) order by k.id) from fanpage_care_v1.knowledge k where k.visibility='public'),'[]'::jsonb),
 'documents',coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from fanpage_care_v1.documents d),'[]'::jsonb),
 'policy_cards',coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from fanpage_care_v1.policy_cards p),'[]'::jsonb),
 'pdf_cell_reviews',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from fanpage_care_v1.pdf_cell_reviews r),'[]'::jsonb),
 'public_pdf_archive',coalesce((select jsonb_agg(to_jsonb(a) order by a.original_sha) from fanpage_care_v1.public_pdf_archive a),'[]'::jsonb),
 'learning_proposals',coalesce((select jsonb_agg(to_jsonb(l) order by l.id) from fanpage_care_v1.learning_proposals l join fanpage_care_v1.knowledge k on k.id=l.source_id and k.visibility='public'),'[]'::jsonb),
 'quality_feedback',coalesce((select jsonb_agg(to_jsonb(f) order by f.id) from fanpage_care_v1.quality_feedback f join fanpage_care_v1.knowledge k on k.id=f.knowledge_id and k.visibility='public'),'[]'::jsonb)) into j;
 if octet_length(j::text)>26214400 then return null;end if;
 insert into fanpage_care_v1.knowledge_backups(day_vn,payload,payload_sha) values(d,j,encode(sha256(convert_to(j::text,'UTF8')),'hex')) returning id into ident;
 insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('knowledge_backup_created',null,ident,'isolated_public_knowledge_only');
 return ident;
end $$;
revoke all on function fanpage_care_v1.backup_public_knowledge() from public,anon,authenticated,service_role;
