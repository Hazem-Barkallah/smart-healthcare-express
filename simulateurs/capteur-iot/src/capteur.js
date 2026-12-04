#!/usr/bin/env node
/**
 * Capteur IoT virtuel : envoie en continu les constantes vitales des patients (RPC EnvoyerMesures).
 *   node src/capteur.js [patients] [scenario] [nombre]
 *   patients : PAT-0001,PAT-0005 (défaut : tous)  scenario : aleatoire | normal | crise  nombre : 0 = illimité
 * Variables : GRPC_ADDR (localhost:50051), INTERVALLE_MS (2000), PROBABILITE_CRISE (0.05)
 */
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const PROTO = process.env.PROTO_PATH || path.resolve(__dirname, '../../../contracts/proto/telemetrie.proto');
const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, enums: String, defaults: true });
const { Telemetrie } = grpc.loadPackageDefinition(def).smarthealthcare.telemetrie;

// Profil de base et crise typique de chaque patient du référentiel
const PROFILS = {
  'PAT-0001': { fc: 78, spo2: 96, ta: 135, crise: { frequence_cardiaque: 150 } },
  'PAT-0002': { fc: 74, spo2: 98, ta: 145, crise: { tension_systolique: 192 } },
  'PAT-0003': { fc: 88, spo2: 93, ta: 128, crise: { spo2: 85 } },
  'PAT-0004': { fc: 72, spo2: 98, ta: 115, crise: { spo2: 89 } },
  'PAT-0005': { fc: 70, spo2: 95, ta: 130, crise: { chute_detectee: true } },
};

const [listePatients, scenario = 'aleatoire', nombre = '0'] = process.argv.slice(2);
const patients = listePatients ? listePatients.split(',') : Object.keys(PROFILS);
const intervalle = Number(process.env.INTERVALLE_MS || 2000);
const probabilite = Number(process.env.PROBABILITE_CRISE || 0.05);
const bruit = (v, a) => Math.round((v + (Math.random() * 2 - 1) * a) * 10) / 10;

function mesure(id) {
  const p = PROFILS[id];
  const m = { patient_id: id, capteur_id: `CAP-${id.slice(4)}`, frequence_cardiaque: bruit(p.fc, 4), spo2: Math.min(100, bruit(p.spo2, 1)),
    tension_systolique: bruit(p.ta, 5), temperature: bruit(36.8, 0.2), chute_detectee: false };
  const crise = scenario === 'crise' || (scenario === 'aleatoire' && Math.random() < probabilite);
  return crise ? { ...m, ...p.crise } : m;
}

const client = new Telemetrie(process.env.GRPC_ADDR || 'localhost:50051', grpc.credentials.createInsecure());
const flux = client.EnvoyerMesures((err, bilan) => {
  if (err) { console.error('[capteur] erreur :', err.message); process.exit(1); }
  console.log('[capteur] bilan :', bilan);
});

let envois = 0;
console.log(`[capteur] ${patients.join(', ')} | scénario ${scenario} | toutes les ${intervalle} ms`);
const timer = setInterval(() => {
  for (const id of patients.filter((p) => PROFILS[p])) {
    const m = mesure(id);
    flux.write(m);
    console.log(`[capteur] ${id} FC=${m.frequence_cardiaque} SpO2=${m.spo2} TA=${m.tension_systolique}${m.chute_detectee ? ' CHUTE' : ''}`);
  }
  if (Number(nombre) && ++envois >= Number(nombre)) { clearInterval(timer); flux.end(); }
}, intervalle);
process.on('SIGINT', () => { clearInterval(timer); flux.end(); });
process.on('SIGTERM', () => { clearInterval(timer); flux.end(); });
