// Client SOAP de démonstration : node src/client-demo.js
const soap = require('soap');

(async () => {
  const client = await soap.createClientAsync(`http://localhost:${process.env.PORT || 8001}/soap/dossier-patient?wsdl`);
  console.log((await client.verifierDroitsCNAMAsync({ identifiantPatient: 'PAT-0003', codeActe: 'ECG' }))[0]);
  console.log(JSON.stringify((await client.emettreFeuilleDeSoinsAsync({ identifiantPatient: 'PAT-0003', identifiantMedecin: 'MED-003', codeActe: ['CONS-S', 'ECG'] }))[0], null, 2));
  console.log((await client.consulterHistoriqueAsync({ identifiantPatient: 'PAT-0003' }))[0].nombreFeuilles, 'feuille(s)');
})().catch((e) => { console.error(e.message); process.exit(1); });
