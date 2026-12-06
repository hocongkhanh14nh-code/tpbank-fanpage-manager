// PDF text geometry for human review, not semantic table interpretation.
// Retain native fragments, including explicit dashes/zeroes; never fill missing cells.
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const round=n=>Math.round(n*100)/100;
export function pageGeometry(items,viewport,page){
 if(!Array.isArray(items)||items.length>6000||!Number.isInteger(page)||page<1||!finite(viewport?.width)||!finite(viewport?.height)||viewport.width<=0||viewport.height<=0||viewport.width>3000||viewport.height>3000||typeof viewport.convertToViewportPoint!=='function')throw Error('LAYOUT');
 const fragments=[];
 for(const it of items){
  if(typeof it?.str!=='string'||!it.str.trim())continue;
  if(it.str.length>1000||!Array.isArray(it.transform)||it.transform.length!==6||!it.transform.every(finite)||!finite(it.width)||!finite(it.height)||it.width<0||it.height<0)throw Error('LAYOUT');
  const t=it.transform,angle=Math.atan2(t[1],t[0]),a=viewport.convertToViewportPoint(t[4],t[5]),b=viewport.convertToViewportPoint(t[4]+Math.cos(angle)*it.width,t[5]+Math.sin(angle)*it.width);
  if(![...a,...b].every(finite)||a[0]<-5||a[0]>viewport.width+5||a[1]<-5||a[1]>viewport.height+5)throw Error('LAYOUT');
  fragments.push({text:it.str,x:round(a[0]),y:round(a[1]),endX:round(b[0]),endY:round(b[1]),height:round(Math.max(it.height,Math.hypot(t[2],t[3]),1)),angle:round(Math.atan2(b[1]-a[1],b[0]-a[0]))});
 }
 if(!fragments.length)throw Error('LAYOUT');
 const rows=[];
 for(const f of [...fragments].sort((a,b)=>a.y-b.y||a.x-b.x)){
  let r=rows[rows.length-1];
  if(!r||Math.abs(r.y-f.y)>1.5){r={y:f.y,cells:[]};rows.push(r);}
  r.cells.push(f);
 }
 for(const r of rows)r.cells.sort((a,b)=>a.x-b.x);
 return {page,width:round(viewport.width),height:round(viewport.height),fragments,rows,reviewOnly:true};
}
// A flattened PDF cannot serve as an approved restricted policy source until
// a separate verified cell-mapping workflow is available.
export function requiresStructuredReview(format,category){return format==='pdf'&&['loan_rate','loan_duration','deposit_rate','promo_rate','installment','fee'].includes(category);}
export function sourceHashMatches(a,b){return typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&a===b;}

// The operator selects original fragments. We retain the source positions rather
// than invent labels or infer missing cells. Still NOT an approved rate.
export function cellEvidence(page,selection){
 if(!page||!Array.isArray(page.fragments)||!selection||!Number.isInteger(selection.value)||!Array.isArray(selection.row)||!Array.isArray(selection.column)||!Array.isArray(selection.conditions))return null;
 const {value,row,column,conditions}=selection;
 if(row.length<1||row.length>12||column.length<1||column.length>12||conditions.length<1||conditions.length>30)return null;
 const ids=[value,...row,...column,...conditions];
 if(new Set(ids).size!==ids.length||ids.some(i=>!Number.isInteger(i)||i<0||i>=page.fragments.length))return null;
 const f=page.fragments[value];
 if(typeof f.text!=='string'||!/^\d{1,2}(?:[.,]\d{1,4})?\s*%?$/.test(f.text.trim()))return null;
 const n=Number(f.text.trim().replace('%','').replace(',','.'));
 if(!Number.isFinite(n)||n<0||n>100)return null;
 const pick=arr=>arr.map(i=>({index:i,...page.fragments[i]}));
 const out={page:page.page,value:{index:value,...f},row:pick(row),column:pick(column),conditions:pick(conditions),source_conflict:true,review_only:true};
 if(JSON.stringify(out).length>12000)return null;
 return out;
}
