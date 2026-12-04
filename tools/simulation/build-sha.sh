#!/usr/bin/env bash
# Print the checkout SHA only when the simulation can build committed source.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
tracked="$(git status --porcelain --untracked-files=no)"
untracked="$(git ls-files --others --exclude-standard -- src/ web/ \
  Directory.Build.props Directory.Build.targets Directory.Packages.props global.json NuGet.Config NuGet.config nuget.config .dockerignore \
  ':(exclude)web/dev-dist/')"
[[ -z "$tracked" && -z "$untracked" ]] || exit 0

# Docker copies these Git-ignored Vite production overrides with web/.
for file in web/.env.local web/.env.production.local; do
  if [[ -e "$file" || -L "$file" ]]; then
    exit 0
  fi
done

git rev-parse --verify HEAD
