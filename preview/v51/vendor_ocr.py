"""Vendor OCR only at build time. No lifecycle scripts, no runtime CDN."""
import base64,hashlib,io,json,pathlib,re,tarfile,urllib.parse,urllib.request,sys
root=pathlib.Path(__file__).resolve().parents[2]
lock=root/"preview/v51/ocr-vendor.lock.json"
out=root/"vendor/v51-ocr"
packages={"tesseract.js":"7.0.0","tesseract.js-core":"7.0.0","@tesseract.js-data/vie":"1.0.0","@tesseract.js-data/eng":"1.0.0"}
def fetch(url,maxsize):
    with urllib.request.urlopen(url,timeout=60) as r:
        if not r.url.startswith("https://registry.npmjs.org/"):raise RuntimeError("Unexpected registry redirect")
        data=r.read(maxsize+1)
    if len(data)>maxsize:raise RuntimeError("Vendor download too large")
    return data
expected=json.loads(lock.read_text()) if lock.is_file() else None
if expected is None and "--discover" not in sys.argv:raise RuntimeError("OCR integrity lock required")
found={}
for name,version in packages.items():
    meta=json.loads(fetch("https://registry.npmjs.org/"+urllib.parse.quote(name,safe="@")+"/"+version,1024*1024))
    dist=meta["dist"];digest=dist["integrity"]
    if meta["version"]!=version or not re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==",digest) or not dist["tarball"].startswith("https://registry.npmjs.org/"):raise RuntimeError("Bad registry metadata")
    if expected is not None and expected.get(name)!=digest:raise RuntimeError("Lock mismatch "+name)
    data=fetch(dist["tarball"],100*1024*1024)
    if "sha512-"+base64.b64encode(hashlib.sha512(data).digest()).decode()!=digest:raise RuntimeError("Integrity mismatch "+name)
    found[name]=digest
    with tarfile.open(fileobj=io.BytesIO(data),mode="r:gz") as tar:
        members={m.name:m for m in tar.getmembers() if m.isfile()}
        if name=="tesseract.js":files=[("package/dist/tesseract.min.js","tesseract.min.js"),("package/dist/worker.min.js","worker.min.js")]
        elif name=="tesseract.js-core":
            files=[(n,"core/"+n.removeprefix("package/")) for n in members if re.fullmatch(r"package/tesseract-core[A-Za-z0-9_.-]*\.(?:js|wasm)",n)]
            if not files:raise RuntimeError("Core assets missing")
        else:
            lang=name.rsplit("/",1)[1];files=[("package/4.0.0_best_int/"+lang+".traineddata.gz","lang/"+lang+".traineddata.gz")]
        files += [(n,"licenses/"+name.replace("/","_").replace("@","")+"-"+n.split("/")[-1]) for n in members if re.fullmatch(r"package/(?:LICENSE|LICENSE\.txt|LICENSE\.md|NOTICE)",n)]
        for src,dest in files:
            m=members[src]
            if m.size>30*1024*1024:raise RuntimeError("Unexpected asset size")
            target=out/dest;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(tar.extractfile(m).read())
print("OCR_VENDOR_LOCK="+json.dumps(found,sort_keys=True),flush=True)
print("OCR assets verified")
