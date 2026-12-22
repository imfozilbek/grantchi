import type { Source } from "./types.js";

/**
 * Sources from docs/sources.md that can be read automatically (RSS, API, public Telegram preview).
 * Sites that block bots are covered through aggregators and Telegram channels instead.
 */
export const SOURCES: Source[] = [
  // International aggregators (daily)
  { id: "opportunitydesk", name: "Opportunity Desk", kind: "rss", url: "https://opportunitydesk.org/feed/", everyHours: 6, fetchArticle: true },
  { id: "opportunitiesforyouth", name: "Opportunities for Youth", kind: "rss", url: "https://opportunitiesforyouth.org/feed/", everyHours: 6, fetchArticle: true },
  { id: "globalsouth", name: "Global South Opportunities", kind: "rss", url: "https://www.globalsouthopportunities.com/feed/", everyHours: 6, fetchArticle: true },
  { id: "profellow", name: "ProFellow", kind: "rss", url: "https://www.profellow.com/feed/", everyHours: 24, fetchArticle: true },

  // Uzbek sources
  { id: "grantlar", name: "Grantlar.uz", kind: "rss", url: "https://grantlar.uz/feed/", everyHours: 6, fetchArticle: true },
  { id: "tg-grantgouz", name: "GrantGO", kind: "telegram", url: "https://t.me/s/grantgouz", everyHours: 6 },
  { id: "tg-yoshlaragentligi", name: "Yoshlar ishlari agentligi", kind: "telegram", url: "https://t.me/s/yoshlaragentligi", everyHours: 12 },
  { id: "tg-eduuz", name: "Oliy ta'lim vazirligi", kind: "telegram", url: "https://t.me/s/eduuz", everyHours: 12 },

  // Official programmes
  { id: "usembassy-uz", name: "AQSh elchixonasi (Toshkent)", kind: "rss", url: "https://uz.usembassy.gov/feed/", everyHours: 24, fetchArticle: true },
  { id: "stipendiumhungaricum", name: "Stipendium Hungaricum", kind: "rss", url: "https://stipendiumhungaricum.hu/feed/", everyHours: 72, fetchArticle: true },
  { id: "osce-academy", name: "OSCE Academy Bishkek", kind: "rss", url: "https://osce-academy.net/feed/", everyHours: 72, fetchArticle: true },
  { id: "swedish-institute", name: "Swedish Institute", kind: "rss", url: "https://si.se/en/feed/", everyHours: 72, fetchArticle: true },

 // More aggregators with live RSS (checked 27.09.2026)
  { id: "opportunitiescircle", name: "Opportunities Circle", kind: "rss", url: "https://opportunitiescircle.com/feed/", everyHours: 12, fetchArticle: true },
  { id: "oyaop", name: "OYA Opportunities", kind: "rss", url: "https://oyaop.com/feed/", everyHours: 12, fetchArticle: true },
  { id: "fundsforngos", name: "fundsforNGOs", kind: "rss", url: "https://www.fundsforngos.org/feed/", everyHours: 24, fetchArticle: true },
  { id: "mladiinfo", name: "Mladiinfo", kind: "rss", url: "https://www.mladiinfo.eu/feed/", everyHours: 48, fetchArticle: true },
  { id: "opportunitiescorners", name: "Opportunities Corners", kind: "rss", url: "https://opportunitiescorners.com/feed/", everyHours: 12, fetchArticle: true },
  { id: "scholarshipscorner", name: "Scholarships Corner", kind: "rss", url: "https://scholarshipscorner.website/feed/", everyHours: 12, fetchArticle: true },
  { id: "twas", name: "TWAS", kind: "rss", url: "https://twas.org/rss.xml", everyHours: 72, fetchArticle: true },

  // Telegram channels: Uzbek official bodies and CIS / Central Asia aggregators
  { id: "tg-uzedu", name: "Maktabgacha va maktab ta'limi vazirligi", kind: "telegram", url: "https://t.me/s/uzedu", everyHours: 12 },
  { id: "tg-yoshlarittifoqi", name: "Yoshlar ittifoqi", kind: "telegram", url: "https://t.me/s/yoshlarittifoqi_uz", everyHours: 24 },
  { id: "tg-itpark", name: "IT Park Uzbekistan", kind: "telegram", url: "https://t.me/s/itpark_uz", everyHours: 24 },
  { id: "tg-uzvc", name: "UzVC", kind: "telegram", url: "https://t.me/s/uzvc_uz", everyHours: 48 },
  { id: "tg-undp-uz", name: "UNDP Uzbekistan", kind: "telegram", url: "https://t.me/s/undpuzbekistan", everyHours: 48 },
  { id: "tg-studyqa", name: "Stadika (StudyQA)", kind: "telegram", url: "https://t.me/s/studyqa", everyHours: 12 },
  { id: "tg-we-project", name: "Creative Asia", kind: "telegram", url: "https://t.me/s/we_project", everyHours: 12 },
  { id: "tg-grants-kz", name: "grants.kz", kind: "telegram", url: "https://t.me/s/grants_scholarships", everyHours: 12 },
  { id: "tg-edugrant", name: "EDUgrant", kind: "telegram", url: "https://t.me/s/edugrant_kg", everyHours: 24 },
  { id: "tg-joinyouthuz", name: "Grants and Opportunities", kind: "telegram", url: "https://t.me/s/joinyouthuz", everyHours: 24 },
  { id: "tg-opportunitiescircle", name: "Opportunities Circle (TG)", kind: "telegram", url: "https://t.me/s/opportunitiescircleofficial", everyHours: 24 },

  { id: "tg-yqq", name: "Yoshlarni qo'llab-quvvatlash", kind: "telegram", url: "https://t.me/s/YQQUZB_KANAL", everyHours: 24 },
  { id: "tg-grantsuzb", name: "GRANTS.UZ", kind: "telegram", url: "https://t.me/s/grantsuzb", everyHours: 48 },
  // education-in-russia.com closed on 01.12.2026; the Russian government quota is announced here now
  { id: "tg-educationinrussia", name: "Education in Russia (kvota)", kind: "telegram", url: "https://t.me/s/Educationin_Russia", everyHours: 24 },
  { id: "tg-globalscholarship", name: "The Global Scholarship", kind: "telegram", url: "https://t.me/s/theglobalscholarship", everyHours: 24 },

  // GrantGO: the sitemap lists every card with its last change
  { id: "grantgo", name: "GrantGO", kind: "sitemap", url: "https://grantgo.uz/sitemap.xml", everyHours: 12, match: "/grant/", fetchArticle: true },

  // Call for papers (computer science)
  { id: "wikicfp", name: "WikiCFP", kind: "rss", url: "http://www.wikicfp.com/cfp/rss?cat=computer%20science", everyHours: 24, fetchArticle: true },

  // Competitions
  { id: "devpost", name: "Devpost", kind: "devpost", url: "https://devpost.com/api/hackathons?status[]=open&order_by=recently-added", everyHours: 24 },
  { id: "zindi", name: "Zindi", kind: "zindi", url: "https://api.zindi.africa/v1/competitions", everyHours: 48 },

  // Listing pages without a feed: each new matching link is one item (checked 22.12.2026)
  { id: "turkiyeburslari", name: "Türkiye Bursları", kind: "links", url: "https://turkiyeburslari.gov.tr/en/announcements", everyHours: 72, match: "/announcements/[^/?]+-\\d+$", fetchArticle: true },
  {
    id: "scholars4dev",
    name: "Scholars4Dev",
    kind: "links",
    url: "https://www.scholars4dev.com/",
    everyHours: 24,
    match: "^https://www\\.scholars4dev\\.com/[a-z0-9-]+/$",
    exclude: "/(courses|scholarships-list|(uk|usa|canada|australia|europe|undergraduate|masters|phd)-scholarships|scholarships-in-[a-z-]+|top-[a-z0-9-]+|international-scholarships-for-women|science-engineering-technology-scholarships-for-international-students)/$",
    fetchArticle: true,
  },
  { id: "mlh", name: "MLH (online)", kind: "links", url: "https://mlh.io/seasons/2027/events", everyHours: 72, match: "utm_campaign=events", textMatch: "digital|online", fetchArticle: true },
  { id: "lablab", name: "lablab.ai", kind: "links", url: "https://lablab.ai/event", everyHours: 48, match: "lablab\\.ai/ai-hackathons/[^/?#]+$", maxLinks: 10, fetchArticle: true },
  { id: "ethglobal", name: "ETHGlobal (online)", kind: "links", url: "https://ethglobal.com/events", everyHours: 72, match: "ethglobal\\.com/events/[a-z0-9-]+$", textMatch: "online", fetchArticle: true },
  { id: "drivendata", name: "DrivenData", kind: "links", url: "https://www.drivendata.org/competitions/", everyHours: 72, match: "drivendata\\.org/competitions/\\d+/[^/]+/$", maxLinks: 10, fetchArticle: true },
  { id: "aicrowd", name: "AIcrowd", kind: "links", url: "https://www.aicrowd.com/challenges", everyHours: 72, match: "aicrowd\\.com/challenges/[^/?#]+$", textExclude: "completed", maxLinks: 10, fetchArticle: true },
  { id: "osce-jobs", name: "OSCE (internships)", kind: "links", url: "https://jobs.osce.org/vacancies", everyHours: 72, match: "/jobs/", textMatch: "intern|scholarship|fellow|junior professional", fetchArticle: true },

  // Official programme pages without a feed: re-read weekly, sent to the AI only when the text changes
  ...pages([
    ["chevening", "Chevening", "https://www.chevening.org/scholarships/"],
    ["gates-cambridge", "Gates Cambridge", "https://www.gatescambridge.org/apply/"],
    ["rhodes", "Rhodes Scholarship", "https://www.rhodeshouse.ox.ac.uk/scholarships/applications/"],
    ["knight-hennessy", "Knight-Hennessy Scholars", "https://knight-hennessy.stanford.edu/admission"],
    ["schwarzman", "Schwarzman Scholars", "https://www.schwarzmanscholars.org/admissions/"],
    ["yenching", "Yenching Academy", "https://yenchingacademy.pku.edu.cn/"],
    ["eskas", "Swiss Government Excellence Scholarships", "https://www.sbfi.admin.ch/sbfi/en/home/education/scholarships-and-grants/swiss-government-excellence-scholarships.html"],
    ["eiffel", "Eiffel Excellence Scholarship", "https://www.campusfrance.org/en/eiffel-scholarship-program-of-excellence"],
    ["humboldt", "Humboldt Foundation", "https://www.humboldt-foundation.de/en/apply/sponsorship-programmes"],
    ["jjwbgsp", "Joint Japan/World Bank Graduate Scholarship", "https://www.worldbank.org/en/programs/scholarships"],
    ["adb-jsp", "ADB-Japan Scholarship", "https://www.adb.org/work-with-us/careers/japan-scholarship-program"],
    ["isdb", "IsDB Scholarships", "https://www.isdb.org/scholarships"],
    ["jds", "JDS (Japan) for Uzbekistan", "https://www.jds-scholarship.org/country/uzbekistan/"],
    ["mext", "MEXT (Study in Japan)", "https://www.studyinjapan.go.jp/en/planning/scholarships/mext-scholarships/"],
    ["erasmus-mundus", "Erasmus Mundus", "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en"],
    ["open-doors", "Open Doors olympiad (Russia)", "https://od.globaluni.ru/"],
    ["itec", "ITEC courses (India)", "https://www.itecgoi.in/"],
    ["mit-solve", "MIT Solve challenges", "https://solve.mit.edu/challenges"],
    ["imagine-cup", "Microsoft Imagine Cup", "https://imaginecup.microsoft.com/"],
    ["hult-prize", "Hult Prize", "https://www.hultprize.org/"],
    ["techstars", "Techstars accelerators", "https://www.techstars.com/accelerators"],
    ["seedstars", "Seedstars", "https://www.seedstars.com/"],
    ["astana-hub", "Astana Hub programmes", "https://astanahub.com/en/service/"],
  ]),
];

/** Programme pages are checked weekly: calls open once a year and rarely change. */
function pages(list: [id: string, name: string, url: string][]): Source[] {
  return list.map(([id, name, url]) => ({ id, name, kind: "page", url, everyHours: 168 }));
}
