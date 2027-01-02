"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { APPEARANCE_CATALOG, type Appearance } from "@/lib/avatar";

/** In rail mode each option group is one horizontally scrolling line instead of a grid. */
const RailContext = createContext(false);

export type LookTab = "body" | "hair" | "face" | "eyes" | "skin";

const ICON: Record<LookTab, string> = {
  body: "M12 3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7 10.5h10M12 10v5.5M12 15.5l-3 5.5M12 15.5l3 5.5M7 10.5l-1.5 5M17 10.5l1.5 5",
  hair: "M5 15C4 7 8 4 12 4s8 3 7 11M5 15c2-4 4-6 7-6s5 2 7 6M8 15v5M16 15v5",
  face: "M12 3.5a7.5 8.5 0 1 1 0 17 7.5 8.5 0 0 1 0-17zM8 16c1.2 2.4 6.8 2.4 8 0M9.5 10.5v1M14.5 10.5v1",
  eyes: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z",
  skin: "M12 3c3 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-6.5 6-11z",
};

export const LOOK_TABS: { id: LookTab; label: string }[] = [
  { id: "body", label: "Body" },
  { id: "hair", label: "Hair" },
  { id: "face", label: "Face" },
  { id: "eyes", label: "Eyes" },
  { id: "skin", label: "Skin" },
];

