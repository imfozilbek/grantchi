import {
  ELIGIBILITY, FUNDING, LEVELS, PROFILE_COUNTRIES, PROFILE_COUNTRY_LABELS, STATUSES, TYPES, TYPE_FILTERS,
  countryName, daysLeft, dueLabel, escapeHtml as h, filterItems, forYou, formatDate, fundingPhrase, safeUrl, urgent,
} from "./logic.js";

// Bot username for links outside Telegram; set it before launch.
const BOT_USERNAME = "grantchi_bot";

const tg = window.Telegram?.WebApp;
const initData = tg?.initData || "";
const inTelegram = !!initData;

const state = {
  catalog: null, // { tier, items, freeDelayDays }
  me: null, // { user, saved, limits }
  query: "",
  filter: "all",
  guides: null, // static /app/guides.json, free for everyone
};

const view = document.getElementById("view");
const toastEl = document.getElementById("toast");

// ---------- platform ----------

if (tg) {
  tg.ready();
  tg.expand();
  document.documentElement.dataset.theme = tg.colorScheme === "dark" ? "dark" : "light";
  tg.onEvent("themeChanged", () => (document.documentElement.dataset.theme = tg.colorScheme === "dark" ? "dark" : "light"));
}

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function haptic(kind = "light") {
  tg?.HapticFeedback?.impactOccurred?.(kind);
}

function openLink(url) {
  const safe = safeUrl(url);
  if (!safe) return;
  if (tg?.openLink) tg.openLink(safe);
  else window.open(safe, "_blank", "noopener");
}

