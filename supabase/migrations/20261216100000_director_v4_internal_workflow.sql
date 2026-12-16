-- Candidate only. Additive, off by default. Do not apply without separate release approval.
create schema fanpage_director_v4;
revoke all on schema fanpage_director_v4 from public, anon, authenticated, service_role;
create table fanpage_director_v4.controls(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into fanpage_director_v4.controls default values;
create table fanpage_director_v4.tasks(
 id uuid primary key, owner_id uuid not null, brief jsonb not null,
 state text not null check(state in ('pending_review','accepted','cancelled')),
 result jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index director_v4_owner_recent on fanpage_director_v4.tasks(owner_id,created_at desc);
create table fanpage_director_v4.events(
 id bigint generated always as identity primary key, task_id uuid not null references fanpage_director_v4.tasks(id), actor uuid not null,
 action text not null check(action in ('prepared','accepted','cancelled')), created_at timestamptz not null default now()
);
-- Groq is separately default-off. Fixed internal reserve is not a provider billing guarantee.
alter table fanpage_director_v4.controls add column groq_enabled boolean not null default false;
create table fanpage_director_v4.ai_runs(
 task_id uuid primary key references fanpage_director_v4.tasks(id), owner_id uuid not null,
 month_start date not null, reserved_vnd bigint not null check(reserved_vnd=1000),
 state text not null check(state in ('reserved','review_required','uncertain')), created_at timestamptz not null default now(),
 finished_at timestamptz, usage jsonb
);
alter table fanpage_director_v4.ai_runs enable row level security;
create table fanpage_director_v4.analytics (
 owner_id uuid primary key, snapshot jsonb not null, imported_at timestamptz not null default now()
);
alter table fanpage_director_v4.analytics enable row level security;
alter table fanpage_director_v4.controls enable row level security;
alter table fanpage_director_v4.tasks enable row level security;
alter table fanpage_director_v4.events enable row level security;
revoke all on all tables in schema fanpage_director_v4 from public, anon, authenticated, service_role;
revoke all on all sequences in schema fanpage_director_v4 from public, anon, authenticated, service_role;

create function fanpage_director_v4.valid_brief(b jsonb) returns boolean language plpgsql stable security invoker set search_path=pg_catalog as $$
declare d date; n integer; g jsonb; today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 if jsonb_typeof(b) is distinct from 'object' then return false; end if;
 if (select array_agg(k order by k) from jsonb_object_keys(b) k) is distinct from array['days','goals','product','startDate'] then return false; end if;
 if jsonb_typeof(b->'startDate') is distinct from 'string' or coalesce(b->>'startDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
 begin d:=(b->>'startDate')::date; exception when others then return false; end;
 if to_char(d,'YYYY-MM-DD')<>b->>'startDate' or d<today or d>today+366 then return false; end if;
 if jsonb_typeof(b->'days') is distinct from 'number' or coalesce(b->>'days','') !~ '^(1[0-9]|2[0-9]|30|[1-9])$' then return false; end if;
 if jsonb_typeof(b->'product') is distinct from 'string' or coalesce(b->>'product','') not in ('general','qr','auto','softpos','pos','account','savings','credit_card') then return false; end if;
 if jsonb_typeof(b->'goals') is distinct from 'array' then return false; end if;
 n:=jsonb_array_length(b->'goals');
 if n<1 or n>10 or (select count(distinct x) from jsonb_array_elements(b->'goals') x)<>n then return false; end if;
 for g in select value from jsonb_array_elements(b->'goals') loop
  if jsonb_typeof(g)<>'string' or (g#>>'{}') not in ('research','engagement','calendar','caption','poster','schedule','care','sales','incident','audit') then return false; end if;
 end loop;
 return true;
end $$;


-- Owner-provided numeric evidence, not authenticated directly with Metricool.
-- The exact fixed fields exclude credentials, raw messages, and arbitrary text.
create function fanpage_director_v4.valid_analytics(b jsonb) returns boolean language plpgsql stable security invoker set search_path=pg_catalog as $$
declare d1 date;d2 date;d3 date;d4 date; stamp timestamptz; x jsonb; n numeric; seen integer[]:='{}'; day integer;
begin
 if jsonb_typeof(b) is distinct from 'object' then return false;end if;
 if (select array_agg(k order by k) from jsonb_object_keys(b) k) is distinct from array['feedPosts','from','hours','interactions','observedAt','reachSum','timingFrom','timingTo','to'] then return false;end if;
 if jsonb_typeof(b->'from') is distinct from 'string' or jsonb_typeof(b->'to') is distinct from 'string' or jsonb_typeof(b->'timingFrom') is distinct from 'string' or jsonb_typeof(b->'timingTo') is distinct from 'string' or jsonb_typeof(b->'observedAt') is distinct from 'string' then return false;end if;
 if (b->>'from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (b->>'to') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (b->>'timingFrom') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (b->>'timingTo') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (b->>'observedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})$' then return false;end if;
 begin d1:=(b->>'from')::date;d2:=(b->>'to')::date;d3:=(b->>'timingFrom')::date;d4:=(b->>'timingTo')::date;stamp:=(b->>'observedAt')::timestamptz;exception when others then return false;end;
 if d1>d2 or d2-d1>90 or d3>d4 or d4-d3>6 or d2>(stamp at time zone 'Asia/Ho_Chi_Minh')::date or d4>(stamp at time zone 'Asia/Ho_Chi_Minh')::date or stamp>now() or stamp<now()-interval '7 days' or d2<(now() at time zone 'Asia/Ho_Chi_Minh')::date-7 or d4<(now() at time zone 'Asia/Ho_Chi_Minh')::date-7 then return false;end if;
 for x in select value from jsonb_each(b) where key in ('feedPosts','interactions','reachSum') loop
  if jsonb_typeof(x)<>'number' or x::text !~ '^(0|[1-9][0-9]{0,11})$' then return false;end if;
 end loop;
 if (b->>'feedPosts')::numeric>1000 or ((b->>'feedPosts')::numeric=0 and ((b->>'reachSum')::numeric<>0 or (b->>'interactions')::numeric<>0)) then return false;end if;
 if jsonb_typeof(b->'hours') is distinct from 'array' then return false;end if;
 if jsonb_array_length(b->'hours')>7 then return false;end if;
 for x in select value from jsonb_array_elements(b->'hours') loop
  if jsonb_typeof(x) is distinct from 'object' then return false;end if;
  if (select array_agg(k order by k) from jsonb_object_keys(x) k) is distinct from array['day','hour','score'] then return false;end if;
  if jsonb_typeof(x->'day') is distinct from 'number' or jsonb_typeof(x->'hour') is distinct from 'number' or jsonb_typeof(x->'score') is distinct from 'number' or coalesce(x->>'day','') !~ '^[1-7]$' or coalesce(x->>'hour','') !~ '^(0|[1-9]|1[0-9]|2[0-3])$' or coalesce(x->>'score','') !~ '^(0|[1-9][0-9]{0,9})$' then return false;end if;
  day:=(x->>'day')::integer;if day=any(seen) then return false;end if;seen:=array_append(seen,day);
 end loop;
 return true;
end $$;

-- Do not infer eligibility from URL alone. Use the exact legacy QR proof gate.
create function fanpage_director_v4.public_source(p text) returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare r record;
begin
 if p is distinct from 'qr' then return null;end if;
 if (select count(*) from fanpage_care_v1.knowledge where question='QR Vạn năng TPBank là gì?' and visibility='public' and status='approved' and valid_from<=now() and valid_until>now())<>1 then return null;end if;
 select source_url,version,source_hash,valid_until into r from fanpage_care_v1.knowledge
 where question='QR Vạn năng TPBank là gì?' and visibility='public' and status='approved'
 and source_url='https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang' and approved_by is not null
 and valid_from<=now() and valid_until>now() and scope @> '{"conditions_verified":true,"general":true}'::jsonb
 and scope->>'source_monitor_hold' is distinct from 'true' and length(answer) between 1 and 1500 and length(source_hash) between 1 and 256 and length(version) between 1 and 128;
 if not found then return null;end if;
 return jsonb_build_object('url',r.source_url,'version',r.version,'hash',r.source_hash,'validUntil',r.valid_until,'status','approved_knowledge_snapshot');
end $$;

-- Bounded internal artifacts; no LLM, external fetch, customer record, image generation or publishing.
create function fanpage_director_v4.prepare_result(b jsonb, f jsonb) returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare goals jsonb:=b->'goals'; steps jsonb:='[]'::jsonb; calendar jsonb:='[]'::jsonb;
 marketing boolean:=goals ?| array['research','engagement','calendar','caption','poster','schedule'];
 technical boolean:=goals ?| array['incident','audit'];
 d date:=(b->>'startDate')::date; n integer:=(b->>'days')::integer; i integer;
 analytics jsonb:=f->'analytics'; proof jsonb:=f->'sourceProof'; hour jsonb; rate numeric;
 topics text[]:=array['Câu hỏi thường gặp','Hướng dẫn tìm hiểu dịch vụ','Tình huống sử dụng','Mẹo giao dịch an toàn','Giải đáp thắc mắc','Câu chuyện địa phương','Tổng hợp và hỏi ý kiến'];
 posters text[]:=array['Một câu hỏi lớn, một hình chủ đạo','Ba bước minh họa, chữ ngắn','Bối cảnh Phú Quốc, bố cục thoáng','Biểu tượng bảo mật, không dùng dữ liệu thật','Tiêu đề dễ đọc trên điện thoại','Ảnh địa phương được phép sử dụng','Một câu hỏi mở và điểm nhấn tím'];
 product text:=case b->>'product' when 'qr' then 'QR Vạn năng' when 'auto' then 'vay mua ô tô' when 'softpos' then 'SoftPOS' when 'pos' then 'POS' when 'account' then 'tài khoản' when 'savings' then 'tiết kiệm' when 'credit_card' then 'thẻ tín dụng' else 'dịch vụ ngân hàng' end;
begin
 steps:=steps||jsonb_build_array(jsonb_build_object('role','director','status','completed_internal','detail','Đã xác thực yêu cầu có cấu trúc, xác định nhóm công việc và thời hạn.'));
 if marketing then
  if jsonb_typeof(analytics)='object' and (analytics->>'reachSum')::numeric>0 then rate:=round(100*(analytics->>'interactions')::numeric/(analytics->>'reachSum')::numeric,2);end if;
  steps:=steps||jsonb_build_array(jsonb_build_object('role','analyst','status','partial','detail',format('Dữ liệu nội bộ 30 ngày: %s bài đã đăng, %s bài chờ duyệt hiện tại. Chưa có số tương tác, reach hoặc nguồn trend trực tiếp.',f->>'published30',f->>'pending')));
  if jsonb_typeof(analytics)='object' then
   steps:=steps||jsonb_build_array(jsonb_build_object('role','analyst','status','partial','detail',format('Snapshot do Owner nhập: %s dòng feed, %s tương tác, tổng reach theo bài %s, tỷ lệ tương tác/reach cộng dồn %s%%. Không phải reach duy nhất, chưa nghiên cứu trend.',analytics->>'feedPosts',analytics->>'interactions',analytics->>'reachSum',coalesce(rate::text,'N/A'))));
   -- Replace the older no-data Analyst record, keep one record per role.
   steps:=(select jsonb_agg(x.value order by x.ord) from jsonb_array_elements(steps) with ordinality x(value,ord) where x.ord<>2);
  end if;
  for i in 0..n-1 loop
   hour:=null;
   if jsonb_typeof(analytics)='object' then
    select value into hour from jsonb_array_elements(analytics->'hours') where (value->>'day')::int=extract(isodow from d+i)::int and (value->>'score')::numeric>0;
   end if;
   calendar:=calendar||jsonb_build_array(jsonb_build_object('date',to_char(d+i,'YYYY-MM-DD'),'topic',topics[1+i%7]||' — '||product,'poster',posters[1+i%7],'caption','Anh/chị muốn tìm hiểu điều gì về '||product||'? Hãy đặt câu hỏi chung, không chia sẻ thông tin cá nhân.','time',case when hour is not null then lpad(hour->>'hour',2,'0')||':00' else null end,'timing_source',case when hour is not null then 'owner_import_not_live' else null end,'source_verified',false));
  end loop;
  steps:=steps||jsonb_build_array(
   jsonb_build_object('role','planner','status','completed_internal','detail',format('Đã lập %s mục nội dung theo ngày. Chưa đặt lịch thật.',n)),
   jsonb_build_object('role','marketing','status','partial','detail','Đã tạo khung chủ đề, caption trung tính và brief poster; chưa có ảnh thiết kế, dữ liệu xu hướng hay kiểm chứng sản phẩm.'),
   jsonb_build_object('role','publisher','status','blocked','detail',case when jsonb_typeof(analytics)='object' and jsonb_array_length(analytics->'hours')>0 then 'Có khung giờ tham khảo từ snapshot Owner nhập; chưa xác minh trực tiếp và chưa phê duyệt.' else 'Chưa có dữ liệu giờ vàng được kiểm chứng và chưa có phê duyệt. Không đăng hay đặt lịch.' end),
   jsonb_build_object('role','auditor','status','partial','detail',case when jsonb_typeof(analytics)='object' then 'Đã tính tỷ lệ tương tác/tổng reach theo bài từ số liệu Owner nhập; chưa xác minh trực tiếp.' else 'Đề xuất đo reach, engagement và tỷ lệ tương tác; chưa có dữ liệu Metricool để tính.' end));
 end if;
 if goals ? 'care' or goals ? 'sales' then steps:=steps||jsonb_build_array(jsonb_build_object('role','care','status','blocked','detail','Chưa kết nối adapter hội thoại trong V4. Không đọc hoặc gửi tin khách hàng.'));end if;
 if goals ? 'sales' then steps:=steps||jsonb_build_array(jsonb_build_object('role','sales','status','blocked','detail','Chưa có adapter chuyển RBO và sự đồng ý của khách hàng. Không tạo lead.'));end if;
 if technical then
  steps:=steps||jsonb_build_array(jsonb_build_object('role','monitor','status','partial','detail',format('Có %s bài đã duyệt/hẹn giờ quá hạn trong dữ liệu nội bộ. Đây không phải kết luận lỗi hệ thống.',f->>'overdue')));
  if not marketing then steps:=steps||jsonb_build_array(jsonb_build_object('role','auditor','status','partial','detail','Đã lấy số lượng bài quá hạn, cần log và trạng thái nhà cung cấp để xác minh.'));end if;
  steps:=steps||jsonb_build_array(
   jsonb_build_object('role','rootcause','status','blocked','detail','Thiếu log, mã lỗi và bằng chứng tái hiện. Không suy đoán nguyên nhân.'),
   jsonb_build_object('role','engineer','status','blocked','detail','Chưa có quyền thực thi mã/CI qua V4. Không tự sửa Production.'),
   jsonb_build_object('role','qa','status','partial','detail','Đã kiểm tra cấu trúc đầu vào; chưa nghiệm thu sửa lỗi độc lập.'));
 end if;
 steps:=steps||jsonb_build_array(
  jsonb_build_object('role','compliance','status','partial','detail',case when jsonb_typeof(proof)='object' then 'Có bằng chứng phiên bản kho tri thức QR đủ điều kiện tại thời điểm chuẩn bị. Caption vẫn phải rà soát; không xác minh trực tiếp website.' else 'Chỉ dùng caption trung tính, chưa có nguồn đủ điều kiện. Owner phải kiểm tra nguồn và duyệt.' end),
  jsonb_build_object('role','security','status','completed_internal','detail','Đã giới hạn đầu vào theo enum, không lưu yêu cầu nguyên văn, không gửi hay đăng thật.'));
 return jsonb_build_object('steps',steps,'calendar',calendar,'facts',f,'coverage','Kết quả nội bộ theo quy tắc. Không phải nghiên cứu xu hướng trực tiếp, AI tạo ảnh, AI ngữ nghĩa hoặc 14 Agent tự trị. Các bước thiếu công cụ được giữ ở trạng thái partial/blocked.');
end $$;

create function fanpage_director_v4.request(p_actor uuid,p_action text,p_id uuid,p_brief jsonb) returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare t fanpage_director_v4.tasks%rowtype; enabled boolean; facts jsonb; output jsonb; snapshot jsonb; proof jsonb;
begin
 perform 1 from fanpage.members where user_id=p_actor and role='owner' and is_active for share;
 if not found then return jsonb_build_object('error','forbidden'); end if;
 select c.enabled into enabled from fanpage_director_v4.controls c where singleton for share;
 if p_action='list' then
  if p_id is not null or p_brief is not null then return jsonb_build_object('error','invalid');end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb) into output
   from (select id,brief,state,result,created_at,updated_at from fanpage_director_v4.tasks where owner_id=p_actor order by created_at desc,id limit 20) q;
  return jsonb_build_object('enabled',enabled is true and exists(select 1 from fanpage_care_v1.controls where id and live_enabled=false),'tasks',output,'groqEnabled',exists(select 1 from fanpage_director_v4.controls gc where gc.singleton and gc.enabled and gc.groq_enabled));
 end if;
 if p_action='import_analytics' then
  if p_id is not null or not fanpage_director_v4.valid_analytics(p_brief) then return jsonb_build_object('error','invalid');end if;
  if enabled is not true then return jsonb_build_object('error','disabled');end if;
  perform 1 from fanpage_care_v1.controls where id and live_enabled=false for share;
  if not found then return jsonb_build_object('error','live_locked');end if;
  insert into fanpage_director_v4.analytics(owner_id,snapshot) values(p_actor,p_brief)
   on conflict(owner_id) do update set snapshot=excluded.snapshot,imported_at=clock_timestamp()
   where (fanpage_director_v4.analytics.snapshot->>'observedAt')::timestamptz <= (excluded.snapshot->>'observedAt')::timestamptz;
  if not found then return jsonb_build_object('error','conflict');end if;
  return jsonb_build_object('imported',true,'provenance','owner_import_not_live');
 end if;
 if p_id is null or p_action is null or p_action not in ('prepare','accept','cancel') or (p_action<>'prepare' and p_brief is not null) then return jsonb_build_object('error','invalid'); end if;
 if p_action<>'cancel' then
  if enabled is not true then return jsonb_build_object('error','disabled');end if;
  perform 1 from fanpage_care_v1.controls where id and live_enabled=false for share;
  if not found then return jsonb_build_object('error','live_locked');end if;
 end if;
 if p_action='prepare' then
  if not fanpage_director_v4.valid_brief(p_brief) then return jsonb_build_object('error','invalid');end if;
  perform pg_advisory_xact_lock(225266,4);
 end if;
 select * into t from fanpage_director_v4.tasks where id=p_id and owner_id=p_actor for update;
 if p_action='prepare' then
  if found then
   if t.brief<>p_brief or t.state='cancelled' then return jsonb_build_object('error','conflict');end if;
  else
   if exists(select 1 from fanpage_director_v4.tasks where owner_id=p_actor and brief=p_brief and state='pending_review') then return jsonb_build_object('error','duplicate_pending');end if;
   if (select count(*) from fanpage_director_v4.tasks where owner_id=p_actor and created_at>=date_trunc('day',now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')>=12 then return jsonb_build_object('error','daily_limit');end if;
   -- Counts only, no body, titles, user/customer identifiers, or remote fetch.
   select jsonb_build_object('published30',count(*) filter(where status='published' and published_at>=now()-interval '30 days'),'pending',count(*) filter(where status='pending_approval'),'overdue',count(*) filter(where status in ('approved','scheduled') and scheduled_at<now()),'asOf',now(),'source','fanpage.content_items aggregate') into facts
    from fanpage.content_items where platform='facebook' and content_type='post';
   select a.snapshot into snapshot from fanpage_director_v4.analytics a where a.owner_id=p_actor;
   if snapshot is not null and fanpage_director_v4.valid_analytics(snapshot) then facts:=facts||jsonb_build_object('analytics',snapshot,'analyticsProvenance','owner_import_not_live');end if;
   proof:=fanpage_director_v4.public_source(p_brief->>'product');
   if proof is not null then facts:=facts||jsonb_build_object('sourceProof',proof);end if;
   output:=fanpage_director_v4.prepare_result(p_brief,facts);
   insert into fanpage_director_v4.tasks(id,owner_id,brief,state,result) values(p_id,p_actor,p_brief,'pending_review',output) on conflict(id) do nothing returning * into t;
   if not found then return jsonb_build_object('error','conflict');end if;
   insert into fanpage_director_v4.events(task_id,actor,action) values(t.id,p_actor,'prepared');
  end if;
 elsif not found then return jsonb_build_object('error','not_found');
 elsif p_action='accept' and t.state='pending_review' and t.result->>'aiState'='reserved' and exists(select 1 from fanpage_director_v4.ai_runs where task_id=t.id and state='reserved' and created_at>now()-interval '60 seconds') then return jsonb_build_object('error','conflict');
 elsif p_action='accept' and t.state='pending_review' then
  update fanpage_director_v4.tasks set state='accepted',updated_at=clock_timestamp() where id=t.id returning * into t;
  insert into fanpage_director_v4.events(task_id,actor,action) values(t.id,p_actor,'accepted');
 elsif p_action='cancel' and t.state='pending_review' then
  update fanpage_director_v4.tasks set state='cancelled',updated_at=clock_timestamp() where id=t.id returning * into t;
  insert into fanpage_director_v4.events(task_id,actor,action) values(t.id,p_actor,'cancelled');
 elsif not ((p_action='accept' and t.state='accepted') or (p_action='cancel' and t.state='cancelled')) then return jsonb_build_object('error','conflict');
 end if;
 return jsonb_build_object('task',jsonb_build_object('id',t.id,'brief',t.brief,'state',t.state,'result',t.result,'created_at',t.created_at,'updated_at',t.updated_at));
end $$;

-- Reserve once under shared existing monthly budget. No price lookup; retain all reservations for reconciliation.
create function fanpage_director_v4.reserve_ai(a uuid,k uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare t fanpage_director_v4.tasks%rowtype; mo date:=date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform 1 from fanpage.members where user_id=a and role='owner' and is_active for share;
 if not found then return jsonb_build_object('error','forbidden');end if;
 perform 1 from fanpage_director_v4.controls where singleton and enabled and groq_enabled for share;
 if not found then return jsonb_build_object('error','disabled');end if;
 perform 1 from fanpage_care_v1.controls where id and live_enabled=false for share;
 if not found then return jsonb_build_object('error','live_locked');end if;
 perform 1 from fanpage_care_v1.providers where provider='groq' and model='openai/gpt-oss-20b' and enabled and data_authorized for share;
 if not found then return jsonb_build_object('error','provider_disabled');end if;
 select * into t from fanpage_director_v4.tasks where id=k and owner_id=a for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 if t.state<>'pending_review' or not (t.brief->'goals' ?| array['calendar','caption','poster','engagement','research','schedule']) then return jsonb_build_object('error','conflict');end if;
 if exists(select 1 from fanpage_director_v4.ai_runs where task_id=k) then return jsonb_build_object('error','already_attempted');end if;
 update fanpage_care_v1.monthly_budget set reserved_vnd=reserved_vnd+1000
 where month_start=mo and cap_vnd>0 and spent_vnd>=0 and reserved_vnd>=0 and spent_vnd+reserved_vnd+1000<=least(cap_vnd,150000);
 if not found then return jsonb_build_object('error','budget_hold');end if;
 insert into fanpage_director_v4.ai_runs(task_id,owner_id,month_start,reserved_vnd,state) values(k,a,mo,1000,'reserved');
 update fanpage_director_v4.tasks set result=result||'{"aiState":"reserved"}'::jsonb,updated_at=clock_timestamp() where id=k;
 return jsonb_build_object('brief',t.brief,'reserved',true);
end $$;
create function fanpage_director_v4.finish_ai(a uuid,k uuid,p jsonb) returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare t fanpage_director_v4.tasks%rowtype; x jsonb; v text; status text:='uncertain'; valid boolean:=false;
begin
 select * into t from fanpage_director_v4.tasks where id=k and owner_id=a for update;
 if not found then return jsonb_build_object('error','not_found');end if;
 perform 1 from fanpage_director_v4.ai_runs where task_id=k and owner_id=a and state='reserved' for update;
 if not found then return jsonb_build_object('error','conflict');end if;
 if t.state='pending_review' and p->>'status'='review_required' and jsonb_typeof(p->'draft'->'ideas')='array' then
  valid:=jsonb_array_length(p->'draft'->'ideas')=3 and jsonb_typeof(p->'usage'->'input')='number' and jsonb_typeof(p->'usage'->'output')='number';
  for x in select value from jsonb_array_elements(p->'draft'->'ideas') loop
   if jsonb_typeof(x) is distinct from 'object' then valid:=false;exit;end if;
   if (select array_agg(k2 order by k2) from jsonb_object_keys(x) k2) is distinct from array['caption','headline','posterBrief'] then valid:=false;exit;end if;
   foreach v in array array['headline','caption','posterBrief'] loop
    if jsonb_typeof(x->v) is distinct from 'string' or length(btrim(x->>v))<1 or length(x->>v)>(case v when 'headline' then 75 when 'caption' then 350 else 180 end) or (x->>v) ~ '[0-9@<>[:cntrl:]]' then valid:=false;end if;
   end loop;
  end loop;
 end if;
 if valid then status:='review_required';end if;
 update fanpage_director_v4.ai_runs set state=status,finished_at=clock_timestamp(),usage=case when valid then p->'usage' else null end where task_id=k;
 update fanpage_director_v4.tasks set result=result||jsonb_build_object('aiState',status)||case when valid then jsonb_build_object('aiDraft',p->'draft') else '{}'::jsonb end,updated_at=clock_timestamp() where id=k;
 -- No release/settlement from an unverified provider bill. No retries or automatic fallback.
 return jsonb_build_object('aiState',status,'reservationHeld',true);
end $$;

revoke all on all functions in schema fanpage_director_v4 from public, anon, authenticated, service_role;
