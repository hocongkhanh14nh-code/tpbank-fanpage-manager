const missingDisplay=v=>v==null||(typeof v==="string"&&/^(?:null|undefined|\s*)$/i.test(v.trim()));
// Màn "Facebook": kết nối Fanpage qua Meta OAuth (Edge Function meta-connect).
// Trình duyệt KHÔNG bao giờ nhận App Secret hay token: chỉ nhận trạng thái kết nối.
// Mọi quyền (owner/admin mới được kết nối, chọn Page, ngắt) do máy chủ kiểm tra.

const STATUS = {
  connected: ["Đang kết nối", "c-PASS"],
  expired: ["Token hết hiệu lực – cần kết nối lại", "c-FAIL"],
  error: ["Lỗi quyền/kết nối", "c-WARNING"],
  not_connected: ["Đã ngắt kết nối", "c-NONE"],
};
const CALLBACK_MESSAGES = {
  authorized: "Facebook đã cấp quyền. Chọn Fanpage bên dưới để hoàn tất.",
  denied: "Bạn đã huỷ hoặc từ chối cấp quyền trên Facebook. Chưa có gì được lưu.",
  server_not_configured: "Máy chủ chưa có META_APP_SECRET – chưa thể kết nối.",
  code_exchange_failed: "Không đổi được mã ủy quyền với Meta. Kiểm tra Redirect URI trong Facebook Login và thử lại.",
  profile_failed: "Meta không trả thông tin tài khoản. Thử kết nối lại.",
};


