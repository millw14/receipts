// Satori-safe JSX (flexbox + inline styles only) for the 1200×630 share cards.
// Every div with more than one child sets display:flex explicitly; Satori requires it.

import type { ReactNode } from "react";
import type { CallStatus, CallView, CallerStats, Dir } from "@/lib/types";

const C = {
  ink: "#0a0a09",
  bone: "#f2f1ec",
  bone2: "#bdbbb3",
  bone3: "#85837c",
  bone4: "#55544f",
  hair: "rgba(242,241,236,0.09)",
  hi: "#e8ff47",
  long: "#3ddc97",
  short: "#ff5c49",
  paper: "#f3f0e6",
  type: "#1c1b18",
  type2: "#57544c",
  type3: "#948f83",
  red: "#c8321f",
  green: "#13734a",
  blue: "#2a43c2",
  black: "#2b2a26",
};

/** The fields the paper needs. Both CallView and the UI's ReceiptData fit it. */
export interface PaperData {
  id: string | null;
  caller: string | null;
  market: string;
  dir: Dir;
  slot: number | null;
  status: CallStatus | "draft";
  entry: number | null;
  tp: number | null;
  sl: number | null;
  exitPrice: number | null;
  markPrice: number | null;
  returnPct: number | null;
}

function decimals(p: number) {
  const a = Math.abs(p);
  return a >= 100 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : a >= 0.01 ? 5 : 7;
}
const price = (p: number | null) =>
  p == null
    ? "—"
    : p.toLocaleString("en-US", { minimumFractionDigits: decimals(p), maximumFractionDigits: decimals(p) });
