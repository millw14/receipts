/-
  Receipts.Ledger: the on-chain ledger behind Receipts, written in Lean 4 and compiled to
  Solana sBPF v3 with lean-svm.

  A caller posts trade calls to their own ledger. Each call is stamped with the slot and unix
  time from the Clock sysvar, appended at the next free index, and never edited or deleted:
  the program has no instruction that does either, and the theorems below prove that a
  successful `Post` changes nothing in memory except the new entry and the count.

  Ledger account (5704 bytes, owned by this program; little-endian):
    [0..8)    magic word: "RCPT", version 1, three zero bytes   (0 = not initialized)
    [8..40)   authority pubkey (the signer of Init)
    [40..48)  count u64          [48..56)  capacity u64 (= 64)
    [56..64)  unix_timestamp at Init   [64..72)  slot at Init      (from the Clock sysvar)
    [72..)    64 entries of 88 bytes:
      [0..8)  unix_timestamp   [8..16) slot      (Clock sysvar at Post)
      [16..32) market (ASCII, zero-padded)  [32] dir (0 long, 1 short)  [33..36) zero
      [36..40) horizon_secs u32  [40..48) tp_e6  [48..56) sl_e6  [56..88) sha256(note)

  Instructions (first data byte is the opcode). Accounts for both:
    [0] ledger (writable)  [1] authority (signer)  [2] Clock sysvar
    0 Init   data: [0]
    1 Post   data: [1] then 72 bytes that become entry bytes [16..88):
             market[16], dir u8, 3 zero bytes, horizon_secs u32, tp_e6 u64, sl_e6 u64, note[32]

  The file has three parts: the layout, the program, and theorems about the handlers
  (`init`, `post`) and the entrypoint that dispatches to them.
-/
import LeanSVM

open LeanSVM

namespace Receipts.Ledger

/-! ## 1. Layout -/

/-- Header word 0: the bytes `"RCPT"`, version `1`, three zero bytes, read as a little-endian u64. -/
abbrev magicWord : UInt64 := 0x0000000154504352

abbrev hMagic       : UInt64 := 0
abbrev hAuth0       : UInt64 := 8
abbrev hAuth1       : UInt64 := 16
abbrev hAuth2       : UInt64 := 24
abbrev hAuth3       : UInt64 := 32
abbrev hCount       : UInt64 := 40
abbrev hCapacity    : UInt64 := 48
abbrev hCreatedTs   : UInt64 := 56
abbrev hCreatedSlot : UInt64 := 64
abbrev headerSize   : UInt64 := 72

abbrev entrySize : UInt64 := 88
abbrev capacity  : UInt64 := 64
abbrev ledgerSize : UInt64 := 5704

theorem ledgerSize_eq : ledgerSize = headerSize + capacity * entrySize := by decide

/-- Length of Post's instruction data: the opcode plus the 72 bytes copied into the entry. -/
abbrev postIxLen : UInt64 := 73

/-- Offsets inside the Clock sysvar's data. -/
abbrev clockSlotOff   : UInt64 := 0
abbrev clockUnixTsOff : UInt64 := 32

/-- Custom error 1: the ledger already holds `capacity` calls. -/
abbrev errLedgerFull   : UInt64 := 1
/-- Custom error 2: the signer is not this ledger's authority. -/
abbrev errNotAuthority : UInt64 := 2
/-- Custom error 3: empty market, dir not 0/1, non-zero padding, or zero horizon. -/
abbrev errInvalidCall  : UInt64 := 3

/-- The Clock sysvar address `SysvarC1ock11111111111111111111111111111111`, as four
    little-endian u64 words. -/
abbrev clockKey0 : UInt64 := 0xc974c71817d5a706
abbrev clockKey1 : UInt64 := 0xb65e1d6998635628
abbrev clockKey2 : UInt64 := 0x5c6d4b9ba3b85e8b
abbrev clockKey3 : UInt64 := 0x00000000215b5573

/-! ## 2. The program -/

/-- Is `acc` the real Clock sysvar? Compares its 32-byte address word by word. -/
@[inline] def isClockSysvar (acc : AccountView) : SolanaM Bool := do
  let k0 ← rawLoadU64 (AccountView.keyPtr acc)
  let k1 ← rawLoadU64 (AccountView.keyPtr acc + 8)
  let k2 ← rawLoadU64 (AccountView.keyPtr acc + 16)
  let k3 ← rawLoadU64 (AccountView.keyPtr acc + 24)
  return k0 == clockKey0 && k1 == clockKey1 && k2 == clockKey2 && k3 == clockKey3

/-- `0 Init`: turn a fresh, program-owned account of exactly `ledgerSize` bytes into an empty
    ledger whose authority is the signer. Every check runs before any write. -/
