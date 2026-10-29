import type { Metadata } from "next";
import Link from "next/link";

import { Contact, LegalPage, LegalSection } from "@/components/system/LegalPage";

export const metadata: Metadata = { title: "Terms · Solo Leveling: Arise" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <p>By using Solo Leveling: Arise (&quot;the app&quot;) you agree to these terms.</p>

      <LegalSection title="Not medical advice">
        <p>
          The app is a game that suggests exercise. It is not medical advice and does not diagnose or treat anything.
          Talk to a doctor before starting a new exercise programme, especially if you have a heart condition, chest
          pain, dizziness, an injury, are pregnant, or answered &quot;yes&quot; to any safety question. Stop and get help
          if you feel pain, faintness or shortness of breath. You exercise at your own risk.
        </p>
      </LegalSection>

      <LegalSection title="Running and meeting people">
        <p>
          Watch the road and your surroundings while running; never look at the app while crossing traffic. Nearby
          hunters and parties are for adults. Meet only in public places, tell someone where you are going, and block
          and report anyone who makes you feel unsafe.
        </p>
      </LegalSection>

      <LegalSection title="Fair play">
        <p>
          Don&apos;t cheat the leaderboards (fake GPS, faked reps, modified apps or automated requests), harass other
          players, or choose an offensive hunter name. Accounts that do may be removed from the leaderboards or closed.
        </p>
      </LegalSection>

      <LegalSection title="Rewards">
        <p>
          XP, gold, boxes, shadows and other rewards are part of the game. They have no money value, can&apos;t be
          bought or exchanged, and may be rebalanced.
        </p>
      </LegalSection>

      <LegalSection title="Fan work">
        <p>
          This is an unofficial fan-made app inspired by <em>Solo Leveling</em>. It is not affiliated with or endorsed
          by the creators or publishers of <em>Solo Leveling</em>. All related names and trademarks belong to their
          owners.
        </p>
      </LegalSection>

      <LegalSection title="The service">
        <p>
          The app is provided as is. Features may change, and the service may be interrupted. To the extent the law
          allows, we are not liable for indirect losses, or for injury resulting from exercise you choose to do.
        </p>
      </LegalSection>

      <LegalSection title="Privacy and contact">
        <p>
          How data is handled is set out in the{" "}
          <Link href="/privacy/" className="underline underline-offset-2">
            privacy policy
          </Link>
          . Questions: <Contact />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
