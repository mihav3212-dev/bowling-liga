import { Fragment, useLayoutEffect, useRef, type CSSProperties } from "react";
import { splitTeamNameLines } from "../lib/teamNameLines";

type FitGroupMember = {
  ideal: number;
  scale: number;
  apply: (px: number) => void;
};

const fitGroups = new Map<string, Map<object, FitGroupMember>>();

function publishFit(groupId: string, key: object, member: FitGroupMember) {
  let group = fitGroups.get(groupId);
  if (!group) {
    group = new Map();
    fitGroups.set(groupId, group);
  }
  group.set(key, member);
  let base = Infinity;
  for (const m of group.values()) base = Math.min(base, m.ideal);
  if (!Number.isFinite(base)) return;
  for (const m of group.values()) m.apply(base * m.scale);
}

function leaveFitGroup(groupId: string, key: object) {
  const group = fitGroups.get(groupId);
  if (!group) return;
  group.delete(key);
  if (group.size === 0) fitGroups.delete(groupId);
}

/** Prosta širina za besedilo znotraj stolpca (upošteva pokal in padding). */
function availableTextWidth(el: HTMLElement, box: Element): number {
  const parent = el.parentElement;
  let reserved = 0;

  if (parent) {
    const parentStyle = getComputedStyle(parent);
    if (parentStyle.display.includes("flex")) {
      const gap = parseFloat(parentStyle.columnGap || parentStyle.gap) || 0;
      let siblingCount = 0;
      for (const child of Array.from(parent.children)) {
        if (child === el) continue;
        const w = (child as HTMLElement).offsetWidth;
        if (w > 0) {
          reserved += w;
          siblingCount += 1;
        }
      }
      reserved += siblingCount * gap;
    } else if (parentStyle.display.includes("grid")) {
      for (const child of Array.from(parent.children)) {
        if (child === el) continue;
        const node = child as HTMLElement;
        const w = node.offsetWidth;
        if (w > 0) {
          const cs = getComputedStyle(node);
          const ml = parseFloat(cs.marginLeft) || 0;
          const mr = parseFloat(cs.marginRight) || 0;
          reserved += (w + ml + mr) * 2;
        }
      }
    }
  }

  const elStyle = getComputedStyle(el);
  const padX = (parseFloat(elStyle.paddingLeft) || 0) + (parseFloat(elStyle.paddingRight) || 0);
  return Math.max(1, box.clientWidth - reserved - padX - 6);
}

function renderNeonText(text: string, lineIndex: number, neonT: string) {
  return Array.from(text).map((ch, j) =>
    ch === " " ? (
      " "
    ) : (
      <span
        key={`${lineIndex}-${j}`}
        className="neon-letter"
        style={{ "--neon-t": neonT } as CSSProperties}
      >
        {ch}
      </span>
    ),
  );
}

/**
 * Prilagodi velikost imena ekipe širini stolpca brez lomljenja sredi besed.
 * Kratka imena ostanejo v 1 vrstici; daljša večbesedna imena se po potrebi
 * prelomijo na presledkih v 2 uravnoteženi vrstici.
 */
