#!/bin/bash
cd "$(dirname "$0")"
trap 'kill 0' EXIT
(cd ai-service && source .venv/bin/activate && python -m app) &
(cd backend && npm run dev) &
(cd frontend && npm run dev) &
wait
