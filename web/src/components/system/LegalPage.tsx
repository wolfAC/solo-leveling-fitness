import Link from "next/link";
import type { ReactNode } from "react";

/** Contact for data requests; set NEXT_PUBLIC_CONTACT_EMAIL before launch (docs/LAUNCH.md). */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "";

export const LEGAL_UPDATED = "30 October 2026";

/**
 * Long-form reading page (privacy policy, terms): sentence case and left
 * aligned for legibility, with only the heading in the System style. Public,
 * so it works signed out and from the store listings.
 */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[40rem] flex-1 flex-col px-5 py-8">
      <Link href="/" className="text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Solo Leveling: Arise
      </Link>
      <header className="mt-6 border-b border-[var(--win-ornament-dim)]/60 pb-4">
        <h1 className="text-2xl font-semibold tracking-wide uppercase">{title}</h1>
        <p className="mt-1 text-xs opacity-70">Last updated {LEGAL_UPDATED}</p>
      </header>
      <div className="legal mt-6 space-y-4 text-[0.95rem] leading-relaxed text-white/90">{children}</div>
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-2">
      <h2 className="text-sm font-semibold tracking-[0.15em] text-[var(--sys-line-peak)] uppercase">{title}</h2>
      {children}
    </section>
  );
}

export function Contact() {
  return CONTACT_EMAIL ? (
    <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  ) : (
    <span>the contact address on the app&apos;s store listing</span>
  );
}
