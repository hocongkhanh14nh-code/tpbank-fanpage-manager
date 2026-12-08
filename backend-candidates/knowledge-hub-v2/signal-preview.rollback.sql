-- Remove ONLY this scope's advisory signals. Never remove knowledge or research data.
begin;
alter publication supabase_realtime drop table knowledge_hub_v2_preview_signal.change_signal;
drop trigger if exists knowledge_hub_v2_signal on fanpage_care_v52_preview.knowledge;
drop trigger if exists knowledge_hub_v2_research_signal on fanpage_care_v52_preview.research_queue;
drop table knowledge_hub_v2_preview_signal.change_signal;
drop function knowledge_hub_v2_preview_signal.signal_change();
drop function knowledge_hub_v2_preview_signal.can_receive();
drop schema knowledge_hub_v2_preview_signal;
commit;
