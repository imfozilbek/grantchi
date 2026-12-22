import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { parse } from "node-html-parser";
import type { RawItem, Source } from "../types.js";
import { extractArticleText, htmlToText } from "./text.js";

/**
 * An official programme page without a feed. The whole page is one item; its
 * key carries a hash of the text, so the page is sent to the AI again only
 * when its text changes (a new call, new dates).
 */
export function parsePage(html: string, source: Source): RawItem[] {
  const text = pageText(html, source.selector);
  if (text.length < 200) return [];
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 12);
  return [
    {
      sourceId: source.id,
      url: source.url,
      key: `${source.url}${source.url.includes("?") ? "&" : "?"}grantchi_v=${hash}`,
      title: source.name,
      text,
      publishedAt: null,
      official: true,
    },
  ];
}

function pageText(html: string, selector?: string): string {
  if (selector) {
    const el = parse(html, { blockTextElements: { script: false, style: false } }).querySelector(selector);
    if (el) return extractArticleText(el.outerHTML);
  }
  const main = extractArticleText(html);
  // Some sites wrap only a heading in <article> or <main>; then the whole page is the better text.
  return main.length >= 500 ? main : htmlToText(html).slice(0, 12_000);
}

/**
 * A listing page (announcements, open hackathons). Each link that matches the
 * source's patterns is one item; its page is fetched for the full text later.
 */
export function parseLinks(html: string, source: Source): RawItem[] {
  const root = parse(html, { blockTextElements: { script: false, style: false } });
  const match = source.match ? new RegExp(source.match) : null;
  const exclude = source.exclude ? new RegExp(source.exclude) : null;
  const textMatch = source.textMatch ? new RegExp(source.textMatch, "i") : null;
  const textExclude = source.textExclude ? new RegExp(source.textExclude, "i") : null;
  const items = new Map<string, RawItem>();
  // A card often has several links to the same page (title, image, status badge);
  // one excluded text (e.g. "Completed") drops the page.
  const dropped = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    let url: string;
    try {
      url = new URL(a.getAttribute("href")!, source.url).toString();
    } catch {
      continue;
    }
    if (!/^https?:/.test(url) || url.split("#")[0] === source.url) continue;
    if (match && !match.test(url)) continue;
    if (exclude?.test(url)) continue;
    const text = a.textContent.replace(/\s+/g, " ").trim();
    if (textExclude?.test(text)) {
      dropped.add(url);
      continue;
    }
    if (textMatch && !textMatch.test(text)) continue;
    const prev = items.get(url);
    // The same link often appears twice (image and title); keep the longer text.
    if (!prev || text.length > prev.text.length) {
      items.set(url, { sourceId: source.id, url, title: text.slice(0, 200) || url, text, publishedAt: null });
    }
  }
  return [...items.values()].filter((it) => !dropped.has(it.url)).slice(0, source.maxLinks ?? 15);
}

/** Pages listed in a sitemap, with lastmod as the publication date. */
export function parseSitemap(xml: string, source: Source): RawItem[] {
  const doc = new XMLParser().parse(xml) as { urlset?: { url?: unknown } };
  const raw = doc.urlset?.url;
  const entries = (Array.isArray(raw) ? raw : raw ? [raw] : []) as { loc?: string; lastmod?: string }[];
  const match = source.match ? new RegExp(source.match) : null;
  return entries
    .filter((e) => e.loc && e.lastmod && (!match || match.test(e.loc)))
    .map((e) => {
      const date = new Date(e.lastmod!);
      return {
        sourceId: source.id,
        url: e.loc!,
        title: titleFromSlug(e.loc!),
        text: "",
        publishedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      };
    });
}

function titleFromSlug(url: string): string {
  const slug = new URL(url).pathname.split("/").filter(Boolean).pop() ?? url;
  return decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
}
