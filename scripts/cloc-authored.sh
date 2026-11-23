#!/usr/bin/env bash

set -euo pipefail

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

all_files="$tmpdir/all-files"
source_files="$tmpdir/source-files"
test_files="$tmpdir/test-files"

git ls-files \
  . \
  ':(exclude)docs/**' \
  ':(exclude)gpx_testfiles/**' \
  ':(exclude)frontend/package-lock.json' \
  ':(exclude)*.md' \
  ':(exclude)**/*.md' \
  ':(exclude)**/*.pdf' \
  ':(exclude)**/*.svg' \
  ':(exclude)**/*.txt' \
  > "$all_files"

awk '
  /(^|\/)(tests?|__tests__|migration_tests)\// ||
  /(^|\/)[^\/]*\.test\.[^\/]*$/ ||
  /(^|\/)[^\/]*\.spec\.[^\/]*$/ ||
  /(^|\/)test_[^\/]*\.py$/ ||
  /(^|\/)[^\/]*_test\.py$/ {
    print > test_files
    next
  }
  {
    print > source_files
  }
' test_files="$test_files" source_files="$source_files" "$all_files"

run_cloc() {
  local title="$1"
  local file_list="$2"
  shift 2

  printf '\n== %s ==\n\n' "$title"
  cloc \
    --list-file="$file_list" \
    --exclude-ext=json,yml,yaml,toml,ini,lock,example \
    --not-match-f='(^|/)(\.env(\..*)?|\.gitignore|\.npmrc|robots\.txt)$' \
    "$@"
}

run_cloc "Source" "$source_files" "$@"
run_cloc "Tests" "$test_files" "$@"
run_cloc "Total" "$all_files" "$@"
