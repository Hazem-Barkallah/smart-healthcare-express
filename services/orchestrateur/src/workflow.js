/**
 * Workflow « prise en charge automatisée d'une alerte médicale à domicile » :
 *  1. Recevoir une alerte critique (gRPC, streaming serveur)
 *  2. Vérifier la couverture d'assurance (SOAP verifierDroitsCNAM)
 *  3. Déclencher une ambulance ou réserver une consultation d'urgence (REST)
 *  4. Émettre la feuille de soins si les droits sont ouverts (SOAP emettreFeuilleDeSoins)
 *  5. Publier la fiche d'intervention sur le tableau de bord (GraphQL)
 * Une étape en échec est journalisée mais n'interrompt pas la prise en charge (urgence vitale).
 */
const clients = require('./clients');

// Alertes qui justifient une ambulance ; les autres donnent un rendez-vous d'urgence
const TYPES_AMBULANCE = ['CHUTE', 'DESATURATION', 'BRADYCARDIE'];
const workflows = [];
const dejaTraitees = new Set();

async function etape(wf, nom, protocole, fn) {
  const debut = Date.now();
  const e = { nom, protocole, statut: 'EN_COURS' };
  wf.etapes.push(e);
  try {
    const r = await fn();
    Object.assign(e, { statut: 'OK', resultat: r, dureeMs: Date.now() - debut });
    return r;
  } catch (err) {
    Object.assign(e, { statut: 'ECHEC', erreur: err.message || String(err), dureeMs: Date.now() - debut });
    return null;
  }
}

async function traiterAlerte(alerte, deps = clients) {
  if (dejaTraitees.has(alerte.id)) return null;
  dejaTraitees.add(alerte.id);
  const wf = { id: `WF-${String(workflows.length + 1).padStart(4, '0')}`, alerte, statut: 'EN_COURS', debut: new Date().toISOString(), etapes: [] };
  workflows.push(wf);

  wf.etapes.push({ nom: 'Réception de l\'alerte', protocole: 'gRPC', statut: 'OK', resultat: { type: alerte.type, severite: alerte.severite, message: alerte.message } });
  const ambulance = TYPES_AMBULANCE.includes(alerte.type);

  const droits = await etape(wf, 'Vérification des droits CNAM', 'SOAP', () =>
    deps.soapAppel('verifierDroitsCNAM', { identifiantPatient: alerte.patient_id, codeActe: ambulance ? 'TRANSP-URG' : 'CONS-URG' }));

  const action = await etape(wf, ambulance ? 'Envoi d\'une ambulance' : 'Rendez-vous d\'urgence', 'REST', () =>
    deps.restPost(ambulance ? '/urgences/ambulances' : '/urgences/rendez-vous',
      { patientId: alerte.patient_id, motif: alerte.message, alerteId: alerte.id, priorite: 'P1' }));

  let feuille = null;
  if (droits?.droitsOuverts) {
    feuille = await etape(wf, 'Émission de la feuille de soins', 'SOAP', () =>
      deps.soapAppel('emettreFeuilleDeSoins', { identifiantPatient: alerte.patient_id, identifiantMedecin: 'MED-005',
        codeActe: [ambulance ? 'TRANSP-URG' : 'CONS-URG'], referenceExterne: alerte.id }));
  } else {
    wf.etapes.push({ nom: 'Émission de la feuille de soins', protocole: 'SOAP', statut: 'IGNOREE', erreur: droits ? droits.motif : 'droits inconnus' });
  }

  await etape(wf, 'Fiche d\'intervention sur le tableau de bord', 'GraphQL', async () => (await deps.graphql(
    `mutation($e: FicheInterventionEntree!) { creerFicheIntervention(entree: $e) { id statut } }`,
    { e: { patientId: alerte.patient_id, alerteId: alerte.id, typeAlerte: alerte.type, severite: alerte.severite,
      droitsOuverts: droits ? droits.droitsOuverts : null, tauxRemboursement: droits ? droits.tauxRemboursement : null,
      numeroFeuilleSoins: feuille?.feuille?.numeroFeuille || null,
      action: ambulance ? 'AMBULANCE' : 'RENDEZ_VOUS_URGENCE', referenceAction: action?.id || null } },
  )).creerFicheIntervention);

  wf.statut = wf.etapes.some((e) => e.statut === 'ECHEC') ? 'TERMINE_AVEC_ERREURS' : 'TERMINE';
  wf.fin = new Date().toISOString();
  console.log(`[orchestrateur] ${wf.id} ${wf.statut} (${alerte.id} ${alerte.type} ${alerte.patient_id})`);
  return wf;
}

module.exports = { traiterAlerte, workflows };
