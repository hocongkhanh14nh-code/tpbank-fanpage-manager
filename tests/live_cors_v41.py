import urllib.request,urllib.error,json,sys
base="https://dxoxpgudpuespexthacv.supabase.co/functions/v1/"
origins=["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"]
names=["fanpage-ai","meta-connect","fanpage-media","fanpage-owner-v36","fanpage-care-v37","fanpage-media-v39","fanpage-care-control-v40"]
def call(name,origin,method):
 headers={"Origin":origin,"apikey":"sb_publishable_enRGwpBkDHsGnWuizxTb0w_Tpw0g52m"}
 if method=="OPTIONS":headers.update({"Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"authorization,apikey,content-type,x-client-info"})
 else:headers["Content-Type"]="application/json"
 req=urllib.request.Request(base+name,headers=headers,method=method,data=b'{"action":"status"}' if method=="POST" else None)
 try:
  with urllib.request.urlopen(req,timeout=12) as r:return r.status,r.headers
 except urllib.error.HTTPError as e:return e.code,e.headers
for name in names:
 for origin in origins:
  status,h=call(name,origin,"OPTIONS")
  assert status in (200,204) and h.get("Access-Control-Allow-Origin")==origin,(name,origin,status,h.get("Access-Control-Allow-Origin"))
  assert "origin" in h.get("Vary","").lower(),name
  status,h=call(name,origin,"POST")
  assert status in (401,403),(name,origin,status)
 status,h=call(name,"https://example.invalid","OPTIONS")
 assert status in (200,204,403) and h.get("Access-Control-Allow-Origin") in (None,"null"),(name,status)
 status,h=call(name,"https://example.invalid","POST")
 assert status in (401,403) and h.get("Access-Control-Allow-Origin") in (None,"null"),(name,status)
 print("PASS live CORS + unauthenticated rejection:",name)

name="fanpage-publish-v43"
status,h=call(name,origins[1],"OPTIONS")
assert status in (200,204) and h.get("Access-Control-Allow-Origin")==origins[1],(name,status)
status,h=call(name,origins[1],"POST")
assert status in (401,403),(name,status)
for origin in [origins[0],origins[2],"https://example.invalid"]:
 status,h=call(name,origin,"OPTIONS")
 assert status==403 and h.get("Access-Control-Allow-Origin") in (None,"null"),(name,origin,status)
print("PASS preview-only publishing preflight origin and authentication gates")
