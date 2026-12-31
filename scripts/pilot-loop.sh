#!/bin/sh
# The pilot's training loop: a batch of games with the newest net, then the next net fitted on all batches so far.
#   sh scripts/pilot-loop.sh <first> <last> <labels before it, quoted> <net before it> [play options]
# FIT="…" sets options of the fit. Batches of 486 games (27 against each of the other 18 decks).
first=$1; last=$2; labels=$3; net=$4; shift 4
i=$first
while [ "$i" -le "$last" ]; do
  node scripts/pilot-train.mjs "g$i" 486 $((700000 + i * 1000)) "net=$net" quick=1 single=1 "$@" || exit 1
  labels="$labels g$i"
  # shellcheck disable=SC2086
  python3 scripts/pilot-fit.py ".tune/pilot/n$i.json" $labels $FIT || exit 1
  net=".tune/pilot/n$i.json"
  i=$((i + 1))
done
