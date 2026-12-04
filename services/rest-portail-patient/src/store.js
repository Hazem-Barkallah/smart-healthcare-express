// Données en mémoire du portail (remplaçables par une base sans changer les routes)
const referentiel = require('../../../shared/charger');

const pad = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const patients = new Map(referentiel.patients().map((p) => [p.id, {
  id: p.id, nom: p.nom, prenom: p.prenom, dateNaissance: p.dateNaissance, sexe: p.sexe, telephone: p.telephone, adresse: p.adresse,
}]));
const medecins = new Map(referentiel.medecins().map((m) => [m.id, m]));

const ordonnances = [
  { id: 'ORD-0001', patientId: 'PAT-0001', medecinId: 'MED-001', date: '2026-11-15', medicaments: ['Bisoprolol 5 mg : 1 cp le matin', 'Furosémide 40 mg : 1 cp le matin'] },
  { id: 'ORD-0002', patientId: 'PAT-0002', medecinId: 'MED-002', date: '2026-11-01', medicaments: ['Metformine 850 mg : 1 cp matin et soir', 'Insuline glargine : 18 UI au coucher'] },
  { id: 'ORD-0003', patientId: 'PAT-0003', medecinId: 'MED-003', date: '2026-10-20', medicaments: ['Tiotropium 18 µg : 1 inhalation par jour'] },
  { id: 'ORD-0004', patientId: 'PAT-0004', medecinId: 'MED-003', date: '2026-03-01', medicaments: ['Salbutamol 100 µg : 2 bouffées si crise'] },
  { id: 'ORD-0005', patientId: 'PAT-0005', medecinId: 'MED-004', date: '2026-11-20', medicaments: ['Lévodopa/Carbidopa 250/25 : 1/2 cp 3 fois par jour'] },
];

// Créneaux de 30 min pour les 5 prochains jours : 9h-12h par médecin, 8h-20h aux Urgences
const creneaux = new Map();
for (let j = 0; j <= 5; j++) {
  for (const m of medecins.values()) {
    const [debut, fin] = m.specialite === 'URGENCES' ? [8, 20] : [9, 12];
    for (let min = debut * 60; min < fin * 60; min += 30) {
      const d = new Date();
      d.setDate(d.getDate() + j);
      d.setHours(Math.floor(min / 60), min % 60, 0, 0);
      if (d < new Date()) continue;
      const id = `CRN-${m.id.slice(4)}-${local(d).replace(/[-T:]/g, '')}`;
      creneaux.set(id, { id, medecinId: m.id, specialite: m.specialite, debut: local(d), disponible: true });
    }
  }
}

const rendezVous = new Map();
const ambulances = new Map();
let seqRdv = 0;
let seqAmb = 0;

module.exports = {
  patients, medecins, ordonnances, creneaux, rendezVous, ambulances,
  idRdv: () => `RDV-${String(++seqRdv).padStart(4, '0')}`,
  idAmb: () => `AMB-${String(++seqAmb).padStart(4, '0')}`,
  maintenant: () => local(new Date()),
};
