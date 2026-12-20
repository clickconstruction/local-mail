#!/bin/bash
# Says what a copy of the app lacks: the changes that have landed since it was built.
#
#   bash macos/scripts/whats-new.sh                 the installed copy against origin/main
#   bash macos/scripts/whats-new.sh <commit>        a copy built from that commit (for copies
#                                                   older than the label, which name none)
#   bash macos/scripts/whats-new.sh <commit> <ref>  against something other than origin/main
#
# The installed copy's commit is the last part of the label in its window's bottom bar
# ("v0.1.0 · build 840 · 48ec127"); build-app.sh puts it in the app's Info.plist. Build
# numbers are commit counts, so the two numbers printed here are those builds' numbers.
# Run `git fetch` first to compare against what is on GitHub now. Changes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO_DIR="$(cd .. && pwd)"
APP_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' Resources/Info.plist)"
INSTALLED="${INSTALL_DIR:-/Applications}/$APP_NAME.app"
FROM="${1:-}"
TO="${2:-origin/main}"

if [[ -z "$FROM" ]]; then
    if [[ ! -f "$INSTALLED/Contents/Info.plist" ]]; then
        printf 'There is no copy at %s. Name a commit instead.\n' "$INSTALLED" >&2
        exit 1
    fi
    FROM="$(/usr/libexec/PlistBuddy -c 'Print :BuiltFromCommit' "$INSTALLED/Contents/Info.plist" 2>/dev/null || true)"
    if [[ -z "$FROM" ]]; then
        printf 'The copy at %s (build %s) does not say which commit it was built from.\n' "$INSTALLED" \
            "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$INSTALLED/Contents/Info.plist")" >&2
        printf 'Name the commit: bash macos/scripts/whats-new.sh <commit>\n' >&2
        exit 1
    fi
fi
if [[ "$FROM" == *+ ]]; then
    printf 'That copy was built with changes that were not committed, so this list may not be all of it.\n'
    FROM="${FROM%+}"
fi
for ref in "$FROM" "$TO"; do
    if ! git -C "$REPO_DIR" rev-parse --verify --quiet "$ref^{commit}" >/dev/null; then
        printf 'This checkout does not have %s. Run git fetch, or check the commit.\n' "$ref" >&2
        exit 1
    fi
done

# Build numbers are commit counts. A copy from before that numbering shows another number in its bar.
printf 'The copy:  commit %s, build %s by count\n' "$(git -C "$REPO_DIR" rev-parse --short=7 "$FROM")" "$(git -C "$REPO_DIR" rev-list --count "$FROM")"
printf '%s:  commit %s, build %s by count\n' "$TO" "$(git -C "$REPO_DIR" rev-parse --short=7 "$TO")" "$(git -C "$REPO_DIR" rev-list --count "$TO")"

# What landed on the way from the copy to there, newest first. A merged pull request is listed
# by its number and title, anything else by its own subject. A merge whose branch the copy was
# itself built from brought it nothing new, so it is left out.
LISTED=0
while IFS=$'\t' read -r commit day subject; do
    if second_parent="$(git -C "$REPO_DIR" rev-parse --verify --quiet "$commit^2")"; then
        if git -C "$REPO_DIR" merge-base --is-ancestor "$second_parent" "$FROM"; then continue; fi
        title="$(git -C "$REPO_DIR" log -1 --format=%b "$commit" | sed -n '/./{p;q;}')"
        if [[ "$subject" =~ ^Merge\ pull\ request\ (#[0-9]+)\  && -n "$title" ]]; then
            subject="${BASH_REMATCH[1]}  $title"
        fi
    fi
    if [[ "$LISTED" == 0 ]]; then printf '\nIn %s and not in the copy, newest first:\n' "$TO"; fi
    LISTED=$((LISTED + 1))
    printf '  %s  %s  %s\n' "$day" "$(git -C "$REPO_DIR" rev-parse --short=7 "$commit")" "$subject"
done < <(git -C "$REPO_DIR" log --first-parent --format='%H%x09%ad%x09%s' --date=short "$FROM..$TO")
if [[ "$LISTED" == 0 ]]; then printf '\nThe copy has everything in %s.\n' "$TO"; fi
