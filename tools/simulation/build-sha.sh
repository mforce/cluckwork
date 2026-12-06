#!/usr/bin/env bash
# Print the checkout SHA only when the simulation can build committed source.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
tracked="$(git status --porcelain --untracked-files=no)"
backend="$(git ls-files --others -- src/ \
  Directory.Build.props Directory.Build.targets Directory.Packages.props global.json NuGet.Config NuGet.config nuget.config .dockerignore \
  ':(top,exclude,glob)src/**/bin/**' ':(top,exclude,glob)src/**/obj/**' \
  ':(top,exclude,glob)src/**/.vs/**' ':(top,exclude,glob)src/**/*.tsbuildinfo')"

# Exclude generated web outputs and the local .env file as .dockerignore does.
frontend="$(git ls-files --others -- web/ \
  ':(top,exclude)web/node_modules/' ':(top,exclude)web/lint/node_modules/' \
  ':(top,exclude)web/dist/' ':(top,exclude)web/dev-dist/' ':(top,exclude)web/coverage/' ':(top,exclude)web/.vite/' \
  ':(top,exclude,glob)web/**/*.tsbuildinfo' ':(top,exclude,literal)web/.env')"
[[ -z "$tracked" && -z "$backend" && -z "$frontend" ]] || exit 0

git rev-parse --verify HEAD
