#!/bin/zsh
set -e
cd "${0:A:h:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Relay needs Node.js 24.13 or newer."
  read -r "?Press Return to close."
  exit 1
fi
if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  open -a Ollama || true
fi
if curl -fsS http://127.0.0.1:4317/api/status >/dev/null 2>&1; then
  open http://127.0.0.1:4317
  exit 0
fi
if [[ ! -d node_modules ]]; then npm ci; fi
if [[ ! -f dist/index.html ]]; then npm run build; fi
(sleep 2; open http://127.0.0.1:4317) &
npm start
