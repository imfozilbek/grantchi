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

  // Competitions
  { id: "devpost", name: "Devpost", kind: "devpost", url: "https://devpost.com/api/hackathons?status[]=open&order_by=recently-added", everyHours: 24 },
];