/** The category tabs as a segmented bar with icons; the Appearance page pins it under the preview. */
export function LookTabs({ tab, onTab }: { tab: LookTab; onTab: (tab: LookTab) => void }) {
  return (
    <div role="tablist" aria-label="Appearance" className="grid grid-cols-5 border border-[var(--bar-rim)]/60 bg-[#081428] p-0.5">
      {LOOK_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`look-tab-${t.id}`}
          aria-selected={tab === t.id}
          aria-controls={`look-panel-${t.id}`}
          onClick={() => onTab(t.id)}
          className={`flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 text-[0.56rem] tracking-[0.15em] uppercase transition-colors ${
            tab === t.id
              ? "bg-[var(--sys-line-peak)]/15 text-[var(--sys-line-peak)] shadow-[inset_0_-2px_0_var(--sys-line-peak)]"
              : "text-white/55 hover:bg-white/[0.04] hover:text-white"
          }`}
        >
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICON[t.id]} />
          </svg>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The avatar's look (phase 10), as a character creator: one category at a
 * time, with picture tiles drawn in the current colours so each option shows
 * what it will look like. Height and build are not here; they come from the
 * body check. Pass `tab` to drive the category from outside (with LookTabs);
 * otherwise the editor shows its own tabs.
 */
export function AppearanceEditor({ value, onChange, tab: shown, rail = false }: { value: Appearance; onChange: (next: Appearance) => void; tab?: LookTab; rail?: boolean }) {
  const [own, setOwn] = useState<LookTab>("hair");
  const tab = shown ?? own;
  const set = (patch: Partial<Appearance>) => onChange({ ...value, ...patch });
  const nameOf = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label;

  return (
    <RailContext.Provider value={rail}>
    <div className="text-left">
      {!shown && (
        <div className="mb-4">
          <LookTabs tab={own} onTab={setOwn} />
        </div>
      )}

      <div key={tab} id={`look-panel-${tab}`} role="tabpanel" aria-labelledby={`look-tab-${tab}`} className="animate-[sys-fade_200ms_ease-out] space-y-5">
        {tab === "body" && (
          <Group label="Frame" current={nameOf(APPEARANCE_CATALOG.bases, value.base)}>
            <Tiles cols={2}>
              {APPEARANCE_CATALOG.bases.map((b) => (
                <Tile key={b.id} label={b.label} selected={value.base === b.id} onPick={() => set({ base: b.id })} tall>
                  <FrameThumb broad={b.id === "a"} skin={value.skinTone} />
                </Tile>
              ))}
            </Tiles>
            <p className="mt-3 border-l-2 border-[var(--sys-line-peak)]/50 pl-2 text-[0.72rem] leading-snug opacity-70">
              Height and build come from your monthly body check on the Hunter page, so your avatar always matches you.
            </p>
          </Group>
        )}

        {tab === "hair" && (
          <>
            <Group label="Hairstyle" current={nameOf(APPEARANCE_CATALOG.hairStyles, value.hairStyle)}>
              <Tiles cols={4}>
                {APPEARANCE_CATALOG.hairStyles.map((h) => (
                  <Tile key={h.id} label={h.label} selected={value.hairStyle === h.id} onPick={() => set({ hairStyle: h.id })}>
                    <HeadThumb look={{ ...value, hairStyle: h.id, facialHair: "none" }} />
                  </Tile>
                ))}
              </Tiles>
            </Group>
            <Group label="Hair colour" current={value.hairColor}>
              <Swatches colors={APPEARANCE_CATALOG.hairColors} value={value.hairColor} onPick={(hairColor) => set({ hairColor })} label="Hair colour" />
            </Group>
          </>
        )}

        {tab === "face" && (
          <Group label="Facial hair" current={nameOf(APPEARANCE_CATALOG.facialHair, value.facialHair)}>
            <Tiles cols={3}>
              {APPEARANCE_CATALOG.facialHair.map((f) => (
                <Tile key={f.id} label={f.label} selected={value.facialHair === f.id} onPick={() => set({ facialHair: f.id })}>
                  <HeadThumb look={{ ...value, facialHair: f.id }} zoom />
                </Tile>
              ))}
            </Tiles>
          </Group>
        )}

        {tab === "eyes" && (
          <Group label="Eye colour" current={value.eyeColor}>
            <Swatches colors={APPEARANCE_CATALOG.eyeColors} value={value.eyeColor} onPick={(eyeColor) => set({ eyeColor })} label="Eye colour" eye />
          </Group>
        )}

        {tab === "skin" && (
          <Group label="Skin tone" current={value.skinTone}>
            <Swatches colors={APPEARANCE_CATALOG.skinTones} value={value.skinTone} onPick={(skinTone) => set({ skinTone })} label="Skin tone" />
          </Group>
        )}
      </div>
    </div>
    </RailContext.Provider>
  );
}

/** A look picked at random from the catalogue (palette colours only). */
export function randomAppearance(): Appearance {
  const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
  return {
    base: pick(APPEARANCE_CATALOG.bases).id,
    hairStyle: pick(APPEARANCE_CATALOG.hairStyles).id,
    hairColor: pick(APPEARANCE_CATALOG.hairColors),
    facialHair: pick(APPEARANCE_CATALOG.facialHair).id,
    eyeColor: pick(APPEARANCE_CATALOG.eyeColors),
    skinTone: pick(APPEARANCE_CATALOG.skinTones),
  };
}

function Group({ label, current, children }: { label: string; current?: string; children: ReactNode }) {
  const hex = current?.startsWith("#");
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2.5 flex w-full items-center justify-between text-[0.62rem] tracking-[0.25em] uppercase">
        <span className="text-[var(--sys-line-peak)]">{label}</span>
        {current && (
          <span className={`flex items-center gap-1.5 tracking-wider opacity-70 ${hex ? "font-mono normal-case" : ""}`}>
            {hex && <span aria-hidden="true" className="size-2.5 border border-white/30" style={{ background: current }} />}
            {current}
          </span>
        )}
      </legend>
      {children}
    </fieldset>
  );
}

// scroll-px keeps the snap point inside the padding: without it the first item snaps flush to the edge and its ring is cut off.
const RAIL = "-mx-[8%] flex snap-x scroll-px-[8%] gap-2 overflow-x-auto px-[8%] py-2.5 [scrollbar-width:none]";

function Tiles({ cols, children }: { cols: number; children: ReactNode }) {
  if (useContext(RailContext)) return <div className={RAIL}>{children}</div>;
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

/** A picture option: thumbnail above, name below, glowing frame and tick when chosen. */
function Tile({ label, selected, onPick, tall = false, children }: { label: string; selected: boolean; onPick: () => void; tall?: boolean; children: ReactNode }) {
  const rail = useContext(RailContext);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`group relative flex cursor-pointer flex-col items-center gap-1 border px-1 pb-1.5 pt-2 ${rail ? "w-[5.75rem] shrink-0 snap-start" : ""} transition-[border-color,box-shadow,background-color] duration-200 ${
        selected
          ? "border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_10px_rgb(95_208_240/0.45)]"
          : "border-[var(--bar-rim)] bg-[var(--slot-fill)] hover:border-[var(--sys-line-peak)]"
      }`}
    >
      <span className={`grid w-full place-items-center ${tall ? "h-24" : "h-14"}`}>{children}</span>
      <span className="w-full truncate text-center text-[0.58em] leading-tight tracking-wider uppercase">{label}</span>
      {selected && <Tick />}
    </button>
  );
}

