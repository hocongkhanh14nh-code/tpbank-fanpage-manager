"""Build-time only vendor fetch, no npm scripts, no runtime CDN. Pin package version and verify registry integrity."""
import base64, hashlib, io, json, pathlib, re, tarfile, urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[2]
VERSION="6.5.438"
LOCK=ROOT/"preview/v51/pdf-vendor.lock"
OUT=ROOT/"vendor/v51-pdf"
def fetch(url,limit):
    with urllib.request.urlopen(url,timeout=45) as r:
        if not r.url.startswith("https://registry.npmjs.org/"):raise RuntimeError("Unexpected registry redirect")
        data=r.read(limit+1)
    if len(data)>limit:raise RuntimeError("Vendor download too large")
    return data
meta=json.loads(fetch("https://registry.npmjs.org/pdfjs-dist/"+VERSION,1024*1024))
url="https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-"+VERSION+".tgz"
integrity=meta["dist"]["integrity"]
if meta["version"]!=VERSION or meta["dist"]["tarball"]!=url or not re.fullmatch(r"sha512-[A-Za-z0-9+/]{86}==",integrity):raise RuntimeError("Unexpected package metadata")
if not LOCK.is_file() or LOCK.read_text().strip()!=integrity:raise RuntimeError("Vendor lock mismatch")
blob=fetch(url,40*1024*1024)
if "sha512-"+base64.b64encode(hashlib.sha512(blob).digest()).decode()!=integrity:raise RuntimeError("Vendor integrity mismatch")
print("PDF_VENDOR_INTEGRITY="+integrity,flush=True)
OUT.mkdir(parents=True,exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(blob),mode="r:gz") as t:
    files=[("legacy/build/pdf.mjs","pdf.mjs"),("legacy/build/pdf.worker.mjs","pdf.worker.mjs"),("LICENSE","LICENSE")]
    # Copy required browser runtime resources only, never execute package scripts.
    for m in t.getmembers():
        if m.isfile() and re.fullmatch(r"package/(cmaps|standard_fonts|wasm)/[A-Za-z0-9_.-]+",m.name):
            files.append((m.name.removeprefix("package/"),m.name.removeprefix("package/")))
    for src,dest in files:
        m=t.getmember("package/"+src)
        if not m.isfile() or m.size>15*1024*1024:raise RuntimeError("Unexpected vendor member")
        target=OUT/dest;target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(t.extractfile(m).read())
print("PDF.js "+VERSION+" browser assets verified")
