#!/usr/bin/env bash
set -euo pipefail

UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/earendil-works/pi.git}"
ORIGIN_URL="${ORIGIN_URL:-$(git remote get-url origin)}"

TMP_MIRROR="$(mktemp -d)"
trap 'rm -rf "$TMP_MIRROR"' EXIT

echo "Fetching upstream ${UPSTREAM_URL}..."
git clone --bare "$UPSTREAM_URL" "$TMP_MIRROR/upstream.git"

echo "Mirroring upstream main -> upstream-main (never touches archive or mosen/*)..."
git -C "$TMP_MIRROR/upstream.git" push --force "$ORIGIN_URL" \
  refs/heads/main:refs/heads/upstream-main

echo "Mirroring all upstream v* tags..."
git -C "$TMP_MIRROR/upstream.git" push "$ORIGIN_URL" \
  'refs/tags/v*:refs/tags/v*'

echo "Git mirror sync complete."
