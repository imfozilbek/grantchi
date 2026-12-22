// Moderation page. Cloudflare Access protects /admin and /api/admin; the browser
// sends its Access cookie with every request, nothing else is needed here.

const TYPES = {
  scholarship: "Stipendiya", grant: "Grant", fellowship: "Fellowship", internship: "Amaliyot",
  exchange: "Almashinuv", competition: "Tanlov", hackathon: "Xakaton", olympiad: "Olimpiada",
  conference: "Konferensiya", summer_school: "Yozgi maktab", course: "Kurs",
  startup_program: "Startap dasturi", volunteering: "Volontyorlik", other: "Boshqa",
};
const FLAGS = {
  no_deadline: "Muddat yo'q", no_official_url: "Rasmiy havola yo'q",
  eligibility_unknown: "Kimlar uchunligi noma'lum", low_confidence: "Model ishonchi past",
  link_broken: "Rasmiy havola ishlamayapti",
};

const list = document.getElementById("list");
const more = document.getElementById("more");
const empty = document.getElementById("empty");
const msg = document.getElementById("msg");
const tpl = document.getElementById("item");
let status = "draft";
let cursor = null;

async function api(path, init) {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const lines = (s) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function render(item) {
  const node = tpl.content.firstElementChild.cloneNode(true);
  const c = item.card;
  const meta = node.querySelector(".meta");
  const src = document.createElement("a");
  src.href = item.sourceUrl;
  src.target = "_blank";
  src.rel = "noopener noreferrer";
  src.textContent = item.sourceId;
  meta.append(src, ` · ${item.collectedAt.slice(0, 10)} · ${item.provider}`);
  if (item.reviewedBy) meta.append(` · ${item.reviewedBy}`);

  const flags = node.querySelector(".flags");
  const needs = item.linkStatus === "broken" ? [...item.needsCheck, "link_broken"] : item.needsCheck;
  for (const f of needs) {
    const s = document.createElement("span");
    s.className = "flag";
    s.textContent = FLAGS[f] ?? f;
    flags.append(s);
  }

  const form = node.querySelector("form");
  const typeSel = form.elements.type;
  for (const [v, label] of Object.entries(TYPES)) typeSel.append(new Option(label, v));
  form.elements.title_uz.value = c.title_uz ?? "";
  form.elements.summary_uz.value = c.summary_uz ?? "";
  typeSel.value = c.type ?? "other";
  form.elements.deadline.value = c.deadline ?? "";
  form.elements.eligibility.value = c.eligibility ?? "unknown";
  form.elements.funding.value = c.funding ?? "unknown";
  form.elements.requirements_uz.value = (c.requirements_uz ?? []).join("\n");
  form.elements.documents_uz.value = (c.documents_uz ?? []).join("\n");
  form.elements.official_url.value = c.official_url ?? "";
  if (item.status !== "draft") node.classList.add("readonly");
  if (item.status === "approved") {
    const box = node.querySelector(".post-actions");
    box.hidden = false;
    const off = box.querySelector(".unpublish");
    off.addEventListener("click", async () => {
      off.disabled = true;
      try {
        await api(`/api/admin/opportunities/${item.id}/unpublish`, { method: "POST" });
        node.remove();
        msg.textContent = "Katalogdan olib tashlandi.";
      } catch (err) {
        msg.textContent = `Xato: ${err.message}`;
        off.disabled = false;
      }
    });
    const btn = box.querySelector(".post");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await api(`/api/admin/opportunities/${item.id}/post`, { method: "POST" });
        msg.textContent = "Kanalga yuborildi.";
      } catch (err) {
        msg.textContent = `Xato: ${err.message}`;
        btn.disabled = false;
      }
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const action = e.submitter?.value;
    const f = form.elements;
    const card = {
      ...c,
      title_uz: f.title_uz.value.trim(),
      summary_uz: f.summary_uz.value.trim(),
      type: f.type.value,
      deadline: f.deadline.value || null,
      eligibility: f.eligibility.value,
      funding: f.funding.value,
      requirements_uz: lines(f.requirements_uz.value),
      documents_uz: lines(f.documents_uz.value),
      official_url: f.official_url.value.trim() || null,
    };
    for (const b of form.querySelectorAll("button")) b.disabled = true;
    try {
      await api(`/api/admin/opportunities/${item.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, card }),
      });
      node.remove();
      msg.textContent = action === "approve" ? "Tasdiqlandi." : "Rad etildi.";
      if (!list.children.length && !cursor) empty.hidden = false;
    } catch (err) {
      msg.textContent = `Xato: ${err.message}`;
      for (const b of form.querySelectorAll("button")) b.disabled = false;
    }
  });
  return node;
}

function renderStory(st) {
  const node = document.getElementById("story").content.firstElementChild.cloneNode(true);
  node.querySelector(".meta").textContent = `${st.author} · ${st.program}, ${st.year} · ${st.createdAt.slice(0, 10)}`;
  node.querySelector(".story-text").textContent = st.text;
  for (const [cls, action] of [["approve", "approve"], ["reject", "reject"]]) {
    node.querySelector(`.${cls}`).addEventListener("click", async () => {
      try {
        await api(`/api/admin/stories/${st.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
        node.remove();
        msg.textContent = action === "approve" ? "Tasdiqlandi." : "Rad etildi.";
      } catch (err) {
        msg.textContent = `Xato: ${err.message}`;
      }
    });
  }
  return node;
}

