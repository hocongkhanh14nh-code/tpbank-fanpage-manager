\set ON_ERROR_STOP on
create role anon; create role authenticated; create role service_role;
create schema fanpage_rbo_link_preview_v1;
create table fanpage_rbo_link_preview_v1.candidate(staff_code text primary key,state text not null,available boolean not null,capacity integer not null);
insert into fanpage_rbo_link_preview_v1.candidate values('KHCN-RBO01','pending_link',false,5),('KHCN-RBO02','pending_link',false,5);
\i /tmp/rbo-review.sql
do $$
declare i int; k uuid; ok boolean;
begin
 if has_table_privilege('authenticated','fanpage_rbo_link_preview_v1.verified_link','SELECT') or has_function_privilege('authenticated','fanpage_rbo_link_preview_v1.register_link(text)','EXECUTE') then raise exception 'client grant'; end if;
 if fanpage_rbo_link_preview_v1.register_link('KHCN-RBO99') then raise exception 'unknown source'; end if;
 if not fanpage_rbo_link_preview_v1.register_link('KHCN-RBO01') then raise exception 'registration'; end if;
 if not fanpage_rbo_link_preview_v1.register_link('KHCN-RBO02') then raise exception 'registration2'; end if;
 for i in 1..5 loop
 k:=('aaaaaaaa-aaaa-4aaa-8aaa-'||lpad(i::text,12,'0'))::uuid;
 if not fanpage_rbo_link_preview_v1.assign_fixture(k,'KHCN-RBO01','auto','HOT',now()+interval '15 min') then raise exception 'assign %',i; end if;
 end loop;
 k:='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
 if not fanpage_rbo_link_preview_v1.assign_fixture(k,'KHCN-RBO01','auto','HOT',now()+interval '15 min') then raise exception 'retry'; end if;
 if fanpage_rbo_link_preview_v1.assign_fixture('aaaaaaaa-aaaa-4aaa-8aaa-000000000006','KHCN-RBO01','auto','HOT',now()+interval '15 min') then raise exception 'capacity'; end if;
 if fanpage_rbo_link_preview_v1.transition_fixture(k,'KHCN-RBO02','accept') then raise exception 'cross-staff'; end if;
 if fanpage_rbo_link_preview_v1.transition_fixture(k,'KHCN-RBO01','finish') then raise exception 'invalid transition'; end if;
 if not fanpage_rbo_link_preview_v1.transition_fixture(k,'KHCN-RBO01','accept') or not fanpage_rbo_link_preview_v1.transition_fixture(k,'KHCN-RBO01','finish') then raise exception 'transition'; end if;
 if not fanpage_rbo_link_preview_v1.assign_fixture('aaaaaaaa-aaaa-4aaa-8aaa-000000000006','KHCN-RBO01','auto','HOT',now()+interval '15 min') then raise exception 'capacity release'; end if;
 if not fanpage_rbo_link_preview_v1.revoke_link('KHCN-RBO01') then raise exception 'revoke'; end if;
 if fanpage_rbo_link_preview_v1.register_link('KHCN-RBO01') or fanpage_rbo_link_preview_v1.touch_link('KHCN-RBO01') then raise exception 'relink after revoke'; end if;
 if fanpage_rbo_link_preview_v1.assign_fixture('aaaaaaaa-aaaa-4aaa-8aaa-000000000007','KHCN-RBO01','auto','HOT',now()+interval '15 min') then raise exception 'revoked assignment'; end if;
 if (select count(*) from fanpage_rbo_link_preview_v1.candidate where state='pending_link' and available=false)=2 then null; else raise exception 'candidate altered'; end if;
end $$;
