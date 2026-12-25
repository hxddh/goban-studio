/**
 * The clock of a new game: which kind, and below it its few numbers.
 * The value is one word (model/clock.js), kept in the settings.
 */
import { t } from "../i18n.js";
import { TIME_RANGE, byoyomiMain, parseTime, timeWord } from "../model/clock.js";
import { Segmented, Stepper } from "./parts.jsx";

/** A time control in words: "10 min + 3×30 s". */
export function timeText(word, size) {
  const tc = parseTime(word, size);
  if (!tc) return t("time.none");
  if (tc.kind === "move") return t("time.move", [tc.period]);
  if (tc.kind === "byo") return t("time.byo", [Math.round(tc.main / 60), tc.periods, tc.period]);
  return t("time.fis", [Math.round(tc.main / 60), tc.inc]);
}

const minutes = (v) => t("time.minutes", [Math.round(v / 60)]);
const seconds = (v) => t("time.seconds", [v]);

export function TimeField({ value, size, onChange }) {
  const tc = parseTime(value, size);
  const kind = tc?.kind || "none";
  const pick = (k) => {
    const main = tc?.main || byoyomiMain(size);
    if (k === "none") onChange("none");
    else if (k === "move") onChange(timeWord({ kind: k, period: tc?.period || 30 }));
    else if (k === "byo") onChange(timeWord({ kind: k, main, periods: 3, period: tc?.period || 30 }));
    else onChange(timeWord({ kind: k, main, inc: 10 }));
  };
  // The first press from the quick values (a minute at a time) is enough; long games step by five.
  const mainStep = tc?.main >= 1200 ? 300 : 60;
  const field = (key, format, step) => {
    const [min, max, by] = TIME_RANGE[key === "period" && kind === "move" ? "move" : key];
    const label = { main: t("time.main"), periods: t("time.byoRow"), period: t("time.each"), inc: t("time.add") }[key];
    return <Stepper label={label} value={tc[key]} min={min} max={max} step={step || by} onChange={(v) => onChange(timeWord({ ...tc, [key]: v }))} format={format} />;
  };
  const kinds = [
    { value: "none", label: t("time.kind.none") },
    { value: "move", label: t("time.kind.move") },
    { value: "byo", label: t("time.kind.byo") },
    { value: "fis", label: t("time.kind.fis") },
  ];
  return (
    <>
      <div class="row">
        <span>{t("newGame.time")}</span>
        <Segmented label={t("newGame.time")} value={kind} onChange={pick} options={kinds} />
      </div>
      {tc?.main > 0 && (
        <div class="row sub">
          <span>{t("time.main")}</span>
          {field("main", minutes, mainStep)}
        </div>
      )}
      {kind === "byo" && (
        <div class="row sub">
          <span>{t("time.byoRow")}</span>
          <span class="stepper-pair">
            {field("periods", (v) => t("time.times", [v]))}
            {field("period", seconds)}
          </span>
        </div>
      )}
      {kind === "move" && (
        <div class="row sub">
          <span>{t("time.each")}</span>
          {field("period", seconds)}
        </div>
      )}
      {kind === "fis" && (
        <div class="row sub">
          <span>{t("time.add")}</span>
          {field("inc", seconds)}
        </div>
      )}
    </>
  );
}
