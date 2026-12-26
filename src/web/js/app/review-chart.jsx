/**
 * The review's balance chart: who was ahead after each move, filling in
 * as the analysis goes, with its key moments marked once it is done. It
 * follows the "analysis" slice (store.js), so a tick of the analysis
 * re-renders the chart and not the review around it. Out of review.jsx.
 */
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { BLACK, WHITE, coordLabel, formatPoints } from "../rules.js";
import { t } from "../i18n.js";
import { state, useSlice } from "./store.js";
import * as C from "./controller.js";
import { Stone, Thumb } from "./parts.jsx";
import { colorName } from "./game-view.js";

/**
 * The moments the chart marks: a classic's famous moves; else KataGo's key
 * mistakes (with their stories), or the offline estimate's turning points
 * (nothing more), never while the analysis is still running.
 */
function chartMoments(r) {
  const m = r.model;
  if (r.meta.classic) {
    const line = r.game.mainLine();
    return (r.meta.classic.moments || []).filter((mo) => line[mo.index]?.move).map((mo) => ({ index: mo.index, color: line[mo.index].move.color, played: line[mo.index].move, km: null, famous: true }));
  }
  if (!r.settled || !m || m.confidence === "none") return [];
  if (m.confidence === "high") return r.keyMoves.map((km) => ({ index: km.index, color: km.move.color, played: km.move, km }));
  return m.moments.map((mo) => ({ index: mo.index, color: mo.color, played: mo.played, km: null }));
}

/** The band over the curve where the moments' numbers stand, in px, and the least room between two of them. */
const LABELS = 18;
const LABEL_GAP = 26;