const fmtNumber=n=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("vi-VN"):"—";
const actualNumber=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
export function analyticsValues(report){
 const p=report?.posts,rows=p?.ok&&Array.isArray(p.records)?p.records:[],complete=!!p?.ok&&!p.has_more;
 const m=report?.page_insights?.ok&&report.page_insights.metrics?.find(x=>x.name==="page_post_engagements"&&x.period==="day");
 const series=(Array.isArray(m?.values)?m.values:[]).filter(v=>actualNumber(v.value)&&typeof v.end_time==="string"&&Number.isFinite(Date.parse(v.end_time))).sort((a,b)=>Date.parse(a.end_time)-Date.parse(b.end_time));
 const comments=complete&&rows.every(r=>actualNumber(r.comments))?rows.reduce((n,r)=>n+r.comments,0):null;
 const top=rows.filter(r=>actualNumber(r.likes)&&actualNumber(r.comments)).map(r=>({...r,score:r.likes+r.comments})).sort((a,b)=>b.score-a.score).slice(0,3);
 // These are the available daily engagement values, not unique reach and not a claim of a complete period.
 return {rows,complete,series,comments,top,engagement:series.length?series.reduce((n,v)=>n+v.value,0):null};
}
function trendChart(el,series){
 if(series.length<2)return el("div",{class:"analytics-empty",text:"Chưa có đủ điểm dữ liệu từ Meta."});
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 340 124");svg.setAttribute("role","img");svg.setAttribute("aria-label","Xu hướng tương tác theo ngày, "+series.length+" điểm");
 const max=Math.max(1,...series.map(x=>x.value)),points=series.map((v,i)=>[12+i*316/(series.length-1),108-94*v.value/max]);
 for(const y of [14,45,76,108]){const line=document.createElementNS(ns,"line");for(const [k,v] of Object.entries({x1:12,x2:328,y1:y,y2:y,stroke:"#e7e0ef","stroke-dasharray":"3 4"}))line.setAttribute(k,v);svg.append(line);}
 const poly=document.createElementNS(ns,"polyline");for(const [k,v] of Object.entries({points:points.map(p=>p.join(",")).join(" "),fill:"none",stroke:"#7926ae","stroke-width":3,"stroke-linejoin":"round","stroke-linecap":"round"}))poly.setAttribute(k,v);svg.append(poly);
 return el("div",{class:"analytics-chart"},svg,el("div",{class:"analytics-axis"},el("span",{text:series[0].end_time.slice(0,10)}),el("span",{text:series.at(-1).end_time.slice(0,10)})));
}
export function analyticsOverview(el,report,account,{isolated=false,onRead=null,busy=false}={}){
 const v=analyticsValues(report),p=report?.period,period=p?.since&&p?.until?p.since.slice(0,10)+" – "+p.until.slice(0,10):"90 ngày gần nhất";
 const tile=(label,value,icon,kind,note)=>el("div",{class:"analytics-kpi tone-"+kind},el("span",{class:"analytics-icon","aria-hidden":"true",text:icon}),el("small",{text:label}),el("strong",{text:fmtNumber(value)}),note?el("small",{class:"analytics-note",text:note}):null);
 const safeLink=raw=>{try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&["facebook.com","www.facebook.com","m.facebook.com"].includes(u.hostname)?u.href:null;}catch{return null;}};
 return el("section",{class:"premium-analytics"},el("h2",{class:"premium-page-title",text:"Thống kê FB"}),el("div",{class:"analytics-filters"},el("span",{class:"analytics-filter",text:"▦ "+period}),el("span",{class:"analytics-filter",text:"Facebook · "+(account?.page_name||"Fanpage")}),onRead?el("button",{class:"btn btn-primary",type:"button",disabled:busy,text:"Tải báo cáo 90 ngày",onclick:onRead}):null),
 isolated?el("p",{class:"hint",text:"Preview cô lập · chưa kết nối dữ liệu Meta thật."}):null,
 el("div",{class:"analytics-kpis"},tile("Lượt tiếp cận",null,"◎","purple","Chưa có dữ liệu"),tile("Tương tác",v.engagement,"♡","orange",v.series.length?v.series.length+" ngày có dữ liệu":"Chưa có dữ liệu"),tile("Bình luận",v.comments,"◌","green",v.complete?"Trên bài trong báo cáo":"Chưa đủ dữ liệu"),tile("Tin nhắn",null,"▱","purple","Chưa có dữ liệu"),tile("Tăng trưởng trang",null,"▥","purple","Chưa có dữ liệu")),
 el("div",{class:"analytics-charts"},el("section",{class:"workspace-card"},el("h3",{text:"Xu hướng tiếp cận & tương tác"}),el("p",{class:"hint",text:"Tương tác theo ngày · tiếp cận chưa có số liệu"}),trendChart(el,v.series)),el("section",{class:"workspace-card"},el("h3",{text:"Top danh mục nội dung"}),el("div",{class:"analytics-empty",text:"Chưa có dữ liệu danh mục đã xác minh."}))),
 el("section",{class:"workspace-card"},el("h3",{text:"Bài viết nổi bật"}),el("p",{class:"hint",text:"Xếp theo lượt thích + bình luận trong dữ liệu đọc được."}),v.top.length?v.top.map((x,i)=>{const url=safeLink(x.permalink_url);return el("div",{class:"analytics-post"},el("span",{class:"analytics-rank",text:String(i+1)}),el("div",{},url?el("a",{href:url,target:"_blank",rel:"noopener noreferrer",text:"Xem bài Facebook"}):el("strong",{text:"Bài Facebook"}),el("small",{text:x.created_time?.slice(0,10)||"Chưa rõ ngày"})),el("div",{class:"analytics-post-count"},el("b",{text:fmtNumber(x.likes)}),el("small",{text:"Lượt thích"})),el("div",{class:"analytics-post-count"},el("b",{text:fmtNumber(x.comments)}),el("small",{text:"Bình luận"})));}):el("div",{class:"analytics-empty",text:"Chưa đủ dữ liệu để xếp hạng."})),
 el("section",{class:"workspace-card analytics-insights"},el("h3",{text:"Thông tin nhanh"}),el("div",{class:"analytics-insight-grid"},...["Khung giờ tốt","Nội dung hiệu quả","Gợi ý tối ưu"].map(label=>el("div",{},el("strong",{text:label}),el("small",{text:"Chưa đủ dữ liệu xác minh"}))))));
}

