#!/usr/bin/env bash
# Lance la plateforme sans Docker (Linux / macOS). Options : --capteur, --sans-installation
cd "$(dirname "$0")" && exec node scripts/demarrer.js "$@"
