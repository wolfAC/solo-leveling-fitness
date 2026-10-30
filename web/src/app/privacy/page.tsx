import type { Metadata } from "next";

import { Contact, LegalPage, LegalSection } from "@/components/system/LegalPage";

export const metadata: Metadata = { title: "Privacy policy · Solo Leveling: Arise" };

/**
 * Privacy policy (docs/PLAN.md → Phase 9). Keep it in step with what the
 * code stores: docs/LAUNCH.md lists the store privacy answers built from it.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        Solo Leveling: Arise (&quot;the app&quot;) is a fitness game. This policy explains what it stores about you,
        why, who processes it, and how to delete it. The app has no ads, does not sell or share your data for
        advertising, and does not track you across other apps or websites.
      </p>

      <LegalSection title="What the app stores">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Account:</strong> your Google or Apple sign-in ID, name and email address, kept by Firebase
            Authentication so you can sign in.
          </li>
          <li>
            <strong>Profile:</strong> the hunter name you choose, and an optional country for the country leaderboard.
          </li>
          <li>
            <strong>Health and fitness:</strong> height, weight, age, sex (optional) and the BMI worked out from them;
            your answers to the safety check (heart condition, chest pain, dizziness, joint injury, pregnancy); your
            daily Status Check answers (soreness and pain); weigh-ins and monthly height-and-weight checks; and your
            workouts (reps, sets, loads and distances). These set your training plan and keep it safe.
          </li>
          <li>
            <strong>Runs:</strong> when you log a run with GPS, the app stores its distance, pace and a simplified route
            line (at most 300 points) to verify it and draw your &quot;dungeon run&quot; map. The route can show where you
            ran.
          </li>
          <li>
            <strong>Step counts</strong> from Apple Health or Health Connect, read only to check a run, if you allow it.
          </li>
          <li>
            <strong>Game progress:</strong> level, stats, rewards, shadows, quests and timers.
          </li>
          <li>
            <strong>Avatar:</strong> the look you choose (frame, hairstyle, facial hair, hair and eye colour, skin tone),
            the outfits, auras, emotes and titles you earn, buy with in-game gold or wear. Its height and build are drawn
            from your own height and BMI on your device.
          </li>
          <li>
            <strong>Nearby hunters</strong> (off by default, 18+ only): when you turn it on, your location is turned
            into a square about 5 km wide on the server. Your exact location is never stored. The square is deleted
            30 minutes after you last open the app, or as soon as you turn Nearby off. You can also receive preset
            messages and party invites, and the app keeps the blocks and reports you make.
          </li>
          <li>
            <strong>Gear cards:</strong> which suggested gear you were shown and tapped, to improve suggestions.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What never leaves your phone">
        <p>
          The camera rep counter runs entirely on your device. No photo or video is uploaded or stored; only the
          number of reps and their timing are sent, to check they are real. Notifications are scheduled on your phone.
        </p>
      </LegalSection>

      <LegalSection title="What other hunters can see">
        <p>
          Leaderboards show your hunter name, title, rank, level, power, shadow count and country, and your avatar&apos;s
          look on a standard body, with the outfit, aura and signature emote you chose. Your height and weight are never shown to anyone, and your build (lean, fit or heavier)
          is shown only if you turn on &quot;Show my build to others&quot; in Settings. Nearby hunters see
          your hunter name, rank, level, title, training phase and a distance band such as &quot;&lt; 5 km&quot;, never
          where you are. Party members see each other&apos;s names and party progress.
        </p>
      </LegalSection>

      <LegalSection title="Who processes it">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Google Firebase</strong> (Authentication, Cloud Firestore, Cloud Functions, App Check) stores and
            processes the data above, in Google Cloud&apos;s Mumbai region (asia-south1).
          </li>
          <li>
            <strong>Vercel</strong> hosts the app&apos;s web pages and keeps standard request logs.
          </li>
          <li>
            <strong>Google reCAPTCHA</strong> (in web browsers) and Apple App Attest or Google Play Integrity (in the
            apps) check that requests come from the real app.
          </li>
          <li>
            <strong>Google and Apple</strong> handle sign-in under their own privacy policies.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Why">
        <p>
          To run the game and your training plan (the service you asked for), to keep training safe, to stop cheating
          on the leaderboards, and to protect other players. The app uses health data only for these purposes and never
          for advertising.
        </p>
      </LegalSection>

      <LegalSection title="How long it is kept">
        <p>
          Until you delete your account, except Nearby squares (30 minutes) and party run tracks (24 hours), which
          expire on their own.
        </p>
      </LegalSection>

      <LegalSection title="Deleting your account">
        <p>
          Open <strong>More → Settings → Delete account</strong>. This permanently deletes your account and everything
          above straight away, including your leaderboard entries and messages you sent. It cannot be undone. If you
          can&apos;t sign in, write to <Contact /> and we will delete it for you.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>
          You can download a copy of your data yourself in <strong>More → Settings → Download my data</strong>, change
          your hunter name and other details in Settings, or delete your account. For anything else, write to <Contact />. Depending on where you
          live (for example under the GDPR or India&apos;s DPDP Act), you may also complain to your data protection
          authority.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          The app is for people aged 13 and over. Nearby hunters and parties are for adults (18+) only.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>Material changes are announced in the app before they take effect. The date above shows the latest version.</p>
      </LegalSection>
    </LegalPage>
  );
}
