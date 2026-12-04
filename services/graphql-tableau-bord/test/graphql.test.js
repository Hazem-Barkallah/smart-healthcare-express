// Tests sans dépendre des autres services : champs locaux + mutation
const test = require('node:test');
const assert = require('node:assert');
// Télémétrie volontairement injoignable : le test ne dépend d'aucun autre service
process.env.GRPC_ADDR = '127.0.0.1:1';
process.env.REST_URL = 'http://127.0.0.1:1/api';
const app = require('../src/app');

let url;
let serveur;
test.before(() => new Promise((ok) => { serveur = app.listen(0, () => { url = `http://127.0.0.1:${serveur.address().port}/graphql`; ok(); }); }));
test.after(() => serveur.close());

const gql = async (query) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })).json();

test('filtrage dynamique des patients', async () => {
  const r = await gql('{ eleves: patients(niveauRisque: ELEVE) { id } pneumo: patients(service: "PNEUMOLOGIE") { id } diabete: patients(pathologie: "diabete") { nomComplet } }');
  assert.strictEqual(r.data.eleves.length, 3);
  assert.strictEqual(r.data.pneumo.length, 2);
  assert.strictEqual(r.data.diabete[0].nomComplet, 'Fatma Trabelsi');
});

test('fiche d\'intervention : création, passage en risque CRITIQUE, clôture', async () => {
  const r = await gql('mutation { creerFicheIntervention(entree: { patientId: "PAT-0005", typeAlerte: "CHUTE", severite: "CRITIQUE", action: "AMBULANCE", referenceAction: "AMB-0001" }) { id statut patient { niveauRisque } } }');
  assert.strictEqual(r.data.creerFicheIntervention.patient.niveauRisque, 'CRITIQUE');
  const c = await gql(`mutation { cloturerIntervention(id: "${r.data.creerFicheIntervention.id}") { statut } }`);
  assert.strictEqual(c.data.cloturerIntervention.statut, 'CLOTUREE');
});

test('télémétrie gRPC arrêtée : erreur sur le champ, le reste de la réponse est servi', async () => {
  const r = await gql('{ patient(id: "PAT-0001") { nomComplet derniereMesure { spo2 } } }');
  assert.strictEqual(r.data.patient.nomComplet, 'Ahmed Ben Salah');
  assert.strictEqual(r.errors[0].extensions.code, 'SERVICE_INDISPONIBLE');
});
