"use client";

import { useEffect } from "react";
import { attachGrain } from "@/design/grain";

/**
 * Attaches the §5.7 DOM grain to the root layout's `#r-grain` host for the app
 * routes (owner `app1`; the tile and its levelling are `dsys`'s). Idempotent
 * and disposed on unmount, so StrictMode and a hop to the intro leave exactly
 * one layer or none.
 */
export function Grain() {
  useEffect(() => {
    const handle = attachGrain();
    return () => handle?.dispose();
  }, []);
  return null;
}
