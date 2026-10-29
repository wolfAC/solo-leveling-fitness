"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import {
  blockHunter,
  getNearbyHunters,
  reportHunter,
  respondInvite,
  sendPartyInvite,
  sendPresetMessage,
  setNearby,
  updatePresence,
  type NearbyHunter,
} from "@/lib/api";
import { CARDIO_PHASE_NAMES, PRESET_MESSAGES, type Hunter } from "@/lib/game";
import { useInbox } from "@/lib/hunter";
import { locationOnce } from "@/lib/native/location";

export default function NearbyPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Nearby uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

const ADULT_AGE = 18;

/**
 * Nearby hunters (docs/PLAN.md → §4e): opt-in, adults only. Your area is sent
 * as one fix that the server turns into a ~5 km cell; others see a distance
 * band, never where you are. Preset messages only, with block and report on
 * every card.
 */
function Nearby({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "That didn't work.");
  const toggle = useMutation({ mutationFn: (enabled: boolean) => setNearby({ enabled }), onSuccess: () => setError(null), onError: fail });

  const list = useQuery({
    queryKey: ["nearby", uid],
    enabled: hunter.nearbyEnabled === true,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      // Presence lasts 30 minutes; refresh it with each search.
      await updatePresence(await locationOnce());
      return getNearbyHunters({});
    },
  });

  if (hunter.profile.age < ADULT_AGE) {
    return (
      <Page>
        <SystemWindow title="Notice">
          <p>[Nearby hunters is available from age 18.]</p>
        </SystemWindow>
      </Page>
    );
  }

  if (!hunter.nearbyEnabled) {
    return (
      <Page>
        <SystemWindow title="Nearby hunters">
          <p>[Find hunters training near you and form a party.]</p>
          <ul className="mt-4 space-y-1.5 text-left text-[0.8em] normal-case opacity-90">
            <li>· Only a rough area is stored: a square about 5 km wide. Never your exact location.</li>
            <li>· Others see a distance band such as &quot;&lt; 5 km&quot;, never where you are.</li>
            <li>· You disappear 30 minutes after you last opened the app.</li>
            <li>· Messages are preset phrases only. Block and report are on every card.</li>
          </ul>
          <div className="mt-6 flex justify-center">
            <SystemButton primary onClick={() => !toggle.isPending && toggle.mutate(true)}>
              Turn on Nearby
            </SystemButton>
          </div>
          {error && <ErrorLine text={error} />}
        </SystemWindow>
      </Page>
    );
  }

  return (
    <Page>
      <Inbox uid={uid} />
      <HunterList hunter={hunter} state={list} onError={fail} onChanged={() => queryClient.invalidateQueries({ queryKey: ["nearby", uid] })} />
      {error && <ErrorLine text={error} />}
      <div className="flex justify-center">
        <SystemButton onClick={() => !toggle.isPending && toggle.mutate(false)}>Turn off Nearby</SystemButton>
      </div>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>
      {children}
    </main>
  );
}

const ErrorLine = ({ text }: { text: string }) => (
  <p role="alert" className="text-center text-[0.8em] text-penalty normal-case">
    {text}
  </p>
);

