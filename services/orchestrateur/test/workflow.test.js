// Le workflow est testé avec des services simulés (aucun service réel requis)
const test = require('node:test');
const assert = require('node:assert');
const { traiterAlerte } = require('../src/workflow');

function faux({ droitsOuverts = true, restEchoue = false } = {}) {
  const appels = [];
  return {
    appels,
    soapAppel: async (op, args) => { appels.push(`SOAP:${op}`); return op === 'verifierDroitsCNAM' ? { droitsOuverts, tauxRemboursement: 100, motif: 'x' } : { feuille: { numeroFeuille: 'FS-000001' } }; },
    restPost: async (chemin) => { appels.push(`REST:${chemin}`); if (restEchoue) throw new Error('REST 500'); return { id: 'AMB-0001' }; },
    graphql: async (q, v) => { appels.push(`GQL:${v.e.action}`); return { creerFicheIntervention: { id: 'INT-0001', statut: 'OUVERTE' } }; },
  };
}

test('chute : SOAP, ambulance, feuille de soins puis fiche GraphQL', async () => {
  const deps = faux();
  const wf = await traiterAlerte({ id: 'ALR-1', patient_id: 'PAT-0005', type: 'CHUTE', severite: 'CRITIQUE', message: 'Chute' }, deps);
  assert.deepStrictEqual(deps.appels, ['SOAP:verifierDroitsCNAM', 'REST:/urgences/ambulances', 'SOAP:emettreFeuilleDeSoins', 'GQL:AMBULANCE']);
  assert.strictEqual(wf.statut, 'TERMINE');
});

test('tachycardie avec droits fermés : rendez-vous d\'urgence, pas de feuille', async () => {
  const deps = faux({ droitsOuverts: false });
  const wf = await traiterAlerte({ id: 'ALR-2', patient_id: 'PAT-0004', type: 'TACHYCARDIE', severite: 'CRITIQUE', message: 'FC 150' }, deps);
  assert.deepStrictEqual(deps.appels, ['SOAP:verifierDroitsCNAM', 'REST:/urgences/rendez-vous', 'GQL:RENDEZ_VOUS_URGENCE']);
  assert.strictEqual(wf.etapes.find((e) => e.protocole === 'SOAP' && e.statut === 'IGNOREE').nom, 'Émission de la feuille de soins');
});

test('une étape en échec n\'arrête pas le workflow ; une alerte n\'est traitée qu\'une fois', async () => {
  const deps = faux({ restEchoue: true });
  const alerte = { id: 'ALR-3', patient_id: 'PAT-0001', type: 'TACHYCARDIE', severite: 'CRITIQUE', message: 'FC 150' };
  const wf = await traiterAlerte(alerte, deps);
  assert.strictEqual(wf.statut, 'TERMINE_AVEC_ERREURS');
  assert.ok(deps.appels.includes('GQL:RENDEZ_VOUS_URGENCE'));
  assert.strictEqual(await traiterAlerte(alerte, deps), null);
});
