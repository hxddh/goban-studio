/** The dates of game records (sgf.js). */

/**
 * DT as { text, date }: the value as written when it is a valid SGF date
 * ("1846", "1846-09", "1846-09-11", and lists with the FF[4] shortcuts such
 * as "1933-10-16,17" or "1996-12-27,28,1997-01-03"), with the Date of its
 * first day. Dots and slashes between the parts are read as hyphens, and
 * "1846-9-1" as "1846-09-01". Anything else has no Date, but is kept as it
 * was written ("Spring 1846"): { text, date: null }.
 */
export function parseDate(raw) {
  const none = { text: String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80), date: null };
  const text = none.text.replace(/\s*,\s*/g, ",").replace(/[./]/g, "-").replace(/(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?![\d-])/g, (_, y, m, d) => [y, m.padStart(2, "0"), d && d.padStart(2, "0")].filter(Boolean).join("-"));
  if (!text) return none;
  const parts = text.split(",");
  const okMonth = (m) => m >= 1 && m <= 12;
  const okDay = (d) => d >= 1 && d <= 31;
  let date = null;
  let had = ""; // what the previous item gave: "y", "ym" or "ymd"
  for (const part of parts) {
    const full = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(part);
    if (full) {
      const [, y, m, d] = full;
      if ((m && !okMonth(Number(m))) || (d && !okDay(Number(d)))) return none;
      had = d ? "ymd" : m ? "ym" : "y";
      date ||= new Date(Number(y), m ? Number(m) - 1 : 0, d ? Number(d) : 1);
      continue;
    }
    // Shortcuts lean on the item before: "MM-DD" after a month or a day,
    // "DD" after a day, "MM" after a month.
    const short = /^(\d{2})(?:-(\d{2}))?$/.exec(part);
    if (!short || !had || had === "y") return none;
    const [, a, b] = short;
    if (b) {
      if (!okMonth(Number(a)) || !okDay(Number(b))) return none;
      had = "ymd";
    } else if (had === "ymd") {
      if (!okDay(Number(a))) return none;
    } else if (!okMonth(Number(a))) return none;
  }
  return { text, date };
}