export function FitTeamName({
  name,
  className,
  wordClassName = "fit-team-name-word",
  neonLetters = false,
  neonTone = "cyan",
  maxFontPx,
  minFontPx = 12,
  widthFactor = 0.28,
  fitGroup,
  sizeScale = 1,
}: {
  name: string;
  className?: string;
  wordClassName?: string;
  /** Vsaka črka v svojem spanu — za neon obrobo. */
  neonLetters?: boolean;
  /** Enobarvni neon: cyan = domači, magenta = gostje. */
  neonTone?: "cyan" | "magenta";
  /** Zgornja meja velikosti; če ni podana, iz širine stolpca. */
  maxFontPx?: number;
  minFontPx?: number;
  widthFactor?: number;
  /** Skupina: isto osnovno velikost (min fit), nato sizeScale. */
  fitGroup?: string;
  /** Npr. 1.12 za zmagovalca. */
  sizeScale?: number;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const memberKey = useRef<object>({});
  const lines = splitTeamNameLines(name);
  const neonT = neonTone === "magenta" ? "1" : "0";
  const lineCount = lines.length;

  useLayoutEffect(() => {
    const el = ref.current;
    const box =
      el?.closest(".result-view-side, .live-tv-side, .live-quad-mid-label") ?? el?.parentElement;
    if (!el || !box) return;

    const key = memberKey.current;
    let cancelled = false;

    const measureSpanWidth = (node: HTMLElement) => {
      const prev = node.style.display;
      node.style.display = "inline-block";
      const w = node.scrollWidth;
      node.style.display = prev;
      return w;
    };

    const measureSingleLine = () => {
      const spans = el.querySelectorAll(":scope > span");
      if (spans.length === 0) return el.scrollWidth;
      let total = 0;
      for (const span of spans) {
        total += measureSpanWidth(span as HTMLElement);
      }
      return total;
    };

    const measureWidestLine = () => {
      const groupSpans = el.querySelectorAll(":scope > span:not(.fit-team-name-space)");
      if (groupSpans.length === 0) return el.scrollWidth;
      let widest = 0;
      for (const span of groupSpans) {
        widest = Math.max(widest, measureSpanWidth(span as HTMLElement));
      }
      return widest;
    };

    const fit = () => {
      if (cancelled) return;
      const boxW = box.clientWidth;
      if (boxW <= 0) return;

      const scale = sizeScale > 0 ? sizeScale : 1;
      const fromWidth = Math.max(20, boxW * widthFactor);
      const baseCeiling = maxFontPx != null ? maxFontPx : Math.min(52, fromWidth);
      // sizeScale je že v merjeni velikosti, da zmagovalec ne zleze čez stolpec.
      const maxDisplay = Math.min(baseCeiling, fromWidth) * scale;
      const limit = availableTextWidth(el, box);
      const allowWrap = lineCount > 1 && getComputedStyle(el).whiteSpace !== "nowrap";

      // Merimo brez neon obrobe. Italic ostane, da zmagovalec ne zleze čez rob.
      el.classList.add("is-fitting");

      // 1) Poskusimo v 1 vrstici.
      el.classList.remove("is-wrapped");
      let singleSize = Math.max(minFontPx, maxDisplay);
      el.style.fontSize = `${singleSize}px`;
      while (singleSize > minFontPx && measureSingleLine() > limit + 1) {
        singleSize -= 0.5;
        el.style.fontSize = `${singleSize}px`;
      }

      let chosenSize = singleSize;
      let wrapped = false;

      // 2) Če se večbesedno ime v 1 vrstici opazno skrči, prelomimo v 2 uravnoteženi vrstici.
      if (allowWrap && singleSize < maxDisplay) {
        el.classList.add("is-wrapped");
        let twoLineSize = Math.max(minFontPx, maxDisplay);
        el.style.fontSize = `${twoLineSize}px`;
        while (twoLineSize > minFontPx && measureWidestLine() > limit + 1) {
          twoLineSize -= 0.5;
          el.style.fontSize = `${twoLineSize}px`;
        }
        if (twoLineSize > singleSize * 1.12) {
          chosenSize = twoLineSize;
          wrapped = true;
        } else {
          el.classList.remove("is-wrapped");
          el.style.fontSize = `${singleSize}px`;
        }
      }

      el.classList.remove("is-fitting");

      if (fitGroup) {
        publishFit(fitGroup, key, {
          ideal: chosenSize / scale,
          scale,
          apply: (px) => {
            el.classList.toggle("is-wrapped", wrapped);
            el.style.fontSize = `${px}px`;
          },
        });
      } else {
        el.classList.toggle("is-wrapped", wrapped);
        el.style.fontSize = `${chosenSize}px`;
      }
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) fit();
      });
    }
    return () => {
      cancelled = true;
      ro.disconnect();
      if (fitGroup) leaveFitGroup(fitGroup, key);
    };
  }, [name, lineCount, maxFontPx, minFontPx, widthFactor, neonLetters, neonTone, fitGroup, sizeScale]);

  const headingClass = className ? `fit-team-name ${className}` : "fit-team-name";

  return (
    <h1 ref={ref} className={headingClass}>
      {lines.map((line, i) => (
        <Fragment key={`${i}-${line}`}>
          {i > 0 ? (
            <span className="fit-team-name-space" aria-hidden="true">
              {" "}
            </span>
          ) : null}
          <span className={wordClassName}>
            {neonLetters ? renderNeonText(line, i, neonT) : line}
          </span>
        </Fragment>
      ))}
    </h1>
  );
}
