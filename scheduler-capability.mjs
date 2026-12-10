// Only a valid server response establishes scheduler compatibility; unknown values fail closed.
export function schedulerModeOf(r){
 if(typeof r?.settings?.auto_enabled!=="boolean"||!Array.isArray(r.items))return "unknown";
 if(r.scheduler_mode==="internal_v1")return "internal";
 if(!Object.hasOwn(r,"scheduler_mode"))return "legacy";
 return "unknown";
}
