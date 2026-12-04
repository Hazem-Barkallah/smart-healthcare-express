const fs = require('fs');
const path = require('path');
const express = require('express');
const soap = require('soap');
const metier = require('./metier');

const PORT = Number(process.env.PORT || 8001);
const WSDL = fs.readFileSync(process.env.WSDL_PATH || path.resolve(__dirname, '../../../contracts/wsdl/dossier-patient.wsdl'), 'utf8');

const app = express();
app.get('/health', (req, res) => res.json({ service: 'soap-dossier-assurance', statut: 'UP' }));

const service = {
  DossierPatientService: {
    DossierPatientPort: {
      verifierDroitsCNAM: (args) => metier.verifierDroits(args),
      emettreFeuilleDeSoins: (args) => metier.emettreFeuille(args),
      consulterHistorique: (args) => metier.historique(args),
      consulterDossierPatient: (args) => metier.dossier(args),
      comparerGaranties: (args) => metier.comparerGaranties(args),
    },
  },
};

app.listen(PORT, () => {
  // node-soap se branche sur l'application Express : POST /soap/dossier-patient, WSDL via ?wsdl
  const serveur = soap.listen(app, '/soap/dossier-patient', service, WSDL);
  serveur.on('request', (req, methode) => console.log('[soap] appel', methode));
  console.log(`[soap-dossier-assurance] http://localhost:${PORT}/soap/dossier-patient?wsdl`);
});