@[noinline] def init (ledger auth clock : AccountView) (progId : Ptr) : SolanaM Unit := do
  SolanaM.require (← AccountView.isSigner auth) Err.missingRequiredSignature
  SolanaM.require (← AccountView.isWritable ledger) Err.invalidAccountData
  SolanaM.require (← pubkeyEq (AccountView.ownerPtr ledger) progId) Err.illegalOwner
  SolanaM.require ((← AccountView.dataLen ledger) == ledgerSize) Err.invalidAccountData
  -- Never re-initialize: a live ledger's magic word is non-zero.
  SolanaM.require ((← AccountView.readDataU64 ledger hMagic) == 0) Err.accountAlreadyInitialized
  SolanaM.require (← isClockSysvar clock) Err.unsupportedSysvar
  let k0 ← rawLoadU64 (AccountView.keyPtr auth)
  let k1 ← rawLoadU64 (AccountView.keyPtr auth + 8)
  let k2 ← rawLoadU64 (AccountView.keyPtr auth + 16)
  let k3 ← rawLoadU64 (AccountView.keyPtr auth + 24)
  let ts   ← AccountView.readDataU64 clock clockUnixTsOff
  let slot ← AccountView.readDataU64 clock clockSlotOff
  AccountView.writeDataU64 ledger hMagic magicWord
  AccountView.writeDataU64 ledger hAuth0 k0
  AccountView.writeDataU64 ledger hAuth1 k1
  AccountView.writeDataU64 ledger hAuth2 k2
  AccountView.writeDataU64 ledger hAuth3 k3
  AccountView.writeDataU64 ledger hCount 0
  AccountView.writeDataU64 ledger hCapacity capacity
  AccountView.writeDataU64 ledger hCreatedTs ts
  AccountView.writeDataU64 ledger hCreatedSlot slot

/-- `1 Post`: append one call, stamped with the Clock sysvar's unix time and slot. Every check
    and every read runs before any write, and the only writes are the new entry and the count. -/
@[noinline] def post (ledger auth clock : AccountView) (progId ixPtr : Ptr) (ixLen : UInt64) :
    SolanaM Unit := do
  -- Who: the ledger's authority, and they must sign.
  SolanaM.require (← AccountView.isSigner auth) Err.missingRequiredSignature
  -- Which ledger: ours, writable, the right size, initialized, and owned by this signer.
  SolanaM.require (← AccountView.isWritable ledger) Err.invalidAccountData
  SolanaM.require (← pubkeyEq (AccountView.ownerPtr ledger) progId) Err.illegalOwner
  SolanaM.require ((← AccountView.dataLen ledger) == ledgerSize) Err.invalidAccountData
  SolanaM.require ((← AccountView.readDataU64 ledger hMagic) == magicWord) Err.uninitializedAccount
  SolanaM.require (← pubkeyEq (AccountView.dataPtr ledger + hAuth0) (AccountView.keyPtr auth))
    errNotAuthority
  -- When: the time must come from the real Clock sysvar, not an account the caller made up.
  SolanaM.require (← isClockSysvar clock) Err.unsupportedSysvar
  -- What.
  SolanaM.require (ixLen >= postIxLen) Err.invalidInstructionData
  let count ← AccountView.readDataU64 ledger hCount
  SolanaM.require (count < capacity) errLedgerFull
  let m0 ← loadU64 ixPtr 1
  let m1 ← loadU64 ixPtr 9
  let dh ← loadU64 ixPtr 17
  SolanaM.require ((m0 &&& 0xFF) != 0 && (dh &&& 0xFFFFFFFF) <= 1 && (dh >>> 32) != 0)
    errInvalidCall
  let tp ← loadU64 ixPtr 25
  let sl ← loadU64 ixPtr 33
  let n0 ← loadU64 ixPtr 41
  let n1 ← loadU64 ixPtr 49
  let n2 ← loadU64 ixPtr 57
  let n3 ← loadU64 ixPtr 65
  let ts   ← AccountView.readDataU64 clock clockUnixTsOff
  let slot ← AccountView.readDataU64 clock clockSlotOff
  -- Effects, only after every check has passed: entry `count`, then the count.
  let e := headerSize + count * entrySize
  AccountView.writeDataU64 ledger e ts
  AccountView.writeDataU64 ledger (e + 8) slot
  AccountView.writeDataU64 ledger (e + 16) m0
  AccountView.writeDataU64 ledger (e + 24) m1
  AccountView.writeDataU64 ledger (e + 32) dh
  AccountView.writeDataU64 ledger (e + 40) tp
  AccountView.writeDataU64 ledger (e + 48) sl
  AccountView.writeDataU64 ledger (e + 56) n0
  AccountView.writeDataU64 ledger (e + 64) n1
  AccountView.writeDataU64 ledger (e + 72) n2
  AccountView.writeDataU64 ledger (e + 80) n3
  AccountView.writeDataU64 ledger hCount (count + 1)

/-- Program entrypoint: exactly the three accounts above (duplicates rejected), then dispatch on
    the opcode. -/
def entrypoint (input : Ptr) : SolanaM Unit := do
  let (ledger, auth, clock, ix, progId) ← Input.parseStrict3 input
  SolanaM.require (ix.len >= 1) Err.invalidInstructionData
  let op ← loadU8 ix.ptr 0
  if op == 0 then
    init ledger auth clock progId
  else if op == 1 then
    post ledger auth clock progId ix.ptr ix.len
  else
    SolanaM.fail Err.invalidInstructionData

/-! ## 3. Theorems

These are statements about `init`, `post` and `entrypoint` themselves, the code compiled to
`build/receipts_ledger.so`, run against lean-svm's model of Solana memory (`SvmState`). -/

/-! ### Vocabulary for machine state -/

/-- The u64 at byte `off` of `acc`'s data. -/
def dataU64 (s : SvmState) (acc : AccountView) (off : UInt64) : UInt64 :=
  s.readU64 (acc + (ABI.accDataOffset + off))

/-- The ledger's count of calls. -/
abbrev countOf (s : SvmState) (ledger : AccountView) : UInt64 := dataU64 s ledger hCount

