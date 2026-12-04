const { grpc, Telemetrie } = require('./proto');
const { Store } = require('./store');
const referentiel = require('../../../shared/charger');

const PORT = process.env.PORT || 50051;
const store = new Store(referentiel.patients().map((p) => p.id));
const log = (...a) => console.log('[grpc-telemetrie]', ...a);
store.on('alerte', (a) => log(`ALERTE ${a.severite} ${a.type} ${a.patient_id}`));

const server = new grpc.Server();
server.addService(Telemetrie.service, {
  EnvoyerMesures(call, cb) {
    const bilan = { mesures_recues: 0, alertes_generees: 0 };
    call.on('data', (m) => {
      const alertes = store.enregistrer(m);
      if (alertes) { bilan.mesures_recues++; bilan.alertes_generees += alertes.length; }
    });
    call.on('end', () => cb(null, bilan));
  },
  SAbonnerAuxAlertes(call) {
    const ecoute = (a) => { if (store.correspond(a, call.request)) call.write(a); };
    store.on('alerte', ecoute);
    const fin = () => store.off('alerte', ecoute);
    call.on('cancelled', fin);
    call.on('close', fin);
  },
  DernieresMesures(call, cb) {
    if (!call.request.patient_id) return cb({ code: grpc.status.INVALID_ARGUMENT, message: 'patient_id obligatoire' });
    cb(null, { mesures: store.dernieresMesures(call.request.patient_id, call.request.limite || 10) });
  },
  ListerAlertes(call, cb) { cb(null, { alertes: store.listerAlertes(call.request) }); },
  AcquitterAlerte(call, cb) {
    const a = store.acquitter(call.request.alerte_id, call.request.par);
    if (!a) return cb({ code: grpc.status.NOT_FOUND, message: `Alerte ${call.request.alerte_id} introuvable` });
    cb(null, a);
  },
});

server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
  if (err) { console.error(err); process.exit(1); }
  log(`gRPC à l'écoute sur le port ${PORT}`);
});
process.on('SIGTERM', () => server.tryShutdown(() => process.exit(0)));