const Tick = () => (
  <span aria-hidden="true" className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-[var(--sys-line-peak)] text-[0.6rem] leading-none text-[#04122a]">
    ✓
  </span>
);

/** Round swatches with a tick on the chosen one, plus a custom colour picker. */
function Swatches({ colors, value, onPick, label, eye = false }: { colors: string[]; value: string; onPick: (hex: string) => void; label: string; eye?: boolean }) {
  const rail = useContext(RailContext);
  const custom = !colors.includes(value);
  const cell = rail ? "relative grid size-11 shrink-0 snap-start cursor-pointer place-items-center rounded-full transition-shadow" : "relative mx-auto grid aspect-square w-full max-w-11 min-w-10 cursor-pointer place-items-center rounded-full transition-shadow";
  const ring = (on: boolean) =>
    on ? "ring-2 ring-[var(--sys-line-peak)] ring-offset-2 ring-offset-[#08142a] shadow-[0_0_12px_var(--sys-line-peak)]" : "ring-1 ring-white/20 hover:ring-white/60";
  return (
    <div className={rail ? `${RAIL} gap-3` : "grid grid-cols-6 gap-2.5"} role="group" aria-label={label}>
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`${label} ${c}`}
          aria-pressed={c === value}
          onClick={() => onPick(c)}
          className={`${cell} ${ring(c === value)}`}
          style={{ background: eye ? `radial-gradient(circle at 50% 50%, #05070d 0 22%, ${c} 24% 70%, color-mix(in srgb, ${c}, #000 45%) 72%)` : c }}
        >
          {eye && <span aria-hidden="true" className="absolute left-[30%] top-[26%] size-1.5 rounded-full bg-white/90" />}
          {c === value && !eye && <span aria-hidden="true" className="text-xs font-bold mix-blend-difference text-white">✓</span>}
        </button>
      ))}
      <label
        className={`${cell} ${ring(custom)}`}
        style={{ background: custom ? value : "conic-gradient(#ff5a6a, #e8d35a, #61c68c, #5ecbfa, #7a4fc0, #ff5a6a)" }}
      >
        <span className="sr-only">Custom {label.toLowerCase()}</span>
        {!custom && <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-[#0b1d3f] text-xs">+</span>}
        <input type="color" value={value} onChange={(e) => onPick(e.target.value.toLowerCase())} className="absolute inset-0 cursor-pointer rounded-full opacity-0" />
      </label>
    </div>
  );
}

