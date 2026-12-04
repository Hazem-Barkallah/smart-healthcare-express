const { GraphQLError } = require('graphql');
const referentiel = require('../../../shared/charger');
const sources = require('./sources');

const medecins = new Map(referentiel.medecins().map((m) => [m.id, m.nom]));
const patients = new Map(referentiel.patients().map((p) => [p.id, { ...p }]));
const interventions = [];

const normaliser = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const age = (d) => Math.floor((Date.now() - new Date(d)) / (365.25 * 24 * 3600 * 1000));

const resolvers = {
  Query: {
    patient: (_, { id }) => patients.get(id) || null,
    patients: (_, { service, pathologie, niveauRisque }) => [...patients.values()].filter((p) =>
      (!service || p.service === service)
      && (!niveauRisque || p.niveauRisque === niveauRisque)
      && (!pathologie || normaliser(p.pathologie).includes(normaliser(pathologie)))),
    alertes: (_, { limite }) => sources.alertes('', limite),
    interventions: (_, { statut }) => interventions.filter((i) => !statut || i.statut === statut).slice().reverse(),
  },
  Patient: {
    nomComplet: (p) => `${p.prenom} ${p.nom}`,
    age: (p) => age(p.dateNaissance),
    medecinReferent: (p) => medecins.get(p.medecinId) || null,
    traitementEnCours: async (p) => (await sources.ordonnances(p.id)).flatMap((o) => o.medicaments),
    derniereMesure: (p) => sources.derniereMesure(p.id),
    alertesRecentes: (p, { limite }) => sources.alertes(p.id, limite),
    interventions: (p) => interventions.filter((i) => i.patientId === p.id),
  },
  FicheIntervention: { patient: (i) => patients.get(i.patientId) },
  Mutation: {
    creerFicheIntervention: (_, { entree }) => {
      const p = patients.get(entree.patientId);
      if (!p) throw new GraphQLError(`Patient ${entree.patientId} introuvable`, { extensions: { code: 'NON_TROUVE' } });
      const fiche = { id: `INT-${String(interventions.length + 1).padStart(4, '0')}`, ...entree, statut: 'OUVERTE', creeLe: new Date().toISOString() };
      interventions.push(fiche);
      if (entree.severite === 'CRITIQUE') p.niveauRisque = 'CRITIQUE';
      return fiche;
    },
    cloturerIntervention: (_, { id }) => {
      const fiche = interventions.find((i) => i.id === id);
      if (!fiche) throw new GraphQLError(`Intervention ${id} introuvable`, { extensions: { code: 'NON_TROUVE' } });
      fiche.statut = 'CLOTUREE';
      return fiche;
    },
  },
};

module.exports = { resolvers };
