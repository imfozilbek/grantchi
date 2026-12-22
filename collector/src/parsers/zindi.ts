import type { RawItem } from "../types.js";

interface ZindiCompetition {
  id: string;
  title: string;
  kind?: string;
  open?: boolean;
  is_access_restricted?: boolean;
  secret_code_required?: boolean;
  reward?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  is_beginner_friendly?: boolean;
}

/** Open, public competitions from the Zindi API. */
export function parseZindi(json: string, sourceId: string): RawItem[] {
  const data = JSON.parse(json) as { data?: ZindiCompetition[] };
  return (data.data ?? [])
    .filter((c) => c.open && !c.is_access_restricted && !c.secret_code_required)
    .map((c) => {
      const url = `https://zindi.africa/competitions/${c.id}`;
      return {
        sourceId,
        url,
        title: c.title,
        text: [
          `Data science competition on Zindi (online, open globally): ${c.title}`,
          c.kind ? `Kind: ${c.kind}` : "",
          c.reward ? `Reward: ${c.reward}` : "",
          c.start_time ? `Starts: ${c.start_time.slice(0, 10)}` : "",
          c.end_time ? `Submission deadline: ${c.end_time.slice(0, 10)}` : "",
          c.is_beginner_friendly ? "Beginner friendly" : "",
          `Official page: ${url}`,
        ]
          .filter(Boolean)
          .join("\n"),
        // Long competitions stay open for months; the age filter must not drop them.
        publishedAt: null,
      };
    });
}
