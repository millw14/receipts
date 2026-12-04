"use client";

import { useNavClick } from "@/components/ui/useNavClick";
import { Hand } from "@/design/Hand";
import { PaperButton } from "@/design/PaperButton";
import "./feed.css";

/**
 * feed/PostCallCard.tsx — the "Post a call" card in /app's right rail (DESIGN
 * §8.2 `feed/Tape.tsx`). Owner `app3`. A blank order ticket with a perforated
 * stub; its line is the product sentence the unmounted hero carried, so the
 * rail adds no new pitch (ERRATA 03:56).
 */
export function PostCallCard() {
  const go = useNavClick("/new");
  return (
    <section className="pc" aria-labelledby="pc-title">
      <div className="pc-sheet">
        <div className="pc-hd label">
          <span>Order ticket</span>
          <span aria-hidden="true">No. ———</span>
        </div>
        <h2 id="pc-title" className="pc-doto-title">
          Post a call
        </h2>
        <p className="pc-line">
          Post a trade call stamped on Solana at Phoenix&apos;s mark price. Anyone can copy it in one tap. Nobody can
          edit the scorecard, not even you.
        </p>
        <p className="pc-aside">
          <Hand voice="caller">one signature. no take-backs.</Hand>
        </p>
      </div>
      <div className="pc-stub">
        <PaperButton label="Post a call" href="/new" scale="app" onClick={go} />
      </div>
    </section>
  );
}