/-- Address of the first byte of entry `i`. -/
def entryAddr (ledger i : UInt64) : UInt64 :=
  ledger + (ABI.accDataOffset + (headerSize + i * entrySize))

/-- Address of the count field. -/
def countAddr (ledger : UInt64) : UInt64 := ledger + (ABI.accDataOffset + hCount)

/-- The u64 at byte `off` of entry `i`. -/
def entryU64 (s : SvmState) (ledger i off : UInt64) : UInt64 :=
  s.readU64 (ledger + (ABI.accDataOffset + (headerSize + i * entrySize + off)))

/-- `acc` signed the transaction. -/
def Signed (s : SvmState) (acc : AccountView) : Prop :=
  s.readU8 (acc + ABI.accIsSignerOffset) ≠ 0

/-- `acc` is writable in this transaction. -/
def Writable (s : SvmState) (acc : AccountView) : Prop :=
  s.readU8 (acc + ABI.accIsWritableOffset) ≠ 0

/-- The 32-byte keys stored at `p` and `q` are equal (compared as four u64 words). -/
def SameKey (s : SvmState) (p q : Ptr) : Prop :=
  s.readU64 p = s.readU64 q ∧ s.readU64 (p + 8) = s.readU64 (q + 8) ∧
  s.readU64 (p + 16) = s.readU64 (q + 16) ∧ s.readU64 (p + 24) = s.readU64 (q + 24)

/-- The 32-byte key stored at `p` is the Clock sysvar's address. -/
def IsClockKey (s : SvmState) (p : Ptr) : Prop :=
  s.readU64 p = clockKey0 ∧ s.readU64 (p + 8) = clockKey1 ∧
  s.readU64 (p + 16) = clockKey2 ∧ s.readU64 (p + 24) = clockKey3

/-- Post's checks on the call itself: market non-empty, dir 0 or 1 with zero padding, and a
    non-zero horizon. `m0` is the first market word, `dh` the dir/padding/horizon word. -/
def ValidCall (m0 dh : UInt64) : Prop :=
  (m0 &&& 0xFF) ≠ 0 ∧ (dh &&& 0xFFFFFFFF) ≤ 1 ∧ (dh >>> 32) ≠ 0

/-- Everything a successful Init has checked, in the state it ran in. -/
structure InitChecks (s : SvmState) (ledger auth clock progId : UInt64) : Prop where
  signed   : Signed s auth
  writable : Writable s ledger
  owned    : SameKey s (ledger + ABI.accOwnerOffset) progId
  sized    : s.readU64 (ledger + ABI.accDataLenOffset) = ledgerSize
  fresh    : dataU64 s ledger hMagic = 0
  clock    : IsClockKey s (clock + ABI.accKeyOffset)

/-- Everything a successful Post has checked, in the state it ran in. -/
structure PostChecks (s : SvmState) (ledger auth clock progId ixPtr ixLen : UInt64) : Prop where
  signed      : Signed s auth
  writable    : Writable s ledger
  owned       : SameKey s (ledger + ABI.accOwnerOffset) progId
  sized       : s.readU64 (ledger + ABI.accDataLenOffset) = ledgerSize
  initialized : dataU64 s ledger hMagic = magicWord
  authority   : SameKey s (ledger + ABI.accDataOffset + hAuth0) (auth + ABI.accKeyOffset)
  clock       : IsClockKey s (clock + ABI.accKeyOffset)
  ixLong      : postIxLen ≤ ixLen
  notFull     : countOf s ledger < capacity
  valid       : ValidCall (s.readU64 (ixPtr + 1)) (s.readU64 (ixPtr + 17))

/-! ### Toolkit: reading a successful run backwards

A `SolanaM` step maps a state to `ok value state'` or `err code state'`. Each `step_*` lemma
peels one operation off the front of a run that ended in `ok`, and says what that operation must
have seen. Reads and checks never change the state, so `s` stays the same until the first
write. -/

