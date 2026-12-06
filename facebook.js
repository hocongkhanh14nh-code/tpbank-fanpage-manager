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
      notice ? el("div", { class: "note note-WARNING", role: "status", text: notice }) : null,
      !cfg.server_secret_configured ? el("div", { class: "alert alert-error", role: "alert",
        text: "Máy chủ chưa được cấu hình App Secret của Meta (META_APP_SECRET). Chủ dự án thêm secret này trong Supabase → Edge Functions → Secrets; không gửi qua tin nhắn." }) : null,
      pagePicker(),
      report90 ? el("div", { class: "detail fb-card" },
        el("h2", { text: "Báo cáo Facebook 90 ngày (chỉ đọc)" }),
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
      ...shown.map(accountCard),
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