/** Hair silhouettes over a 40 × 40 head (face circle at 20, 22, r 10). */
const HAIR_BACK: Record<string, string> = {
  long: "M9 21Q8 9 20 9Q32 9 31 21L32.5 36H27L28 22Q20 15 12 22L13 36H7.5Z",
  bob: "M8.6 28Q7.6 9 20 9Q32.4 9 31.4 28H27.4L28.4 19Q20 13 11.6 19L12.6 28Z",
  ponytail: "M28.5 13Q37 14 35.5 30Q34 24 30 20Z",
};
const HAIR_FRONT: Record<string, string> = {
  short: "M10 21Q9.5 9.5 20 9.5Q30.5 9.5 30 21L28.2 15.8Q24 13.5 20 14.2Q15 13.2 11.8 15.8Z",
  spiky: "M9.6 21L9.8 13L12.6 15L13.4 7.4L16.8 12L19.8 4.8L22.6 11.6L26.4 7L27.2 14.6L30.4 12.4L30.4 21Q27.6 14.4 20 14.4Q12.4 14.4 9.6 21Z",
  swept: "M10 21Q8.6 8.6 21 8.2Q31.6 8.6 30.6 18.6Q27.4 12.4 18.4 14.6Q13 16.2 10 21Z",
  buzz: "M10.6 19.4Q11 11.6 20 11.4Q29 11.6 29.4 19.4Q25.6 14.6 20 14.6Q14.4 14.6 10.6 19.4Z",
  long: "M10 21Q9.5 9.5 20 9.5Q30.5 9.5 30 21L27.8 15.4Q20 12.6 12.2 15.4Z",
  ponytail: "M10 20Q9.5 9.5 20 9.5Q30.5 9.5 30 20Q27 13.8 20 13.8Q13 13.8 10 20Z",
  bob: "M9.8 22Q9.4 9.4 20 9.4Q30.6 9.4 30.2 22L28.4 17Q21 12.4 11.6 17Z",
};
const BEARD: Record<string, string> = {
  moustache: "M15.4 26.3Q17.6 24.8 20 25.8Q22.4 24.8 24.6 26.3Q22.2 27.1 20 26.5Q17.8 27.1 15.4 26.3Z",
  goatee: "M16.4 26.2Q20 25 23.6 26.2Q22 26.9 20 26.6Q18 26.9 16.4 26.2ZM18 28.4Q20 27.6 22 28.4Q21.6 32.4 20 32.8Q18.4 32.4 18 28.4Z",
  "short-beard": "M10.6 23Q11.4 31.6 20 32.6Q28.6 31.6 29.4 23Q27.6 28.2 23.6 28.4Q22 26.6 20 26.8Q18 26.6 16.4 28.4Q12.4 28.2 10.6 23Z",
  "full-beard": "M10 20.6Q9.4 35.6 20 37Q30.6 35.6 30 20.6Q28.4 28.4 24 28.6Q22.2 26.4 20 26.8Q17.8 26.4 16 28.6Q11.6 28.4 10 20.6Z",
};

/** A head drawn in the current colours, for hair and facial hair tiles. */
function HeadThumb({ look, zoom = false }: { look: Appearance; zoom?: boolean }) {
  const hair = look.hairColor;
  return (
    <svg viewBox={zoom ? "6 8 28 30" : "2 2 36 36"} className="h-full w-auto" aria-hidden="true">
      {HAIR_BACK[look.hairStyle] && <path d={HAIR_BACK[look.hairStyle]} fill={hair} />}
      <path d="M16 31h8v6h-8z" fill={look.skinTone} />
      <circle cx="20" cy="22" r="10" fill={look.skinTone} />
      <circle cx="16.4" cy="21.4" r="1.4" fill={look.eyeColor} />
      <circle cx="23.6" cy="21.4" r="1.4" fill={look.eyeColor} />
      {look.facialHair === "stubble" && (
        <path d="M11.4 24Q12.6 31.6 20 32.4Q27.4 31.6 28.6 24" fill="none" stroke={hair} strokeOpacity={0.55} strokeWidth={2.4} strokeDasharray="0.6 0.9" />
      )}
      {BEARD[look.facialHair] && <path d={BEARD[look.facialHair]} fill={hair} />}
      {HAIR_FRONT[look.hairStyle] && <path d={HAIR_FRONT[look.hairStyle]} fill={hair} />}
      {look.hairStyle === "bald" && <path d="M14.5 15.4Q17 13 20.5 13" fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={1.2} strokeLinecap="round" />}
    </svg>
  );
}

/** Broad- or slim-shouldered figure for the frame tiles. */
function FrameThumb({ broad, skin }: { broad: boolean; skin: string }) {
  const body = broad
    ? "M11 14Q20 11.5 29 14L28 27L25 27.4L25.6 39H14.4L15 27.4L12 27Z"
    : "M13.4 14Q20 12.4 26.6 14L26.4 25.6L27.6 28.4L25.4 39H14.6L12.4 28.4L13.6 25.6Z";
  return (
    <svg viewBox="4 2 32 38" className="h-full w-auto" aria-hidden="true">
      <circle cx="20" cy="8" r="4.4" fill={skin} />
      <path d={body} fill="#1b3a66" stroke="#5ecbfa" strokeWidth={0.6} />
      <path d={broad ? "M11 14L8.6 27M29 14L31.4 27" : "M13.4 14L11.6 26.4M26.6 14L28.4 26.4"} stroke={skin} strokeWidth={2.2} strokeLinecap="round" />
    </svg>
  );
}
