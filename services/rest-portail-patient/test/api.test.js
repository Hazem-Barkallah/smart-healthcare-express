const test = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');

let base;
let serveur;
test.before(() => new Promise((ok) => { serveur = app.listen(0, () => { base = `http://127.0.0.1:${serveur.address().port}/api`; ok(); }); }));
test.after(() => serveur.close());

const appel = async (methode, chemin, corps) => {
  const r = await fetch(base + chemin, { method: methode, headers: { 'Content-Type': 'application/json' }, body: corps && JSON.stringify(corps) });
  return { status: r.status, corps: await r.json() };
};

test('CRUD rendez-vous complet', async () => {
  const [c1, c2] = (await appel('GET', '/creneaux?specialite=CARDIOLOGIE')).corps;
  const cree = await appel('POST', '/rendez-vous', { patientId: 'PAT-0001', creneauId: c1.id, motif: 'Contrôle' });
  assert.strictEqual(cree.status, 201);
  assert.strictEqual((await appel('POST', '/rendez-vous', { patientId: 'PAT-0002', creneauId: c1.id })).status, 409);
  const modifie = await appel('PUT', `/rendez-vous/${cree.corps.id}`, { creneauId: c2.id });
  assert.strictEqual(modifie.corps.debut, c2.debut);
  assert.strictEqual((await appel('DELETE', `/rendez-vous/${cree.corps.id}`)).corps.statut, 'ANNULE');
  assert.strictEqual((await appel('DELETE', `/rendez-vous/${cree.corps.id}`)).status, 409);
});

test('validation et 404', async () => {
  assert.strictEqual((await appel('POST', '/rendez-vous', { patientId: 'PAT-0001' })).status, 400);
  assert.strictEqual((await appel('GET', '/patients/PAT-9999')).status, 404);
  assert.strictEqual((await appel('PATCH', '/patients/PAT-0001', { nom: 'X' })).status, 400);
});

test('urgences : ambulance et rendez-vous d\'urgence', async () => {
  const amb = await appel('POST', '/urgences/ambulances', { patientId: 'PAT-0005', motif: 'Chute', alerteId: 'ALR-000001' });
  assert.strictEqual(amb.status, 201);
  assert.match(amb.corps.adresse, /Nabeul/);
  const rdv = await appel('POST', '/urgences/rendez-vous', { patientId: 'PAT-0001', motif: 'Tachycardie' });
  assert.strictEqual(rdv.corps.type, 'URGENCE');
});
