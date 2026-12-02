// Generate platform keypairs into .keys/<name>.json (Solana CLI format, chmod 600).
// Prints PUBLIC keys only. Never overwrites an existing key unless --force.
//
//   pnpm tsx scripts/gen-keys.ts                 # builder + onboarder
//   pnpm tsx scripts/gen-keys.ts builder --force
//
//   builder   — Flight builder authority (its Phoenix trader account collects platform builder fees)
//               → set PHOENIX_BUILDER_AUTHORITY to its public key after `scripts/flight-register.ts --send`
//   onboarder — optional Flight onboarder signer (builder-sponsored onboarding)
import { Keypair } from "@solana/web3.js";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const force = args.includes("--force");
const names = args.filter((a) => !a.startsWith("--"));
const want = names.length ? names : ["builder", "onboarder"];
const dir = path.join(process.cwd(), ".keys");

mkdirSync(dir, { recursive: true, mode: 0o700 });
chmodSync(dir, 0o700);
// belt and braces: the folder ignores itself even if the root .gitignore changes
writeFileSync(path.join(dir, ".gitignore"), "*\n", { mode: 0o600 });

for (const name of want) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`bad key name ${name}`);
  const file = path.join(dir, `${name}.json`);
  if (existsSync(file) && !force) {
    const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8")) as number[]));
    console.log(`${name.padEnd(10)} ${kp.publicKey.toBase58()}  (exists: ${path.relative(process.cwd(), file)})`);
    continue;
  }
  const kp = Keypair.generate();
  writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log(`${name.padEnd(10)} ${kp.publicKey.toBase58()}  (new: ${path.relative(process.cwd(), file)}, mode 600)`);
}
console.log("\n.keys/ is gitignored. Back these files up offline; never paste their contents anywhere.");
