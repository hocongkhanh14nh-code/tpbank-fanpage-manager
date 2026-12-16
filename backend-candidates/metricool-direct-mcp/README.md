# Metricool Direct MCP — isolated prototype, not runtime integration

Owner approved a read-only Preview, maximum 15 Netlify credits, no live post and no Production. Follow-up: use main, no test branch. Parent: 01a0c04781b5632ce22ef36777a7f4786dd411f7. This candidate does not change the existing application or deployment configuration and is not referenced by main until release triggers are verified.

Node 22: run `node --test backend-candidates/metricool-direct-mcp/*.test.mjs`. Four source/test blobs are byte-identical to the locally tested lab; 41 mock tests passed on 2026-12-17 ICT. No live OAuth or mobile/full regression test has been performed.

The OAuth prototype is server-side only, uses a mock store, and performs initialize/tools/list only; it must not be imported by a browser or used with a real owner session until a trusted server-side authorization adapter, HTTPS callback, atomic state consumption, temporary encrypted token handling, read-only scope enforcement, maintained MCP transport/SDK and destination verification are implemented and tested. The policy mock blocks all live dispatch. No secrets or customer data included. No scheduler or care module changes.

Release blocker: GitHub webhook settings and Netlify branch/deploy settings could not be verified through the connected read tools; do not move main solely on the assumption that [skip netlify] covers all triggers. No new branch, PR, or deploy. A single draft Preview must use a fixed allowed HTTPS origin and not publish Production. No access to a draft-deploy operation through current connector. Do not open real OAuth without a verified callback and server-side ownership checks.

Provider boundary: Metricool supports MCP for AI clients on any plan and API for programmatic custom integrations on Advanced/Custom. No provider reply yet about unattended scheduler. Do not implement an MCP-as-API bypass or enable scheduler writes before official confirmation. Sources:
- https://help.metricool.com/how-to-connect-metricools-mcp-eqp9h
- https://help.metricool.com/mcp-vs-api-access-what-is-the-difference-5y3ib
- https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/
