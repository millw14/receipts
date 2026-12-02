"use client";

import { WalletProvider } from "@solana/wallet-adapter-react";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/Toast";
import { WalletModalProvider } from "@/components/wallet/WalletModal";

// Wallet Standard wallets (Phantom, Solflare, Backpack…) register themselves,
// so no adapter list is needed. Mobile Wallet Adapter is added on Android.
const NO_ADAPTERS: never[] = [];

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <WalletProvider wallets={NO_ADAPTERS} autoConnect localStorageKey="receipts.wallet">
        <ToastProvider>
          <WalletModalProvider>{children}</WalletModalProvider>
        </ToastProvider>
      </WalletProvider>
    </MotionConfig>
  );
}
