import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../customer-service-v1/'+name,import.meta.url),'utf8');
async function runHubTests(html,js,lib,ops){
 let assertions=0; const check=(condition,label)=>{if(!condition)throw Error(label);assertions++;};
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.events={};this.hidden=false;this.disabled=false;this.checked=false;this.value='';this.className='';this._text='';}
  set textContent(v){this._text=String(v??'');this.children=[];} get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
  append(...x){this.children.push(...x);} prepend(...x){this.children.unshift(...x);} insertBefore(x,b){const i=this.children.indexOf(b);if(i<0)throw Error('insertBefore');this.children.splice(i,0,x);}
  replaceChildren(...x){this.children=x;this._text='';}setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,v){(this.events[k]??=[]).push(v);}async fire(k){for(const cb of this.events[k]??[])await cb();}
  checkValidity(){return true;}querySelectorAll(sel){const out=[];const walk=n=>{for(const c of n.children){if(sel==='.kb-card'&&c.className==='kb-card'||sel==='button'&&c.tagName==='button'||sel==='input[type=date]'&&c.tagName==='input'&&c.type==='date')out.push(c);walk(c);}};walk(this);return out;}querySelector(s){return this.querySelectorAll(s)[0]??null;}
 }
 const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 check(Object.keys(ids).length===[...html.matchAll(/\bid="([^"]+)"/g)].length,'IDs unique');
 for(const m of js.matchAll(/\bel\('([^']+)'\)/g))check(!!ids[m[1]],'missing ID '+m[1]);
 ids['library-state'].value='all';ids['library-group'].value='all';ids['retrieve-query'].value='QR';ids['route-query'].value='QR là gì?';
 const tabs=['library','review','sources','tools'].map(hubTab=>Object.assign(new Element('button'),{dataset:{hubTab}}));
 const states=['all','ready','pending','held','closed'].map(libraryState=>Object.assign(new Element('button'),{dataset:{libraryState}}));
 const document={visibilityState:'visible',activeElement:null,querySelector:()=>null,getElementById:id=>ids[id]??null,createElement:t=>new Element(t),querySelectorAll:s=>s==='[data-hub-tab]'?tabs:s==='[data-library-state]'?states:s==='#rows button,#sources button,#batch-review button'?['rows','sources','batch-review'].flatMap(id=>ids[id].querySelectorAll('button')):[]};
 let signed=false,online=true,touches=0;const token={access_token:'synthetic'};let requests=[];const future=new Date(Date.now()+86400000).toISOString();
 const sources=[{id:'qr-product',question:'QR',url:'https://tpb.vn/qr'},{id:'softpos-product',question:'SoftPOS',url:'https://tpb.vn/softpos'},{id:'account-shopname',question:'Shopname',url:'https://tpb.vn/shop'},{id:'other-shop',question:'Shopname',url:'https://tpb.vn/shop2'}];
 const mk=(id,question,source,status,extra={})=>({id,question,source_url:source,source_hash:'fixture-'+id,version:1,category:'faq',answer:'Dữ liệu giả lập',status,is_latest:true,draft_eligible:status==='approved',valid_until:future,...extra});
 const rows=[mk('a','QR','https://tpb.vn/qr','approved'),mk('b','SoftPOS','https://tpb.vn/softpos','pending'),mk('c','Shopname','https://tpb.vn/shop','pending'),mk('old','Shopname cũ','https://tpb.vn/shop','pending',{is_latest:false})];
 const fetch=async (_url,options)=>{const p=JSON.parse(options.body);requests.push(p);let d={};if(p.action==='list')d={rows,sources};else if(p.action==='batch_approve')d={count:p.items.length,sent:false};else if(p.action==='retrieve')d={rows:[rows[0]]};else if(p.action==='route')d={sent:false,external_calls:0,review_required:true,route:'review',reason:'knowledge_gap'};else throw Error('Unexpected mocked action '+p.action);return{ok:true,status:200,json:async()=>d};};
 const library=new Function(lib.replace(/\bexport /g,'')+';return {groups,productGroup,reviewState,matches,counts,stateLabels,visibleBatch,groupSources,expirySummary,fold};')();
 const operational=new Function(ops.replace(/\bexport /g,'')+';return {snapshotKey,buildResearchQueue,safeJournalEntry,canRefresh};')();
 const navigator={get onLine(){return online;}};const window={confirm:()=>true,addEventListener:()=>{},scrollTo:()=>{}};
 const bindings={...library,...operational,document,window,navigator,location:{origin:'https://mock.invalid'},confirm:()=>true,request:fetch,isLab:false,AbortSignal:{timeout:()=>undefined},CONFIG:{supabaseUrl:'https://mock.invalid',publishableKey:'synthetic'},allowedOrigin:()=>true,isProduction:()=>false,endpoint:x=>x,renderEnvironment:()=>{},getSession:()=>signed?token:null,requireSession:()=>{if(!signed)throw Error('session');touches++;return token;},clearSession:()=>{signed=false;},login:async()=>{signed=true;}};
 const app=new Function(...Object.keys(bindings),js.replace(/^import .*;\s*$/gm,'')+';return {load,showSession,setHubTab,updateLibrary,networkState,getItems:()=>batchItems};')(...Object.values(bindings));
 signed=true;app.showSession();await app.load();check(ids['count-all'].textContent==='3','current count: '+ids['notice'].textContent+' / '+ids['count-all'].textContent);check(ids['count-pending'].textContent==='2','pending count');check(ids['hub-pending'].textContent==='2','tab badge');check(ids['sources'].children.length===3,'group sources');check(ids['sources'].children[2].children.length===3,'distinct source IDs retained');check(ids['batch-review'].hidden,'review hidden in library');
 app.setHubTab('review');check(!ids['batch-review'].hidden,'review panel visible');check(ids['library-state'].value==='pending','review filter');await ids['select-pending'].fire('click');check(app.getItems().filter(x=>x.select.checked).length===2,'select visible pending only');
 ids['library-search'].value='softpos';app.updateLibrary();check(app.getItems().filter(x=>x.select.checked).length===1,'hidden item deselected');ids['batch-until'].value='2026-12-09';await ids['batch-approve'].fire('click');const batch=requests.find(p=>p.action==='batch_approve');check(batch?.items.length===1&&batch.items[0].id==='b','hidden item excluded from payload');check(batch.confirm===true&&batch.validUntil.endsWith('+07:00'),'approval contract unchanged');
 app.setHubTab('sources');check(!ids['hub-sources'].hidden&&ids['hub-library'].hidden,'sources tab');app.setHubTab('tools');check(!ids['hub-tools'].hidden&&ids['hub-sources'].hidden,'tools tab');await ids['retrieve'].fire('click');check(ids['results'].textContent.includes('QR'),'retrieve');await ids['route-run'].fire('click');check(ids['route-result'].textContent.includes('Không gửi tin'),'route guard');
 const priorTouches=touches;ids['hub-sync'].checked=true;await app.load(undefined,undefined,true);check(touches===priorTouches,'automatic refresh must not extend idle session');ids['hub-sync'].checked=false;
 const before=requests.length;online=false;app.networkState();await app.load();check(!ids['hub-network'].hidden&&requests.length===before,'offline no network request');online=true;signed=false;app.showSession();check(ids['library-workspace'].hidden&&ids['sources'].children.length===0,'logout clears data');
 check(ids['hub-journal'].textContent.includes('Chưa có thao tác'),'journal cleared after logout');check(!requests.some(p=>['draft','propose','feedback'].includes(p.action)),'no live AI or writes beyond mocked approval');
 return {assertions,requests:requests.map(p=>p.action)};
}
for(const entry of ['knowledge.html','knowledge-v2-preview.html'])console.log(entry,await runHubTests(read(entry),read('knowledge.mjs'),read('knowledge-library.mjs'),read('knowledge-operations.mjs')));
