#!/usr/bin/env node
/**
 * Lance toute la plateforme SANS Docker (Windows, Linux, macOS) :
 *   node scripts/demarrer.js            -> 6 services + client web
 *   node scripts/demarrer.js --capteur  -> + capteurs IoT simulés en continu
 *   node scripts/demarrer.js --sans-installation
 *
 * 1. installe les dépendances manquantes (npm install dans chaque dossier) ;
 * 2. démarre les services dans l'ordre des dépendances, en attendant que chacun réponde ;
 * 3. affiche les journaux de tous les services, préfixés et colorés ;
 * 4. Ctrl+C arrête proprement tous les processus.
 * Prérequis : Node.js 20 ou plus. Les ports 3000, 8000-8004 et 50051 doivent être libres.
 */
const { spawn, spawnSync } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');

const RACINE = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const AVEC_CAPTEUR = args.includes('--capteur');
const SANS_INSTALL = args.includes('--sans-installation');
const WINDOWS = process.platform === 'win32';

// Ordre de démarrage : chaque vague attend que la précédente réponde
const VAGUES = [
  [
    { nom: 'soap', dossier: 'services/soap-dossier-assurance', port: 8001, sante: '/health', couleur: 34 },
    { nom: 'rest', dossier: 'services/rest-portail-patient', port: 8002, sante: '/health', couleur: 36 },
    { nom: 'grpc', dossier: 'services/grpc-telemetrie', port: 50051, couleur: 35 },
  ],
  [{ nom: 'graphql', dossier: 'services/graphql-tableau-bord', port: 8003, sante: '/health', couleur: 95 }],
  [{ nom: 'orchestrateur', dossier: 'services/orchestrateur', port: 8004, sante: '/health', couleur: 33 }],
  [{ nom: 'gateway', dossier: 'services/api-gateway', port: 8000, sante: '/health', couleur: 32 }],
  [{ nom: 'client-web', dossier: 'client-web', port: 3000, sante: '/health', couleur: 92, script: 'server.js' }],
];
const CAPTEUR = { nom: 'capteur', dossier: 'simulateurs/capteur-iot', couleur: 90, script: 'src/capteur.js' };

const processus = [];
let arretEnCours = false;
const ecrire = (nom, couleur, ligne) => process.stdout.write(`\x1b[${couleur}m${nom.padEnd(13)}|\x1b[0m ${ligne}\n`);
const info = (m) => ecrire('demarrage', 97, m);

function installer() {
  const dossiers = [...VAGUES.flat(), CAPTEUR].map((s) => s.dossier);
  for (const d of dossiers) {
    if (fs.existsSync(path.join(RACINE, d, 'node_modules'))) continue;
    info(`npm install dans ${d} ...`);
    const r = spawnSync(WINDOWS ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: path.join(RACINE, d), stdio: 'inherit', shell: WINDOWS });
    if (r.status !== 0) { console.error(`Échec de l'installation dans ${d}`); process.exit(1); }
  }
}

// Un port est « utilisé » si une connexion TCP vers 127.0.0.1 aboutit.
// (On ne teste PAS en essayant d'écouter soi-même sur le port : sous Windows, écouter sur [::]
//  réussit même quand un service écoute déjà sur 0.0.0.0, ce qui faussait la détection.)
function portOuvert(port, hote = '127.0.0.1') {
  return new Promise((ok) => {
    const socket = net.connect({ port, host: hote });
    const fin = (resultat) => { socket.destroy(); ok(resultat); };
    socket.setTimeout(1000, () => fin(false));
    socket.once('connect', () => fin(true));
    socket.once('error', () => fin(false));
  });
}

function lancer(svc) {
  const env = { ...process.env, PORT: svc.port ? String(svc.port) : undefined, FORCE_COLOR: '0' };
  if (!svc.port) delete env.PORT;
  if (svc === CAPTEUR) Object.assign(env, { INTERVALLE_MS: process.env.INTERVALLE_MS || '3000', PROBABILITE_CRISE: process.env.PROBABILITE_CRISE || '0.03' });
  const enfant = spawn(process.execPath, [svc.script || 'src/server.js'], { cwd: path.join(RACINE, svc.dossier), env });
  processus.push({ svc, enfant });
  const relayer = (flux) => {
    let reste = '';
    flux.on('data', (d) => {
      const lignes = (reste + d).split(/\r?\n/);
      reste = lignes.pop();
      lignes.filter(Boolean).forEach((l) => ecrire(svc.nom, svc.couleur, l));
    });
  };
  relayer(enfant.stdout);
  relayer(enfant.stderr);
  enfant.on('exit', (code) => {
    if (arretEnCours) return;
    ecrire(svc.nom, 31, `s'est arrêté (code ${code}).`);
    if (svc !== CAPTEUR) arreter(1);
  });
}

async function attendre(svc, delaiMax = 60000) {
  const fin = Date.now() + delaiMax;
  while (Date.now() < fin) {
    try {
      if (svc.sante) {
        const r = await fetch(`http://127.0.0.1:${svc.port}${svc.sante}`, { signal: AbortSignal.timeout(1000) });
        if (r.ok) return;
      } else if (await portOuvert(svc.port)) {
        return; // gRPC : le service accepte les connexions
      }
    } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${svc.nom} ne répond pas sur le port ${svc.port}`);
}

function arreter(code = 0) {
  if (arretEnCours) return;
  arretEnCours = true;
  info('Arrêt de tous les services ...');
  for (const { enfant } of processus.reverse()) {
    if (enfant.exitCode !== null) continue;
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(enfant.pid), '/T', '/F']);
    else enfant.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 800);
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) { console.error('Node.js 20 ou plus est requis.'); process.exit(1); }
  if (!SANS_INSTALL) installer();

  const occupes = [];
  for (const s of VAGUES.flat()) if (await portOuvert(s.port)) occupes.push(`${s.port} (${s.nom})`);
  if (occupes.length) {
    console.error(`Ports déjà utilisés : ${occupes.join(', ')}. Arrêtez l'instance précédente (ou docker compose down).`);
    process.exit(1);
  }

  for (const vague of VAGUES) {
    vague.forEach(lancer);
    await Promise.all(vague.map((s) => attendre(s)));
    info(`prêt : ${vague.map((s) => s.nom).join(', ')}`);
  }
  if (AVEC_CAPTEUR) lancer(CAPTEUR);

  info('');
  info('\x1b[1mPlateforme démarrée\x1b[0m');
  info('  Client web     http://localhost:3000');
  info('  Gateway        http://localhost:8000/api/sante');
  info('  Swagger (REST) http://localhost:8002/docs');
  info('  GraphiQL       http://localhost:8003/graphql');
  info('  WSDL (SOAP)    http://localhost:8001/soap/dossier-patient?wsdl');
  info('  gRPC           localhost:50051');
  info('Ctrl+C pour tout arrêter.');
}

process.on('SIGINT', () => arreter(0));
process.on('SIGTERM', () => arreter(0));
main().catch((e) => { console.error(e.message); arreter(1); });
