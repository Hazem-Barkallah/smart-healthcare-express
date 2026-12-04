const express = require('express');
const { telemetrie } = require('./clients');
const { workflows } = require('./workflow');

const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ service: 'orchestrateur', statut: 'UP' }));
app.get('/workflows', (req, res) => res.json(workflows.slice().reverse()));
app.get('/workflows/:id', (req, res) => {
  const wf = workflows.find((w) => w.id === req.params.id);
  return wf ? res.json(wf) : res.status(404).json({ erreur: 404, message: 'Workflow introuvable' });
});

// Démo : injecte une mesure critique dans le service gRPC, comme le ferait un capteur.
// L'alerte générée revient par le flux SAbonnerAuxAlertes et déclenche le workflow.
const CRISES = {
  CHUTE: { chute_detectee: true },
  TACHYCARDIE: { frequence_cardiaque: 155 },
  DESATURATION: { spo2: 84 },
  HYPERTENSION: { tension_systolique: 195 },
};
app.post('/simulations/alerte', (req, res) => {
  const { patientId, type = 'TACHYCARDIE' } = req.body || {};
  if (!patientId || !CRISES[type]) return res.status(400).json({ erreur: 400, message: `patientId obligatoire, type parmi ${Object.keys(CRISES).join(', ')}` });
  const flux = telemetrie.EnvoyerMesures((err, bilan) => {
    if (err) return res.status(502).json({ erreur: 502, message: `Télémétrie indisponible : ${err.message}` });
    res.status(202).json({ message: 'Mesure critique envoyée, le workflow démarre à la réception de l\'alerte', bilan });
  });
  flux.write({ patient_id: patientId, capteur_id: 'SIMULATION', frequence_cardiaque: 80, spo2: 97, tension_systolique: 130, temperature: 36.8, ...CRISES[type] });
  flux.end();
});

module.exports = app;
