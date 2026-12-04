/**
 * Tests de bout en bout : tout passe par l'API Gateway, comme le client web.
 * Prérequis : plateforme démarrée (docker compose up, ou services lancés en local).
 *   GATEWAY_URL=http://localhost:8000 node --test tests/
 */
const test = require('node:test');
const assert = require('node:assert');

const API = `${process.env.GATEWAY_URL || 'http://localhost:8000'}/api`;
const json = async (chemin, options = {}) => {
  const r = await fetch(API + chemin, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  return { status: r.status, corps: await r.json().catch(() => null) };
};
const gql = async (query, variables) => (await json('/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) })).corps;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

test('la gateway voit les 5 services en bonne santé', async () => {
  const { status, corps } = await json('/sante');
  assert.strictEqual(status, 200, JSON.stringify(corps));
  assert.ok(Object.values(corps.services).every((e) => e === 'UP'));
});

test('REST via la gateway : prise, modification et annulation d\'un rendez-vous', async () => {
  const creneaux = (await json('/rest/creneaux?specialite=GERIATRIE&limite=2')).corps;
  const rdv = await json('/rest/rendez-vous', { method: 'POST', body: JSON.stringify({ patientId: 'PAT-0005', creneauId: creneaux[0].id, motif: 'Test e2e' }) });
  assert.strictEqual(rdv.status, 201);
  const modif = await json(`/rest/rendez-vous/${rdv.corps.id}`, { method: 'PUT', body: JSON.stringify({ creneauId: creneaux[1].id }) });
  assert.strictEqual(modif.corps.creneauId, creneaux[1].id);
  assert.strictEqual((await json(`/rest/rendez-vous/${rdv.corps.id}`, { method: 'DELETE' })).corps.statut, 'ANNULE');
});

test('SOAP via la gateway : façade JSON et enveloppe XML brute', async () => {
  const droits = await json('/assurance/droits/PAT-0004');
  assert.strictEqual(droits.corps.droitsOuverts, false);
  assert.strictEqual((await json('/assurance/droits/PAT-9999')).corps.code, 'PATIENT_INCONNU');
  const xml = await fetch(`${API}/soap`, {
    method: 'POST', headers: { 'Content-Type': 'text/xml', SOAPAction: '"verifierDroitsCNAM"' },
    body: '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:d="http://smarthealthcare.tn/dossier-patient"><s:Body><d:verifierDroitsCNAM><d:identifiantPatient>PAT-0001</d:identifiantPatient></d:verifierDroitsCNAM></s:Body></s:Envelope>',
  }).then((r) => r.text());
  assert.match(xml, /<tauxRemboursement>100<\/tauxRemboursement>/);
});

test('SOAP via la gateway : dossier patient et comparaison de deux prises en charge', async () => {
  const d = await json('/assurance/dossier/PAT-0001');
  assert.strictEqual(d.corps.medecinReferent, 'Dr Leila Mansour');
  const c = await json('/assurance/comparaison/PAT-0003?acteA=VISITE-DOM&acteB=SOINS-INF');
  assert.strictEqual(c.corps.garantieB.tauxRemboursement, 50);
  assert.strictEqual((await json('/assurance/comparaison/PAT-0003?acteA=ECG')).status, 400);
});

test('GraphQL via la gateway : filtrage et consolidation REST', async () => {
  const r = await gql('{ patients(service: "CARDIOLOGIE") { id traitementEnCours } }');
  assert.strictEqual(r.data.patients[0].id, 'PAT-0001');
  assert.ok(r.data.patients[0].traitementEnCours.length > 0);
});

test('workflow Partie A : alerte gRPC -> SOAP -> REST -> GraphQL', async () => {
  // Plusieurs combinaisons possibles : l'anti-rafale du service gRPC ignore une alerte identique répétée en moins de 30 s
  const candidats = [['PAT-0005', 'CHUTE'], ['PAT-0003', 'DESATURATION'], ['PAT-0001', 'TACHYCARDIE'], ['PAT-0002', 'HYPERTENSION']];
  let choisi;
  for (const [patientId, type] of candidats) {
    const r = await json('/orchestrateur/simulations/alerte', { method: 'POST', body: JSON.stringify({ patientId, type }) });
    assert.strictEqual(r.status, 202);
    if (r.corps.bilan.alertes_generees > 0) { choisi = { patientId, type }; break; }
  }
  assert.ok(choisi, 'aucune nouvelle alerte générée (relancer dans 30 s)');

  let wf;
  for (let i = 0; i < 20 && !wf?.fin; i++) {
    await attendre(250);
    wf = (await json('/orchestrateur/workflows')).corps.find((w) => w.alerte.patient_id === choisi.patientId && w.alerte.type === choisi.type);
  }
  assert.ok(wf?.fin, 'workflow non terminé');
  assert.strictEqual(wf.statut, 'TERMINE', JSON.stringify(wf.etapes));
  assert.deepStrictEqual(wf.etapes.map((e) => e.protocole), ['gRPC', 'SOAP', 'REST', 'SOAP', 'GraphQL']);

  // Chaque service garde la trace de l'alerte
  const fiche = (await gql('{ interventions { alerteId numeroFeuilleSoins patient { niveauRisque } } }')).data.interventions.find((i) => i.alerteId === wf.alerte.id);
  assert.strictEqual(fiche.patient.niveauRisque, 'CRITIQUE');
  const feuilles = (await json(`/assurance/historique/${choisi.patientId}`)).corps.feuille;
  assert.ok([].concat(feuilles).some((f) => f.referenceExterne === wf.alerte.id));
});

test('gRPC via la gateway : acquitter une alerte', async () => {
  const [alerte] = (await json('/telemetrie/alertes?limite=1')).corps;
  assert.ok(alerte, 'aucune alerte (le test du workflow doit passer avant)');
  const r = await json(`/telemetrie/alertes/${alerte.id}/acquittement`, { method: 'POST', body: JSON.stringify({ par: 'MED-005' }) });
  assert.strictEqual(r.corps.acquittee, true);
  assert.ok(!(await json('/telemetrie/alertes?nonAcquittees=true&limite=100')).corps.some((a) => a.id === alerte.id));
  assert.strictEqual((await json('/telemetrie/alertes/ALR-999999/acquittement', { method: 'POST', body: '{}' })).status, 404);
});

test('flux SSE des alertes ouvert par la gateway', async () => {
  const controleur = new AbortController();
  const r = await fetch(`${API}/telemetrie/alertes/flux`, { signal: controleur.signal });
  assert.match(r.headers.get('content-type'), /^text\/event-stream/);
  controleur.abort();
});
