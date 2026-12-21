#!/bin/sh
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
snapshot=${1:-"$here/../../public/data/snapshot.json"}
out=${2:-"$here/out"}
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT HUP INT TERM
python3 "$here/extract.py" "$snapshot" "$scratch/monthly.tsv"
"${CXX:-c++}" -std=c++17 -O2 -Wall -Wextra -Werror "$here/ledger.cpp" -o "$scratch/ledger"
"$scratch/ledger" "$scratch/monthly.tsv" "$here/shell.html" "$out"