export function createFacebookPanel({ el, api, toast, fmtDate }) {
  let root = null;
  let data = null;
  let pages = null;
  let pagesInfo = null;
  let busy = false;
  let notice = "";
  let diagnostics = null;
  let report90 = null;

  const call = (action, payload = {}) => api(action, payload);

  async function load() {
    if (!root) return;
    root.replaceChildren(el("p", { class: "empty", text: "Đang tải trạng thái kết nối Facebook…" }));
    try {
      data = await call("status");
      pages = null; pagesInfo = null;
      if (data.pending_selection && data.can_manage) await loadPages(false);
    } catch (err) {
      data = null;
      root.replaceChildren(el("div", { class: "alert alert-error", role: "alert", text: err.message }),
        el("div", { class: "row" }, el("button", { class: "btn btn-ghost", type: "button", onclick: load, text: "Thử lại" })));
      return;
    }
    render();
  }

  async function loadPages(rerender = true) {
    try {
      const r = await call("list_pages");
      pages = r.pages ?? []; pagesInfo = r;
    } catch (err) {
      pages = null; pagesInfo = null;
      if (rerender) toast(err.message); else notice = err.message;
    }
    if (rerender) render();
  }

  async function run(fn) {
    if (busy) return;
    busy = true; render();
    try { await fn(); } catch (err) { toast(err.message); } finally { busy = false; render(); }
  }

  function connect(rerequest = false) {
    run(async () => {
      const r = await call("start", { rerequest });
      if (!r.auth_url || !/^https:\/\/www\.facebook\.com\//.test(r.auth_url)) throw new Error("Máy chủ trả địa chỉ đăng nhập không hợp lệ.");
      window.location.assign(r.auth_url);
    });
  }

  function choose(page) {
    if (!confirm(`Kết nối Fanpage “${page.name}” vào Fanpage Manager?\nToken của Page được lưu mã hoá ở máy chủ, không lưu trên máy này.`)) return;
    run(async () => {
      await call("select_page", { page_id: page.id });
      toast(`Đã kết nối “${page.name}”.`);
      data = await call("status"); pages = null; pagesInfo = null;
    });
  }

  function check(acc) {
    run(async () => {
      const r = await call("check", { id: acc.id });
      toast(r.account?.connection_status === "connected" ? "Kết nối hoạt động bình thường." : (r.account?.last_error || "Kết nối có vấn đề."));
      data = await call("status");
    });
  }

  function read90Days() {
    run(async () => {
      report90 = await call("insights_90d");
      render();
    });
  }

  function readDiagnostics() {
    run(async () => {
      diagnostics = await call("read_diagnostics");
      render();
    });
  }

  function disconnect(acc) {
    if (!confirm(`Ngắt kết nối “${acc.page_name || acc.page_id}”?\nToken sẽ bị xoá khỏi máy chủ. Fanpage Manager sẽ không đọc/đăng được cho tới khi kết nối lại.`)) return;
    run(async () => {
      await call("disconnect", { id: acc.id });
      toast("Đã ngắt kết nối và xoá token.");
      data = await call("status");
    });
  }

  function accountCard(acc) {
    const [label, cls] = STATUS[acc.connection_status] ?? [acc.connection_status, "c-NONE"];
    const info = acc.page_info ?? {};
    const facts = [
      ["Page ID", acc.page_id],
      ["Người theo dõi", info.followers_count ?? "—"],
      ["Lượt thích Page", info.fan_count ?? "—"],
      ["Quyền đã cấp", (acc.granted_scopes ?? []).join(", ") || "—"],
      ["Quyền trên Page", (acc.page_tasks ?? []).join(", ") || "—"],
      ["Token hết hạn", acc.token_expires_at ? fmtDate(acc.token_expires_at) : (acc.has_token ? "Không hết hạn (Page token)" : "—")],
      ["Kiểm tra gần nhất", acc.last_checked_at ? fmtDate(acc.last_checked_at) : "—"],
    ];
    return el("div", { class: "detail fb-card" },
      el("h2", { text: acc.page_name || acc.page_id }),
      el("span", { class: `badge ${cls}`, text: label }),
      !missingDisplay(acc.last_error) ? el("div", { class: "note note-WARNING", text: acc.last_error }) : null,
      el("dl", { class: "facts" }, facts.flatMap(([k, v]) => missingDisplay(v)?[]:[el("dt", { text: k }), el("dd", { text: String(v) })])),
      el("div", { class: "row" },
        el("button", { class: "btn btn-ghost", type: "button", disabled: busy || !acc.has_token || undefined, onclick: () => check(acc), text: "Kiểm tra kết nối" }),
        el("button", { class: "btn btn-ghost", type: "button", disabled: busy || !acc.has_token || undefined, onclick: readDiagnostics, text: "Kiểm tra dữ liệu Facebook" }),
        el("button", { class: "btn btn-ghost", type: "button", disabled: busy || !acc.has_token || undefined, onclick: read90Days, text: "Báo cáo 90 ngày" }),
        data.can_manage ? el("button", { class: "btn btn-primary", type: "button", disabled: busy || undefined, onclick: () => connect(true), text: acc.has_token ? "Làm mới kết nối" : "Kết nối lại" }) : null,
        data.can_manage && acc.has_token ? el("button", { class: "btn btn-reject", type: "button", disabled: busy || undefined, onclick: () => disconnect(acc), text: "Ngắt kết nối" }) : null));
  }

  function pagePicker() {
    if (!pages) return null;
    const missing = pagesInfo?.missing_scopes ?? [];
    return el("div", { class: "detail fb-card" },
      el("h2", { text: "Chọn Fanpage" }),
      missing.length ? el("div", { class: "note note-WARNING", text: `Thiếu quyền: ${missing.join(", ")}. Có thể kết nối nhưng một số chức năng sẽ không chạy. Bấm “Cấp lại quyền” để bổ sung.` }) : null,
      pages.length === 0
        ? el("p", { class: "empty", text: "Tài khoản Facebook vừa đăng nhập không quản lý Fanpage nào cấp cho ứng dụng. Khi Facebook hỏi, hãy chọn đúng Fanpage TPBank Phú Quốc." })
        : el("div", { class: "list" }, pages.map((p) => el("button", {
          class: "item", type: "button", disabled: busy || !p.can_post || undefined, onclick: () => choose(p),
        },
          el("div", { class: "t", text: p.name }),
          el("div", { class: "m" }, el("span", { text: p.category || "" }),
            el("span", { class: `badge ${p.can_post ? "c-PASS" : "c-FAIL"}`, text: p.can_post ? "Có quyền đăng bài" : "Không có quyền đăng bài" }))))),
      el("div", { class: "row" },
        missing.length ? el("button", { class: "btn btn-ghost", type: "button", disabled: busy || undefined, onclick: () => connect(true), text: "Cấp lại quyền" }) : null));
  }

  function render() {
    if (!root || !data) return;
    const cfg = data.config ?? {};
    const active = (data.accounts ?? []).filter((a) => a.has_token || a.connection_status !== "not_connected");
    const shown = active.length ? active : (data.accounts ?? []).slice(0, 1);
    root.replaceChildren(...[
      analyticsOverview(el,report90,shown[0],{onRead:shown.some(a=>a.has_token)?read90Days:null,busy}),
      notice ? el("div", { class: "note note-WARNING", role: "status", text: notice }) : null,
      !cfg.server_secret_configured ? el("div", { class: "alert alert-error", role: "alert",
        text: "Máy chủ chưa được cấu hình App Secret của Meta (META_APP_SECRET). Chủ dự án thêm secret này trong Supabase → Edge Functions → Secrets; không gửi qua tin nhắn." }) : null,
      pagePicker(),
      report90 ? el("details", { class: "detail fb-card fb-tech" },
        el("summary", { text: "Chi tiết báo cáo 90 ngày" }),
        el("p", { text: `Từ ${report90.period?.since?.slice(0,10) ?? "—"} đến ${report90.period?.until?.slice(0,10) ?? "—"}` }),
        el("p", { text: `Bài đăng đọc được: ${report90.posts?.records?.length ?? 0}${report90.posts?.has_more ? " (chưa đầy đủ, còn trang tiếp theo)" : ""}` }),
        el("p", { text: `Thống kê tương tác theo ngày: ${report90.page_insights?.ok ? "API phản hồi" : "Chưa có dữ liệu"} · Số điểm dữ liệu: ${report90.diagnostics?.insights_values_count ?? 0}` }),
        el("p", { text: `5 bài gần nhất (không giới hạn ngày): ${report90.diagnostics?.latest_posts?.count ?? "Không đọc được"} · Bài gần nhất: ${report90.diagnostics?.latest_posts?.latest_date?.slice(0,10) ?? "Chưa rõ"}` }),
        el("p", { text: `Bài trên feed trong 90 ngày: ${report90.diagnostics?.feed_90d?.count ?? "Không đọc được"}${report90.diagnostics?.feed_90d?.has_more ? " (còn trang tiếp theo)" : ""}` }),
        report90.diagnostics?.feed_90d?.error ? el("p", { class: "alert alert-error", text: "Feed: " + report90.diagnostics.feed_90d.error.message }) : null,
        report90.diagnostics?.latest_posts?.error ? el("p", { class: "alert alert-error", text: "Bài gần nhất: " + report90.diagnostics.latest_posts.error.message }) : null,
        report90.posts?.error ? el("p", { class: "alert alert-error", text: "Bài đăng: " + report90.posts.error.message }) : null,
        report90.page_insights?.error ? el("p", { class: "note note-WARNING", text: "Insights: " + report90.page_insights.error.message }) : null,
        el("p", { class: "hint", text: "Không tính giờ vàng, reach hay lượt xem khi Meta chưa cung cấp đủ số liệu." })
      ) : null,
      diagnostics ? el("div", { class: "detail fb-card" },
        el("h2", { text: "Kiểm tra dữ liệu Facebook (chỉ đọc)" }),
        el("p", { text: `Thông tin trang: ${diagnostics.page_read?.ok ? "Thành công" : "Lỗi"} · Bài đăng: ${diagnostics.posts_read?.ok ? "Thành công" : "Lỗi"}` }),
        el("p", { text: `Người theo dõi: ${diagnostics.page_read?.followers_count ?? "Chưa có dữ liệu"} · Lượt thích: ${diagnostics.page_read?.fan_count ?? "Chưa có dữ liệu"}` }),
        diagnostics.page_read?.error ? el("p", { class: "alert alert-error", text: "Đọc thông tin trang: " + (diagnostics.page_read.error.message || "Không xác định") }) : null,
        diagnostics.posts_read?.error ? el("p", { class: "alert alert-error", text: "Đọc bài đăng: " + (diagnostics.posts_read.error.message || "Không xác định") }) : null,
        el("p", { text: `Bài đăng gần đây đọc được: ${diagnostics.posts_read?.recent_posts?.length ?? 0}` })
      ) : null,
      shown.length?el("details",{class:"fb-tech premium-connection"},el("summary",{text:"Kết nối Fanpage & quyền truy cập"}),...shown.map(accountCard)):null,
      !shown.length && !pages ? el("div", { class: "detail fb-card" },
        el("h2", { text: "Chưa kết nối Fanpage" }),
        el("p", { class: "lead", text: "Kết nối Fanpage TPBank Phú Quốc để đọc số liệu và đăng bài đã duyệt. Bạn sẽ đăng nhập trên trang của Facebook; Fanpage Manager không thấy mật khẩu của bạn." }),
        data.can_manage
          ? el("div", { class: "row" }, el("button", { class: "btn btn-primary", type: "button", disabled: busy || !cfg.server_secret_configured || undefined, onclick: () => connect(false), text: "Kết nối Facebook" }))
          : el("p", { class: "hint", text: "Chỉ Chủ sở hữu hoặc Quản trị được kết nối Fanpage." })) : null,
      el("details", { class: "fb-tech" },
        el("summary", { text: "Thông số kỹ thuật (dành cho quản trị)" }),
        el("dl", { class: "facts" }, [
          ["Meta App ID", cfg.app_id], ["Graph API", cfg.graph_version], ["Chế độ đăng nhập", cfg.login_mode],
          ["Quyền yêu cầu", (cfg.scopes ?? []).join(", ")], ["OAuth Redirect URI", cfg.redirect_uri],
          ["Deauthorize Callback URL", cfg.deauthorize_url], ["Data Deletion Request URL", cfg.data_deletion_url],
          ["Phiên bản máy chủ", data.api_version],
        ].flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { class: "mono", text: String(missingDisplay(v) ? "—" : v) })]))),
    ].filter(Boolean));
    notice = "";
  }

  return {
    mount(node) { root = node; },
    load,
    setNotice(text) { notice = text; },
    reset() { data = null; pages = null; pagesInfo = null; diagnostics = null; report90 = null; if (root) root.replaceChildren(); },
    messageFor(code) { return CALLBACK_MESSAGES[code] ?? "Kết nối Facebook chưa hoàn tất. Hãy thử lại."; },
  };
}
