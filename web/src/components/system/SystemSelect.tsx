"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SystemSelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Names the field for screen readers (the visible label sits outside). */
  label: string;
  /** Title shown at the top of the picker sheet. */
  title?: string;
}

/**
 * A dropdown in the System's style, in place of the browser's native <select>.
 * The closed field looks like the other text fields; opening it shows a sheet
 * of option bars, like the tiles of the appearance picker, with a tick on the
 * chosen one. Rendered in a portal so the window's open animation (a transform)
 * cannot pin it inside the panel.
 */
export function SystemSelect<T extends string>({ value, options, onChange, label, title }: SystemSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const pick = (v: T) => {
    onChange(v);
    close();
  };

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[active].value);
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => {
          setActive(Math.max(0, options.findIndex((o) => o.value === value)));
          setOpen(true);
        }}
        className="sys-input flex w-full min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-base normal-case tracking-normal"
      >
        <span className="truncate">{current?.label}</span>
        <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-[var(--sys-line-peak)]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[200] flex items-end justify-center" role="presentation">
            <div className="absolute inset-0 bg-black/60" onClick={() => close()} aria-hidden="true" />
            <div
              className="relative w-full max-w-[30rem] animate-[sys-fade_160ms_ease-out] border-t border-[var(--sys-line-peak)]/60 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 text-left"
              style={{
                background: "radial-gradient(ellipse at center, var(--win-fill) 55%, var(--win-fill-edge) 100%)",
                boxShadow: "0 -6px 24px var(--win-halo)",
              }}
            >
              <p id={`${id}-title`} className="mb-3 text-[0.62rem] tracking-[0.25em] text-[var(--sys-line-peak)] uppercase">
                {title ?? label}
              </p>
              <ul ref={list} role="listbox" tabIndex={-1} aria-labelledby={`${id}-title`} aria-activedescendant={`${id}-${active}`} onKeyDown={onListKey} className="max-h-[55dvh] space-y-2 overflow-y-auto outline-none">
                {options.map((o, i) => {
                  const selected = o.value === value;
                  return (
                    <li
                      key={o.value}
                      id={`${id}-${i}`}
                      role="option"
                      aria-selected={selected}
                      onClick={() => pick(o.value)}
                      onPointerEnter={() => setActive(i)}
                      className={`relative flex min-h-12 cursor-pointer items-center border px-3 py-2 pr-10 text-[0.95rem] normal-case transition-[border-color,box-shadow,background-color] duration-150 ${
                        selected
                          ? "border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_10px_rgb(95_208_240/0.45)]"
                          : i === active
                            ? "border-[var(--sys-line-peak)] bg-[var(--slot-fill)]"
                            : "border-[var(--bar-rim)] bg-[var(--slot-fill)]"
                      }`}
                    >
                      {o.label}
                      {selected && (
                        <span aria-hidden="true" className="absolute right-3 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-[var(--sys-line-peak)] text-[0.7rem] leading-none text-[#04122a]">
                          ✓
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