export function Chart() {
  useSlice("analysis");
  const r = state.review;
  // (A classic brings who was ahead, in points; the win rate waits for KataGo here.)
  const pts = r.leads ? r.points.map((p, i) => p || r.leads[i]) : r.points;
  const n = pts.length;
  // Drawn at its size on screen, so lines and numbers keep theirs at any window.
  const svg = useRef(null);
  const [{ W, FULL }, setBox] = useState({ W: 440, FULL: 148 });
  useLayoutEffect(() => {
    const measure = () => svg.current?.clientWidth && setBox((b) => (b.W === svg.current.clientWidth && b.FULL === svg.current.clientHeight ? b : { W: svg.current.clientWidth, FULL: svg.current.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg.current);
    return () => ro.disconnect();
  }, []);
  const H = FULL - LABELS;
  const [hover, setHover] = useState(null);
  const [mode, setMode] = useState("winrate");
  const hasRate = pts.every((p) => !p || Number.isFinite(p.winrate));
  const hasScore = pts.some((p) => p && Number.isFinite(p.scoreLead));
  const useScore = (mode === "score" || !hasRate) && hasScore;
  const peak = useScore ? Math.max(15, Math.min(40, Math.ceil(Math.max(...pts.map((p) => (p && Number.isFinite(p.scoreLead) ? Math.abs(p.scoreLead) : 0))) / 5) * 5)) : 1;
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const yOf = (p) => {
    if (!useScore) return (1 - p.winrate) * H;
    const clamped = Math.max(-peak, Math.min(peak, p.scoreLead || 0));
    return (0.5 - (clamped / peak) * 0.46) * H;
  };
  let d = "";
  let started = false;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!p) continue;
    d += `${started ? "L" : "M"}${x(i).toFixed(1)},${yOf(p).toFixed(1)}`;
    started = true;
  }
  const lastIdx = pts.reduce((a, p, i) => (p ? i : a), -1);
  const area = started ? `${d}L${x(lastIdx).toFixed(1)},${H / 2}L0,${H / 2}Z` : "";
  const cur = C.reviewIndex();
  const idxAt = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return Math.round(k * (n - 1));
  };
  const line = r.game.mainLine();
  const hv = hover != null ? line[hover] : null;
  // Numbers over the moments, left to right, while there is room; the one on the board always has its own.
  const moments = chartMoments(r).filter((k) => pts[k.index]).sort((a, b) => a.index - b.index);
  const numbered = new Set(moments.filter((k) => k.index === cur).map((k) => k.index));
  for (const k of moments) if (![...numbered].some((i) => i !== k.index && Math.abs(x(i) - x(k.index)) < LABEL_GAP)) numbered.add(k.index);
  return (
    <figure class="chart big">
      <div class="chart-box" onPointerLeave={() => setHover(null)}>
        <svg ref={svg} viewBox={`0 ${-LABELS} ${W} ${FULL}`} role="img" aria-label={t("review.chartLabel")} onClick={(e) => C.reviewGoto(idxAt(e))} onPointerMove={(e) => setHover(idxAt(e))}>
          <defs>
            <clipPath id="above">
              <rect x="0" y="0" width={W} height={H / 2} />
            </clipPath>
            <clipPath id="below">
              <rect x="0" y={H / 2} width={W} height={H / 2} />
            </clipPath>
          </defs>
          {area && <path d={area} class="chart-black" clip-path="url(#above)" />}
          {area && <path d={area} class="chart-white" clip-path="url(#below)" />}
          <line x1="0" x2={W} y1={H / 2} y2={H / 2} class="chart-mid" />
          {started && <path d={d} class="chart-line" />}
          {cur >= 0 && <line x1={x(cur)} x2={x(cur)} y1="0" y2={H} class="chart-cursor" />}
          {cur >= 0 && pts[cur] && <circle cx={x(cur)} cy={yOf(pts[cur])} r="4.5" class="chart-dot" />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} class="chart-hover" />}
          {hover != null && pts[hover] && <circle cx={x(hover)} cy={yOf(pts[hover])} r="3" class="chart-hover-dot" />}
          {moments.map((k) => {
            const kx = x(k.index);
            const ky = yOf(pts[k.index]);
            return (
              <g
                class={`chart-key ${k.famous ? "" : "bad"} ${k.index === cur ? "on" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (k.km) C.focusMistake(k.km);
                  else C.reviewGoto(k.index);
                }}
              >
                <title>{t("review.moveLabel", [k.index, colorName(k.color), coordLabel(k.played.x, k.played.y, r.game.size)])}</title>
                <rect x={kx - 8} y={ky - 8} width="16" height="16" />
                {numbered.has(k.index) && k.index !== cur && <line x1={kx} x2={kx} y1="-2" y2={ky} />}
                {k.index !== cur && <circle cx={kx} cy={ky} r="3.5" />}
                {numbered.has(k.index) && (
                  <text x={Math.max(8, Math.min(W - 8, kx))} y="-6">
                    {k.index}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hv && (
          // Under the chart (over it, it covered the result line), and kept inside its width at both ends.
          <div class="chart-tip" style={{ left: `clamp(48px, ${(x(hover) / W) * 100}%, calc(100% - 48px))` }}>
            <Thumb thumb={hv.board.signMap.map((row) => row.map((v) => (v > 0 ? "b" : v < 0 ? "w" : ".")).join("")).join("")} size={r.game.size} />
            <span>
              {t("review.moveShort", [hover])}
              {pts[hover] ? ` · ${t("play.evalText", [colorName(pts[hover].scoreLead >= 0 ? BLACK : WHITE), formatPoints(Math.round(Math.abs(pts[hover].scoreLead) * 2) / 2)])}` : ""}
            </span>
          </div>
        )}
      </div>
      <figcaption>
        <span>
          <Stone color={BLACK} size={10} /> {t("review.blackAhead")}
        </span>
        {hasScore && !hasRate && <span>{t("review.chartScore")}</span>}
        {hasScore && hasRate && (
          <button type="button" class="chart-mode" onClick={() => setMode(useScore ? "winrate" : "score")} title={t("review.chartMode")}>
            {t(useScore ? "review.chartScore" : "review.chartWinrate")}
          </button>
        )}
        <span>
          {t("review.whiteAhead")} <Stone color={WHITE} size={10} />
        </span>
      </figcaption>
    </figure>
  );
}

/** The lead that reaches the edge of the line under the panel. */
const TRACK_PEAK = 40;

/**
 * The whole game as one line at the foot of the review, and the way along
 * it: black over the middle, white under it, the key moves as dots. It is
 * a range input (drag, arrows, Home and End) drawn as the curve. A lead of
 * a few points is the common case, so small leads are drawn larger than
 * their share.
 */
export function Track() {
  useSlice("analysis");
  const r = state.review;
  const pts = r.leads ? r.points.map((p, i) => p || r.leads[i]) : r.points;
  const n = pts.length;
  const box = useRef(null);
  // Its height is the style sheet's: a low window has a lower line.
  const [[W, H], setSize] = useState([440, 64]);
  useLayoutEffect(() => {
    const measure = () => box.current?.clientWidth && setSize([box.current.clientWidth, box.current.clientHeight]);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const mid = H / 2;
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (p) => {
    const lead = Number.isFinite(p.scoreLead) ? p.scoreLead : (p.winrate - 0.5) * 2 * TRACK_PEAK;
    return mid - Math.sign(lead) * Math.sqrt(Math.min(1, Math.abs(lead) / TRACK_PEAK)) * (mid - 4);
  };
  const have = pts.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const d = have.map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(pts[i]).toFixed(1)}`).join("");
  const area = have.length > 1 ? `${d}L${x(have.at(-1)).toFixed(1)},${mid}L${x(have[0]).toFixed(1)},${mid}Z` : "";
  const cur = C.reviewIndex();
  const moments = chartMoments(r).filter((k) => pts[k.index]);
  return (
    <div class="track" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <clipPath id="track-above">
            <rect x="0" y="0" width={W} height={mid} />
          </clipPath>
          <clipPath id="track-below">
            <rect x="0" y={mid} width={W} height={mid} />
          </clipPath>
        </defs>
        {area && <path d={area} class="chart-black" clip-path="url(#track-above)" />}
        {area && <path d={area} class="chart-white" clip-path="url(#track-below)" />}
        <line x1="0" x2={W} y1={mid} y2={mid} class="chart-mid" />
        {have.length > 1 && <path d={d} class="track-line" />}
        {moments.map((k) => (
          <circle cx={x(k.index)} cy={y(pts[k.index])} r="4" class={`track-key ${r.focus === k.index ? "on" : ""}`} />
        ))}
        {cur >= 0 && <line x1={x(cur)} x2={x(cur)} y1="0" y2={H} class="chart-cursor" />}
      </svg>
      <input
        type="range"
        min="0"
        max={Math.max(0, n - 1)}
        value={cur < 0 ? 0 : cur}
        aria-label={t("review.position")}
        aria-valuetext={t("review.moveOf", [Math.max(0, cur), n - 1])}
        disabled={cur < 0}
        onInput={(e) => C.reviewGoto(Number(e.currentTarget.value))}
      />
    </div>
  );
}
