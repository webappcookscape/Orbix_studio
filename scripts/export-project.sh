#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════════
# ORBIX STUDIO — Export Project CLI Bash Wrapper
# ═══════════════════════════════════════════════════════════════════════════════
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
node "$DIR/export-project.js" "$@"
