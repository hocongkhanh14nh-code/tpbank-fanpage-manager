BEGIN;
CREATE TEMP TABLE branch_doc_fixture (LIKE fanpage_care_v52_preview.branch_documents INCLUDING ALL) ON COMMIT DROP;
INSERT INTO pg_temp.branch_doc_fixture(family_id,version,title,format,category,visibility,content,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by) VALUES('00000000-0000-4000-8000-000000000001',1,'Synthetic internal','docx','deposit','internal_reference','Synthetic product text',repeat('a',64),repeat('b',64),'client_office',current_date,current_date+30,'00000000-0000-4000-8000-000000000002');
DO $$ BEGIN
 BEGIN INSERT INTO pg_temp.branch_doc_fixture(family_id,version,title,format,category,visibility,content,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by) SELECT gen_random_uuid(),1,title,format,category,visibility,content,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by FROM pg_temp.branch_doc_fixture LIMIT 1;RAISE EXCEPTION 'duplicate accepted';EXCEPTION WHEN unique_violation THEN NULL;END;
 UPDATE pg_temp.branch_doc_fixture SET state='superseded' WHERE version=1;
 INSERT INTO pg_temp.branch_doc_fixture(family_id,version,title,format,category,visibility,content,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by) SELECT family_id,2,title,format,category,visibility,'Synthetic revised text',repeat('c',64),original_hash,extraction_origin,valid_from,valid_until,created_by FROM pg_temp.branch_doc_fixture WHERE version=1;
 IF (SELECT count(*) FROM pg_temp.branch_doc_fixture WHERE state='active')<>1 OR (SELECT count(*) FROM pg_temp.branch_doc_fixture)<>2 THEN RAISE EXCEPTION 'version preservation';END IF;
 UPDATE pg_temp.branch_doc_fixture SET state='revoked' WHERE version=2;
 IF (SELECT count(*) FROM pg_temp.branch_doc_fixture WHERE state='active')<>0 OR (SELECT count(*) FROM pg_temp.branch_doc_fixture)<>2 THEN RAISE EXCEPTION 'revocation';END IF;
END $$;
ROLLBACK;
SELECT 'PASS' result,3 AS grouped_checks;