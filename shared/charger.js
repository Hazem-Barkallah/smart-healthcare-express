// Lecture du référentiel commun (mêmes identifiants PAT-xxxx / MED-xxx dans tous les services)
const fs = require('fs');
const path = require('path');

const dossier = process.env.SHARED_DIR || __dirname;
const lire = (f) => JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8'));

module.exports = { patients: () => lire('patients.json'), medecins: () => lire('medecins.json') };
