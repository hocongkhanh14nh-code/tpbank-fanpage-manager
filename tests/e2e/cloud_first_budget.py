"""Run real shared ledger against disposable local PostgreSQL only; no provider traffic."""
import os, subprocess
import local_stack as qa
qa.ENV=qa.status_env(os.environ['QA_SUPABASE_DIR'])
assert qa.sql("select count(*) from pg_namespace where nspname in ('fanpage','fanpage_care_v1');")=='0'
qa.sql((qa.HARNESS/'tests/e2e/cloud_first_budget_schema.sql').read_text())
env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','DENO_DIR','TMPDIR','SSL_CERT_FILE')}
env['QA_LOCAL_DB']=qa.ENV['DB_URL']
script=str(qa.HARNESS/'tests/e2e/cloud_first_budget.ts')
subprocess.run(['deno','cache',script],check=True,env=env)
subprocess.run(['deno','run','--cached-only','--no-check','--allow-env=QA_LOCAL_DB','--allow-net=127.0.0.1:54322',script],check=True,env=env)
