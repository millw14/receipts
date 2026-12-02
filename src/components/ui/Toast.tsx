"use client";

import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type Tone = "info" | "ok" | "err";
interface Toast {
  id: number;
  tone: Tone;
  title: string;
  body?: string;
  href?: string;
  hrefLabel?: string;
}

const Ctx = createContext<{ push: (t: Omit<Toast, "id">) => void } | null>(null);

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast outside ToastProvider");
  return c.push;
}

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq;
    setItems((xs) => [...xs.slice(-2), { ...t, id }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), t.tone === "err" ? 8000 : 5500);
  }, []);
  const value = useMemo(() => ({ push }), [push]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
              className="pointer-events-auto border border-hair-2 bg-ink-2/95 backdrop-blur-md"
              role={t.tone === "err" ? "alert" : "status"}
            >
              <div className="flex gap-3 p-3.5">
                <span
                  className={`mt-1 h-2 w-2 shrink-0 ${
                    t.tone === "ok" ? "bg-long" : t.tone === "err" ? "bg-short" : "bg-hi"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] leading-snug text-bone">{t.title}</p>
                  {t.body && <p className="mt-1 text-[12.5px] leading-snug text-bone-3">{t.body}</p>}
                  {t.href && (
                    <a
                      href={t.href}
                      target="_blank"
                      rel="noreferrer"
                      className="label mt-2 inline-block text-bone-2 underline-offset-4 hover:text-bone hover:underline"
                    >
                      {t.hrefLabel ?? "View"} ↗
                    </a>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
