import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { buildQaMigration } from './bootstrap.mjs';
import { privatePreview } from './private-preview.mjs';

const stack = process.env.QA_STACK;
const expected = 'a6679d595f75ae93050c39694283c4a84d4ac44c';
assert.equal(execFileSync('git', ['-C', 'pwa-exact', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), expected);
const values = Object.fromEntries(execFileSync('supabase', ['status', '-o', 'env'], { cwd: stack, encoding: 'utf8' })
  .split(/\r?\n/).map(line => line.match(/^([A-Z_]+)="([^"]*)"$/)).filter(Boolean).map(([, k, v]) => [k, v]));
const base = 'http://127.0.0.1:54321';
assert.equal(values.API_URL, base);
assert.equal(new URL(values.DB_URL).host, '127.0.0.1:54322');
assert.ok(values.ANON_KEY && values.SERVICE_ROLE_KEY, 'Local Auth keys are missing');

async function post(url, key, body, extra = {}) {
  const result = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
  return [result.status, await result.json()];
}
async function account(role) {
  const email = `qa-${role}@example.com`, password = randomUUID();
  const [created, user] = await post(`${base}/auth/v1/admin/users`, values.SERVICE_ROLE_KEY, { email, password, email_confirm: true });
  assert.ok([200, 201].includes(created) && user.id, `Local QA Auth create ${role}: ${created}`);
  const [signed, session] = await post(`${base}/auth/v1/token?grant_type=password`, values.ANON_KEY, { email, password });
  assert.ok(signed === 200 && session.access_token, `Local QA Auth login ${role}: ${signed}`);
  return { id: user.id, token: session.access_token, email, password };
}
const owner = await account('owner'), admin = await account('admin');
const migration = buildQaMigration('abcdefghijklmnopqrst', owner.id, admin.id);
execFileSync('psql', [values.DB_URL, '-X', '-v', 'ON_ERROR_STOP=1', '-q'], { input: migration, stdio: ['pipe', 'ignore', 'inherit'] });

const file = join(stack, 'edge', 'index.ts');
const source = readFileSync('pwa-exact/supabase/functions/fanpage-command-review-v1/index.ts', 'utf8');
mkdirSync(join(stack, 'edge'), { recursive: true });
// Only this disposable loopback stack uses plain PostgreSQL. The release source keeps TLS.
writeFileSync(file, source.replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";', '')
  .replace('npm:postgres@3.4.7', process.env.QA_POSTGRES_MODULE ? pathToFileURL(process.env.QA_POSTGRES_MODULE).href : 'npm:postgres@3.4.7')
  .replace('ssl:"require"', 'ssl:false').replace('Deno.serve(async', 'Deno.serve({hostname:"127.0.0.1",port:8899}, async'));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, SUPABASE_URL: base, SUPABASE_DB_URL: values.DB_URL, SUPABASE_ANON_KEY: values.ANON_KEY };
execFileSync('deno', ['cache', file], { env, stdio: ['ignore', 'ignore', 'inherit'], timeout: 60_000 });
const child = spawn('deno', ['run', '--cached-only', '--allow-env', '--allow-net=127.0.0.1:54321,127.0.0.1:54322,127.0.0.1:8899', file], { env, stdio: 'ignore' });
const endpoint = 'http://127.0.0.1:8899/';
const origin = 'https://tpbank-ai-fanpage-manager.netlify.app';
const call = (token, body, from = origin) => post(endpoint, values.ANON_KEY, body, { authorization: `Bearer ${token}`, origin: from });
try {
  let ready = false;
  for (let attempt = 0; attempt < 40 && !ready; attempt++) {
    ready = await fetch(endpoint, { signal: AbortSignal.timeout(750) }).then(() => true, () => false);
    if (!ready) await delay(250);
  }
  assert.ok(ready, 'Local Edge Function unavailable');
  assert.equal((await call(owner.token, { action: 'list' }, 'https://other.invalid'))[0], 403);
  assert.equal((await call(admin.token, { action: 'list' }))[0], 403);
  const [listed, list] = await call(owner.token, { action: 'list' });
  assert.equal(listed, 200, `QA Owner list failed: ${listed}`);
  assert.equal(list.enabled, true);
  const id = randomUUID();
  for (const [action, state, fields] of [['enqueue','queued',{kind:'qr_draft'}], ['process','pending_review',{}], ['accept','accepted',{}]]) {
    const [status, result] = await call(owner.token, { id, action, confirm: true, ...fields });
    assert.equal(status, 200, `QA ${action} failed: ${status}`);
    assert.equal(result.task.state, state);
    assert.equal(result.sent, false);
  }
  console.log(`PASS: ${expected} migration, real local Supabase Auth, disposable PostgreSQL, Owner lifecycle and Admin denial.`);
  if (process.env.CODESPACES === 'true') {
    assert.match(process.env.CODESPACE_NAME ?? '', /^[a-z0-9][a-z0-9-]+$/);
    assert.equal(process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN, 'app.github.dev');
    const httpsOrigin = `https://${process.env.CODESPACE_NAME}-3210.app.github.dev`;
    writeFileSync(join(stack, 'qa-accounts.json'), JSON.stringify([
      { role: 'owner', email: owner.email, password: owner.password },
      { role: 'admin', email: admin.email, password: admin.password }
    ], null, 2), { flag: 'wx', mode: 0o600 });
    const server = privatePreview({ root: 'pwa-exact', origin: httpsOrigin, commit: expected, publishableKey: values.ANON_KEY });
    server.listen(3210, '127.0.0.1');
    try {
      await once(server, 'listening');
      const proxy = 'http://127.0.0.1:3210';
      const authHeaders = { origin: httpsOrigin, apikey: values.ANON_KEY, 'content-type': 'application/json' };
      const result = await fetch(`${proxy}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: authHeaders, body: JSON.stringify({ email: owner.email, password: owner.password }),
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(result.status, 200, 'QA proxy Owner sign-in must work with the browser headers');
      const session = await result.json();
      assert.ok(session.access_token, 'QA proxy returned no Owner session');
      const [review] = await post(`${proxy}/functions/v1/fanpage-command-review-v1`, values.ANON_KEY, { action: 'list' },
        { origin: httpsOrigin, authorization: `Bearer ${session.access_token}` });
      assert.equal(review, 200, 'QA proxy Owner review must work before the preview is announced');
      console.log(`Private QA ready at ${httpsOrigin}`);
      if (process.env.GITHUB_TOKEN) {
        // Only send the Codespace token to its exact GitHub HTTPS host.
        const headers = { 'X-Github-Token': process.env.GITHUB_TOKEN };
        try {
          const checked = await fetch(httpsOrigin + '/build-info.json', {
            headers, redirect: 'manual', signal: AbortSignal.timeout(10000),
          });
          if (checked.status === 200 && (await checked.json()).commit === expected) {
            const signed = await fetch(httpsOrigin + '/auth/v1/token?grant_type=password', {
              headers: { ...headers, ...authHeaders, 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors' }, method: 'POST', redirect: 'manual',
              body: JSON.stringify({ email: owner.email, password: owner.password }),
              signal: AbortSignal.timeout(10000),
            });
            console.log('Forwarded HTTPS exact SHA verified. Owner sign-in HTTP ' + signed.status);
          } else {
            console.log('Forwarded HTTPS build check returned HTTP ' + checked.status);
          }
        } catch (error) {
          console.log('Forwarded HTTPS probe failed (' + error.name + ').');
        }
      }
      await new Promise(resolve => {
        const duration = setTimeout(resolve, 30 * 60_000);
        for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { clearTimeout(duration); resolve(); });
      });
    } finally {
      server.close();
    }
  }
} finally { child.kill(); }
