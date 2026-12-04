import type { Metadata } from "next";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import "@/design/paper.css";

export const metadata: Metadata = { title: "No such receipt" };

/**
 * The root not-found, for any URL no route matches (DESIGN §8.2 "New route
 * file", §8.4). Owner `app2`. It renders in the root layout, outside the app
 * group's chrome, so it lays its own sheet of paper — `.r-app`, the dot grid —
 * under the same `ErrorVoid` not-found receipt the app routes show.
 */
export default function NotFound() {
  return (
    <div className="r-app flex flex-1 flex-col" data-route="not-found">
      <div className="shell flex flex-1 flex-col justify-center pb-28 pt-14 md:pt-20 [&_.r-void-msg]:mt-2!">
        <ErrorVoid notFound message="Check the link, or browse the tape." />
      </div>
    </div>
  );
}
