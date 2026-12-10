"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";
import { hackathons } from "@/data/site.config";
import SectionMarker from "@/components/SectionMarker";
import useStill from "./useStill";
import s from "./HackathonBuild.module.scss";

// ── Copy ─────────────────────────────────────────────────────
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => WORDS[n] ?? String(n);
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const PRIZES = hackathons.flatMap((h, card) => h.prizes.map((prize) => ({ card, prize })));
const HEADING = `${capital(word(hackathons.length))} hackathons, ${word(PRIZES.length)} prizes`;
// Typed fields: the heading, then each card's project name.
const FIELDS = [HEADING, ...hackathons.map((h) => h.project)];

// ── Agents ───────────────────────────────────────────────────
const AGENTS = [
  { name: "planner", color: "#6b6b68" },
  { name: "writer", color: "#2563eb" },
  { name: "builder", color: "#ff3b30" },
  { name: "reviewer", color: "#0a0a0a" },
] as const;
const PLANNER = 0;
const WRITER = 1;
const BUILDER = 2;
const REVIEWER = 3;

// ── Timeline (fractions of the pinned scroll) ────────────────
const CARD_COUNT = hackathons.length;
const T = {
  marker: 0.05,
  slots: Array.from({ length: CARD_COUNT }, (_, i) => [0.07 + i * 0.05, 0.12 + i * 0.05] as const),
  rule: [0.225, 0.28] as const,
  cards: Array.from({ length: CARD_COUNT }, (_, i) => [0.29 + i * 0.08, 0.37 + i * 0.08] as const),
  typing: [
    [0.09, 0.26] as const,
    ...Array.from({ length: CARD_COUNT }, (_, i) => [0.37 + i * 0.08, 0.43 + i * 0.08] as const),
  ],
  prizes: [0.61, 0.85] as const,
  done: 0.865,
  exit: [0.87, 0.95] as const,
};
const PRIZE_STEP = (T.prizes[1] - T.prizes[0]) / PRIZES.length;
const stampAt = (k: number) => T.prizes[0] + k * PRIZE_STEP + PRIZE_STEP * 0.55;

type LogEntry = [at: number, agent: number, text: string];
const LOG: LogEntry[] = (
  [
  [0, -1, "spawning four agents"],
  [T.marker, PLANNER, "sketching the layout"],
  [T.typing[0][0], WRITER, "drafting the heading"],
  [T.rule[0], PLANNER, "ruling the section"],
  ...T.cards.map(([a], i) => [a, BUILDER, `placing card ${i + 1} of ${CARD_COUNT}`] as [number, number, string]),
  ...hackathons.map((h, i) => [T.typing[i + 1][0] + 0.005, WRITER, `naming ${h.project}`] as [number, number, string]),
  ...PRIZES.map((_, k) => [stampAt(k) - 0.02, REVIEWER, `checking prize ${k + 1} of ${PRIZES.length}`] as [number, number, string]),
  [T.done, REVIEWER, `build passed, ${PRIZES.length} of ${PRIZES.length} prizes verified`],
  ] as LogEntry[]
).sort((a, b) => a[0] - b[0]);

// ── Maths ────────────────────────────────────────────────────
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type Point = { x: number; y: number };
type Key = [number, number, number];

function along(keys: Key[], p: number): Point {
  if (p <= keys[0][0]) return { x: keys[0][1], y: keys[0][2] };
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, x0, y0] = keys[i];
    const [b, x1, y1] = keys[i + 1];
    if (p > b) continue;
    const t = b > a ? ease((p - a) / (b - a)) : 1;
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
  }
  const last = keys[keys.length - 1];
  return { x: last[1], y: last[2] };
}

/** Mouse held down across [a, b], with soft edges. */
const held = (p: number, a: number, b: number) => seg(p, a - 0.004, a) * (1 - seg(p, b, b + 0.004));

