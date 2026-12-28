"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { ART, placeOf, type Part } from "@/lib/devices";
import type { Category } from "@/lib/safety";
import type { Live, LiveOptions } from "@/three/live";
import { useWords } from "./i18n";

/**
 * Puts the live model over the still picture once it is on screen and the page is idle. The still
 * picture shows first, and stays if the browser can't draw in 3D.
 */
function useLive(canvas: RefObject<HTMLCanvasElement | null>, on: boolean, options: LiveOptions) {
  const live = useRef<Live | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const { name, part } = options;
  useEffect(() => {
    const el = canvas.current;
    if (!on || !el) return;
    let gone = false;
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      const begin = () => void import("@/three/live").then(({ mount }) => {
        if (gone) return;
        live.current = mount(el, { ...latest.current, onView: (x, y) => latest.current.onView?.(x, y), onMoved: (m) => latest.current.onMoved?.(m) });
        setReady(true);
      }).catch((err: unknown) => console.warn("The still picture is shown instead of the 3D one:", err));
      if ("requestIdleCallback" in window) requestIdleCallback(begin, { timeout: 1500 }); else setTimeout(begin, 200);
    });
    seen.observe(el);
    return () => { gone = true; seen.disconnect(); live.current?.stop(); live.current = null; setReady(false); };
  }, [canvas, on, name, part]);
  return { live, ready };
}

/** The device as it comes in. The name beside it says what it is, so the picture stays silent. */
export function Closed({ category, turns = false }: { category: Category; turns?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { live, ready } = useLive(canvas, turns, { name: ART[category] });
  const lean = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const b = e.currentTarget.getBoundingClientRect();
    live.current?.lean(((e.clientX - b.left) / b.width) * 2 - 1, ((e.clientY - b.top) / b.height) * 2 - 1);
  };
  return (
    <span className={ready ? "closed live" : "closed"} data-art={ART[category]} onPointerMove={turns ? lean : undefined} onPointerLeave={turns ? () => live.current?.reset() : undefined}>
      <img src={`/devices/${ART[category]}.webp`} width={900} height={900} alt="" draggable={false} />
      {turns && <canvas ref={canvas} aria-hidden="true" />}
    </span>
  );
}

/** True once after a drag, so letting go of a turned device doesn't also press the button it sits in. */
export function wasDragged(button: HTMLElement): boolean {
  const c = button.querySelector<HTMLCanvasElement>("canvas[data-dragged]");
  if (c) delete c.dataset.dragged;
  return c !== null;
}

/**
 * The device taken apart, with the part to fix in orange and named. It can be turned, and any part
 * dragged aside. `warn` drops a line from the battery to the warnings below the picture.
 */
export function Opened({ category, part, warn = false }: { category: Category; part: Part | null; warn?: boolean }) {
  const { t } = useWords();
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLElement>(null);
  const [moved, setMoved] = useState(false);
  const { live, ready } = useLive(canvas, true, {
    name: `${ART[category]}-open`, part, parts: true, onMoved: setMoved,
    onView: (x, y) => tag.current?.style.setProperty("translate", `${(x * 1.28 - 0.14) * canvas.current!.parentElement!.clientWidth}px ${(y * 1.28 - 0.14) * canvas.current!.parentElement!.clientHeight}px`),
  });
  const alt = part ? t("open.lit", { device: t(`cat.${category}`), part: t(`part.${part}`) }) : t("open.alt", { device: t(`cat.${category}`) });
  const cell = placeOf(category, "battery"), lit = part && placeOf(category, part);
  const mid = (p: number[]) => (p[0]! + p[2]!) / 2;
  return (
    <figure className="opened">
      <figcaption className="noprint" hidden={!ready}>
        <span>{t("open.hint")}</span>
        <button type="button" className="link" hidden={!moved} onClick={() => live.current?.reset()}>{t("open.reset")}</button>
      </figcaption>
      <div className={ready ? "live" : undefined} data-art={ART[category]}>
        <img src={`/devices/${ART[category]}-open.webp`} width={1377} height={884} alt={alt} draggable={false} />
        {part && <img className="lit" src={`/devices/${ART[category]}-open-${part}.webp`} width={1377} height={884} alt="" draggable={false} />}
        <canvas ref={canvas} tabIndex={ready ? 0 : -1} role="img" aria-label={`${alt} ${t("open.hint")}`} aria-hidden={!ready} />
        {lit && <b className="tag" ref={tag} aria-hidden="true" style={ready ? undefined : { left: `${mid(lit)}%`, top: `${lit[1]}%` }}>{t(`part.${part}`)}</b>}
        {warn && !moved && <i className="drop" style={{ left: `${mid(cell)}%`, top: `${cell[3] + 0.8}%` }} />}
      </div>
    </figure>
  );
}
