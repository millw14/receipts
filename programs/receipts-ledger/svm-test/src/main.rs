//! End-to-end test: runs the compiled Receipts ledger (sBPF v3, compiled from Lean) inside
//! LiteSVM, a real Solana VM, and checks that it behaves the way the Lean theorems say it must.
//!
//! Run from programs/receipts-ledger:
//!   cargo run --release --manifest-path svm-test/Cargo.toml [-- path/to/program.so]
//! Default program: build/receipts_ledger.so (the certified build).

use {
    litesvm::{types::TransactionResult, LiteSVM},
    sha2::{Digest, Sha256},
    solana_account::Account,
    solana_address::{address, Address},
    solana_clock::Clock,
    solana_instruction::{account_meta::AccountMeta, Instruction},
    solana_keypair::Keypair,
    solana_message::Message,
    solana_signer::Signer,
    solana_transaction::Transaction,
    std::path::PathBuf,
};

const PROGRAM_ID: Address = address!("RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG");
const SYSTEM_PROGRAM_ID: Address = address!("11111111111111111111111111111111");
const CLOCK_ID: Address = address!("SysvarC1ock11111111111111111111111111111111");

const SEED: &str = "rcpt-ledger-v1";
const HEADER: usize = 72;
const ENTRY: usize = 88;
const CAPACITY: usize = 64;
const LEDGER_SIZE: usize = HEADER + CAPACITY * ENTRY; // 5704

// ---------------------------------------------------------------------------------------------
// Instruction builders (byte layout identical to src/lib/ledger.ts)

fn create_with_seed(base: &Address, seed: &str, owner: &Address) -> Address {
    let mut h = Sha256::new();
    h.update(base.as_ref());
    h.update(seed.as_bytes());
    h.update(owner.as_ref());
    Address::new_from_array(h.finalize().into())
}

/// SystemInstruction::CreateAccountWithSeed with funder = base.
fn create_with_seed_ix(base: &Address, new: &Address, seed: &str, lamports: u64, space: u64, owner: &Address) -> Instruction {
    let mut data = Vec::new();
    data.extend_from_slice(&3u32.to_le_bytes());
    data.extend_from_slice(base.as_ref());
    data.extend_from_slice(&(seed.len() as u64).to_le_bytes());
    data.extend_from_slice(seed.as_bytes());
    data.extend_from_slice(&lamports.to_le_bytes());
    data.extend_from_slice(&space.to_le_bytes());
    data.extend_from_slice(owner.as_ref());
    Instruction {
        program_id: SYSTEM_PROGRAM_ID,
        accounts: vec![AccountMeta::new(*base, true), AccountMeta::new(*new, false)],
        data,
    }
}

fn ledger_ix(ledger: &Address, auth: &Address, auth_signs: bool, clock: &Address, data: Vec<u8>) -> Instruction {
    Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(*ledger, false),
            AccountMeta::new_readonly(*auth, auth_signs),
            AccountMeta::new_readonly(*clock, false),
        ],
        data,
    }
}

fn init_ix(ledger: &Address, auth: &Address) -> Instruction {
    ledger_ix(ledger, auth, true, &CLOCK_ID, vec![0])
}

struct Call<'a> {
    market: &'a str,
    dir: u8,
    horizon: u32,
    tp_e6: u64,
    sl_e6: u64,
    note: &'a str,
}

fn call_data(c: &Call) -> Vec<u8> {
    let mut d = vec![1u8];
    let mut market = [0u8; 16];
    market[..c.market.len()].copy_from_slice(c.market.as_bytes());
    d.extend_from_slice(&market);
    d.push(c.dir);
    d.extend_from_slice(&[0, 0, 0]);
    d.extend_from_slice(&c.horizon.to_le_bytes());
    d.extend_from_slice(&c.tp_e6.to_le_bytes());
    d.extend_from_slice(&c.sl_e6.to_le_bytes());
    if c.note.is_empty() {
        d.extend_from_slice(&[0u8; 32]);
    } else {
        d.extend_from_slice(&Sha256::digest(c.note.as_bytes()));
    }
    assert_eq!(d.len(), 73);
    d
}

fn post_ix(ledger: &Address, auth: &Address, data: Vec<u8>) -> Instruction {
    ledger_ix(ledger, auth, true, &CLOCK_ID, data)
}

// ---------------------------------------------------------------------------------------------
// Harness

