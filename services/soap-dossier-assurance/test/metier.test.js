const test = require('node:test');
const assert = require('node:assert');
const m = require('../src/metier');

test('APCI : remboursement à 100 %', () => {
  assert.strictEqual(m.verifierDroits({ identifiantPatient: 'PAT-0001', codeActe: 'ECG' }).tauxRemboursement, 100);
});

test('sans APCI : taux de base de l\'acte', () => {
  assert.strictEqual(m.verifierDroits({ identifiantPatient: 'PAT-0003', codeActe: 'SOINS-INF' }).tauxRemboursement, 50);
});

test('couverture suspendue : droits fermés et feuille refusée', () => {
  assert.strictEqual(m.verifierDroits({ identifiantPatient: 'PAT-0004' }).droitsOuverts, false);
  assert.throws(() => m.emettreFeuille({ identifiantPatient: 'PAT-0004', identifiantMedecin: 'MED-003', codeActe: 'CONS-S' }), (e) => e.Fault.detail.code === 'DROITS_FERMES');
});

test('feuille de soins : cotation, montants et historique', () => {
  const { feuille } = m.emettreFeuille({ identifiantPatient: 'PAT-0003', identifiantMedecin: 'MED-003', codeActe: ['CONS-S', 'ECG'] });
  assert.strictEqual(feuille.montantTotal, 85);         // CS 1 (60) + K 10 (25)
  assert.strictEqual(feuille.montantRembourse, 68);     // 80 %
  assert.strictEqual(feuille.ligne[1].cotation, 'K 10');
  assert.strictEqual(m.historique({ identifiantPatient: 'PAT-0003' }).nombreFeuilles, 1);
});

test('dossier patient : identité, couverture et médecin référent', () => {
  const d = m.dossier({ identifiantPatient: 'PAT-0005' });
  assert.strictEqual(d.codeAPCI, 'APCI-17');
  assert.strictEqual(d.medecinReferent, 'Dr Hichem Mejri');
  assert.throws(() => m.dossier({ identifiantPatient: 'PAT-9999' }), (e) => e.Fault.detail.code === 'PATIENT_INCONNU');
});

test('comparer deux prises en charge : reste à charge et conclusion', () => {
  const c = m.comparerGaranties({ identifiantPatient: 'PAT-0003', codeActeA: 'VISITE-DOM', codeActeB: 'SOINS-INF' });
  assert.strictEqual(c.garantieA.resteACharge, 11);    // 55 TND à 80 %
  assert.strictEqual(c.garantieB.resteACharge, 9);     // AMI 3 = 18 TND à 50 %
  assert.match(c.conclusion, /^SOINS-INF/);
  assert.strictEqual(m.comparerGaranties({ identifiantPatient: 'PAT-0004', codeActeA: 'ECG', codeActeB: 'CONS-S' }).garantieA.tauxRemboursement, 0);
});
