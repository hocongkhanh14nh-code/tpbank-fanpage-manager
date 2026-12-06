export const expected=Object.freeze({"SKILL.md":"8366ef5c27189c89cc30877ec2444c9effb6621789ba9caf9f359cd56be92c18","references/meta-qa-checklist.md":"c35aa0a6f218e008c967a1c67dec88de664f3c1be61c794c247a13f0b2a26662","README.md":"2cf38e8f362860c04a5c0f840b9cb1b457e1a57b5929091fc364c332f3fcd871"});
export function canRead(member){return member?.is_active===true&&["owner","admin","editor"].includes(member.role);}
export async function verifiedFiles(rows,pins=expected){
 if(!Array.isArray(rows)||rows.length!==Object.keys(pins).length)return null;
 const result=[];
 for(const [name,pin] of Object.entries(pins)){
  const list=rows.filter(x=>x.filename===name);
  if(list.length!==1)return null;const f=list[0];
  if(f.version!=="1.3"||typeof f.content!=="string"||!f.content||f.content.length>50000||f.sha256!==pin||!f.approved_at)return null;
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(f.content))),x=>x.toString(16).padStart(2,"0")).join("");
  if(hash!==pin)return null;result.push({filename:name,version:f.version,content:f.content,sha256:hash});
 }
 return result;
}
