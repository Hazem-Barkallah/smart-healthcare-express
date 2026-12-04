const test = require('node:test');
const assert = require('node:assert');
const { detecter } = require('../src/detection');
const { Store } = require('../src/store');

test('mesure normale : aucune alerte', () => {
  assert.deepStrictEqual(detecter({ frequence_cardiaque: 75, spo2: 97, tension_systolique: 125, temperature: 36.8 }), []);
});

test('tachycardie sévère : une seule alerte CRITIQUE', () => {
  const a = detecter({ frequence_cardiaque: 150, spo2: 97 });
  assert.strictEqual(a.length, 1);
  assert.strictEqual(a[0].severite, 'CRITIQUE');
});

test('chute détectée : alerte CRITIQUE CHUTE', () => {
  assert.strictEqual(detecter({ chute_detectee: true })[0].type, 'CHUTE');
});

test('store : patient inconnu rejeté, anti-rafale actif', () => {
  const s = new Store(['PAT-0001']);
  assert.strictEqual(s.enregistrer({ patient_id: 'PAT-9999' }), null);
  assert.strictEqual(s.enregistrer({ patient_id: 'PAT-0001', spo2: 80 }).length, 1);
  assert.strictEqual(s.enregistrer({ patient_id: 'PAT-0001', spo2: 80 }).length, 0);
});

test('acquittement d\'une alerte et filtre « non acquittées »', () => {
  const s = new Store(['PAT-0005']);
  const [a] = s.enregistrer({ patient_id: 'PAT-0005', chute_detectee: true });
  assert.strictEqual(s.acquitter(a.id, 'MED-004').acquittee_par, 'MED-004');
  assert.strictEqual(s.listerAlertes({ non_acquittees: true }).length, 0);
  assert.strictEqual(s.acquitter('ALR-999999'), null);
});
