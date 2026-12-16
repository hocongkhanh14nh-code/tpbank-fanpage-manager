// Internal schedule policy. Legacy remotely scheduled jobs are reconciled separately.
export const INTERNAL_REASON="INTERNAL_QUEUE";
export const MAX_LATE_SECONDS=15*60;
export function scheduleWindow(at,now,phase="queue"){
 if(!Number.isSafeInteger(at)||!Number.isFinite(now))return false;
 const delta=at-Math.floor(now/1000);
 return phase==="dispatch"?delta<=0&&delta>=-MAX_LATE_SECONDS:delta>=0&&delta<=75*86400;
}
export function queueChange(job){
 if(!job)return "create";
 if(job.state==="queued"&&job.reason===INTERNAL_REASON&&Number(job.attempts)===0&&!job.remote_id&&Array.isArray(job.photo_ids)&&job.photo_ids.length===0)return "update";
 return "blocked";
}
export function calendarLabel(status,scheduledAt,job,now=Date.now()){
 if(status==="published"||job?.state==="published")return "Meta đã đăng · chưa xác minh công khai";
 if(job?.state==="scheduled")return "Đã hẹn giờ Facebook";
 if(job?.state==="uncertain")return "Cần đối soát · không đăng lại";
 if(job?.state==="blocked")return "Bị chặn";
 if(job?.state==="cancelled")return "Đã hủy lịch";
 if(["reserved","sending"].includes(job?.state))return "Đang xử lý đăng";
 if(job?.state==="queued")return Date.parse(scheduledAt)<now?"Đến giờ · đang chờ xử lý":"Đã đặt lịch";
 if(status==="approved"&&scheduledAt)return Date.parse(scheduledAt)<now?"Quá giờ · chưa vào hàng đợi":"Đã duyệt · chưa vào hàng đợi";
 if(status==="scheduled")return "Đã hẹn giờ";
 return null;
}
export function directFeedBody(message,ids){
 if(typeof message!=="string"||!message.trim()||!Array.isArray(ids)||ids.length<1||ids.length>4||!ids.every(x=>typeof x==="string"&&/^\d+$/.test(x))||new Set(ids).size!==ids.length)throw Error("INVALID_IMAGES");
 return new URLSearchParams({message,published:"true",attached_media:JSON.stringify(ids.map(media_fbid=>({media_fbid})))});
}
