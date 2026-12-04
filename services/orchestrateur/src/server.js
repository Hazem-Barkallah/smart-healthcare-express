const app = require('./app');
const { telemetrie } = require('./clients');
const { traiterAlerte } = require('./workflow');

const PORT = Number(process.env.PORT || 8004);

// Abonnement permanent aux alertes CRITIQUES, avec reconnexion automatique
function sAbonner(delai = 1000) {
  const flux = telemetrie.SAbonnerAuxAlertes({ severite_min: 'CRITIQUE' });
  flux.on('metadata', () => { delai = 1000; console.log('[orchestrateur] abonné aux alertes critiques (gRPC)'); });
  flux.on('data', (alerte) => traiterAlerte(alerte).catch((e) => console.error('[orchestrateur]', e)));
  flux.on('error', () => {
    flux.removeAllListeners();
    setTimeout(() => sAbonner(Math.min(delai * 2, 15000)), delai);
  });
}

app.listen(PORT, () => {
  console.log(`[orchestrateur] http://localhost:${PORT}/workflows`);
  sAbonner();
});
