// Seuils cliniques indicatifs (adulte). Retourne les alertes déclenchées par une mesure.
const REGLES = [
  { champ: 'frequence_cardiaque', type: 'TACHYCARDIE', test: (v) => v > 130, sev: 'CRITIQUE', seuil: 130, unite: 'bpm' },
  { champ: 'frequence_cardiaque', type: 'TACHYCARDIE', test: (v) => v > 110, sev: 'AVERTISSEMENT', seuil: 110, unite: 'bpm' },
  { champ: 'frequence_cardiaque', type: 'BRADYCARDIE', test: (v) => v > 0 && v < 40, sev: 'CRITIQUE', seuil: 40, unite: 'bpm' },
  { champ: 'spo2', type: 'DESATURATION', test: (v) => v > 0 && v < 88, sev: 'CRITIQUE', seuil: 88, unite: '%' },
  { champ: 'spo2', type: 'DESATURATION', test: (v) => v > 0 && v < 92, sev: 'AVERTISSEMENT', seuil: 92, unite: '%' },
  { champ: 'tension_systolique', type: 'HYPERTENSION', test: (v) => v > 180, sev: 'CRITIQUE', seuil: 180, unite: 'mmHg' },
  { champ: 'temperature', type: 'HYPERTHERMIE', test: (v) => v > 39.5, sev: 'AVERTISSEMENT', seuil: 39.5, unite: '°C' },
];

function detecter(m) {
  const alertes = [];
  const vus = new Set();
  for (const r of REGLES) { // les règles critiques sont listées avant les avertissements
    const v = m[r.champ];
    if (vus.has(r.type) || !r.test(v)) continue;
    vus.add(r.type);
    alertes.push({ type: r.type, severite: r.sev, valeur: v, message: `${r.type} : ${v} ${r.unite} (seuil ${r.seuil})` });
  }
  if (m.chute_detectee) alertes.push({ type: 'CHUTE', severite: 'CRITIQUE', valeur: 1, message: 'Chute détectée par le bracelet' });
  return alertes;
}

module.exports = { detecter };
