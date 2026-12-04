/**
 * Règles CNAM simplifiées (pédagogiques) :
 *  - droits ouverts si la couverture est ACTIVE ;
 *  - prix d'un acte = valeur de la lettre-clé x coefficient ;
 *  - taux de base 80 % ou 50 % selon l'acte, 100 % si le patient bénéficie d'une APCI.
 */
const crypto = require('crypto');
const referentiel = require('../../../shared/charger');

const LETTRES = { CS: 60, V: 55, K: 2.5, AMI: 6, TS: 40 }; // valeur en TND (fictive)
const ACTES = {
  'CONS-S':     { libelle: 'Consultation de spécialiste', lettre: 'CS', coef: 1, taux: 80 },
  'CONS-URG':   { libelle: "Consultation d'urgence", lettre: 'CS', coef: 1.5, taux: 80 },
  'VISITE-DOM': { libelle: 'Visite à domicile', lettre: 'V', coef: 1, taux: 80 },
  'ECG':        { libelle: 'Électrocardiogramme', lettre: 'K', coef: 10, taux: 80 },
  'SOINS-INF':  { libelle: 'Soins infirmiers', lettre: 'AMI', coef: 3, taux: 50 },
  'TRANSP-URG': { libelle: 'Transport sanitaire urgent', lettre: 'TS', coef: 1, taux: 80 },
};
const CLE = process.env.CLE_CERTIFICATION || 'cle-de-demonstration';

const patients = new Map(referentiel.patients().map((p) => [p.id, p]));
const medecins = new Map(referentiel.medecins().map((m) => [m.id, m.nom]));
const feuilles = [];
const arrondi = (x) => Math.round(x * 1000) / 1000;

// SOAP Fault 1.1 renvoyée telle quelle par node-soap
const faute = (code, message) => ({ Fault: { faultcode: 'soap:Client', faultstring: message, detail: { code }, statusCode: 500 } });

function patient(id) {
  const p = patients.get(id);
  if (!p) throw faute('PATIENT_INCONNU', `Patient ${id} inconnu`);
  return p;
}
function acte(code) {
  const a = ACTES[code];
  if (!a) throw faute('ACTE_INCONNU', `Acte ${code} absent de la nomenclature (${Object.keys(ACTES).join(', ')})`);
  return a;
}

function verifierDroits({ identifiantPatient, codeActe }) {
  const p = patient(identifiantPatient);
  const ouverts = p.cnam.statut === 'ACTIVE';
  const taux = !ouverts ? 0 : p.cnam.apci ? 100 : codeActe ? acte(codeActe).taux : 80;
  return {
    identifiantPatient: p.id,
    matriculeCNAM: p.cnam.matricule,
    droitsOuverts: ouverts,
    statutCouverture: p.cnam.statut,
    tauxRemboursement: taux,
    codeAPCI: ouverts && p.cnam.apci ? p.cnam.apci : undefined,
    motif: !ouverts ? `Couverture ${p.cnam.statut.toLowerCase()}` : p.cnam.apci ? `Prise en charge intégrale (${p.cnam.apci})` : 'Droits ouverts',
  };
}

function emettreFeuille({ identifiantPatient, identifiantMedecin, codeActe, referenceExterne }) {
  const droits = verifierDroits({ identifiantPatient });
  if (!droits.droitsOuverts) throw faute('DROITS_FERMES', droits.motif);
  const codes = Array.isArray(codeActe) ? codeActe : [codeActe];
  const lignes = codes.map((code) => {
    const a = acte(code);
    const montant = arrondi(LETTRES[a.lettre] * a.coef);
    const taux = droits.codeAPCI ? 100 : a.taux;
    return { codeActe: code, cotation: `${a.lettre} ${a.coef}`, montant, tauxRemboursement: taux, montantRembourse: arrondi(montant * taux / 100) };
  });
  const total = arrondi(lignes.reduce((s, l) => s + l.montant, 0));
  const rembourse = arrondi(lignes.reduce((s, l) => s + l.montantRembourse, 0));
  const f = {
    numeroFeuille: `FS-${String(feuilles.length + 1).padStart(6, '0')}`,
    identifiantPatient, identifiantMedecin,
    dateSoin: new Date().toISOString().slice(0, 10),
    ligne: lignes,
    montantTotal: total,
    montantRembourse: rembourse,
    ticketModerateur: arrondi(total - rembourse),
    empreinteCertification: '',
    referenceExterne: referenceExterne || undefined,
  };
  f.empreinteCertification = crypto.createHmac('sha256', CLE).update(JSON.stringify([f.numeroFeuille, f.identifiantPatient, lignes])).digest('hex');
  feuilles.push(f);
  return { feuille: f };
}

function historique({ identifiantPatient }) {
  patient(identifiantPatient);
  const liste = feuilles.filter((f) => f.identifiantPatient === identifiantPatient).reverse();
  return { nombreFeuilles: liste.length, totalRembourse: arrondi(liste.reduce((s, f) => s + f.montantRembourse, 0)), feuille: liste };
}

function dossier({ identifiantPatient }) {
  const p = patient(identifiantPatient);
  return {
    identifiantPatient: p.id, nom: p.nom, prenom: p.prenom, dateNaissance: p.dateNaissance, sexe: p.sexe,
    matriculeCNAM: p.cnam.matricule, statutCouverture: p.cnam.statut, codeAPCI: p.cnam.apci || undefined,
    serviceHospitalier: p.service, pathologie: p.pathologie, medecinReferent: medecins.get(p.medecinId) || p.medecinId,
    nombreFeuilles: feuilles.filter((f) => f.identifiantPatient === p.id).length,
  };
}

// Garantie d'un acte pour un patient : même règle de taux que verifierDroits
function garantie(p, code) {
  const a = acte(code);
  const montant = arrondi(LETTRES[a.lettre] * a.coef);
  const ouverts = p.cnam.statut === 'ACTIVE';
  const taux = !ouverts ? 0 : p.cnam.apci ? 100 : a.taux;
  const rembourse = arrondi(montant * taux / 100);
  return { codeActe: code, libelle: a.libelle, cotation: `${a.lettre} ${a.coef}`, montant, tauxRemboursement: taux, montantRembourse: rembourse, resteACharge: arrondi(montant - rembourse) };
}

function comparerGaranties({ identifiantPatient, codeActeA, codeActeB }) {
  const p = patient(identifiantPatient);
  const gA = garantie(p, codeActeA);
  const gB = garantie(p, codeActeB);
  const ecart = arrondi(gA.resteACharge - gB.resteACharge);
  const conclusion = p.cnam.statut !== 'ACTIVE' ? `Couverture ${p.cnam.statut.toLowerCase()} : aucune prise en charge`
    : ecart === 0 ? 'Reste à charge identique pour les deux prises en charge'
      : `${ecart < 0 ? codeActeA : codeActeB} laisse ${Math.abs(ecart).toFixed(3)} TND de moins à la charge du patient`;
  return { identifiantPatient: p.id, droitsOuverts: p.cnam.statut === 'ACTIVE', garantieA: gA, garantieB: gB, ecartResteACharge: ecart, conclusion };
}

module.exports = { verifierDroits, emettreFeuille, historique, dossier, comparerGaranties, ACTES };