fn send(svm: &mut LiteSVM, payer: &Keypair, signers: &[&Keypair], ixs: &[Instruction]) -> TransactionResult {
    let msg = Message::new(ixs, Some(&payer.pubkey()));
    let mut all: Vec<&Keypair> = vec![payer];
    for s in signers {
        if s.pubkey() != payer.pubkey() {
            all.push(s);
        }
    }
    let tx = Transaction::new(&all, msg, svm.latest_blockhash());
    let res = svm.send_transaction(tx);
    svm.expire_blockhash(); // so an identical retry is not dropped as a duplicate
    res
}

fn expect_ok(label: &str, res: TransactionResult) -> u64 {
    match res {
        Ok(meta) => {
            println!("  ok    {label:<58} {:>5} CUs", meta.compute_units_consumed);
            meta.compute_units_consumed
        }
        Err(e) => panic!("{label}: expected success, got {:?}\n{:#?}", e.err, e.meta.logs),
    }
}

fn expect_err(label: &str, res: TransactionResult, needle: &str) {
    match res {
        Ok(_) => panic!("{label}: expected failure ({needle}), but it succeeded"),
        Err(e) => {
            let got = format!("{:?}", e.err);
            assert!(got.contains(needle), "{label}: expected {needle}, got {got}");
            println!("  fail  {label:<58} {needle}");
        }
    }
}

fn set_clock(svm: &mut LiteSVM, slot: u64, unix: i64) {
    let mut clock = svm.get_sysvar::<Clock>();
    clock.slot = slot;
    clock.unix_timestamp = unix;
    svm.set_sysvar::<Clock>(&clock);
}

fn data(svm: &LiteSVM, acc: &Address) -> Vec<u8> {
    svm.get_account(acc).expect("account exists").data
}

fn u64_at(d: &[u8], off: usize) -> u64 {
    u64::from_le_bytes(d[off..off + 8].try_into().unwrap())
}

