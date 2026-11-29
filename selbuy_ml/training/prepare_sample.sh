#!/bin/bash
# Builds data/rees46_sample.csv.gz from the full Kaggle REES46 files (archive/2019-Oct.csv,
# archive/2019-Nov.csv, ~14 GB). Keeps every event of 1 in 40 users (user_id % 40 == 0) so each
# sampled shopper's full journey is preserved, and only the columns the model needs.
# Run from the Selbuy folder (Git Bash / WSL / Linux):  bash selbuy_ml/training/prepare_sample.sh
set -e
ARCHIVE=${ARCHIVE:-archive}
OUT=${OUT:-selbuy_ml/data/rees46_sample.csv}
mkdir -p "$(dirname "$OUT")"
echo "event_time,event_type,product_id,category_code,brand,price,user_id" > "$OUT"
for f in "$ARCHIVE/2019-Oct.csv" "$ARCHIVE/2019-Nov.csv"; do
  echo "sampling $f ..."
  tail -n +2 "$f" | LC_ALL=C awk -F, 'BEGIN{OFS=","} ($8 % 40)==0 {print substr($1,1,19),$2,$3,$5,$6,$7,$8}' >> "$OUT"
done
gzip -f "$OUT"
echo "done -> $OUT.gz"
