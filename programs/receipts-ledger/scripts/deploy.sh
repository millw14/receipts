#!/bin/sh
# Deploy the certified ledger binary (build/receipts_ledger.so) at the program id in .keys/program.json,
# then check that the bytes on chain are exactly that file.
#
#   scripts/deploy.sh localhost                  payer .keys/deployer.json (airdrop it first)
#   scripts/deploy.sh devnet                     payer .keys/deployer.json (needs ~0.02 devnet SOL)
#   scripts/deploy.sh mainnet-beta <keypair>     asks you to type the program id; ~0.0189 SOL
#
# The payer also becomes the program's upgrade authority. Keep .keys/ (program id + authority)
# backed up somewhere durable and out of git.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

url=${1:?usage: scripts/deploy.sh localhost|devnet|mainnet-beta [payer keypair]}
payer=${2:-.keys/deployer.json}
so=build/receipts_ledger.so
prog=$(solana-keygen pubkey .keys/program.json)
who=$(solana-keygen pubkey "$payer")

echo "program  $prog"
echo "payer    $who ($(solana balance "$who" --url "$url"))"
echo "binary   $so, $(wc -c < "$so" | tr -d ' ') B, sha256 $(shasum -a 256 "$so" | cut -c1-64)"

set -- --program-id .keys/program.json --keypair "$payer" --url "$url"
case $url in
  mainnet-beta | m | https://api.mainnet-beta.solana.com*)
    printf 'Deploy to MAINNET? Type the program id to continue: '
    read -r answer
    [ "$answer" = "$prog" ] || { echo "aborted"; exit 1; }
    set -- "$@" --with-compute-unit-price 50000 --max-sign-attempts 10 ;;
esac

solana program deploy "$so" "$@"
solana program show "$prog" --url "$url" --keypair "$payer"

dump=$(mktemp)
solana program dump "$prog" "$dump" --url "$url" --keypair "$payer" > /dev/null
if cmp -s "$dump" "$so"; then
  echo "on-chain bytes == $so"
else
  echo "MISMATCH: the program on chain is not $so" >&2
  exit 1
fi
rm -f "$dump"