const pct = (x: number | null) =>
  x == null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(x).toFixed(2)}%`;
const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);
const horizon = (s: number) => (s % 86400 === 0 && s >= 2 * 86400 ? `${s / 86400}D` : `${Math.round(s / 3600)}H`);
const isSettled = (s: PaperData["status"]) => s === "target" || s === "stopped" || s === "closed";

function paperPath(w: number, h: number, t: number) {
  const n = Math.floor(w / t);
  const step = w / n;
  let d = `M0 ${t / 2}`;
  for (let i = 0; i < n; i++) d += ` L${(i + 0.5) * step} 0 L${(i + 1) * step} ${t / 2}`;
  d += ` L${w} ${h - t / 2}`;
  for (let i = n; i > 0; i--) d += ` L${(i - 0.5) * step} ${h} L${(i - 1) * step} ${h - t / 2}`;
  return d + " Z";
}

function stampFor(s: PaperData["status"]): { text: string; color: string } | null {
  if (s === "target") return { text: "TARGET HIT", color: C.green };
  if (s === "stopped") return { text: "STOPPED OUT", color: C.red };
  if (s === "closed") return { text: "EXPIRED", color: C.black };
  if (s === "open") return { text: "ON RECORD", color: C.blue };
  return null;
}

function Row({ k, v, bold = false }: { k: string; v: string; bold?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, lineHeight: 1.55 }}>
      <span style={{ color: C.type2 }}>{k}</span>
      <span style={{ fontWeight: bold ? 700 : 400 }}>{v}</span>
    </div>
  );
}

function Dash() {
  return (
    <div
      style={{
        display: "flex",
        height: 2,
        margin: "12px 0",
        backgroundImage: `linear-gradient(90deg, ${C.type3} 55%, transparent 55%)`,
        backgroundSize: "11px 2px",
      }}
    />
  );
}

function Frame({ children, tagline = true }: { children: ReactNode; tagline?: boolean }) {
  return (
    <div
      style={{
        width: 1200,
        height: 630,
        display: "flex",
        background: C.ink,
        color: C.bone,
        position: "relative",
        fontFamily: "Host Grotesk",
      }}
    >
      {[300, 600, 900].map((x) => (
        <div key={x} style={{ position: "absolute", left: x, top: 0, width: 1, height: 630, background: C.hair, display: "flex" }} />
      ))}
      <div style={{ position: "absolute", left: 0, top: 86, width: 1200, height: 1, background: C.hair, display: "flex" }} />
      <div style={{ position: "absolute", left: 64, top: 30, display: "flex", alignItems: "center", gap: 14 }}>
        <svg width="22" height="28" viewBox="0 0 16 20">
          <path d="M1.5 1h13v16.2l-1.62 1.3-1.63-1.3-1.62 1.3L8 17.2l-1.63 1.3-1.62-1.3-1.63 1.3-1.62-1.3z" fill={C.bone} />
          <path d="M4.2 5.2h7.6M4.2 8.2h7.6M4.2 11.2h4.6" stroke={C.ink} strokeWidth="1.3" />
          <rect x="9.6" y="10.4" width="2.2" height="2.2" fill={C.hi} />
        </svg>
        <span style={{ fontSize: 26, fontWeight: 500, letterSpacing: -0.8 }}>Receipts</span>
      </div>
      {tagline && (
      <div
        style={{
          position: "absolute",
          right: 64,
          top: 38,
          display: "flex",
          fontFamily: "Martian Mono",
          fontSize: 14,
          letterSpacing: 1.2,
          color: C.bone3,
        }}
      >
        STAMPED ON SOLANA · PRICED BY PHOENIX
      </div>
      )}
      {children}
    </div>
  );
}

/** The thermal receipt, tilted, on the right of the card. */
function Paper({ d, host, overprint }: { d: PaperData; host: string; overprint?: string }) {
  const long = d.dir === "long";
  const stamp = stampFor(d.status);
  const settled = isSettled(d.status);
  const ret = d.returnPct;
  const W = 410;
  const H = 566;

  return (
    <div style={{ position: "absolute", left: 742, top: 42, width: W, height: H, display: "flex", transform: "rotate(2.5deg)" }}>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={paperPath(W, H, 14)} fill={C.paper} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 30,
          top: 34,
          width: W - 60,
          display: "flex",
          flexDirection: "column",
          color: C.type,
          fontFamily: "Martian Mono",
        }}
      >
        <div style={{ display: "flex", justifyContent: "center", fontSize: 21, fontWeight: 700, letterSpacing: 7 }}>RECEIPTS</div>
        <div style={{ display: "flex", justifyContent: "center", fontSize: 11.5, letterSpacing: 2.2, color: C.type2, marginTop: 4 }}>
          TRADE CALL · STAMPED ON SOLANA
        </div>
        <div style={{ display: "flex", height: 6, marginTop: 14, borderTop: `1.5px solid ${C.type2}`, borderBottom: `1.5px solid ${C.type2}` }} />
        <div style={{ display: "flex", flexDirection: "column", marginTop: 12 }}>
          <Row k="CALL NO." v={d.id ?? "—"} bold />
          <Row k="CALLER" v={d.caller ? short(d.caller, 5) : "—"} />
          <Row k="SLOT" v={d.slot != null ? d.slot.toLocaleString("en-US") : "—"} />
        </div>
        <Dash />
        <div style={{ display: "flex", justifyContent: "center", fontSize: d.market.length > 6 ? 27 : 34, fontWeight: 700 }}>
          {`${d.market}-PERP`}
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
          <span style={{ background: C.type, color: C.paper, fontSize: 15, fontWeight: 700, letterSpacing: 3, padding: "3px 10px" }}>
            {long ? "LONG ▲" : "SHORT ▼"}
          </span>
        </div>
        <Dash />
        <Row k="ENTRY @ MARK" v={price(d.entry)} bold />
        <Row k="TARGET" v={price(d.tp)} />
        <Row k="STOP" v={price(d.sl)} />
        <Row k={settled ? "EXIT" : "MARK NOW"} v={price(settled ? d.exitPrice : d.markPrice)} />
        <Dash />
        <div style={{ display: "flex", fontSize: 12, letterSpacing: 2, color: C.type3 }}>RETURN · UNLEVERED</div>
        <div style={{ display: "flex", marginTop: 4, position: "relative" }}>
          <span
            style={{
              fontFamily: "Doto",
              fontSize: 50,
              letterSpacing: -2,
              lineHeight: 1,
              padding: "0 6px",
              background: ret != null && ret > 0 ? "rgba(232,255,71,0.9)" : "transparent",
            }}
          >
            {pct(ret)}
          </span>
          {stamp && (
            <div
              style={{
                position: "absolute",
                right: -18,
                top: -14,
                display: "flex",
                transform: "rotate(-11deg)",
                border: `4px solid ${stamp.color}`,
                borderRadius: 9,
                padding: "4px",
                opacity: 0.88,
              }}
            >
              <div
                style={{
                  display: "flex",
                  border: `2px solid ${stamp.color}`,
                  borderRadius: 5,
                  padding: "6px 14px 4px",
                  color: stamp.color,
                  fontFamily: "Big Shoulders Stencil",
                  fontSize: 31,
                  letterSpacing: 1.5,
                  lineHeight: 1,
                }}
              >
                {stamp.text}
              </div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 12, letterSpacing: 1.6, color: C.type2 }}>
          {d.id ? `${host}/c/${d.id}` : host}
        </div>
      </div>
      {overprint && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 228,
            width: W,
            display: "flex",
            justifyContent: "center",
            transform: "rotate(-17deg)",
            fontFamily: "Big Shoulders Stencil",
            fontSize: 86,
            letterSpacing: 4,
            color: "rgba(200,50,31,0.17)",
          }}
        >
          {overprint}
        </div>
      )}
    </div>
  );
}

function Label({ children }: { children: string }) {
  return (
    <div style={{ display: "flex", fontFamily: "Martian Mono", fontSize: 16, letterSpacing: 1.5, color: C.bone3 }}>{children}</div>
  );
}

export function ReceiptCard({ call, caller, host }: { call: CallView; caller: CallerStats | null; host: string }) {
  const long = call.dir === "long";
  const settled = isSettled(call.status);
  const ret = call.returnPct;
  // Shrink the headline for long tickers so it never runs under the paper.
  const chars = (long ? 4 : 5) + call.market.length;
  const big = Math.min(132, Math.floor(1180 / chars));

  return (
    <Frame tagline={false}>
      <div style={{ position: "absolute", left: 64, top: 128, width: 650, display: "flex", flexDirection: "column" }}>
        <Label>{`RECEIPT ${call.id} · ${horizon(call.horizonSecs)} CALL${call.demo ? " · DEMO DATA" : ""}`}</Label>
        <div style={{ display: "flex", marginTop: 18, fontSize: big, fontWeight: 300, letterSpacing: -0.055 * big, lineHeight: 0.9 }}>
          <span style={{ color: long ? C.long : C.short }}>{long ? "Long" : "Short"}</span>
          <span style={{ marginLeft: 0.23 * big }}>{call.market}</span>
        </div>
        <div style={{ display: "flex", marginTop: 34, gap: 34, fontFamily: "Martian Mono", fontSize: 21 }}>
          {(
            [
              ["ENTRY · MARK", call.entry],
              ["TARGET", call.tp],
              ["STOP", call.sl],
            ] as const
          ).map(([k, v]) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 13, color: C.bone3, letterSpacing: 1.4 }}>{k}</span>
              <span style={{ marginTop: 6 }}>{price(v)}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", marginTop: 38, gap: 22 }}>
          <span
            style={{
              fontFamily: "Doto",
              fontSize: 104,
              lineHeight: 0.85,
              letterSpacing: -4,
              color: ret == null ? C.bone2 : ret > 0 ? C.hi : ret < 0 ? C.short : C.bone2,
            }}
          >
            {pct(ret)}
          </span>
          <span
            style={{
              display: "flex",
              flexDirection: "column",
              fontFamily: "Martian Mono",
              fontSize: 14,
              color: C.bone3,
              letterSpacing: 1.2,
              paddingBottom: 6,
            }}
          >
            <span>{settled ? "FINAL" : call.status === "pending" ? "PRICING" : "LIVE"}</span>
            <span>UNLEVERED</span>
          </span>
        </div>
        <div style={{ display: "flex", marginTop: 34, fontFamily: "Martian Mono", fontSize: 16, color: C.bone3 }}>
          {`BY ${short(call.caller, 5)}${
            caller && caller.winRate != null
              ? ` · ${Math.round(caller.winRate * 100)}% WIN RATE · ${caller.settled} SETTLED`
              : ""
          }`}
        </div>
      </div>
      <Paper d={call} host={host} overprint={call.demo ? "DEMO" : undefined} />
    </Frame>
  );
}

/** Site card: the promise on the left, a clearly-marked specimen on the right. */
export function HomeCard({ sample, host }: { sample: PaperData; host: string }) {
  return (
    <Frame tagline={false}>
      <div style={{ position: "absolute", left: 64, top: 132, width: 650, display: "flex", flexDirection: "column" }}>
        <Label>TRADE CALLS ON THE RECORD</Label>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 22,
            fontSize: 108,
            fontWeight: 300,
            letterSpacing: -6,
            lineHeight: 0.92,
          }}
        >
          <span>Receipts</span>
          <span>or it didn’t</span>
          <div style={{ display: "flex" }}>
            <span>happen</span>
            <span style={{ color: C.hi }}>.</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 40,
            fontFamily: "Martian Mono",
            fontSize: 17,
            lineHeight: 1.7,
            color: C.bone2,
          }}
        >
          <span>Calls stamped on Solana at Phoenix’s mark.</span>
          <span>Copied in one tap. Scored by candles nobody edits.</span>
        </div>
      </div>
      <Paper d={sample} host={host} overprint="SPECIMEN" />
    </Frame>
  );
}

export function NotFoundCard() {
  return (
    <Frame>
      <div style={{ position: "absolute", left: 64, top: 170, width: 1000, display: "flex", flexDirection: "column" }}>
        <Label>NO RECEIPT AT THIS ADDRESS</Label>
        <div style={{ display: "flex", fontSize: 110, fontWeight: 300, letterSpacing: -6, marginTop: 22, lineHeight: 0.92 }}>
          Receipts or it didn’t happen.
        </div>
      </div>
    </Frame>
  );
}
