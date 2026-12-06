import {liveRiskPanel,fold} from "./v51-tools.js";
// Màn "Lịch đăng": xem bài theo ngày, kéo-thả đổi ngày đăng dự kiến, sửa bài, lưu trữ / khôi phục.
// Mọi thay đổi đều đi qua Edge Function fanpage-ai (quyền và chốt chặn do máy chủ quyết định).
// Ngày giờ ở đây CHỈ là dự kiến: bài chỉ được đăng sau khi được duyệt trong màn "Duyệt bài".
// Chỉ dùng textContent / thuộc tính an toàn, không chèn HTML từ dữ liệu.

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MOVABLE = ["idea", "draft", "pending_approval", "approved", "rejected"]; // khớp reschedule_content của máy chủ
const EDITABLE = MOVABLE;                                                      // sửa chữ: không áp dụng cho bài đã hẹn giờ/đã đăng/lưu trữ
const ARCHIVABLE = ["idea", "draft", "rejected"];                              // khớp archive_content của máy chủ
const DEFAULT_TIME = "19:30";
const TITLE_MAX = 200;
const BODY_MAX = 8000;

export function createCalendar(deps) {
  const { el, api, config, toast, toastAction, complianceOf, str, statusLabels, canEdit, openInReview, renderCalendarImages, calendarImageCount, calendarMediaEditor, isolatedPreview=false } = deps;
  const TZ = config.timeZone;
  const OFFSET = config.utcOffset || "+07:00";
  const TARGET = Number(config.weeklyTarget) || 5;

  const partsFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  function vn(value) {
    const d = value instanceof Date ? value : new Date(value);
    const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
    return { key: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
  }
  const keyUTC = (key) => { const [y, m, d] = key.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  function addDays(key, n) {
    const t = new Date(keyUTC(key) + n * 86400000);
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
  }
  const dowOf = (key) => (new Date(keyUTC(key)).getUTCDay() + 6) % 7; // T2 = 0
  const mondayOf = (key) => addDays(key, -dowOf(key));
  const isoFor = (key, hm) => new Date(`${key}T${hm}:00${OFFSET}`).toISOString();
  const dm = (key) => { const [, m, d] = key.split("-"); return `${d}/${m}`; };
  const todayKey = () => vn(new Date()).key;

  const cal = { items: [], loading: false, error: "", startKey: null, weeks: 3, showArchived: false, editingId: null, loaded: false };
  let dragId = null;
  const moving=new Set();
  const expected=item=>isolatedPreview?{expected_updated_at:item.updated_at}:{};
  let root = null;
  let drawerHost = null;
  let gridHost = null;
  let toolbarHost = null;
  let lastFocus = null;

  const find = (id) => cal.items.find((i) => i.id === id);
  function merge(updated) {
    if (!updated?.id) return;
    const i = cal.items.findIndex((x) => x.id === updated.id);
    if (i >= 0) cal.items[i] = { ...cal.items[i], ...updated };
  }
  const titleOf = (item) => str(item.title) || "(Chưa có tiêu đề)";

  /* ---------- Dựng khung ---------- */
  function mount(container) {
    toolbarHost = el("div", { class: "cal-toolbar", role: "toolbar", "aria-label": "Điều hướng lịch" });
    gridHost = el("div", { class: "cal-grid", id: "cal-grid" });
    drawerHost = el("div", { class: "cal-drawer-host", id: "cal-drawer-host", hidden: true });
    root = el("section", { class: "cal", "aria-label": "Lịch đăng" },
      fold(el,"Hướng dẫn lịch",el("p", { class: "cal-hint", text: "Kéo thẻ bài sang ngày khác để đổi ngày đăng dự kiến, hoặc bấm vào bài để sửa. Ngày giờ chỉ là dự kiến: bài chỉ được đăng sau khi được duyệt." })),
      toolbarHost, gridHost, drawerHost);
    container.replaceChildren(root);
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && cal.editingId) requestClose(); });
  }

  function reset() {
    cal.items = []; cal.loading = false; cal.error = ""; cal.startKey = null; cal.editingId = null; cal.loaded = false;
    if (drawerHost) { drawerHost.replaceChildren(); drawerHost.hidden = true; }
    if (gridHost) gridHost.replaceChildren();
  }

  async function load() {
    if (!root) return;
    if (!cal.startKey) cal.startKey = mondayOf(todayKey());
    cal.loading = true; cal.error = "";
    render();
    try {
      const res = await api("list_content", {});
      cal.items = Array.isArray(res.items) ? res.items : [];
      cal.loaded = true;
    } catch (err) {
      if (err.status === 401) return;
      cal.error = err.message;
    }
    cal.loading = false;
    if (cal.editingId && !find(cal.editingId)) cal.editingId = null;
    render();
  }

  /* ---------- Vẽ lịch ---------- */
  function visibleItems() {
    return cal.items.filter((i) => cal.showArchived || i.status !== "archived");
  }

  function renderToolbar() {
    const first = cal.startKey, last = addDays(first, cal.weeks * 7 - 1);
    const prev = el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-nav": "prev", "aria-label": "Tuần trước", text: "‹ Tuần trước", onclick: () => { cal.startKey = addDays(cal.startKey, -7); render(); } });
    const todayBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-nav": "today", text: "Hôm nay", onclick: () => { cal.startKey = mondayOf(todayKey()); render(); } });
    const next = el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-nav": "next", "aria-label": "Tuần sau", text: "Tuần sau ›", onclick: () => { cal.startKey = addDays(cal.startKey, 7); render(); } });
    const arch = el("input", { type: "checkbox", id: "cal-show-archived", onchange: (ev) => { cal.showArchived = ev.target.checked; render(); } });
    arch.checked = cal.showArchived;
    toolbarHost.replaceChildren(
      prev, todayBtn, next,
      el("span", { class: "cal-range", id: "cal-range", text: `${dm(first)} – ${dm(last)}/${last.slice(0, 4)}` }),
      el("div", { class: "spacer" }),
      el("label", { class: "cal-check", for: "cal-show-archived" }, arch, " Hiện bài đã lưu trữ"),
      el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-nav": "reload", text: "Tải lại", onclick: () => load() }));
  }

  function badge(cls, text) { return el("span", { class: `badge ${cls}`, text }); }

  function renderCard(item) {
    const c = complianceOf(item);
    const sch = item.scheduled_at ? vn(item.scheduled_at) : null;
    const movable = canEdit() && MOVABLE.includes(item.status);
    // Không dùng <button> làm vùng kéo: Firefox không bắt đầu kéo-thả từ nút nằm trong phần tử draggable.
    const open = el("div", {
      class: "cc-open", role: "button", tabindex: "0", "data-open": item.id,
      "aria-label": `${titleOf(item)}${sch ? `, ${dm(sch.key)} lúc ${sch.hm}` : ", chưa hẹn ngày"}. Bấm để xem hoặc sửa.`,
      onclick: () => openEditor(item.id),
      onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openEditor(item.id); } },
    },
    el("span", { class: "cc-top" },
      el("span", { class: sch ? "cc-time" : "cc-time cc-none", text: sch ? sch.hm : "--:--" }),
      item.content_type === "reel_script" ? el("span", { class: "cc-tag", text: "Reel" }) : null),
    el("span", { class: "cc-title", text: titleOf(item) }),
    el("span", { class: "cc-meta" }, badge(`st-${item.status}`, statusLabels[item.status] || item.status), badge(`c-${c.level}`, c.level === "NONE" ? "Chưa KT" : c.level)));
    const node = el("article", { class: `cal-card${item.status === "archived" ? " is-archived" : ""}${movable ? "" : " is-locked"}`, "data-id": item.id, draggable: movable ? "true" : undefined }, open);
    if (movable && sch) {
      node.append(el("div", { class: "cc-move" },
        el("button", { class: "cc-step", type: "button", "data-step": "-1", "aria-label": `Lùi 1 ngày: ${titleOf(item)}`, text: "← 1 ngày", onclick: () => moveItem(item.id, addDays(sch.key, -1)) }),
        el("button", { class: "cc-step", type: "button", "data-step": "1", "aria-label": `Tiến 1 ngày: ${titleOf(item)}`, text: "1 ngày →", onclick: () => moveItem(item.id, addDays(sch.key, 1)) })));
    }
    if (movable) {
      node.addEventListener("dragstart", (ev) => {
        dragId = item.id;
        ev.dataTransfer.setData("text/plain", item.id);
        ev.dataTransfer.effectAllowed = "move";
        node.classList.add("dragging");
        gridHost.classList.add("is-dragging");
      });
      node.addEventListener("dragend", () => {
        dragId = null;
        node.classList.remove("dragging");
        gridHost.classList.remove("is-dragging");
        gridHost.querySelectorAll(".drop-ok").forEach((x) => x.classList.remove("drop-ok"));
      });
    }
    return node;
  }

  function wireDrop(zone, targetKey, allowed) {
    zone.addEventListener("dragover", (ev) => {
      if (!dragId || !allowed) return;
      ev.preventDefault(); ev.dataTransfer.dropEffect = "move";
      zone.classList.add("drop-ok");
    });
    zone.addEventListener("dragleave", (ev) => { if (!zone.contains(ev.relatedTarget)) zone.classList.remove("drop-ok"); });
    zone.addEventListener("drop", (ev) => {
      if (!dragId || !allowed) return;
      ev.preventDefault();
      zone.classList.remove("drop-ok");
      const id = dragId; dragId = null;
      moveItem(id, targetKey);
    });
  }

  function render({keepEditor=false}={}) {
    if (!root) return;
    if (!cal.startKey) cal.startKey = mondayOf(todayKey());
    renderToolbar();
    if (cal.loading && !cal.loaded) { gridHost.replaceChildren(el("p", { class: "empty", text: "Đang tải lịch…" })); renderEditor(); return; }
    if (cal.error) {
      gridHost.replaceChildren(el("div", { class: "alert alert-error", role: "alert", text: cal.error }),
        el("button", { class: "btn btn-ghost", type: "button", onclick: () => load(), text: "Tải lại" }));
      return;
    }
    const today = todayKey();
    const items = visibleItems();
    const byDay = new Map();
    const unscheduled = [];
    for (const it of items) {
      if (!it.scheduled_at) { unscheduled.push(it); continue; }
      const { key } = vn(it.scheduled_at);
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(it);
    }
    const timeOf = (it) => vn(it.scheduled_at).hm;
    for (const list of byDay.values()) list.sort((a, b) => timeOf(a).localeCompare(timeOf(b)));

    const tray = el("section", { class: "cal-tray", id: "cal-tray", "aria-label": "Chưa hẹn ngày" },
      el("h3", { text: `Chưa hẹn ngày (${unscheduled.length})` }),
      el("div", { class: "cal-tray-list" }, unscheduled.length ? unscheduled.map(renderCard) : el("span", { class: "cal-empty", text: "Không có bài nào. Kéo bài vào đây để bỏ ngày đã hẹn." })));
    wireDrop(tray, null, canEdit());

    const weeks = [];
    for (let w = 0; w < cal.weeks; w++) {
      const mon = addDays(cal.startKey, w * 7), sun = addDays(mon, 6);
      let count = 0;
      const cells = [];
      for (let d = 0; d < 7; d++) {
        const key = addDays(mon, d);
        const list = byDay.get(key) ?? [];
        count += list.filter((i) => i.status !== "archived").length;
        const past = key < today;
        const cell = el("div", {
          class: `cal-day${key === today ? " is-today" : ""}${past ? " is-past" : ""}${d >= 5 ? " is-weekend" : ""}`,
          "data-day": key, role: "group", "aria-label": `${DOW[d]} ${dm(key)}${key === today ? ", hôm nay" : ""}`,
        },
        el("div", { class: "cd-head" }, el("b", { text: DOW[d] }), el("span", { text: dm(key) }), key === today ? el("em", { text: "Hôm nay" }) : null),
        el("div", { class: "cd-body" }, list.map(renderCard)));
        wireDrop(cell, key, canEdit() && !past);
        cells.push(cell);
      }
      weeks.push(el("section", { class: "cal-week", "data-week": mon },
        el("h3", { class: "cw-head" },
          `Tuần ${dm(mon)} – ${dm(sun)}`,
          el("span", { class: `cw-count${count > TARGET ? " over" : ""}`, "data-count": String(count), text: `${count} bài · mục tiêu ${TARGET}/tuần` })),
        el("div", { class: "cal-days" }, cells)));
    }
    gridHost.replaceChildren(tray, ...weeks);
    if(!keepEditor)renderEditor();
  }

  /* ---------- Đổi ngày ---------- */
  async function setSchedule(id, nextIso, { announce = true, undoTo } = {}) {
    const item = find(id);
    if (!item) return;
    const prevIso = item.scheduled_at ?? null;
    if(isolatedPreview&&moving.has(id)){toast("Đang lưu lịch của bài này; thử lại sau khi hệ thống xác nhận.");return;}
    if(item.status==="approved"&&nextIso===null){toast("Hãy mở bài và dùng Hủy lịch đăng để kiểm tra lịch Facebook.");await openInReview(id);return;}
    if(isolatedPreview)moving.add(id);
    item.scheduled_at = nextIso; render(); // cập nhật ngay trên màn hình, lỗi thì trả lại
    try {
      const res = await api("reschedule_content", { id, scheduled_at: nextIso,...expected(item) });
      merge(res.item); render();
      if (announce) {
        const label = nextIso ? `${vn(nextIso).hm} ${dm(vn(nextIso).key)}` : "chưa hẹn ngày";
        toastAction(`Đã dời “${titleOf(item).slice(0, 40)}” sang ${label}.`, "Hoàn tác", () => setSchedule(id, prevIso, { announce: false }));
      } else toast("Đã hoàn tác.");
    } catch (err) {
      item.scheduled_at = prevIso; render();
      if (err.status !== 401) toast(err.message);
    }finally{moving.delete(id);}
  }

  function moveItem(id, targetKey) {
    const item = find(id);
    if (!item || !canEdit() || !MOVABLE.includes(item.status)) return;
    if (targetKey !== null && targetKey < todayKey()) { toast("Không đặt ngày đăng trong quá khứ."); return; }
    const prevIso = item.scheduled_at ?? null;
    const hm = prevIso ? vn(prevIso).hm : DEFAULT_TIME;
    const next = targetKey === null ? null : isoFor(targetKey, hm);
    if ((prevIso ?? null) === null && next === null) return;
    if (prevIso && next && new Date(prevIso).toISOString() === next) return;
    setSchedule(id, next);
  }

  /* ---------- Khung sửa bài ---------- */
  function openEditor(id) {
    lastFocus = document.activeElement;
    cal.editingId = id;
    renderEditor();
    drawerHost.querySelector("#ed-title")?.focus();
  }
  let editorDirty = () => false;
  function closeEditor() {
    cal.editingId = null; renderEditor();
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  let closeArmed = false;
  function requestClose() {
    if (editorDirty() && !closeArmed) {
      closeArmed = true;
      const btn = drawerHost.querySelector("[data-act='close']");
      if (btn) btn.textContent = "Bỏ thay đổi và đóng?";
      return;
    }
    closeArmed = false; closeEditor();
  }

  function renderEditor() {
    if (!drawerHost) return;
    const item = cal.editingId ? find(cal.editingId) : null;
    if (!item) { drawerHost.replaceChildren(); drawerHost.hidden = true; editorDirty = () => false; document.body.classList.remove("has-drawer"); return; }
    closeArmed = false;
    drawerHost.hidden = false; document.body.classList.add("has-drawer");
    const c = complianceOf(item);
    const textEditable = canEdit() && EDITABLE.includes(item.status) && item.status!=="approved";
    const sch = item.scheduled_at ? vn(item.scheduled_at) : null;
    const origDate = sch ? `${sch.key}T${sch.hm}` : "";

    const titleIn = el("input", { id: "ed-title", type: "text", maxlength: String(TITLE_MAX), value: str(item.title), readonly: !textEditable || undefined });
    const bodyIn = el("textarea", { id: "ed-body", rows: "14", maxlength: String(BODY_MAX), readonly: !textEditable || undefined }, str(item.body));
    const dateIn = el("input", { id: "ed-date", type: "datetime-local", step: "900", value: origDate, disabled: (!canEdit() || !MOVABLE.includes(item.status)) || undefined });
    const clearDate = el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-act": "clear-date", text: "Bỏ ngày đã hẹn", onclick: () => { if(item.status==="approved"){toast("Dùng Hủy lịch đăng tại chi tiết bài.");closeEditor();openInReview(item.id);return;} dateIn.value = ""; update(); } });
    const counter = el("div", { class: "hint", id: "ed-count" });
    const effect = el("div", { class: "alert alert-info", id: "ed-effect", hidden: true });
    const error = el("div", { class: "alert alert-error", role: "alert", id: "ed-error", hidden: true });
    const save = el("button", { class: "btn btn-primary", type: "button", "data-act": "save", text: "Lưu" });
    const closeBtn = el("button", { class: "btn btn-ghost", type: "button", "data-act": "close", text: "Đóng", onclick: () => requestClose() });
    let armed = false;

    const textChanged = () => titleIn.value.trim() !== str(item.title) || bodyIn.value.trim() !== str(item.body);
    const dateChanged = () => dateIn.value !== origDate;
    editorDirty = () => textChanged() || dateChanged();
    const affectsApproval = () => textChanged() && ["pending_approval", "approved"].includes(item.status);

    function update() {
      armed = false; closeArmed = false;
      closeBtn.textContent = "Đóng";
      counter.textContent = `Tiêu đề ${titleIn.value.length}/${TITLE_MAX} · Nội dung ${bodyIn.value.length}/${BODY_MAX} ký tự`;
      const tc = textChanged(), dc = dateChanged();
      save.disabled = !(tc || dc) || (tc && (!titleIn.value.trim() || !bodyIn.value.trim()));
      save.textContent = "Lưu";
      if (tc) {
        effect.hidden = false;
        effect.textContent = "Sửa chữ sẽ đưa bài về Nháp" + (["pending_approval", "approved"].includes(item.status) ? ", rút lại trạng thái " + (statusLabels[item.status] || item.status).toLowerCase() : "") + " và đánh dấu cần kiểm tra tuân thủ lại. Bài phải được gửi duyệt và duyệt lại trước khi đăng.";
      } else if (dc) {
        effect.hidden = false;
        effect.textContent = "Chỉ đổi ngày giờ dự kiến: trạng thái duyệt và kết quả tuân thủ giữ nguyên.";
      } else effect.hidden = true;
    }
    [titleIn, bodyIn, dateIn].forEach((n) => n.addEventListener("input", update));

    save.addEventListener("click", async () => {
      error.hidden = true;
      const tc = textChanged(), dc = dateChanged();
      if (!tc && !dc) return;
      if(item.status==="approved"&&(tc||(dc&&!dateIn.value))){error.textContent="Dùng chức năng Hủy phê duyệt / Hủy lịch đăng tại chi tiết bài để xác minh Meta và lưu lý do.";error.hidden=false;return;}
      if (affectsApproval() && !armed) { armed = true; save.textContent = "Xác nhận: sửa và đưa về Nháp"; return; }
      let nextIso = null;
      if (dateIn.value) {
        const [k, hm] = dateIn.value.split("T");
        if (!k || !hm) { error.textContent = "Ngày giờ không hợp lệ."; error.hidden = false; return; }
        if (k < todayKey() && dc) { error.textContent = "Không đặt ngày đăng trong quá khứ."; error.hidden = false; return; }
        nextIso = isoFor(k, hm);
      }
      save.disabled = true; closeBtn.disabled = true;
      try {
        let res;
        if (tc) {
          res = await api("save_content", {
            id: item.id, title: titleIn.value.trim(), body: bodyIn.value.trim(), content_type: item.content_type || "post",
            tags: Array.isArray(item.tags) ? item.tags : [], scheduled_at: nextIso,...expected(item),
          });
        } else {
          res = await api("reschedule_content", { id: item.id, scheduled_at: nextIso,...expected(item) });
        }
        merge(res.item);
        cal.editingId = null; render();
        toast(tc ? "Đã lưu bản sửa. Bài về Nháp, cần kiểm tra tuân thủ và gửi duyệt lại." : "Đã đổi ngày đăng dự kiến.");
      } catch (err) {
        if (err.status === 401) return;
        error.textContent = err.message; error.hidden = false;
        save.disabled = false; closeBtn.disabled = false; armed = false; save.textContent = "Lưu";
      }
    });

    const actions = [];
    if(item.status==="approved")actions.push(el("button",{class:"btn btn-ghost",type:"button","data-act":"manage-approved",text:"Điều hành bài đã duyệt",onclick:()=>{closeEditor();openInReview(item.id);}}));
    if (textEditable || (canEdit() && MOVABLE.includes(item.status))) actions.push(save);
    if (canEdit() && ARCHIVABLE.includes(item.status)) {
      const noteIn = el("input", { id: "ed-archive-note", type: "text", maxlength: "300", placeholder: "Lý do bỏ bài (tối thiểu 3 ký tự)" });
      const box = el("div", { class: "confirm", id: "ed-archive-box", hidden: true });
      const yes = el("button", { class: "btn btn-reject", type: "button", "data-act": "archive-confirm", text: "Xác nhận lưu trữ" });
      const no = el("button", { class: "btn btn-ghost", type: "button", text: "Huỷ", onclick: () => { box.hidden = true; } });
      yes.addEventListener("click", async () => {
        if(noteIn.value.trim().length<3){error.textContent="Nhập lý do lưu trữ tối thiểu 3 ký tự.";error.hidden=false;return;}
        yes.disabled = true; no.disabled = true;
        try {
          const res = await api("archive_content", { id: item.id, note: noteIn.value.trim(),...expected(item) });
          merge(res.item); cal.editingId = null; render();
          toast(`Đã lưu trữ “${titleOf(item).slice(0, 40)}”. Owner có thể khôi phục tại chi tiết bài.`);
        } catch (err) {
          yes.disabled = false; no.disabled = false;
          if (err.status === 401) return;
          error.textContent = err.message; error.hidden = false;
        }
      });
      box.replaceChildren(el("div", { text: "Lưu trữ bài này (Bỏ)? Bài không còn nằm trong lịch, nội dung vẫn giữ trong hệ thống và khôi phục được." }), noteIn, el("div", { class: "row" }, yes, no));
      actions.push(el("button", { class: "btn btn-reject", type: "button", "data-act": "archive", text: "Lưu trữ (Bỏ bài này)", onclick: () => { box.hidden = false; noteIn.focus(); } }));
      actions.push(box);
    }
    if (item.status === "archived") {
      actions.push(el("button",{class:"btn btn-primary",type:"button","data-act":"restore",text:"Mở bài để khôi phục",onclick:()=>{closeEditor();openInReview(item.id);}}));
    }

    const lockedWhy = !canEdit() ? "Tài khoản của bạn chỉ xem được lịch, không sửa."
      : item.status === "published" ? "Bài đã đăng, không sửa được."
      : item.status === "scheduled" ? "Bài đã hẹn giờ trên Facebook: không sửa hoặc đổi ngày ở đây."
      : item.status === "archived" ? "Bài đã lưu trữ. Khôi phục về Nháp nếu muốn sửa hoặc xếp lịch lại." : "";

    const mediaHost = el("div", {id:"ed-image-preview"});
    const imageHint = el("p",{class:"hint",role:"status"});
    let imageItem = item;
    const showImages = () => { const count = calendarImageCount?.(imageItem) || 0; imageHint.textContent=count?`${count} ảnh riêng tư đã gắn — xem ảnh gốc bên dưới.`:"Chưa có ảnh riêng tư hợp lệ. Hãy kiểm tra và bổ sung ảnh trước khi gửi duyệt."; mediaHost.replaceChildren(renderCalendarImages?.(imageItem)||el("p",{text:"Mở chi tiết bài để xem ảnh."})); };
    const imageEditor = el("section",{class:"workspace-card",id:"ed-images"},el("h3",{text:"Hình ảnh bài đăng"}),imageHint,mediaHost);
    showImages();
    if(canEdit()&&ARCHIVABLE.includes(item.status)&&calendarMediaEditor){ const toggle=el("button",{class:"btn btn-ghost",type:"button",text:"Thêm ảnh gốc"}); const uploads=el("div",{hidden:true}); toggle.addEventListener("click",()=>{uploads.hidden=!uploads.hidden;if(!uploads.hidden&&!uploads.childNodes.length)uploads.append(calendarMediaEditor(imageItem,updated=>{merge(updated);imageItem={...imageItem,...updated};Object.assign(item,updated);showImages();},({ok,failed})=>toast(`Đã kiểm tra ${ok} ảnh${failed?`; ${failed} ảnh lỗi`:" hiển thị OK"}.`)));});imageEditor.append(toggle,uploads); }
    const panel = el("div", { class: "cal-drawer", role: "dialog", "aria-modal": "true", "aria-labelledby": "ed-heading" },
      el("div", { class: "cd-bar" },
        el("h2", { id: "ed-heading", text: textEditable ? "Sửa bài" : "Xem bài" }),
        el("button", { class: "btn btn-ghost btn-sm", type: "button", "aria-label": "Đóng khung sửa bài", text: "✕", onclick: () => requestClose() })),
      el("div", { class: "m" }, badge(`st-${item.status}`, statusLabels[item.status] || item.status), " ", badge(`c-${c.level}`, c.level === "NONE" ? "Chưa kiểm tra tuân thủ" : `Tuân thủ: ${c.level}`)),
      str(c.data?.notes) ? el("div", { class: `note note-${c.level}`, text: str(c.data.notes) }) : null,
      lockedWhy ? el("div", { class: "alert alert-info", text: lockedWhy }) : null,
      el("div", { class: "field" }, el("label", { for: "ed-title", text: "Tiêu đề" }), titleIn),
      el("div", { class: "field" }, el("label", { for: "ed-body", text: "Nội dung bài (gồm hashtag)" }), bodyIn),
      counter, textEditable?liveRiskPanel(el,titleIn,bodyIn,Array.isArray(item.tags)?item.tags:[]):null, str(item.source_notes)?fold(el,"Nguồn xác minh",el("p",{class:"sources",text:str(item.source_notes)})):null, imageEditor,
      el("div", { class: "field" },
        el("label", { for: "ed-date", text: "Ngày giờ đăng dự kiến (giờ Việt Nam)" }), dateIn,
        (canEdit() && MOVABLE.includes(item.status)) ? el("div", { class: "row" }, clearDate) : null),
      effect, error,
      el("div", { class: "row cd-actions" }, ...actions, closeBtn),
      el("div", { class: "row" }, el("button", {
        class: "btn btn-ghost btn-sm", type: "button", "data-act": "open-review", text: "Mở ở màn Duyệt bài (gửi duyệt, duyệt, từ chối)",
        onclick: () => { const id = item.id; cal.editingId = null; render(); openInReview(id); },
      })));
    drawerHost.replaceChildren(el("div", { class: "cal-backdrop", onclick: () => requestClose() }), panel);
    update();
  }

  async function sync(){
    if(!root?.isConnected||cal.loading||(!isolatedPreview&&cal.editingId)||dragId||moving.size||!cal.loaded)return;
    try{
      const res=await api("list_content",{});if(!root?.isConnected||!cal.loaded||(!isolatedPreview&&cal.editingId)||dragId||moving.size||cal.loading)return;
      const rows=Array.isArray(res.items)?res.items:[],fp=a=>JSON.stringify(a.map(i=>[i.id,i.updated_at,i.scheduled_at,i.status,i.title]));
      if(fp(rows)!==fp(cal.items)){const previous=cal.editingId?find(cal.editingId):null;cal.items=rows;cal.error="";const keep=!!(isolatedPreview&&cal.editingId);render({keepEditor:keep});if(keep&&previous?.updated_at!==find(cal.editingId)?.updated_at){const drawer=drawerHost.querySelector(".cal-drawer");if(drawer&&!drawer.querySelector(".v51-conflict"))drawer.prepend(el("p",{class:"note note-WARNING v51-conflict",text:"Bài đã đổi trên thiết bị khác. Nội dung đang sửa được giữ lại; lưu sẽ kiểm tra phiên bản."}));}}
    }catch{/* keep existing data on transient read errors */}
  }
  return { mount, load, reset, render, sync };
}