async function api(path, init = {}) {
  const headers = { ...(init.body ? { "content-type": "application/json" } : {}), ...(inTelegram ? { authorization: `tma ${initData}` } : {}) };
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- data ----------

async function load() {
  const [catalog, me] = await Promise.all([api("/api/catalog"), inTelegram ? api("/api/me") : Promise.resolve(null)]);
  state.catalog = catalog;
  state.me = me;
}

// Guides are a static file: no Worker call, no budget.
async function loadGuides() {
  try {
    const res = await fetch("/app/guides.json");
    state.guides = res.ok ? await res.json() : [];
  } catch {
    state.guides = [];
  }
}

const guideById = (id) => state.guides?.find((g) => g.id === id) ?? null;

function shareLink(start, text) {
  const link = `https://t.me/${BOT_USERNAME}?start=${start}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
  else navigator.clipboard?.writeText(link).then(() => toast("Havola nusxalandi"));
}

function bindBack() {
  view.querySelector("[data-back]")?.addEventListener("click", (e) => {
    if (history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
}

const profile = () => state.me?.user ?? { level: null, countries: [], fields: [] };
const savedOf = (id) => state.me?.saved.find((s) => s.opportunityId === id) ?? null;
const itemById = (id) => state.catalog?.items.find((i) => i.id === id) ?? null;
const isPremium = () => !!state.me?.user.premium;

// ---------- pieces ----------

const icon = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};

function itemCard(i) {
  const country = i.countries?.length ? `<span class="tag">${h(i.countries.slice(0, 2).map(countryName).join(", "))}</span>` : "";
  const lock = i.locked ? '<span class="tag lock">Premium</span>' : "";
  const meta = i.locked ? "Batafsil — Premium’da yoki 7 kundan keyin" : [fundingPhrase(i.funding), i.levels?.length ? i.levels.map((l) => LEVELS.find((x) => x.id === l)?.label ?? "").filter(Boolean).join(", ") : ""].filter(Boolean).join(" · ");
  return `<a class="item${i.locked ? " locked" : ""}" href="#/o/${i.id}">
    <div class="tags"><span class="tag type">${h(TYPES[i.type] ?? "Imkoniyat")}</span>${country}${lock}</div>
    <span class="name">${h(i.title)}</span>
    <div class="row"><span class="muted">${h(meta)}</span><span class="due">${h(dueLabel(i.deadline))}</span></div>
  </a>`;
}

function skeleton(n = 3) {
  return `<div class="wrap">${'<div class="skeleton"></div>'.repeat(n)}</div>`;
}

function emptyState(text, action = "") {
  return `<div class="empty"><p>${h(text)}</p>${action}</div>`;
}

function openInTelegram(text = "Bu imkoniyat Telegram ilovasida ishlaydi.") {
  return `<div class="panel"><p>${h(text)}</p><a class="btn" href="https://t.me/${BOT_USERNAME}">Telegramda ochish</a></div>`;
}

// ---------- screens ----------

function renderHome() {
  const items = state.catalog.items;
  const p = profile();
  const hasProfile = !!p.level || p.countries.length > 0;
  const picks = forYou(items, p);
  const top = urgent(items, p);
  const lockedNew = items.filter((i) => i.locked).length;
  const name = state.me?.user.firstName;

  return `
  <div class="top"><div class="wrap">
    <div class="row">
      <div><div class="hello">${name ? `Salom, ${h(name)}` : "Salom!"}</div>
      <h1 class="title">${picks.length ? `Siz uchun ${picks.length} ta imkoniyat` : "Grantchi"}</h1></div>
    </div>
    <a class="search" href="#/catalog">${icon.search}<span class="muted">Stipendiya, davlat yoki soha</span></a>
  </div></div>
  <div class="wrap">
    ${!hasProfile && inTelegram ? `<a class="panel" href="#/profile" style="text-decoration:none;color:inherit">
      <b>Profilni to‘ldiring</b><span class="muted">3 ta savol — va faqat sizga mos imkoniyatlarni ko‘rsatamiz.</span></a>` : ""}
    ${top ? `<a class="hero" href="#/o/${top.id}">
      <span class="kicker">Muddati yaqin</span>
      <span class="name">${h(top.title)}</span>
      <span class="row"><span class="meta">${h([fundingPhrase(top.funding), top.countries?.map(countryName).join(", ")].filter(Boolean).join(" · "))}</span>
      <span class="pill-gold">${h(dueLabel(top.deadline))}</span></span></a>` : ""}
    <div class="row"><h2 class="h2">${hasProfile ? "Profilingizga mos" : "Yangi imkoniyatlar"}</h2><a class="more-link" href="#/catalog">Barchasi</a></div>
    <div class="list">${(picks.length ? picks : items.filter((i) => !i.locked).slice(0, 10)).map(itemCard).join("") || emptyState("Hozircha imkoniyatlar yo‘q. Tez orada qo‘shiladi.")}</div>
    ${guidesBlock()}
    ${(state.catalog.stories ?? []).length ? `<h2 class="h2">G‘oliblar hikoyasi</h2>
      <div class="list">${state.catalog.stories.slice(0, 3).map((st) => `<figure class="panel" style="margin:0">
        <blockquote style="margin:0" class="body">${h(st.text)}</blockquote>
        <figcaption class="muted">${h(st.author)} · ${h(st.program)}, ${h(st.year)}</figcaption></figure>`).join("")}</div>` : ""}
    ${lockedNew && !isPremium() ? `<a class="panel" href="#/premium" style="text-decoration:none;color:inherit">
      <b>Yana ${lockedNew} ta yangi imkoniyat</b><span class="muted">Bepul versiyada yangilari ${state.catalog.freeDelayDays} kundan keyin ochiladi. Premium — darhol.</span></a>` : ""}
  </div>`;
}

function guideLink(g) {
  return `<a class="panel guide-link" href="#/g/${h(g.id)}">
    <b>${h(g.title)}</b><span class="muted">${h(g.summary)}</span><span class="meta">${h(g.minutes)} daqiqa o‘qish</span></a>`;
}

function guidesBlock() {
  if (!state.guides?.length) return "";
  return `<div class="row"><h2 class="h2">Qo‘llanmalar</h2><a class="more-link" href="#/guides">Barchasi</a></div>
    <div class="list">${state.guides.slice(0, 3).map(guideLink).join("")}</div>`;
}

function renderGuides() {
  return `<div class="top"><div class="wrap">
    <a class="icon-btn" href="#/" aria-label="Orqaga" data-back>${icon.back}</a>
    <h1 class="title">Qo‘llanmalar</h1>
    <span class="muted">Arizani qanday tayyorlash kerak — qisqa va amaliy. Hamma uchun bepul.</span>
  </div></div>
  <div class="wrap"><div class="list">${(state.guides ?? []).map(guideLink).join("") || emptyState("Qo‘llanmalar tez orada qo‘shiladi.")}</div></div>`;
}

function renderGuide(id) {
  const g = guideById(id);
  if (!g) return `<div class="wrap"><a class="icon-btn" href="#/guides" aria-label="Orqaga">${icon.back}</a>${emptyState("Bu qo‘llanma topilmadi.")}</div>`;
  const section = (s) => `<section class="guide-section">
    ${s.h ? `<h2 class="h2">${h(s.h)}</h2>` : ""}
    ${(s.p ?? []).map((t) => `<p class="body">${h(t)}</p>`).join("")}
    ${s.li?.length ? `<ul class="body">${s.li.map((t) => `<li>${h(t)}</li>`).join("")}</ul>` : ""}</section>`;
  return `<div class="wrap">
    <div class="row"><a class="icon-btn" href="#/guides" aria-label="Orqaga" data-back>${icon.back}</a>
    <button class="icon-btn" aria-label="Ulashish" data-share>${icon.share}</button></div>
    <span class="muted">Qo‘llanma · ${h(g.minutes)} daqiqa o‘qish</span>
    <h1 class="title" style="font-size:24px">${h(g.title)}</h1>
    ${g.sections.map(section).join("")}
    <a class="panel" href="#/catalog" style="text-decoration:none;color:inherit">
      <b>Mos imkoniyatni toping</b><span class="muted">Katalogda har bir dastur uchun hujjatlar ro‘yxati va muddat eslatmalari bor.</span></a>
  </div>`;
}

function bindGuide(id) {
  bindBack();
  const g = guideById(id);
  view.querySelector("[data-share]")?.addEventListener("click", () => shareLink(`g${id}`, g ? g.title : "Grantchi"));
}

function renderCatalog() {
  const items = filterItems(state.catalog.items, { query: state.query, filter: state.filter });
  return `
  <div class="top"><div class="wrap">
    <h1 class="title">Katalog</h1>
    <label class="search">${icon.search}<input id="q" type="search" placeholder="Stipendiya, davlat yoki soha" aria-label="Qidirish" value="${h(state.query)}"></label>
    <div class="chips" role="group" aria-label="Turi">
      ${TYPE_FILTERS.map((f) => `<button class="chip" data-filter="${f.id}" aria-pressed="${state.filter === f.id}">${h(f.label)}</button>`).join("")}
    </div>
  </div></div>
  <div class="wrap">
    <span class="muted" id="count">${items.length} ta imkoniyat</span>
    <div class="list" id="results">${items.map(itemCard).join("") || emptyState("Hech narsa topilmadi. Boshqa so‘z bilan qidiring.")}</div>
  </div>`;
}

function bindCatalog() {
  const q = document.getElementById("q");
  q?.addEventListener("input", () => {
    state.query = q.value;
    const items = filterItems(state.catalog.items, { query: state.query, filter: state.filter });
    document.getElementById("results").innerHTML = items.map(itemCard).join("") || emptyState("Hech narsa topilmadi. Boshqa so‘z bilan qidiring.");
    document.getElementById("count").textContent = `${items.length} ta imkoniyat`;
  });
  view.querySelectorAll("[data-filter]").forEach((b) =>
    b.addEventListener("click", () => {
      state.filter = b.dataset.filter;
      render();
    }),
  );
}

function renderCard(id) {
  const i = itemById(id);
  if (!i) return `<div class="wrap"><a class="icon-btn" href="#/" aria-label="Orqaga">${icon.back}</a>${emptyState("Bu imkoniyat topilmadi yoki muddati tugagan.")}</div>`;
  const s = savedOf(i.id);
  const head = `<div class="row"><a class="icon-btn" href="#/" aria-label="Orqaga" data-back>${icon.back}</a>
    <button class="icon-btn" aria-label="Ulashish" data-share>${icon.share}</button></div>
    <div class="tags"><span class="tag type">${h(TYPES[i.type] ?? "Imkoniyat")}</span>${(i.countries ?? []).map((c) => `<span class="tag">${h(countryName(c))}</span>`).join("")}</div>
    <h1 class="title" style="font-size:24px">${h(i.title)}</h1>`;

  if (i.locked) {
    return `<div class="wrap">${head}
      <div class="facts"><div class="fact"><span>Muddat</span><span>${h(dueLabel(i.deadline))}</span></div></div>
      <div class="panel"><b>Bu yangi imkoniyat</b><p class="muted">Batafsil ma’lumot, talablar va hujjatlar ro‘yxati Premium’da darhol, bepul versiyada ${state.catalog.freeDelayDays} kundan keyin ochiladi.</p>
      <a class="btn" href="#/premium">Premium haqida</a></div></div>`;
  }

  const docs = i.documents ?? [];
  const done = new Set(s?.docsDone ?? []);
  const fit = state.me ? (i.levels?.length && profile().level && !i.levels.includes("any") && !i.levels.includes(profile().level) ? "Mos emas" : "Mos") : "—";
  const days = daysLeft(i.deadline);
  const official = safeUrl(i.officialUrl);
  return `<div class="wrap">${head}
    <div class="facts">
      <div class="fact"><span>Muddat</span><span style="color:var(--warn)">${h(days === null ? "—" : dueLabel(i.deadline))}</span></div>
      <div class="fact"><span>Moliyalash</span><span>${h(FUNDING[i.funding] ?? "—")}</span></div>
      <div class="fact"><span>Siz uchun</span><span style="color:var(--accent)">${h(fit)}</span></div>
    </div>
    ${i.summary ? `<p class="body">${h(i.summary)}</p>` : ""}
    ${i.deadline ? `<p class="muted">Ariza muddati: <b>${h(formatDate(i.deadline))}</b>${i.deadlineText ? ` (${h(i.deadlineText)})` : ""}</p>` : ""}
    <div class="panel"><b>Kimlar uchun</b><p class="muted">${h(ELIGIBILITY[i.eligibility] ?? "")}</p>
      ${i.requirements?.length ? `<ul>${i.requirements.map((r) => `<li>${h(r)}</li>`).join("")}</ul>` : ""}
      ${i.fundingDetails ? `<p class="muted">${h(i.fundingDetails)}</p>` : ""}</div>
    ${docs.length ? `<div class="panel"><div class="row"><b>Hujjatlar ro‘yxati</b><span class="muted" id="docs-count">${done.size} / ${docs.length}</span></div>
      ${docs.map((d, n) => `<label class="check"><input type="checkbox" data-doc="${n}" ${done.has(n) ? "checked" : ""} ${s ? "" : "disabled"}><span>${h(d)}</span></label>`).join("")}
      ${s ? "" : '<span class="muted">Belgilash uchun avval saqlang.</span>'}</div>` : ""}
    <p class="muted">Tekshirilgan: ${h((i.checkedAt ?? "").slice(0, 10))}. Rasmiy sahifadagi ma’lumot ustun turadi.</p>
  </div>
  <div class="actions">
    <button class="btn ghost" data-save>${icon.bell}${s ? "Saqlangan" : "Eslatma"}</button>
    ${official ? `<button class="btn" data-official>Rasmiy sahifa</button>` : ""}
  </div>`;
}

function bindCard(id) {
  const i = itemById(id);
  view.querySelector("[data-back]")?.addEventListener("click", (e) => {
    if (history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
  view.querySelector("[data-share]")?.addEventListener("click", () => shareLink(`o${id}`, i ? i.title : "Grantchi"));
  view.querySelector("[data-official]")?.addEventListener("click", () => openLink(i.officialUrl));
  view.querySelector("[data-save]")?.addEventListener("click", () => toggleSave(id));
  view.querySelectorAll("[data-doc]").forEach((box) =>
    box.addEventListener("change", async () => {
      const s = savedOf(id);
      if (!s) return;
      const n = Number(box.dataset.doc);
      const set = new Set(s.docsDone);
      box.checked ? set.add(n) : set.delete(n);
      s.docsDone = [...set].sort((a, b) => a - b);
      if (s.status === "saved" && set.size) s.status = "preparing";
      document.getElementById("docs-count").textContent = `${set.size} / ${i.documents.length}`;
      haptic();
      try {
        await api(`/api/me/saved/${id}`, { method: "PATCH", body: JSON.stringify({ docsDone: s.docsDone, status: s.status }) });
      } catch {
        toast("Saqlab bo‘lmadi. Internetni tekshiring.");
      }
    }),
  );
}

async function toggleSave(id) {
  if (!inTelegram) return void (location.hash = "#/saved");
  const s = savedOf(id);
  const btn = view.querySelector("[data-save]");
  if (btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
  }
  try {
    if (s) {
      await api(`/api/me/saved/${id}`, { method: "DELETE" });
      state.me.saved = state.me.saved.filter((x) => x.opportunityId !== id);
      toast("Ro‘yxatdan olib tashlandi");
    } else {
      const r = await api("/api/me/saved", { method: "POST", body: JSON.stringify({ opportunityId: id }) });
      state.me.saved.unshift({ opportunityId: id, status: "saved", docsDone: [], updatedAt: new Date().toISOString() });
      haptic("medium");
      toast(r.reminders ? (state.me.user.botStarted ? "Saqlandi. Muddatdan oldin botda eslatamiz." : "Saqlandi. Eslatma olish uchun botni ishga tushiring.") : "Saqlandi");
    }
    render();
  } catch (e) {
    if (e.message === "saved_limit") {
      toast(`Bepul versiyada ${state.me.limits.freeSaved} ta saqlash mumkin`);
      location.hash = "#/premium";
    } else if (e.message === "premium_required") location.hash = "#/premium";
    else toast("Xatolik. Keyinroq urinib ko‘ring.");
    if (btn) {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
    }
  }
}

function renderSaved() {
  if (!inTelegram) return `<div class="wrap"><h1 class="title">Arizalarim</h1>${openInTelegram("Saqlash, eslatmalar va ariza kuzatuvchisi Telegram ilovasida ishlaydi.")}</div>`;
  const rows = state.me.saved.map((s) => ({ s, i: itemById(s.opportunityId) })).filter((x) => x.i);
  const count = (st) => state.me.saved.filter((s) => s.status === st).length;
  const list = rows
    .sort((a, b) => (daysLeft(a.i.deadline) ?? 9999) - (daysLeft(b.i.deadline) ?? 9999))
    .map(({ s, i }) => {
      const total = i.documents?.length ?? 0;
      const pct = s.status === "submitted" || s.status === "result" ? 100 : total ? Math.round((s.docsDone.length / total) * 100) : 0;
      return `<div class="item">
        <div class="row" style="align-items:flex-start"><a class="name" href="#/o/${i.id}" style="color:inherit;text-decoration:none">${h(i.title)}</a>
          <span class="status ${s.status}">${h(STATUSES[s.status])}</span></div>
        <div class="bar" role="img" aria-label="Tayyorlik ${pct}%"><i style="width:${pct}%"></i></div>
        <div class="row"><span class="muted">Hujjatlar: ${s.docsDone.length} / ${total}</span><span class="due">${h(dueLabel(i.deadline))}</span></div>
        <label class="row"><span class="muted">Holat</span>
          <select class="status-select" data-status="${i.id}">${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${k === s.status ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      </div>`;
    })
    .join("");
  return `
  <div class="top"><div class="wrap">
    <h1 class="title">Arizalarim</h1>
    <div class="stats">
      <div class="stat"><b>${count("saved")}</b><span>Saqlangan</span></div>
      <div class="stat" style="background:var(--warn-soft)"><b style="color:var(--warn)">${count("preparing")}</b><span>Tayyorlanmoqda</span></div>
      <div class="stat" style="background:var(--accent-soft)"><b style="color:var(--accent-ink)">${count("submitted") + count("result")}</b><span>Topshirildi</span></div>
    </div>
  </div></div>
  <div class="wrap">
    ${!state.me.user.botStarted ? `<div class="panel"><b>Eslatmalarni yoqing</b><span class="muted">Muddatdan 30, 7 va 1 kun oldin xabar yuborishimiz uchun botni bir marta ishga tushiring.</span>
      <a class="btn ghost" href="https://t.me/${BOT_USERNAME}?start=app">Botni ochish</a></div>` : ""}
    <div class="list">${list || emptyState("Hali hech narsa saqlanmagan. Kerakli dasturda «Eslatma» tugmasini bosing.", '<a class="btn" href="#/catalog">Katalogga o‘tish</a>')}</div>
    ${!isPremium() ? `<span class="muted">Bepul: ${state.me.saved.length} / ${state.me.limits.freeSaved}. <a href="#/premium">Premium</a> — cheklovsiz.</span>` : ""}
  </div>`;
}

function bindSaved() {
  view.querySelectorAll("[data-status]").forEach((sel) =>
    sel.addEventListener("change", async () => {
      const id = Number(sel.dataset.status);
      const s = savedOf(id);
      s.status = sel.value;
      try {
        await api(`/api/me/saved/${id}`, { method: "PATCH", body: JSON.stringify({ status: s.status }) });
        haptic();
        render();
      } catch {
        toast("Saqlab bo‘lmadi");
      }
    }),
  );
}

function renderProfile() {
  if (!inTelegram) return `<div class="wrap"><h1 class="title">Profil</h1>${openInTelegram()}</div>`;
  const p = profile();
  return `<div class="wrap">
    <h1 class="title" style="font-size:26px">Sizga mos imkoniyatlarni topamiz</h1>
    <p class="muted">Daraja va davlatlarni tanlang — «Bosh sahifa»da faqat mos imkoniyatlar chiqadi.</p>
    <form id="profile" class="list" style="gap:20px">
      <fieldset><legend>Hozir qayerda o‘qiysiz?</legend>
        ${LEVELS.map((l) => `<label class="option"><input type="radio" name="level" value="${l.id}" ${p.level === l.id ? "checked" : ""}>${h(l.label)}</label>`).join("")}
      </fieldset>
      <fieldset><legend>Qaysi davlatlar qiziq? <span class="muted">(bir nechta)</span></legend>
        <div class="wrapchips">${PROFILE_COUNTRIES.map((c) => `<button type="button" class="chip" data-country="${c}" aria-pressed="${p.countries.includes(c)}">${h(PROFILE_COUNTRY_LABELS[c])}</button>`).join("")}</div>
      </fieldset>
      <button class="btn" type="submit">Saqlash</button>
    </form>
    ${isPremium() ? `<p class="muted">Premium ${h((state.me.user.premiumUntil ?? "").slice(0, 10))} gacha faol.</p>` : `<a class="btn ghost" href="#/premium">Premium haqida</a>`}
    <form id="story" class="panel">
      <b>Grant yoki stipendiya yutdingizmi?</b>
      <span class="muted">Hikoyangizni ulashing — boshqalarga yo‘l ko‘rsatadi. Moderatsiyadan keyin ilovada chiqadi.</span>
      <label class="muted">Dastur<input name="program" required minlength="3" maxlength="120" class="option" style="width:100%;font:inherit;color:var(--text)"></label>
      <label class="muted">Yil<input name="year" type="number" required min="2000" max="${new Date().getFullYear() + 1}" value="${new Date().getFullYear()}" class="option" style="width:100%;font:inherit;color:var(--text)"></label>
      <label class="muted">Hikoya va maslahat<textarea name="text" required minlength="40" maxlength="1500" rows="4" class="option" style="width:100%;font:inherit;color:var(--text);padding:12px;min-height:110px"></textarea></label>
      <button class="btn ghost" type="submit">Yuborish</button>
    </form>
  </div>`;
}

function bindStory() {
  const form = document.getElementById("story");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = form.elements;
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    try {
      await api("/api/me/stories", { method: "POST", body: JSON.stringify({ program: f.program.value.trim(), year: Number(f.year.value), text: f.text.value.trim() }) });
      form.reset();
      toast("Rahmat! Hikoyangiz moderatsiyadan keyin chiqadi.");
    } catch (err) {
      toast(err.message === "story_waiting" ? "Oldingi hikoyangiz hali ko‘rib chiqilmoqda." : "Yuborib bo‘lmadi. Matn kamida 40 ta belgi bo‘lsin.");
    } finally {
      submit.disabled = false;
    }
  });
}

function bindProfile() {
  bindStory();
  const form = document.getElementById("profile");
  if (!form) return;
  form.querySelectorAll("[data-country]").forEach((b) =>
    b.addEventListener("click", () => {
      b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
      haptic();
    }),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    const level = form.querySelector("input[name=level]:checked")?.value ?? null;
    const countries = [...form.querySelectorAll('[data-country][aria-pressed="true"]')].map((b) => b.dataset.country);
    try {
      await api("/api/me/profile", { method: "PUT", body: JSON.stringify({ level, countries, fields: state.me.user.fields ?? [] }) });
      Object.assign(state.me.user, { level, countries });
      toast("Profil saqlandi");
      location.hash = "#/";
    } catch {
      toast("Saqlab bo‘lmadi");
    } finally {
      submit.disabled = false;
    }
  });
}

function renderPremium() {
  const perks = [
    ["Barcha imkoniyatlar, darhol", `Yangi stipendiya va tanlovlar ${state.catalog.freeDelayDays} kun kechikmasdan.`],
    ["Cheklovsiz saqlash va eslatmalar", "Bepul versiyada 3 ta, Premium’da — istalgancha."],
    ["Ariza kuzatuvchisi", "Har bir dastur bo‘yicha hujjatlar va holat bir joyda."],
    ["Muddat eslatmalari", "30, 7 va 1 kun oldin botga xabar."],
  ];
  return `<div class="wrap">
    <a class="icon-btn" href="#/" aria-label="Orqaga" data-back>${icon.back}</a>
    <span style="font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--accent)">Grantchi Premium</span>
    <h1 class="title" style="font-size:26px">Bitta imkoniyatni ham o‘tkazib yubormang</h1>
    <div class="list" style="gap:12px">${perks.map(([t, d]) => `<div class="perk"><i>${icon.check}</i><span><b>${h(t)}</b><br><span class="muted">${h(d)}</span></span></div>`).join("")}</div>
    ${isPremium()
      ? `<div class="panel"><b>Premium faol</b><span class="muted">${h((state.me.user.premiumUntil ?? "").slice(0, 10))} gacha.</span></div>`
      : state.me?.premiumStars && tg?.openInvoice
        ? `<button class="btn" data-buy>Telegram Stars bilan ochish — ${state.me.premiumStars} Stars / 30 kun</button>
           <span class="muted">Obuna har 30 kunda yangilanadi. Telegram sozlamalarida istalgan vaqt bekor qilasiz.</span>`
        : `<div class="panel"><b>To‘lov tez orada ishga tushadi</b><span class="muted">Hozircha bepul versiyadan foydalaning — eslatmalar va hujjatlar ro‘yxati ishlaydi.</span></div>`}
  </div>`;
}

function bindPremium() {
  view.querySelector("[data-buy]")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const { link } = await api("/api/me/premium/invoice", { method: "POST", body: "{}" });
      tg.openInvoice(link, async (status) => {
        btn.disabled = false;
        if (status !== "paid") return;
        haptic("heavy");
        toast("Premium faollashdi!");
        // The bot confirms the payment through the webhook; reload the profile and the full catalog.
        setTimeout(() => load().then(render), 1500);
      });
    } catch {
      btn.disabled = false;
      toast("To‘lovni ochib bo‘lmadi. Keyinroq urinib ko‘ring.");
    }
  });
}

// ---------- router ----------

function route() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/o\/(\d+)/);
  if (m) return { name: "card", id: Number(m[1]), tab: null };
  const g = hash.match(/^#\/g\/([a-z0-9-]+)/);
  if (g) return { name: "guide", id: g[1], tab: null };
  if (hash.split("?")[0] === "#/guides") return { name: "guides", tab: null };
  const name = { "#/": "home", "#/catalog": "catalog", "#/saved": "saved", "#/profile": "profile", "#/premium": "premium" }[hash.split("?")[0]] ?? "home";
  return { name, tab: name === "premium" ? null : name };
}

function render() {
  const r = route();
  document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === r.tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (!state.catalog) {
    view.innerHTML = skeleton();
    return;
  }
  switch (r.name) {
    case "card": view.innerHTML = renderCard(r.id); bindCard(r.id); break;
    case "catalog": view.innerHTML = renderCatalog(); bindCatalog(); break;
    case "saved": view.innerHTML = renderSaved(); bindSaved(); break;
    case "profile": view.innerHTML = renderProfile(); bindProfile(); break;
    case "premium": view.innerHTML = renderPremium(); bindCard(0); bindPremium(); break;
    case "guides": view.innerHTML = renderGuides(); bindBack(); break;
    case "guide": view.innerHTML = renderGuide(r.id); bindGuide(r.id); break;
    default: view.innerHTML = renderHome();
  }
}

window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});

// A start_param like "o42" opens that card, "gcv" that guide (links shared from the channel).
const start = tg?.initDataUnsafe?.start_param;
if (start && /^o\d+$/.test(start) && !location.hash) location.hash = `#/o/${start.slice(1)}`;
if (start && /^g[a-z0-9-]+$/.test(start) && !location.hash) location.hash = `#/g/${start.slice(1)}`;

render();
loadGuides().then(render);
load()
  .then(() => {
    // First launch: send new users to the profile once.
    if (inTelegram && !state.me.user.level && !state.me.user.countries.length && route().name === "home" && !sessionStorage.getItem("asked")) {
      try { sessionStorage.setItem("asked", "1"); } catch {}
      location.hash = "#/profile";
    }
    render();
  })
  .catch(() => {
    view.innerHTML = `<div class="wrap">${emptyState("Ma’lumotni yuklab bo‘lmadi. Internetni tekshirib, qayta oching.", '<button class="btn" onclick="location.reload()">Qayta urinish</button>')}</div>`;
  });
