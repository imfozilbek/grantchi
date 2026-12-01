// Pure helpers of the Mini App: labels, deadlines, matching. No DOM here, so they are unit-tested.

export const TYPES = {
  scholarship: "Stipendiya", grant: "Grant", fellowship: "Fellowship", internship: "Amaliyot",
  exchange: "Almashinuv", competition: "Tanlov", hackathon: "Xakaton", olympiad: "Olimpiada",
  conference: "Konferensiya", summer_school: "Yozgi maktab", course: "Kurs",
  startup_program: "Startap dasturi", volunteering: "Volontyorlik", other: "Boshqa",
};

/** Catalog filter chips: label → the types it covers. */
export const TYPE_FILTERS = [
  { id: "all", label: "Hammasi", types: null },
  { id: "study", label: "Stipendiyalar", types: ["scholarship", "fellowship", "exchange", "summer_school"] },
  { id: "contest", label: "Tanlovlar", types: ["competition", "hackathon", "olympiad", "startup_program"] },
  { id: "intern", label: "Amaliyot", types: ["internship", "volunteering"] },
  { id: "grant", label: "Grantlar", types: ["grant"] },
  { id: "learn", label: "Kurs va konferensiya", types: ["course", "conference"] },
];

export const LEVELS = [
  { id: "school", label: "Maktab / litsey" },
  { id: "bachelor", label: "Bakalavriat" },
  { id: "master", label: "Magistratura" },
  { id: "phd", label: "Doktorantura (PhD)" },
  { id: "professional", label: "Ishlayman" },
];

export const COUNTRIES = {
  TR: "Turkiya", KR: "Janubiy Koreya", CN: "Xitoy", JP: "Yaponiya", DE: "Germaniya", HU: "Vengriya",
  US: "AQSh", GB: "Buyuk Britaniya", FR: "Fransiya", IT: "Italiya", KZ: "Qozog‘iston", KG: "Qirg‘iziston",
  RU: "Rossiya", UZ: "O‘zbekiston", IN: "Hindiston", SE: "Shvetsiya", CH: "Shveytsariya", NL: "Niderlandiya",
  CA: "Kanada", AU: "Avstraliya", AE: "BAA", MY: "Malayziya", PL: "Polsha", CZ: "Chexiya", ES: "Ispaniya",
  BE: "Belgiya", AT: "Avstriya", FI: "Finlandiya", NO: "Norvegiya", DK: "Daniya", SG: "Singapur", ONLINE: "Onlayn",
};

/** Profile country choices. "EU" stands for any EU member listed below. */
export const PROFILE_COUNTRIES = ["TR", "KR", "CN", "JP", "DE", "HU", "EU", "US", "GB", "ONLINE", "ANY"];
export const PROFILE_COUNTRY_LABELS = { ...COUNTRIES, EU: "Yevropa", ANY: "Farqi yo‘q" };
const EU = new Set(["DE", "HU", "FR", "IT", "SE", "NL", "PL", "CZ", "ES", "BE", "AT", "FI", "DK"]);

export const FUNDING = { full: "To‘liq", partial: "Qisman", none: "Moliyalashsiz", unknown: "Noma’lum" };
/** Funding as a phrase for lists; empty when unknown. */
export function fundingPhrase(f) {
  return { full: "To‘liq moliyalash", partial: "Qisman moliyalash", none: "Moliyalashsiz" }[f] ?? "";
}
export const ELIGIBILITY = {
  all: "Hamma uchun ochiq",
  uzbekistan_eligible: "O‘zbekiston fuqarolari mumkin",
  not_eligible: "O‘zbekiston fuqarolari uchun emas",
  unknown: "Shartlarni tekshiring",
};
export const STATUSES = { saved: "Saqlangan", preparing: "Tayyorlanmoqda", submitted: "Topshirildi", result: "Natija" };

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];

export function countryName(code) {
  return COUNTRIES[code] ?? code;
}

/** Whole days from today (local) to the deadline; null without a deadline. */
export function daysLeft(deadline, now = new Date()) {
  if (!deadline) return null;
  const [y, m, d] = deadline.split("-").map(Number);
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end - today) / 86_400_000);
}

export function formatDate(deadline) {
  if (!deadline) return "";
  const [y, m, d] = deadline.split("-").map(Number);
  return `${d}-${MONTHS[m - 1]} ${y}`;
}

/** Short deadline label for lists. */
export function dueLabel(deadline, now = new Date()) {
  const n = daysLeft(deadline, now);
  if (n === null) return "Muddat ko‘rsatilmagan";
  if (n < 0) return "Muddati o‘tgan";
  if (n === 0) return "Bugun oxirgi kun";
  if (n === 1) return "Ertaga oxirgi kun";
  if (n <= 30) return `${n} kun qoldi`;
  return formatDate(deadline);
}

/**
 * How well an item fits the profile: higher is better, -1 means it does not fit
 * (wrong level, or closed to Uzbek citizens). Unknown facts never exclude an item.
 */
export function matchScore(item, profile) {
  if (item.locked) return 0;
  if (item.eligibility === "not_eligible") return -1;
  let score = 0;
  const levels = item.levels ?? [];
  if (profile.level && levels.length && !levels.includes("any")) {
    if (!levels.includes(profile.level)) return -1;
    score += 3;
  }
  const want = profile.countries ?? [];
  const have = item.countries ?? [];
  if (want.length && !want.includes("ANY") && have.length) {
    const hit = have.some((c) => want.includes(c) || (want.includes("EU") && EU.has(c)));
    if (hit) score += 2;
  }
  if (item.eligibility === "uzbekistan_eligible") score += 2;
  if (item.funding === "full") score += 1;
  return score;
}

/** Items for "Profilingizga mos": fitting ones, best first, then nearest deadline. */
export function forYou(items, profile, now = new Date(), limit = 10) {
  return items
    .filter((i) => !i.locked)
    .map((i) => ({ i, s: matchScore(i, profile), d: daysLeft(i.deadline, now) }))
    .filter((x) => x.s >= 0 && (x.d === null || x.d >= 0))
    .sort((a, b) => b.s - a.s || (a.d ?? 9999) - (b.d ?? 9999))
    .slice(0, limit)
    .map((x) => x.i);
}

/** The most urgent open item with a deadline in the next 21 days, preferring ones that fit. */
export function urgent(items, profile, now = new Date()) {
  const soon = items
    .filter((i) => !i.locked && matchScore(i, profile) >= 0)
    .map((i) => ({ i, d: daysLeft(i.deadline, now) }))
    .filter((x) => x.d !== null && x.d >= 0 && x.d <= 21)
    .sort((a, b) => a.d - b.d);
  return soon[0]?.i ?? null;
}

/** Catalog search and type filter. */
export function filterItems(items, { query = "", filter = "all" } = {}) {
  const types = TYPE_FILTERS.find((f) => f.id === filter)?.types ?? null;
  const q = query.trim().toLowerCase();
  return items.filter((i) => {
    if (types && !types.includes(i.type)) return false;
    if (!q) return true;
    const hay = [i.title, i.summary, ...(i.countries ?? []).map(countryName), TYPES[i.type] ?? "", ...(i.fields ?? [])].join(" ").toLowerCase();
    return hay.includes(q);
  });
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Only http(s) links leave the app. */
export function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
