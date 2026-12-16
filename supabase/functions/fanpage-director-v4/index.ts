import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {generatePublicIdeas} from "./groq-public.mjs";

const url = Deno.env.get("SUPABASE_URL");
const qaOrigin = "https://pwa-command-qa--tpbank-ai-fanpage-manager.netlify.app";
const qaProject = Deno.env.get("COMMAND_REVIEW_QA_PROJECT_REF");
const isolatedQa = qaProject && /^[a-z]{20}$/.test(qaProject)
  && !["dxoxpgudpuespexthacv", "viexnmacvbxfczdkswlj"].includes(qaProject)
  && url === `https://${qaProject}.supabase.co`;
const origin = qaProject ? (isolatedQa ? qaOrigin : null) : "https://tpbank-ai-fanpage-manager.netlify.app";
const dbUrl = Deno.env.get("SUPABASE_DB_URL");
const key = Deno.env.get("SUPABASE_ANON_KEY") ??
  (() => { try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default; } catch { return null; } })();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actions = ["list","prepare","accept","cancel","import_analytics","enrich"];
let db: ReturnType<typeof postgres> | undefined;
const errors: Record<string, [number, string]> = {
  forbidden: [403, "Chỉ Owner đang hoạt động."],
  invalid: [400, "Yêu cầu không hợp lệ."],
  not_found: [404, "Không tìm thấy tác vụ."],
  disabled: [409, "Hàng đợi đang tắt."],
  live_locked: [409, "Kiểm tra lại cấu hình gửi trực tiếp."],
  source_unavailable: [409, "Chưa có nguồn QR công khai đủ điều kiện."],
  source_changed: [409, "Nguồn đã thay đổi. Hủy tác vụ và tạo lại từ nguồn mới."],
  daily_limit: [429, "Đã đạt giới hạn tác vụ trong ngày."],
  conflict: [409, "Trạng thái tác vụ đã thay đổi."],
  duplicate_pending: [409, "Đã có nhiệm vụ tương tự chờ duyệt. Tải nhiệm vụ để đối soát."],
  provider_disabled: [409,"Groq chưa được phép dùng cho tác vụ này."],
  already_attempted: [409,"Tác vụ đã có lần gọi AI. Không tự gọi lại."],
  budget_hold: [429,"Ngân sách dự phòng không đủ hoặc chưa được thiết lập."],
};

Deno.serve(async req => {
  const allowed = origin !== null && req.headers.get("origin") === origin;
  const headers = {
    "Access-Control-Allow-Origin": allowed && origin ? origin : "null",
    "Access-Control-Allow-Headers": "authorization,apikey,content-type",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    Vary: "Origin",
  };
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers });
  if (!allowed) return reply(403, {error: "Nguồn truy cập chưa được cấp phép."});
  if (req.method === "OPTIONS") return new Response(null, {status: 204, headers});
  if (req.method !== "POST") return reply(405, {error: "Chỉ hỗ trợ POST."});
  const authorization = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return reply(401, {error: "Cần đăng nhập."});
  if (!url || !key || !dbUrl) return reply(503, {error: "Hàng đợi chưa sẵn sàng."});
  try {
    const reader = req.body?.getReader();
    if (!reader) return reply(400, {error: "Thiếu yêu cầu."});
    const decoder = new TextDecoder("utf-8", {fatal: true});
    let bytes = 0;
    let raw = "";
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 2048) {
          await reader.cancel();
          return reply(413, {error: "Yêu cầu quá lớn."});
        }
        raw += decoder.decode(value, {stream: true});
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400, {error: "Yêu cầu không hợp lệ."}); }
    if (!body || !actions.includes(body.action)) return reply(400, {error: "Hành động không hợp lệ."});
    if (Array.isArray(body)) return reply(400, {error:"Yêu cầu không hợp lệ."});
    const fields = Object.keys(body).length;
    const valid = body.action === "list" ? fields === 1 :
      body.action === "import_analytics" ? fields===3 && body.confirm===true && body.brief && typeof body.brief==="object" && !Array.isArray(body.brief) :
      typeof body.id === "string" && uuid.test(body.id) && body.confirm === true
        && (body.action === "prepare" ? fields === 4 && body.brief && typeof body.brief === "object" && !Array.isArray(body.brief) : fields === 3 && body.brief === undefined);
    if (!valid) return reply(400, {error: "Yêu cầu không hợp lệ."});
    const auth = await fetch(url + "/auth/v1/user", {
      headers: {apikey:key, authorization}, redirect:"error", signal:AbortSignal.timeout(7500),
    });
    if (!auth.ok) return reply(auth.status === 401 || auth.status === 403 ? 401 : 503, {error: "Chưa xác nhận được phiên."});
    const actor = (await auth.json())?.id;
    if (typeof actor !== "string" || !uuid.test(actor)) return reply(401, {error: "Phiên không hợp lệ."});
    db ??= postgres(dbUrl, {ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
    if(body.action==="enrich"){
      // Separate key and runtime authorization: no shared customer-care key, no price verification.
      const groqKey=Deno.env.get("DIRECTOR_GROQ_KEY");
      if(Deno.env.get("DIRECTOR_GROQ_FREE_OR_CAPPED_AUTHORIZED")!=="true"||!groqKey||!(/^[A-Za-z0-9_.-]{10,512}$/.test(groqKey)))return reply(409,{error:"Chưa cấu hình key Groq riêng và giới hạn sử dụng."});
      const reserved=await db.begin(async tx=>{
        await tx`set local statement_timeout='8s'`;
        const [row]=await tx`select fanpage_director_v4.reserve_ai(${actor}::uuid,${body.id}::uuid) as result`;
        return row.result;
      });
      if(reserved.error){const [status,error]=errors[reserved.error]??[409,"Chưa sẵn sàng."];return reply(status,{error,code:reserved.error});}
      const generated=await generatePublicIdeas({brief:reserved.brief,key:groqKey});
      const finished=await db.begin(async tx=>{
        await tx`set local statement_timeout='8s'`;
        const [row]=await tx`select fanpage_director_v4.finish_ai(${actor}::uuid,${body.id}::uuid,${JSON.stringify(generated)}::jsonb) as result`;
        return row.result;
      });
      if(finished.error)return reply(409,{error:"Chưa xác nhận kết quả AI. Tải lại nhiệm vụ; không gọi lại."});
      return reply(200,{...finished,scope:"director_v4_internal",sent:false,dispatched:false});
    }
    const result = await db.begin(async tx => {
      await tx`set local statement_timeout='8s'`;
      const [row] = await tx`select fanpage_director_v4.request(${actor}::uuid,${body.action}::text,${body.id??null}::uuid,${body.brief===undefined?null:JSON.stringify(body.brief)}::jsonb) as result`;
      return row.result;
    });
    if (result.error) {
      const [status, error] = errors[result.error] ?? [409, "Hàng đợi chưa sẵn sàng."];
      return reply(status, {error, code:result.error});
    }
    return reply(200, {...result, scope:"director_v4_internal", sent:false, dispatched:false});
  } catch { return reply(503, {error: "Hàng đợi chưa sẵn sàng. Hãy tải lại trạng thái."}); }
});