/** Layout position of an element inside `root`, ignoring transforms. */
function offsetIn(el: HTMLElement, root: HTMLElement): Point {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

type Layout = {
  keys: Key[][];
  pickup: Point[];
  carets: { start: Point; end: Point }[];
};

const key = (at: number, p: Point): Key => [at, p.x, p.y];

function Arrow({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 20 20" className={s.arrow}>
      <path d="M2.5 1.8 L16.2 9.6 L9.9 10.9 L7.1 16.9 Z" fill={color} stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * FX 08 — Agentic build. Four named cursors assemble the awards section
 * as you scroll: the planner marks out the grid, the writer types, the
 * builder drags the cards into place and the reviewer checks each prize.
 * Scroll back and they take it apart again.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const outlineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const textRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const caretRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const prizeRefs = useRef<(HTMLLIElement | null)[]>([]);
  const cursorRefs = useRef<(HTMLDivElement | null)[]>([]);
  const statusDotRef = useRef<HTMLSpanElement>(null);
  const statusNameRef = useRef<HTMLSpanElement>(null);
  const statusTextRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const layout = useRef<Layout | null>(null);
  const logShown = useRef(-2);
  const still = useStill();

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const apply = (p: number) => {
    const L = layout.current;
    const board = boardRef.current;
    if (!L || !board) return;

    // Planner's work.
    if (markerRef.current) markerRef.current.style.opacity = String(seg(p, T.marker - 0.01, T.marker + 0.01));
    T.slots.forEach(([a, b], i) => {
      const el = outlineRefs.current[i];
      if (!el) return;
      const t = ease(seg(p, a + 0.012, b));
      el.style.clipPath = `inset(0 ${((1 - t) * 100).toFixed(2)}% ${((1 - t) * 100).toFixed(2)}% 0)`;
      el.style.opacity = t > 0 ? "1" : "0";
    });
    if (ruleRef.current) ruleRef.current.style.transform = `scaleX(${ease(seg(p, T.rule[0] + 0.01, T.rule[1])).toFixed(4)})`;

    // Writer's work.
    FIELDS.forEach((full, f) => {
      const text = textRefs.current[f];
      const caret = caretRefs.current[f];
      if (!text || !caret) return;
      const [a, b] = T.typing[f];
      const n = Math.round(full.length * seg(p, a, b));
      if (text.textContent?.length !== n) text.textContent = full.slice(0, n);
      caret.style.display = p >= a - 0.015 && p <= b + 0.02 && p < T.exit[0] ? "inline-block" : "none";
    });

    // Builder's work.
    T.cards.forEach(([a, b], i) => {
      const card = cardRefs.current[i];
      if (!card) return;
      const grab = a + (b - a) * 0.3;
      const appear = seg(p, a, grab);
      const t = ease(seg(p, grab, b));
      const off = L.pickup[i];
      card.style.opacity = appear.toFixed(3);
      card.style.transform =
        t >= 1
          ? ""
          : `translate3d(${(off.x * (1 - t)).toFixed(1)}px, ${(off.y * (1 - t)).toFixed(1)}px, 0) rotate(${(5 * (1 - t)).toFixed(2)}deg) scale(${(0.96 + 0.04 * appear).toFixed(4)})`;
      card.dataset.held = p > grab && p < b ? "true" : "false";
    });

    // Reviewer's work.
    PRIZES.forEach((_, k) => {
      const el = prizeRefs.current[k];
      if (!el) return;
      const at = stampAt(k);
      const on = seg(p, at, at + 0.008);
      const flash = p >= at ? 1 - seg(p, at, at + 0.04) : 0;
      el.style.opacity = on.toFixed(3);
      el.style.transform = `translate3d(0, ${((1 - on) * 0.35).toFixed(3)}rem, 0)`;
      el.style.backgroundColor = `color-mix(in srgb, var(--accent) ${(flash * 14).toFixed(1)}%, transparent)`;
    });

    // Cursors.
    const press = [
      Math.max(
        held(p, T.marker, T.marker + 0.006),
        ...T.slots.map(([a, b]) => held(p, a + 0.012, b)),
        held(p, T.rule[0] + 0.01, T.rule[1])
      ),
      0,
      Math.max(...T.cards.map(([a, b]) => held(p, a + (b - a) * 0.3, b))),
      Math.max(...PRIZES.map((_, k) => held(p, stampAt(k) - 0.002, stampAt(k) + 0.006))),
    ];
    AGENTS.forEach((_, i) => {
      const el = cursorRefs.current[i];
      if (!el) return;
      let point = along(L.keys[i], p);

      // While typing, the writer rides the caret.
      if (i === WRITER) {
        const f = T.typing.findIndex(([a, b]) => p >= a && p <= b);
        const caret = f >= 0 ? caretRefs.current[f] : null;
        if (caret) {
          const c = offsetIn(caret, board);
          point = { x: c.x + 5, y: c.y + caret.offsetHeight * 0.72 };
        }
      }

      el.style.transform = `translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0)`;
      const inner = el.firstElementChild as HTMLElement | null;
      if (inner) inner.style.scale = String(1 - press[i] * 0.16);
    });

    // Build log.
    let entry = 0;
    for (let i = 0; i < LOG.length; i++) if (LOG[i][0] <= p) entry = i;
    if (entry !== logShown.current) {
      logShown.current = entry;
      const [, agent, text] = LOG[entry];
      if (statusDotRef.current) statusDotRef.current.style.background = agent < 0 ? "var(--ink-faint)" : AGENTS[agent].color;
      if (statusNameRef.current) statusNameRef.current.textContent = agent < 0 ? "system" : AGENTS[agent].name;
      if (statusTextRef.current) statusTextRef.current.textContent = text;
    }
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${clamp(p / T.done).toFixed(4)})`;
  };

  const measure = () => {
    const board = boardRef.current;
    const sticky = stickyRef.current;
    const marker = markerRef.current;
    const rule = ruleRef.current;
    if (!board || !sticky || !marker || !rule) return;

    // Fit the whole board on short screens.
    board.style.transform = "";
    const avail = sticky.clientHeight - parseFloat(getComputedStyle(sticky).paddingTop) - 24;
    const scale = Math.min(1, avail / board.offsetHeight);
    board.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : "";

    const slots = slotRefs.current.map((el) =>
      el ? { ...offsetIn(el, board), w: el.offsetWidth, h: el.offsetHeight } : { x: 0, y: 0, w: 0, h: 0 }
    );
    const right = Math.max(...slots.map((sl) => sl.x + sl.w));
    const bottom = Math.max(...slots.map((sl) => sl.y + sl.h));
    const columns = slots.length > 1 && slots[1].y === slots[0].y;
    const W = board.clientWidth;

    // Cards wait just off the board's right edge for the builder.
    const pickup = slots.map((sl, i) => ({
      x: right - sl.w * 0.55 - sl.x,
      y: columns ? 96 + i * 18 : 36,
    }));
    const grip = { x: 26, y: 22 };

    // Caret positions with each field empty and full.
    const carets = FIELDS.map((full, f) => {
      const text = textRefs.current[f];
      const caret = caretRefs.current[f];
      if (!text || !caret) return { start: { x: 0, y: 0 }, end: { x: 0, y: 0 } };
      const before = text.textContent ?? "";
      const display = caret.style.display;
      caret.style.display = "inline-block";
      text.textContent = "";
      const a = offsetIn(caret, board);
      text.textContent = full;
      const b = offsetIn(caret, board);
      const h = caret.offsetHeight;
      text.textContent = before;
      caret.style.display = display;
      return { start: { x: a.x + 5, y: a.y + h * 0.72 }, end: { x: b.x + 5, y: b.y + h * 0.72 } };
    });

    // Off-screen, in board coordinates.
    const sr = sticky.getBoundingClientRect();
    const br = board.getBoundingClientRect();
    const local = (sx: number, sy: number) => ({ x: (sx - br.left) / scale, y: (sy - br.top) / scale });
    const offTL = local(sr.left - 120, sr.top - 120);
    const offTR = local(sr.right + 120, sr.top - 120);
    const offR = local(sr.right + 120, sr.top + sr.height * 0.65);
    const offBL = local(sr.left - 120, sr.bottom + 120);

    const m = offsetIn(marker, board);
    const markerPoint = { x: m.x - 4, y: m.y + marker.offsetHeight * 0.9 };
    const r = offsetIn(rule, board);
    const ruleL = { x: r.x, y: r.y };
    const ruleR = { x: r.x + rule.offsetWidth, y: r.y };

    // Planner: marker, three marquees, the rule, then parks top right.
    const plannerPark = { x: Math.max(0, W - 150), y: m.y - 6 };
    const planner: Key[] = [key(0, offTL), key(T.marker - 0.008, markerPoint)];
    T.slots.forEach(([a, b], i) => {
      const sl = slots[i];
      planner.push(key(a + 0.012, { x: sl.x, y: sl.y }), key(b, { x: sl.x + sl.w, y: sl.y + sl.h }));
    });
    planner.push(
      key(T.rule[0] + 0.01, ruleL),
      key(T.rule[1], ruleR),
      key(T.rule[1] + 0.05, plannerPark),
      key(T.exit[0], plannerPark),
      key(T.exit[1], offTL)
    );

    // Writer: heading, then each project name once its card has landed.
    const writerPark = { x: Math.max(0, W - 260), y: m.y - 6 };
    const writer: Key[] = [key(0, offTR), key(0.06, carets[0].start), key(T.typing[0][0], carets[0].start)];
    T.typing.forEach(([a, b], f) => {
      if (f > 0) {
        const prev = carets[f - 1].end;
        writer.push(key(Math.max(T.typing[f - 1][1], a - 0.05), prev), key(a, carets[f].start));
      }
      writer.push(key(b, carets[f].end));
    });
    const lastType = T.typing[T.typing.length - 1][1];
    writer.push(key(lastType + 0.04, writerPark), key(T.exit[0], writerPark), key(T.exit[1], offTR));

    // Builder: waits by the grid, then fetches and places each card.
    const builderWait = { x: Math.max(0, W - 120), y: bottom + 74 };
    const builderPark = builderWait;
    const builder: Key[] = [key(0, offR), key(0.06, builderWait), key(T.cards[0][0], builderWait)];
    T.cards.forEach(([a, b], i) => {
      const sl = slots[i];
      const grab = a + (b - a) * 0.3;
      builder.push(
        key(grab, { x: sl.x + pickup[i].x + grip.x, y: sl.y + pickup[i].y + grip.y }),
        key(b, { x: sl.x + grip.x, y: sl.y + grip.y })
      );
    });
    const lastCard = T.cards[T.cards.length - 1][1];
    builder.push(key(lastCard + 0.04, builderPark), key(T.exit[0], builderPark), key(T.exit[1], { x: offR.x, y: builderPark.y }));

    // Reviewer: visits each prize in turn and stamps it.
    const reviewerWait = { x: slots[0].x + 4, y: bottom + 74 };
    const reviewer: Key[] = [key(0, offBL), key(0.06, reviewerWait), key(T.prizes[0], reviewerWait)];
    let last = reviewerWait;
    PRIZES.forEach((_, k) => {
      const el = prizeRefs.current[k];
      if (!el) return;
      const o = offsetIn(el, board);
      const point = { x: o.x + 4, y: o.y + el.offsetHeight * 0.62 };
      const start = T.prizes[0] + k * PRIZE_STEP;
      reviewer.push(key(start, last), key(start + PRIZE_STEP * 0.5, point));
      last = point;
    });
    reviewer.push(key(T.exit[0], last), key(T.exit[1], offBL));

    layout.current = { keys: [planner, writer, builder, reviewer], pickup, carets };
  };

  useLayoutEffect(() => {
    if (still) {
      layout.current = null;
      return;
    }
    measure();
    apply(scrollYProgress.get());
    const ro = new ResizeObserver(() => {
      measure();
      apply(scrollYProgress.get());
    });
    if (stickyRef.current) ro.observe(stickyRef.current);
    if (boardRef.current) ro.observe(boardRef.current);
    return () => ro.disconnect();
    // measure/apply only touch refs.
  }, [still, scrollYProgress]);

  useEffect(() => {
    if (still) return;
    document.fonts.ready.then(() => {
      measure();
      apply(scrollYProgress.get());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!still) apply(p);
  });

  // In the reduced-motion layout every field shows its finished text.
  const typedField = (f: number) => (
    <>
      <span className="sr-only">{FIELDS[f]}</span>
      <span aria-hidden className={s.ghost}>
        {FIELDS[f]}
      </span>
      <span aria-hidden className={s.typed}>
        <span ref={(el) => { textRefs.current[f] = el; }} />
        <span ref={(el) => { caretRefs.current[f] = el; }} className={s.caret} style={{ display: "none" }} />
      </span>
    </>
  );

  let prizeIndex = 0;

  return (
    <section
      ref={ref}
      id="fx-build"
      data-fx="build"
      aria-labelledby="awards-title"
      className={`${s.section} ${still ? s.still : ""}`}
    >
      <div ref={stickyRef} className={s.sticky}>
        <div ref={boardRef} className={`${s.board} shell`}>
          <div ref={markerRef} style={still ? undefined : { opacity: 0 }}>
            <SectionMarker num="02.2" label="AWARDS" />
          </div>
          <h2 id="awards-title" className={`${s.heading} mt-[1.25rem] display-2 text-ink`}>
            {typedField(0)}
          </h2>
          <div ref={ruleRef} aria-hidden className={`${s.rule} my-[1.5rem] md:my-[2rem]`} style={still ? undefined : { transform: "scaleX(0)" }} />

          <div className={s.grid}>
            {hackathons.map((h, i) => (
              <div key={h.event} ref={(el) => { slotRefs.current[i] = el; }} className={s.slot}>
                <span ref={(el) => { outlineRefs.current[i] = el; }} aria-hidden className={s.outline} style={{ opacity: 0 }} />
                <article
                  ref={(el) => { cardRefs.current[i] = el; }}
                  className={s.card}
                  data-held="false"
                  style={still ? undefined : { opacity: 0 }}
                >
                  <div className="flex items-baseline justify-between gap-[1rem]">
                    <p className="label-sm text-ink-muted">{h.event}</p>
                    <p className="label-sm whitespace-nowrap text-ink-faint">{h.date}</p>
                  </div>
                  <h3 className={s.project}>{typedField(i + 1)}</h3>
                  <ul className={s.prizes}>
                    {h.prizes.map((prize) => {
                      const k = prizeIndex++;
                      return (
                        <li
                          key={prize}
                          ref={(el) => { prizeRefs.current[k] = el; }}
                          className={s.prize}
                          style={still ? undefined : { opacity: 0 }}
                        >
                          <span aria-hidden className={s.star}>★</span>
                          {prize}
                        </li>
                      );
                    })}
                  </ul>
                </article>
              </div>
            ))}
          </div>

          <div aria-hidden className={`${s.status} mt-[1.5rem] label-sm`}>
            <span ref={statusDotRef} className={s.dot} />
            <span ref={statusNameRef} className="text-ink" />
            <span ref={statusTextRef} className="truncate text-ink-muted" />
            <span className={s.track}>
              <span ref={fillRef} className={s.fill} />
            </span>
          </div>

          <div aria-hidden className={s.cursors}>
            {AGENTS.map((agent, i) => (
              <div key={agent.name} ref={(el) => { cursorRefs.current[i] = el; }} className={s.cursor}>
                <div className={s.cursorInner}>
                  <Arrow color={agent.color} />
                  <span className={s.tag} style={{ background: agent.color }}>
                    {agent.name}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