function HunterList({
  hunter,
  state,
  onError,
  onChanged,
}: {
  hunter: Hunter;
  state: ReturnType<typeof useQuery<NearbyHunter[]>>;
  onError: (e: unknown) => void;
  onChanged: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "phase" | "rank">("all");
  const hunters = (state.data ?? []).filter((h) =>
    filter === "phase" ? Math.abs(h.phase - hunter.program.phase) <= 1 : filter === "rank" ? h.rank === hunter.rank : true,
  );

  return (
    <SystemWindow title="Nearby hunters" icon="none">
      <div className="mb-4 flex justify-center gap-2" role="group" aria-label="Filter">
        {(
          [
            ["all", "All"],
            ["phase", "Similar phase"],
            ["rank", "Same rank"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`min-h-11 border px-3 text-[0.7em] uppercase ${filter === id ? "border-sys-glow bg-sys-glow/20" : "border-white/40"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {state.isPending ? (
        <p className="text-[0.85em] opacity-80">[Scanning the area…]</p>
      ) : state.isError ? (
        <p className="text-[0.85em] text-penalty normal-case">{state.error instanceof Error ? state.error.message : "Could not scan."}</p>
      ) : hunters.length === 0 ? (
        <p className="text-[0.85em] opacity-80">[No hunters nearby right now.]</p>
      ) : (
        <ul className="space-y-3 text-left">
          {hunters.map((h) => (
            <HunterCard key={h.uid} h={h} inParty={!!hunter.partyId} onError={onError} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </SystemWindow>
  );
}

const REPORT_REASONS: [string, string][] = [
  ["harassment", "Harassment"],
  ["inappropriate-name", "Inappropriate name"],
  ["spam", "Spam"],
  ["unsafe-meetup", "Unsafe meet-up"],
  ["other", "Other"],
];

function HunterCard({
  h,
  inParty,
  onError,
  onChanged,
}: {
  h: NearbyHunter;
  inParty: boolean;
  onError: (e: unknown) => void;
  onChanged: () => void;
}) {
  const [panel, setPanel] = useState<"none" | "message" | "report">("none");
  const [done, setDone] = useState<string | null>(null);
  const ok = (text: string) => () => {
    setDone(text);
    setPanel("none");
  };
  const message = useMutation({ mutationFn: (messageId: string) => sendPresetMessage({ toUid: h.uid, messageId }), onSuccess: ok("Message sent."), onError });
  const invite = useMutation({ mutationFn: () => sendPartyInvite({ toUid: h.uid }), onSuccess: ok("Party invite sent."), onError });
  const block = useMutation({ mutationFn: () => blockHunter({ uid: h.uid }), onSuccess: onChanged, onError });
  const report = useMutation({ mutationFn: (reason: string) => reportHunter({ uid: h.uid, reason }), onSuccess: onChanged, onError });

  return (
    <li className="border border-[var(--win-ornament-dim)] bg-black/30 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{h.displayName}</p>
          {h.title && <p className="truncate text-[0.7em] text-sys-gold">{h.title}</p>}
          <p className="text-[0.75em] opacity-85">
            Rank {h.rank} · Lv {h.level} · {CARDIO_PHASE_NAMES[h.phase]}
          </p>
        </div>
        <span className="shrink-0 text-[0.8em] text-sys-green">{h.band}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <SmallButton onClick={() => setPanel(panel === "message" ? "none" : "message")}>Message</SmallButton>
        <SmallButton onClick={() => !invite.isPending && invite.mutate()}>{inParty ? "Invite to party" : "Form a party"}</SmallButton>
        <SmallButton onClick={() => !block.isPending && block.mutate()}>Block</SmallButton>
        <SmallButton onClick={() => setPanel(panel === "report" ? "none" : "report")}>Report</SmallButton>
      </div>
      {panel === "message" && (
        <div className="mt-3 flex flex-col gap-2">
          {Object.entries(PRESET_MESSAGES).map(([id, text]) => (
            <SmallButton key={id} onClick={() => !message.isPending && message.mutate(id)}>
              &quot;{text}&quot;
            </SmallButton>
          ))}
        </div>
      )}
      {panel === "report" && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-[0.75em] normal-case opacity-85">Reporting also blocks this hunter.</p>
          {REPORT_REASONS.map(([id, label]) => (
            <SmallButton key={id} onClick={() => !report.isPending && report.mutate(id)}>
              {label}
            </SmallButton>
          ))}
        </div>
      )}
      {done && (
        <p className="mt-2 text-[0.75em] text-sys-green" role="status">
          [{done}]
        </p>
      )}
    </li>
  );
}

function SmallButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 border border-white/50 px-3 text-left text-[0.7em] tracking-wider uppercase hover:bg-white/10">
      {children}
    </button>
  );
}

function Inbox({ uid }: { uid: string }) {
  const inbox = useInbox(uid).data ?? [];
  const [answered, setAnswered] = useState<Record<string, string>>({});
  const respond = useMutation({
    mutationFn: (v: { id: string; partyId: string; accept: boolean }) => respondInvite({ partyId: v.partyId, accept: v.accept }),
    onSuccess: (r, v) => setAnswered((a) => ({ ...a, [v.id]: r.joined ? "Joined the party." : "Declined." })),
    onError: (e, v) => setAnswered((a) => ({ ...a, [v.id]: e instanceof Error ? e.message : "Could not answer." })),
  });
  if (inbox.length === 0) return null;

  return (
    <SystemWindow title="Messages" icon="message">
      <ul className="space-y-3 text-left text-[0.85em]">
        {inbox.map((m, i) => (
          <li key={m.id}>
            {i > 0 && <Rule className="mb-3" />}
            <p className="text-[0.75em] opacity-70">{new Date(m.at).toLocaleString()}</p>
            {m.kind === "message" ? (
              <p>
                <Hl tone="green">{m.fromName}</Hl>: &quot;{PRESET_MESSAGES[m.messageId ?? ""] ?? "…"}&quot;
              </p>
            ) : (
              <>
                <p>
                  [<Hl tone="green">{m.fromName}</Hl> invites you to a party.]
                </p>
                {answered[m.id] ? (
                  <p className="mt-1 text-[0.85em] opacity-85">[{answered[m.id]}]</p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <SystemButton primary onClick={() => respond.mutate({ id: m.id, partyId: m.partyId!, accept: true })}>
                      Accept
                    </SystemButton>
                    <SystemButton onClick={() => respond.mutate({ id: m.id, partyId: m.partyId!, accept: false })}>Decline</SystemButton>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </SystemWindow>
  );
}
