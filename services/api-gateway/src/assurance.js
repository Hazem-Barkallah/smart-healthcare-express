// Façade JSON -> SOAP : le client web appelle du JSON, la gateway parle SOAP au système legacy.
const express = require('express');
const soap = require('soap');
const config = require('./config');

let client;
async function appel(operation, args) {
  if (!client) client = await soap.createClientAsync(`${config.soap}/soap/dossier-patient?wsdl`, { endpoint: `${config.soap}/soap/dossier-patient` });
  return (await client[`${operation}Async`](args))[0];
}

function erreur(res, e) {
  const fault = e.root?.Envelope?.Body?.Fault;
  if (fault) return res.status(422).json({ erreur: 422, code: fault.detail?.code, message: fault.faultstring });
  res.status(502).json({ erreur: 502, message: `Service SOAP indisponible : ${e.message}` });
}

const router = express.Router();
router.use(express.json());

router.get('/droits/:patientId', async (req, res) => {
  try { res.json(await appel('verifierDroitsCNAM', { identifiantPatient: req.params.patientId, codeActe: req.query.acte })); } catch (e) { erreur(res, e); }
});
router.get('/historique/:patientId', async (req, res) => {
  try { res.json(await appel('consulterHistorique', { identifiantPatient: req.params.patientId })); } catch (e) { erreur(res, e); }
});
router.get('/dossier/:patientId', async (req, res) => {
  try { res.json(await appel('consulterDossierPatient', { identifiantPatient: req.params.patientId })); } catch (e) { erreur(res, e); }
});
router.get('/comparaison/:patientId', async (req, res) => {
  if (!req.query.acteA || !req.query.acteB) return res.status(400).json({ erreur: 400, message: 'Paramètres acteA et acteB obligatoires' });
  try { res.json(await appel('comparerGaranties', { identifiantPatient: req.params.patientId, codeActeA: req.query.acteA, codeActeB: req.query.acteB })); } catch (e) { erreur(res, e); }
});
router.post('/feuilles', async (req, res) => {
  try { res.status(201).json(await appel('emettreFeuilleDeSoins', req.body)); } catch (e) { erreur(res, e); }
});

module.exports = { router };