section Toolkit
variable {α β : Type} {s s' : SvmState} {b : β}

theorem bind_ok {m : SolanaM α} {f : α → SolanaM β}
    (h : (m >>= f) s = .ok b s') : ∃ a s₁, m s = .ok a s₁ ∧ f a s₁ = .ok b s' := by
  change SolanaM.bind m f s = .ok b s' at h
  unfold SolanaM.bind at h
  cases hm : m s with
  | ok a s₁ => rw [hm] at h; exact ⟨a, s₁, rfl, h⟩
  | err c s₁ => rw [hm] at h; simp at h

/-- Peel off an operation that returns `v` without touching the state. -/
theorem step_read {m : SolanaM α} {v : α} {f : α → SolanaM β}
    (hm : m s = .ok v s) (h : (m >>= f) s = .ok b s') : f v s = .ok b s' := by
  obtain ⟨a, s₁, h₁, h₂⟩ := bind_ok h
  rw [hm] at h₁
  cases h₁
  exact h₂

theorem step_load8 {p : Ptr} {f : UInt8 → SolanaM β}
    (h : (rawLoadU8 p >>= f) s = .ok b s') : f (s.readU8 p) s = .ok b s' :=
  step_read rfl h

theorem step_load64 {p : Ptr} {f : UInt64 → SolanaM β}
    (h : (rawLoadU64 p >>= f) s = .ok b s') : f (s.readU64 p) s = .ok b s' :=
  step_read rfl h

theorem step_isSigner {acc : AccountView} {f : Bool → SolanaM β}
    (h : (AccountView.isSigner acc >>= f) s = .ok b s') :
    f (s.readU8 (acc + ABI.accIsSignerOffset) != 0) s = .ok b s' :=
  step_read rfl h

theorem step_isWritable {acc : AccountView} {f : Bool → SolanaM β}
    (h : (AccountView.isWritable acc >>= f) s = .ok b s') :
    f (s.readU8 (acc + ABI.accIsWritableOffset) != 0) s = .ok b s' :=
  step_read rfl h

/-- A `require c` that passed means `c` held. -/
theorem step_require {c : Bool} {e : UInt64} {f : Unit → SolanaM β}
    (h : (SolanaM.require c e >>= f) s = .ok b s') : c = true ∧ f () s = .ok b s' := by
  obtain ⟨u, s₁, h₁, h₂⟩ := bind_ok h
  unfold SolanaM.require at h₁
  cases c
  · simp [SolanaM.fail] at h₁
  · simp only [SolanaM.pure, ↓reduceIte, SvmStep.ok.injEq] at h₁
    obtain ⟨-, rfl⟩ := h₁
    exact ⟨rfl, h₂⟩

theorem ite_app {c : Prop} [Decidable c] (f g : SolanaM α) (s : SvmState) :
    (if c then f else g) s = if c then f s else g s := by
  split <;> rfl

theorem pubkeyEq_ok {p q : Ptr} {r : Bool}
    (h : pubkeyEq p q s = .ok r s') : s' = s ∧ (r = true → SameKey s p q) := by
  unfold pubkeyEq at h
  simp only [Bind.bind, Pure.pure, SolanaM.bind, rawLoadU64, ite_app, SolanaM.pure] at h
  unfold SameKey
  repeat' split at h
  all_goals
    simp only [SvmStep.ok.injEq] at h
    obtain ⟨rfl, rfl⟩ := h
    refine ⟨rfl, fun hr => ?_⟩
    simp_all

theorem step_pubkeyEq {p q : Ptr} {f : Bool → SolanaM β}
    (h : (pubkeyEq p q >>= f) s = .ok b s') :
    ∃ r, (r = true → SameKey s p q) ∧ f r s = .ok b s' := by
  obtain ⟨r, s₁, h₁, h₂⟩ := bind_ok h
  obtain ⟨rfl, hr⟩ := pubkeyEq_ok h₁
  exact ⟨r, hr, h₂⟩

theorem isClockSysvar_ok {acc : AccountView} {r : Bool}
    (h : isClockSysvar acc s = .ok r s') :
    s' = s ∧ (r = true → IsClockKey s (acc + ABI.accKeyOffset)) := by
  unfold isClockSysvar at h
  simp only [Bind.bind, Pure.pure, SolanaM.bind, rawLoadU64, SolanaM.pure,
    SvmStep.ok.injEq] at h
  obtain ⟨rfl, rfl⟩ := h
  refine ⟨rfl, fun hr => ?_⟩
  unfold IsClockKey
  simp_all [AccountView.keyPtr]

theorem step_isClockSysvar {acc : AccountView} {f : Bool → SolanaM β}
    (h : (isClockSysvar acc >>= f) s = .ok b s') :
    ∃ r, (r = true → IsClockKey s (acc + ABI.accKeyOffset)) ∧ f r s = .ok b s' := by
  obtain ⟨r, s₁, h₁, h₂⟩ := bind_ok h
  obtain ⟨rfl, hr⟩ := isClockSysvar_ok h₁
  exact ⟨r, hr, h₂⟩

theorem step_store64 {p v : UInt64} {f : Unit → SolanaM β}
    (h : (rawStoreU64 p v >>= f) s = .ok b s') : f () (s.writeU64 p v) = .ok b s' := by
  obtain ⟨u, s₁, h₁, h₂⟩ := bind_ok h
  simp only [rawStoreU64, SvmStep.ok.injEq] at h₁
  obtain ⟨-, rfl⟩ := h₁
  exact h₂

theorem store64_ok {p v : UInt64} {u : Unit}
    (h : rawStoreU64 p v s = .ok u s') : s' = s.writeU64 p v := by
  simp only [rawStoreU64, SvmStep.ok.injEq] at h
  exact h.2.symm

end Toolkit

/-! ### Memory: what an 8-byte write leaves alone

Addresses are 64-bit and wrap around, so "x is at least `n` bytes past `a`" is stated as
`n ≤ x - a` in wrapping arithmetic. These lemmas need no assumptions about where accounts sit
in memory, and use only Lean's standard axioms (`grind` and `omega`, no `bv_decide`). -/

section Memory

theorem ne_of_far {x a c : UInt64} (h : 8 ≤ x - a) (hc : c < 8) : x ≠ a + c := by
  rintro rfl
  have e : a + c - a = c := by grind
  rw [e] at h
  exact absurd (UInt64.lt_of_lt_of_le hc h) (UInt64.lt_irrefl _)

theorem far_add {a b : UInt64} (k : UInt64) (h1 : 8 ≤ b - a) (h2 : 8 ≤ a - b) (hk : k < 8) :
    8 ≤ (b + k) - a := by
  have e : b + k - a = (b - a) + k := by grind
  rw [e]
  have h2' : a - b = 0 - (b - a) := by grind
  rw [h2'] at h2
  generalize b - a = d at *
  simp only [UInt64.le_iff_toNat_le, UInt64.lt_iff_toNat_lt, UInt64.toNat_add,
    UInt64.toNat_sub, UInt64.reduceToNat] at *
  omega

/-- A byte at least 8 past the start of an 8-byte write (mod 2^64) is untouched. -/
theorem mem_write_far {s : SvmState} {a x v : UInt64} (h : 8 ≤ x - a) :
    (s.writeU64 a v).mem x = s.mem x := by
  unfold SvmState.writeU64 SvmState.writeU32 SvmState.writeU16 SvmState.writeU8
  simp only [UInt64.add_assoc, UInt64.reduceAdd]
  have n0 : x ≠ a := by have := ne_of_far (c := 0) h (by decide); simpa using this
  simp [ne_of_far h (show (1:UInt64) < 8 by decide), ne_of_far h (show (2:UInt64) < 8 by decide),
    ne_of_far h (show (3:UInt64) < 8 by decide), ne_of_far h (show (4:UInt64) < 8 by decide),
    ne_of_far h (show (5:UInt64) < 8 by decide), ne_of_far h (show (6:UInt64) < 8 by decide),
    ne_of_far h (show (7:UInt64) < 8 by decide), n0]

/-- Two 8-byte slots at least 8 bytes apart (both ways, mod 2^64) don't overlap. -/
theorem read_write_far {s : SvmState} {a b v : UInt64} (h1 : 8 ≤ b - a) (h2 : 8 ≤ a - b) :
    (s.writeU64 a v).readU64 b = s.readU64 b := by
  have hm : ∀ k : UInt64, k < 8 → (s.writeU64 a v).mem (b + k) = s.mem (b + k) :=
    fun k hk => mem_write_far (far_add k h1 h2 hk)
  have e0 : (s.writeU64 a v).mem b = s.mem b := by
    have := hm 0 (by decide); simpa using this
  simp only [SvmState.readU64, SvmState.readU32, UInt64.add_assoc, UInt64.reduceAdd, e0,
    hm 1 (by decide), hm 2 (by decide), hm 3 (by decide), hm 4 (by decide), hm 5 (by decide),
    hm 6 (by decide), hm 7 (by decide)]

end Memory

/-! ### Init -/

/-- **Init, read backwards.** If Init succeeds, it checked everything in `InitChecks`, and the
    state it leaves is the old state with nine 8-byte writes into the ledger's header. -/
theorem init_ok {ledger auth clock progId : UInt64} {s s' : SvmState}
    (h : init ledger auth clock progId s = .ok () s') :
    InitChecks s ledger auth clock progId ∧
    s' = ((((((((s.writeU64 (ledger + (ABI.accDataOffset + hMagic)) magicWord
      ).writeU64 (ledger + (ABI.accDataOffset + hAuth0)) (s.readU64 (AccountView.keyPtr auth))
      ).writeU64 (ledger + (ABI.accDataOffset + hAuth1)) (s.readU64 (AccountView.keyPtr auth + 8))
      ).writeU64 (ledger + (ABI.accDataOffset + hAuth2)) (s.readU64 (AccountView.keyPtr auth + 16))
      ).writeU64 (ledger + (ABI.accDataOffset + hAuth3)) (s.readU64 (AccountView.keyPtr auth + 24))
      ).writeU64 (ledger + (ABI.accDataOffset + hCount)) 0
      ).writeU64 (ledger + (ABI.accDataOffset + hCapacity)) capacity
      ).writeU64 (ledger + (ABI.accDataOffset + hCreatedTs))
          (s.readU64 (clock + (ABI.accDataOffset + clockUnixTsOff)))
      ).writeU64 (ledger + (ABI.accDataOffset + hCreatedSlot))
          (s.readU64 (clock + (ABI.accDataOffset + clockSlotOff))) := by
  unfold init at h
  replace h := step_isSigner h;   obtain ⟨hSig, h⟩ := step_require h
  replace h := step_isWritable h; obtain ⟨hW, h⟩ := step_require h
  obtain ⟨_, hOwn, h⟩ := step_pubkeyEq h; obtain ⟨hOwnOk, h⟩ := step_require h
  replace h := step_load64 h;     obtain ⟨hSize, h⟩ := step_require h
  replace h := step_load64 h;     obtain ⟨hFresh, h⟩ := step_require h
  obtain ⟨_, hClk, h⟩ := step_isClockSysvar h; obtain ⟨hClkOk, h⟩ := step_require h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  refine ⟨⟨?_, ?_, hOwn hOwnOk, ?_, ?_, hClk hClkOk⟩, store64_ok h⟩
  · simpa [Signed] using hSig
  · simpa [Writable] using hW
  · simpa using hSize
  · simpa [dataU64] using hFresh

/-- **Init writes a fresh, empty ledger.** If Init succeeds: the magic word is set, the stored
    authority is the signer's key, the count is 0, the capacity is 64, and the creation time and
    slot are the Clock sysvar's. -/
theorem init_writes_header {ledger auth clock progId : UInt64} {s s' : SvmState}
    (h : init ledger auth clock progId s = .ok () s') :
    dataU64 s' ledger hMagic = magicWord ∧
    dataU64 s' ledger hAuth0 = s.readU64 (auth + ABI.accKeyOffset) ∧
    dataU64 s' ledger hAuth1 = s.readU64 (auth + ABI.accKeyOffset + 8) ∧
    dataU64 s' ledger hAuth2 = s.readU64 (auth + ABI.accKeyOffset + 16) ∧
    dataU64 s' ledger hAuth3 = s.readU64 (auth + ABI.accKeyOffset + 24) ∧
    countOf s' ledger = 0 ∧
    dataU64 s' ledger hCapacity = capacity ∧
    dataU64 s' ledger hCreatedTs = dataU64 s clock clockUnixTsOff ∧
    dataU64 s' ledger hCreatedSlot = dataU64 s clock clockSlotOff := by
  obtain ⟨-, rfl⟩ := init_ok h
  simp only [countOf, dataU64, AccountView.keyPtr]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;>
    simp (disch := grind) only [read_write_far, SvmState.readU64_writeU64_same]

/-- **Init touches only the 72-byte header.** Every byte outside it is unchanged, in this
    account and in every other one. -/
theorem init_frame {ledger auth clock progId : UInt64} {s s' : SvmState}
    (h : init ledger auth clock progId s = .ok () s') (a : UInt64)
    (ha : headerSize ≤ a - (ledger + ABI.accDataOffset)) : s'.mem a = s.mem a := by
  obtain ⟨-, rfl⟩ := init_ok h
  simp (disch := grind) only [mem_write_far]

/-- **Init never overwrites a ledger.** If the magic word is already set, Init fails. -/
theorem init_rejects_reinit {ledger auth clock progId : UInt64} {s s' : SvmState}
    (hlive : dataU64 s ledger hMagic ≠ 0) : init ledger auth clock progId s ≠ .ok () s' :=
  fun h => hlive (init_ok h).1.fresh

/-- Init fails, with `MissingRequiredSignature` and no change, unless the authority signed. -/
theorem init_rejects_unsigned {ledger auth clock progId : UInt64} {s : SvmState}
    (hns : s.readU8 (auth + ABI.accIsSignerOffset) = 0) :
    init ledger auth clock progId s = .err Err.missingRequiredSignature s := by
  unfold init
  simp [Bind.bind, SolanaM.bind, AccountView.isSigner, rawLoadU8, hns, SolanaM.require,
    SolanaM.fail, Pure.pure, SolanaM.pure]

/-- Init fails on an account this program doesn't own. -/
theorem init_rejects_wrong_owner {ledger auth clock progId : UInt64} {s s' : SvmState}
    (hown : ¬ SameKey s (ledger + ABI.accOwnerOffset) progId) :
    init ledger auth clock progId s ≠ .ok () s' :=
  fun h => hown (init_ok h).1.owned

/-- Init fails on an account of the wrong size. -/
theorem init_rejects_wrong_size {ledger auth clock progId : UInt64} {s s' : SvmState}
    (hsz : s.readU64 (ledger + ABI.accDataLenOffset) ≠ ledgerSize) :
    init ledger auth clock progId s ≠ .ok () s' :=
  fun h => hsz (init_ok h).1.sized

/-! ### Post -/

/-- **Post, read backwards.** If Post succeeds, it checked everything in `PostChecks`, and the
    state it leaves is the old state with the call written as entry `count` (eleven 8-byte
    writes) followed by `count + 1`. -/
theorem post_ok {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') :
    PostChecks s ledger auth clock progId ixPtr ixLen ∧
    let c := countOf s ledger
    let w (o : UInt64) := ledger + (ABI.accDataOffset + (headerSize + c * entrySize + o))
    s' = (((((((((((s.writeU64 (ledger + (ABI.accDataOffset + (headerSize + c * entrySize)))
            (s.readU64 (clock + (ABI.accDataOffset + clockUnixTsOff)))
      ).writeU64 (w 8)  (s.readU64 (clock + (ABI.accDataOffset + clockSlotOff)))
      ).writeU64 (w 16) (s.readU64 (ixPtr + 1))
      ).writeU64 (w 24) (s.readU64 (ixPtr + 9))
      ).writeU64 (w 32) (s.readU64 (ixPtr + 17))
      ).writeU64 (w 40) (s.readU64 (ixPtr + 25))
      ).writeU64 (w 48) (s.readU64 (ixPtr + 33))
      ).writeU64 (w 56) (s.readU64 (ixPtr + 41))
      ).writeU64 (w 64) (s.readU64 (ixPtr + 49))
      ).writeU64 (w 72) (s.readU64 (ixPtr + 57))
      ).writeU64 (w 80) (s.readU64 (ixPtr + 65))
      ).writeU64 (ledger + (ABI.accDataOffset + hCount)) (c + 1) := by
  unfold post at h
  -- who
  replace h := step_isSigner h; obtain ⟨hSig, h⟩ := step_require h
  -- which ledger
  replace h := step_isWritable h; obtain ⟨hW, h⟩ := step_require h
  obtain ⟨_, hOwn, h⟩ := step_pubkeyEq h; obtain ⟨hOwnOk, h⟩ := step_require h
  replace h := step_load64 h; obtain ⟨hSize, h⟩ := step_require h
  replace h := step_load64 h; obtain ⟨hMagicOk, h⟩ := step_require h
  obtain ⟨_, hAuth, h⟩ := step_pubkeyEq h; obtain ⟨hAuthOk, h⟩ := step_require h
  -- when
  obtain ⟨_, hClk, h⟩ := step_isClockSysvar h; obtain ⟨hClkOk, h⟩ := step_require h
  -- what
  obtain ⟨hLen, h⟩ := step_require h
  replace h := step_load64 h; obtain ⟨hRoom, h⟩ := step_require h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  obtain ⟨hValid, h⟩ := step_require h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  replace h := step_load64 h
  -- effects
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  replace h := step_store64 h
  refine ⟨⟨?_, ?_, hOwn hOwnOk, ?_, ?_, hAuth hAuthOk, hClk hClkOk, ?_, ?_, ?_⟩, store64_ok h⟩
  · simpa [Signed] using hSig
  · simpa [Writable] using hW
  · simpa using hSize
  · simpa [dataU64] using hMagicOk
  · simpa using hLen
  · simpa [countOf, dataU64] using hRoom
  · simp only [Bool.and_eq_true, bne_iff_ne, ne_eq, decide_eq_true_eq] at hValid
    exact ⟨hValid.1.1, hValid.1.2, hValid.2⟩

/-- **Post appends exactly one call.** If Post succeeds, the ledger had room
    (`count < 64`) and the count goes up by exactly one. -/
theorem post_count {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') :
    countOf s ledger < capacity ∧ countOf s' ledger = countOf s ledger + 1 ∧
    (countOf s' ledger).toNat = (countOf s ledger).toNat + 1 := by
  obtain ⟨hc, e⟩ := post_ok h
  have hlt := hc.notFull
  have h1 : countOf s' ledger = countOf s ledger + 1 := by
    rw [e]; simp only [countOf, dataU64, SvmState.readU64_writeU64_same]
  refine ⟨hlt, h1, ?_⟩
  rw [h1, UInt64.toNat_add]
  have := UInt64.lt_iff_toNat_lt.mp hlt
  simp only [capacity, UInt64.reduceToNat] at this ⊢
  omega

/-- **Post stamps the call with the Clock sysvar.** If Post succeeds, account [2] is the real
    Clock sysvar, and the new entry's unix time and slot are exactly the Clock's. -/
theorem post_stamps_clock {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') :
    IsClockKey s (clock + ABI.accKeyOffset) ∧
    entryU64 s' ledger (countOf s ledger) 0 = dataU64 s clock clockUnixTsOff ∧
    entryU64 s' ledger (countOf s ledger) 8 = dataU64 s clock clockSlotOff := by
  obtain ⟨hc, e⟩ := post_ok h
  have hlt := hc.notFull
  refine ⟨hc.clock, ?_, ?_⟩ <;> rw [e] <;> generalize countOf s ledger = c at * <;>
    simp only [entryU64, dataU64, UInt64.add_zero] <;>
    simp (disch := grind) only [read_write_far, SvmState.readU64_writeU64_same]

set_option maxHeartbeats 4000000 in
/-- **Post records exactly the call that was signed.** If Post succeeds, the new entry's bytes
    [16..88) hold the instruction's bytes [1..73), word for word: market, dir and horizon,
    take-profit, stop-loss and the note's hash. -/
theorem post_copies_call {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') :
    entryU64 s' ledger (countOf s ledger) 16 = s.readU64 (ixPtr + 1) ∧
    entryU64 s' ledger (countOf s ledger) 24 = s.readU64 (ixPtr + 9) ∧
    entryU64 s' ledger (countOf s ledger) 32 = s.readU64 (ixPtr + 17) ∧
    entryU64 s' ledger (countOf s ledger) 40 = s.readU64 (ixPtr + 25) ∧
    entryU64 s' ledger (countOf s ledger) 48 = s.readU64 (ixPtr + 33) ∧
    entryU64 s' ledger (countOf s ledger) 56 = s.readU64 (ixPtr + 41) ∧
    entryU64 s' ledger (countOf s ledger) 64 = s.readU64 (ixPtr + 49) ∧
    entryU64 s' ledger (countOf s ledger) 72 = s.readU64 (ixPtr + 57) ∧
    entryU64 s' ledger (countOf s ledger) 80 = s.readU64 (ixPtr + 65) := by
  obtain ⟨hc, e⟩ := post_ok h
  have hlt := hc.notFull
  rw [e]
  generalize countOf s ledger = c at *
  simp only [entryU64]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;>
    simp (disch := grind) only [read_write_far, SvmState.readU64_writeU64_same]

/-- **Post writes nothing else.** If Post succeeds, every byte of memory outside the new
    88-byte entry and the 8-byte count is unchanged: other entries, the header's authority and
    magic word, other accounts' data, every account's lamports and owner. -/
theorem post_frame {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') (a : UInt64)
    (hE : entrySize ≤ a - entryAddr ledger (countOf s ledger))
    (hC : 8 ≤ a - countAddr ledger) : s'.mem a = s.mem a := by
  obtain ⟨-, e⟩ := post_ok h
  rw [e]
  simp only [entryAddr, countAddr] at hE hC
  generalize countOf s ledger = c at *
  simp (disch := grind) only [mem_write_far]

/-- **Entries are append-only.** If Post succeeds, every byte of every existing entry
    (index `i < count`) is unchanged. -/
theorem post_append_only {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') {i j : UInt64}
    (hi : i < countOf s ledger) (hj : j < entrySize) :
    s'.mem (entryAddr ledger i + j) = s.mem (entryAddr ledger i + j) := by
  have hlt := (post_ok h).1.notFull
  apply post_frame h
  · simp only [entryAddr] at *
    generalize countOf s ledger = c at *
    grind
  · simp only [entryAddr, countAddr] at *
    generalize countOf s ledger = c at *
    grind

/-- **Post leaves the header alone, except the count.** The magic word, the authority, the
    capacity and the creation stamp never change after Init. -/
theorem post_keeps_header {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (h : post ledger auth clock progId ixPtr ixLen s = .ok () s') {j : UInt64}
    (hj : j < headerSize) (hjc : j < hCount ∨ hCount + 8 ≤ j) :
    s'.mem (ledger + ABI.accDataOffset + j) = s.mem (ledger + ABI.accDataOffset + j) := by
  have hlt := (post_ok h).1.notFull
  apply post_frame h
  · simp only [entryAddr] at *
    generalize countOf s ledger = c at *
    grind
  · simp only [countAddr] at *
    grind

/-- Post fails, with `MissingRequiredSignature` and no change, unless the authority signed. -/
theorem post_rejects_unsigned {ledger auth clock progId ixPtr ixLen : UInt64} {s : SvmState}
    (hns : s.readU8 (auth + ABI.accIsSignerOffset) = 0) :
    post ledger auth clock progId ixPtr ixLen s = .err Err.missingRequiredSignature s := by
  unfold post
  simp [Bind.bind, SolanaM.bind, AccountView.isSigner, rawLoadU8, hns, SolanaM.require,
    SolanaM.fail, Pure.pure, SolanaM.pure]

/-- Post fails when the signer is not the ledger's authority. -/
theorem post_rejects_not_authority {ledger auth clock progId ixPtr ixLen : UInt64}
    {s s' : SvmState}
    (hna : ¬ SameKey s (ledger + ABI.accDataOffset + hAuth0) (auth + ABI.accKeyOffset)) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => hna (post_ok h).1.authority

/-- Post fails when the ledger is full: a ledger never holds more than 64 calls. -/
theorem post_rejects_full {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (hfull : capacity ≤ countOf s ledger) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => absurd hfull (UInt64.not_le.mpr (post_ok h).1.notFull)

/-- Post fails on an account this program doesn't own. -/
theorem post_rejects_wrong_owner {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (hown : ¬ SameKey s (ledger + ABI.accOwnerOffset) progId) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => hown (post_ok h).1.owned

/-- Post fails on an account of the wrong size. -/
theorem post_rejects_wrong_size {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (hsz : s.readU64 (ledger + ABI.accDataLenOffset) ≠ ledgerSize) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => hsz (post_ok h).1.sized

/-- Post fails on an account that was never initialized. -/
theorem post_rejects_uninitialized {ledger auth clock progId ixPtr ixLen : UInt64}
    {s s' : SvmState} (hm : dataU64 s ledger hMagic ≠ magicWord) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => hm (post_ok h).1.initialized

/-- Post fails when account [2] is not the Clock sysvar: the time can't be faked. -/
theorem post_rejects_fake_clock {ledger auth clock progId ixPtr ixLen : UInt64} {s s' : SvmState}
    (hclk : ¬ IsClockKey s (clock + ABI.accKeyOffset)) :
    post ledger auth clock progId ixPtr ixLen s ≠ .ok () s' :=
  fun h => hclk (post_ok h).1.clock

/-! ### The entrypoint -/

/-- **Every successful run of the program is one successful Init or Post.** If the entrypoint
    succeeds, it parsed three distinct accounts and an instruction without changing memory, and
    the run is exactly `init` (opcode 0) or `post` (opcode 1) on them, so every theorem above
    applies to it. -/
theorem entrypoint_ok {input : Ptr} {s s' : SvmState} (h : entrypoint input s = .ok () s') :
    ∃ ledger auth clock ix progId,
      Input.parseStrict3 input Err.invalidAccountData s = .ok (ledger, auth, clock, ix, progId) s ∧
      s.mem ledger = ABI.nonDupMarker ∧ s.mem auth = ABI.nonDupMarker ∧
      s.mem clock = ABI.nonDupMarker ∧
      ((s.readU8 ix.ptr = 0 ∧ init ledger auth clock progId s = .ok () s') ∨
       (s.readU8 ix.ptr = 1 ∧ post ledger auth clock progId ix.ptr ix.len s = .ok () s')) := by
  unfold entrypoint at h
  obtain ⟨⟨ledger, auth, clock, ix, progId⟩, s₁, hp, hrest⟩ := bind_ok h
  clear h
  obtain ⟨hs, -, d0, d1, d2⟩ := Input.parseStrict3_sound input _ s s₁ _ _ _ _ _ hp
  rw [hs] at hp hrest
  refine ⟨ledger, auth, clock, ix, progId, hp, d0, d1, d2, ?_⟩
  dsimp only at hrest
  obtain ⟨-, h⟩ := step_require hrest
  have h' := step_load8 (p := ix.ptr + 0) h
  simp only [UInt64.add_zero] at h'
  by_cases h0 : s.readU8 ix.ptr = 0
  · left; simp only [h0, beq_self_eq_true, ↓reduceIte] at h'; exact ⟨h0, h'⟩
  · by_cases h1 : s.readU8 ix.ptr = 1
    · right
      simp only [h1, beq_self_eq_true, ↓reduceIte, show ((1 : UInt8) == 0) = false by decide,
        Bool.false_eq_true] at h'
      exact ⟨h1, h'⟩
    · exfalso
      simp only [beq_iff_eq, h0, h1, ↓reduceIte, SolanaM.fail] at h'
      cases h'

end Receipts.Ledger