async function loadStories() {
  list.replaceChildren();
  more.hidden = true;
  msg.textContent = "Yuklanmoqda…";
  try {
    const data = await api("/api/admin/stories?status=draft");
    for (const st of data.items) list.append(renderStory(st));
    empty.hidden = data.items.length > 0;
    msg.textContent = "";
  } catch (err) {
    msg.textContent = `Xato: ${err.message}`;
  }
}

const day = (iso) => (iso ? iso.slice(0, 10) : "—");

function renderSource(src) {
  const node = document.getElementById("source").content.firstElementChild.cloneNode(true);
  const name = node.querySelector(".source-name");
  name.textContent = src.name;
  name.href = src.url;
  const state = node.querySelector(".state");
  state.textContent = src.failures ? `${src.failures} marta ketma-ket xato` : "Ishlayapti";
  state.classList.add(src.failures ? "flag" : "ok-text");
  node.querySelector(".meta").textContent =
    `Oxirgi muvaffaqiyat: ${day(src.lastOkAt)} · Topilgan yozuvlar: ${src.lastItems ?? "—"} · Tekshirildi: ${day(src.checkedAt)}`;
  if (src.failures && src.lastError) {
    const err = node.querySelector(".source-error");
    err.textContent = `Xato (${day(src.lastErrorAt)}): ${src.lastError}`;
    err.hidden = false;
  }
  return node;
}

async function loadSources() {
  list.replaceChildren();
  more.hidden = true;
  msg.textContent = "Yuklanmoqda…";
  try {
    const data = await api("/api/admin/sources");
    const failing = data.items.filter((s) => s.failures > 0).length;
    const summary = document.createElement("p");
    summary.className = "summary";
    summary.textContent = `${data.items.length} ta manba · ${failing} tasi ishlamayapti`;
    if (data.items.length) list.append(summary);
    for (const src of data.items) list.append(renderSource(src));
    empty.hidden = data.items.length > 0;
    msg.textContent = "";
  } catch (err) {
    msg.textContent = `Xato: ${err.message}`;
  }
}

function renderGuide(g) {
  const node = document.getElementById("guide").content.firstElementChild.cloneNode(true);
  node.querySelector(".guide-title").textContent = g.title;
  node.querySelector(".meta").textContent = `${g.summary} · ${g.minutes} daqiqa`;
  const btn = node.querySelector(".post");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await api(`/api/admin/guides/${encodeURIComponent(g.id)}/post`, { method: "POST" });
      msg.textContent = `«${g.title}» kanalga yuborildi.`;
    } catch (err) {
      msg.textContent = `Xato: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
  return node;
}

// Guides are the Mini App's static file; posting goes through the admin API.
async function loadGuides() {
  list.replaceChildren();
  more.hidden = true;
  msg.textContent = "Yuklanmoqda…";
  try {
    const res = await fetch("/app/guides.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const guides = await res.json();
    for (const g of guides) list.append(renderGuide(g));
    empty.hidden = guides.length > 0;
    msg.textContent = "";
  } catch (err) {
    msg.textContent = `Xato: ${err.message}`;
  }
}

async function load(reset) {
  if (status === "stories") return loadStories();
  if (status === "guides") return loadGuides();
  if (status === "sources") return loadSources();
  if (reset) {
    list.replaceChildren();
    cursor = null;
  }
  msg.textContent = "Yuklanmoqda…";
  try {
    const q = new URLSearchParams({ status, limit: "20" });
    if (cursor) q.set("cursor", cursor);
    const data = await api(`/api/admin/opportunities?${q}`);
    for (const item of data.items) list.append(render(item));
    cursor = data.nextCursor;
    more.hidden = !cursor;
    empty.hidden = list.children.length > 0;
    msg.textContent = "";
  } catch (err) {
    msg.textContent = `Xato: ${err.message}`;
  }
}

const tabs = document.getElementById("tabs");

function selectTab(b) {
  for (const x of tabs.children) {
    x.classList.toggle("active", x === b);
    x.setAttribute("aria-pressed", String(x === b));
  }
  status = b.dataset.status;
  load(true);
}

tabs.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-status]");
  if (!b) return;
  history.replaceState(null, "", `#${b.dataset.status}`);
  selectTab(b);
});
more.addEventListener("click", () => load(false));

api("/api/admin/me").then((d) => (document.getElementById("me").textContent = d.email)).catch(() => {});
// A tab can be opened by link: /admin/#sources
selectTab(tabs.querySelector(`button[data-status="${CSS.escape(location.hash.slice(1))}"]`) ?? tabs.querySelector("button[data-status]"));
