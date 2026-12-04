import type { Metadata } from "next";
import { ErrorVoid } from "@/components/ui/ErrorVoid";

export const metadata: Metadata = { title: "No such receipt" };

/**
 * The app's not-found (DESIGN §8.2 "New route file", §8.3, §8.4). Owner `app2`.
 * Rendered inside the app layout whenever a route under `(app)` calls
 * `notFound()`: `NO SUCH RECEIPT` stencilled on a torn blank receipt, and
 * **Back to the tape** → `/app` — `ui/ErrorVoid`'s not-found state, so the
 * app has one not-found look.
 */
export default function NotFound() {
  return (
    <div className="shell pb-28 pt-14 md:pt-20 [&_.r-void-msg]:mt-2!" data-route="not-found">
      <ErrorVoid notFound message="Check the link, or browse the tape." />
    </div>
  );
}
