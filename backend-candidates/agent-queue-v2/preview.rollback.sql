-- Run only with explicit approval; removes only the isolated Preview queue and its history.
DROP FUNCTION fanpage_agent_queue_v2_preview.cancel(uuid);
DROP FUNCTION fanpage_agent_queue_v2_preview.tick(uuid);
DROP FUNCTION fanpage_agent_queue_v2_preview.enqueue(uuid,text);
DROP TABLE fanpage_agent_queue_v2_preview.tasks;
DROP TABLE fanpage_agent_queue_v2_preview.runs;
DROP SCHEMA fanpage_agent_queue_v2_preview;
