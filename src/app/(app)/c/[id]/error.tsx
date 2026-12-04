"use client";

import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { couldntLoad } from "@/components/ui/errorCopy";

/** DESIGN §8.4 `/c/[id]` error: a VOID stamp, the message, and Retry. */
export default function CallError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="shell py-16 lg:py-24">
      <ErrorVoid message={couldntLoad("this receipt", error.message)} onRetry={reset} />
    </div>
  );
}