fn main() {
    let so_path = std::env::args().nth(1).map(PathBuf::from).unwrap_or_else(|| {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../build/receipts_ledger.so")
    });
    let so = std::fs::read(&so_path).unwrap_or_else(|e| {
        panic!("can't read {}: {e}\nbuild it first: ./scripts/build.sh", so_path.display())
    });

    let mut svm = LiteSVM::new();
    svm.add_program(PROGRAM_ID, &so).expect("load program");

    let caller = Keypair::new();
    let attacker = Keypair::new();
    let sponsor = Keypair::new();
    for k in [&caller, &attacker, &sponsor] {
        svm.airdrop(&k.pubkey(), 10_000_000_000).unwrap();
    }
    let ledger = create_with_seed(&caller.pubkey(), SEED, &PROGRAM_ID);
    let rent = svm.minimum_balance_for_rent_exemption(LEDGER_SIZE);

    println!("{}: {} bytes, sBPF v3, loaded into LiteSVM", so_path.file_name().unwrap().to_string_lossy(), so.len());
    println!("ledger: {LEDGER_SIZE} bytes ({CAPACITY} entries x {ENTRY} B + {HEADER} B header), rent {rent} lamports\n");

    // 1. Create the ledger and initialize it, atomically.
    set_clock(&mut svm, 1_000, 1_764_000_000);
    let cu_create_init = expect_ok(
        "create (system, with seed) + init, one tx",
        send(
            &mut svm,
            &caller,
            &[],
            &[
                create_with_seed_ix(&caller.pubkey(), &ledger, SEED, rent, LEDGER_SIZE as u64, &PROGRAM_ID),
                init_ix(&ledger, &caller.pubkey()),
            ],
        ),
    );
    let d = data(&svm, &ledger);
    assert_eq!(&d[0..8], &[b'R', b'C', b'P', b'T', 1, 0, 0, 0], "magic + version");
    assert_eq!(&d[8..40], caller.pubkey().as_ref(), "authority = signer");
    assert_eq!(u64_at(&d, 40), 0, "count");
    assert_eq!(u64_at(&d, 48), CAPACITY as u64, "capacity");
    assert_eq!(u64_at(&d, 56) as i64, 1_764_000_000, "created unix_timestamp = Clock");
    assert_eq!(u64_at(&d, 64), 1_000, "created slot = Clock");
    assert!(d[HEADER..].iter().all(|&b| b == 0), "entries start zeroed");

    // Init alone, measured on a second ledger page created in its own transaction.
    let ledger1 = create_with_seed(&caller.pubkey(), "rcpt-ledger-v1-1", &PROGRAM_ID);
    expect_ok(
        "create page 1 (system only)",
        send(&mut svm, &caller, &[], &[create_with_seed_ix(&caller.pubkey(), &ledger1, "rcpt-ledger-v1-1", rent, LEDGER_SIZE as u64, &PROGRAM_ID)]),
    );
    let cu_init = expect_ok("init page 1 alone", send(&mut svm, &caller, &[], &[init_ix(&ledger1, &caller.pubkey())]));

    expect_err("init again (re-init)", send(&mut svm, &caller, &[], &[init_ix(&ledger, &caller.pubkey())]), "AccountAlreadyInitialized");
    expect_err(
        "attacker re-inits caller's ledger as theirs",
        send(&mut svm, &attacker, &[], &[init_ix(&ledger, &attacker.pubkey())]),
        "AccountAlreadyInitialized",
    );

    // 2. Post a call.
    set_clock(&mut svm, 2_000, 1_764_000_600);
    let c0 = Call { market: "SOL", dir: 0, horizon: 86_400, tp_e6: 250_000_000, sl_e6: 190_000_000, note: "breakout" };
    let data0 = call_data(&c0);
    let cu_post = expect_ok("post SOL long, tp 250, sl 190, 24h", send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), data0.clone())]));
    let d = data(&svm, &ledger);
    assert_eq!(u64_at(&d, 40), 1, "count = 1");
    assert_eq!(u64_at(&d, HEADER) as i64, 1_764_000_600, "entry unix_timestamp = Clock");
    assert_eq!(u64_at(&d, HEADER + 8), 2_000, "entry slot = Clock");
    assert_eq!(&d[HEADER + 16..HEADER + 88], &data0[1..73], "entry bytes [16..88) = ix bytes [1..73)");

    // 3. Attacks and malformed calls. None may change the ledger.
    let before = data(&svm, &ledger);
    let ok_call = || call_data(&Call { market: "BTC", dir: 1, horizon: 3_600, tp_e6: 0, sl_e6: 0, note: "" });

    expect_err(
        "authority did not sign (sponsor pays)",
        send(&mut svm, &sponsor, &[], &[ledger_ix(&ledger, &caller.pubkey(), false, &CLOCK_ID, ok_call())]),
        "MissingRequiredSignature",
    );
    expect_err(
        "attacker signs, posts to caller's ledger",
        send(&mut svm, &attacker, &[], &[post_ix(&ledger, &attacker.pubkey(), ok_call())]),
        "Custom(2)",
    );
    let fake_clock = Address::new_unique();
    let mut fake = vec![0u8; 40];
    fake[0..8].copy_from_slice(&1u64.to_le_bytes()); // slot 1
    fake[32..40].copy_from_slice(&1_500_000_000i64.to_le_bytes()); // 2017: backdated
    svm.set_account(fake_clock, Account { lamports: 1_000_000, data: fake, owner: SYSTEM_PROGRAM_ID, ..Default::default() }).unwrap();
    expect_err(
        "backdated: fake Clock account",
        send(&mut svm, &caller, &[], &[ledger_ix(&ledger, &caller.pubkey(), true, &fake_clock, ok_call())]),
        "UnsupportedSysvar",
    );

    // Look-alike ledgers: a copy of the real one under the wrong owner, the wrong size, or blank.
    let mut planted = |owner: Address, bytes: Vec<u8>| {
        let a = Address::new_unique();
        svm.set_account(a, Account { lamports: 1_000_000_000, data: bytes, owner, ..Default::default() }).unwrap();
        a
    };
    let wrong_owner = planted(SYSTEM_PROGRAM_ID, before.clone());
    let mut longer = before.clone();
    longer.extend_from_slice(&[0u8; 8]);
    let wrong_size = planted(PROGRAM_ID, longer);
    let blank = planted(PROGRAM_ID, vec![0u8; LEDGER_SIZE]);
    expect_err("ledger owned by another program", send(&mut svm, &caller, &[], &[post_ix(&wrong_owner, &caller.pubkey(), ok_call())]), "IllegalOwner");
    expect_err("ledger of the wrong size", send(&mut svm, &caller, &[], &[post_ix(&wrong_size, &caller.pubkey(), ok_call())]), "InvalidAccountData");
    expect_err("ledger never initialized", send(&mut svm, &caller, &[], &[post_ix(&blank, &caller.pubkey(), ok_call())]), "UninitializedAccount");
    expect_err("init on a system-owned account", send(&mut svm, &caller, &[], &[init_ix(&wrong_owner, &caller.pubkey())]), "IllegalOwner");
    expect_err("init on the wrong size", send(&mut svm, &caller, &[], &[init_ix(&wrong_size, &caller.pubkey())]), "InvalidAccountData");

    let bad = |f: &dyn Fn(&mut Vec<u8>)| {
        let mut d = ok_call();
        f(&mut d);
        d
    };
    for (label, d) in [
        ("dir = 2", bad(&|d| d[17] = 2)),
        ("non-zero padding byte", bad(&|d| d[19] = 1)),
        ("horizon = 0", bad(&|d| d[21..25].copy_from_slice(&0u32.to_le_bytes()))),
        ("empty market", bad(&|d| d[1..17].copy_from_slice(&[0u8; 16]))),
    ] {
        expect_err(label, send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), d)]), "Custom(3)");
    }
    expect_err("data one byte short (72)", send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), ok_call()[..72].to_vec())]), "InvalidInstructionData");
    expect_err("unknown opcode 7", send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), vec![7])]), "InvalidInstructionData");
    expect_err("empty instruction data", send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), vec![])]), "InvalidInstructionData");
    let dup = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![AccountMeta::new(ledger, false), AccountMeta::new(ledger, false), AccountMeta::new_readonly(CLOCK_ID, false)],
        data: ok_call(),
    };
    expect_err("duplicate account (ledger twice)", send(&mut svm, &caller, &[], &[dup]), "InvalidAccountData");
    let two = Instruction {
        program_id: PROGRAM_ID,
        accounts: vec![AccountMeta::new(ledger, false), AccountMeta::new_readonly(caller.pubkey(), true)],
        data: ok_call(),
    };
    expect_err("only two accounts", send(&mut svm, &caller, &[], &[two]), "NotEnoughAccountKeys");
    assert_eq!(data(&svm, &ledger), before, "failed calls changed nothing");

    // 4. Fill the ledger. Each post appends exactly one entry and leaves everything else alone.
    let acc0 = svm.get_account(&ledger).unwrap();
    let mut cu_min = u64::MAX;
    let mut cu_max = 0;
    let markets = ["SOL", "BTC", "ETH", "NVDA", "XAU", "TSLA", "JUP", "BONK-1M-PERP-USD"];
    for i in 1..CAPACITY {
        let slot = 2_000 + 10 * i as u64;
        let unix = 1_764_000_600 + 60 * i as i64;
        set_clock(&mut svm, slot, unix);
        let note = format!("call #{i}");
        let c = Call {
            market: markets[i % markets.len()],
            dir: (i % 2) as u8,
            horizon: 3_600 * i as u32,
            tp_e6: 1_000_000 * i as u64,
            sl_e6: 500_000 * i as u64,
            note: &note,
        };
        let cd = call_data(&c);
        let prev = data(&svm, &ledger);
        let res = send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), cd.clone())]);
        let cu = match res {
            Ok(m) => m.compute_units_consumed,
            Err(e) => panic!("post #{i} failed: {:?} {:#?}", e.err, e.meta.logs),
        };
        cu_min = cu_min.min(cu);
        cu_max = cu_max.max(cu);
        let now = data(&svm, &ledger);
        let e = HEADER + i * ENTRY;
        assert_eq!(&now[..40], &prev[..40], "#{i}: magic and authority unchanged");
        assert_eq!(u64_at(&now, 40), i as u64 + 1, "#{i}: count + 1");
        assert_eq!(&now[48..e], &prev[48..e], "#{i}: capacity, creation stamp and earlier entries unchanged");
        assert_eq!(&now[e + ENTRY..], &prev[e + ENTRY..], "#{i}: later space untouched");
        assert_eq!(u64_at(&now, e), unix as u64, "#{i}: unix_timestamp = Clock");
        assert_eq!(u64_at(&now, e + 8), slot, "#{i}: slot = Clock");
        assert_eq!(&now[e + 16..e + 88], &cd[1..73], "#{i}: call bytes copied");
    }
    println!("  ok    {:<58} {cu_min}..{cu_max} CUs", format!("posts #2..#{CAPACITY}: each appends exactly one entry"));
    let acc1 = svm.get_account(&ledger).unwrap();
    assert_eq!((acc1.lamports, acc1.owner, acc1.data.len()), (acc0.lamports, acc0.owner, acc0.data.len()), "lamports, owner, size unchanged");
    assert_eq!(&acc1.data[HEADER..HEADER + ENTRY], &acc0.data[HEADER..HEADER + ENTRY], "entry #0 unchanged after 63 more posts");

    set_clock(&mut svm, 9_999, 1_764_999_999);
    expect_err("post #65 to a full ledger", send(&mut svm, &caller, &[], &[post_ix(&ledger, &caller.pubkey(), ok_call())]), "Custom(1)");
    expect_ok("post to page 1 instead", send(&mut svm, &caller, &[], &[post_ix(&ledger1, &caller.pubkey(), ok_call())]));
    assert_eq!(u64_at(&data(&svm, &ledger), 40), CAPACITY as u64);

    println!(
        "\nall checks passed  ({} B .so; create+init {cu_create_init} CUs, init alone {cu_init} CUs, post {cu_post} CUs)",
        so.len()
    );
}
