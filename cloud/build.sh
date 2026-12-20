#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist/.openai dist/server
cp .openai/hosting.json dist/.openai/hosting.json
cp worker/index.js dist/server/index.js
mkdir -p dist/drizzle
cp drizzle/*.sql dist/drizzle/
