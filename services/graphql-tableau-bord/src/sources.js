// Accès aux autres services : REST (ordonnances) et gRPC (mesures, alertes)
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const { GraphQLError } = require('graphql');

const REST_URL = process.env.REST_URL || 'http://localhost:8002/api';
const GRPC_ADDR = process.env.GRPC_ADDR || 'localhost:50051';
const PROTO = process.env.PROTO_PATH || path.resolve(__dirname, '../../../contracts/proto/telemetrie.proto');

const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, enums: String, defaults: true });
const { Telemetrie } = grpc.loadPackageDefinition(def).smarthealthcare.telemetrie;
const client = new Telemetrie(GRPC_ADDR, grpc.credentials.createInsecure());

const indisponible = (service, e) => new GraphQLError(`Service ${service} indisponible : ${e.message}`, { extensions: { code: 'SERVICE_INDISPONIBLE' } });

const appelGrpc = (methode, requete) => new Promise((ok, ko) =>
  client[methode](requete, { deadline: Date.now() + 3000 }, (e, r) => (e ? ko(indisponible('gRPC télémétrie', e)) : ok(r))));

const versAlerte = (a) => ({ id: a.id, patientId: a.patient_id, type: a.type, severite: a.severite, message: a.message, horodatage: new Date(a.horodatage).toISOString(), acquittee: a.acquittee, acquitteePar: a.acquittee_par || null });

module.exports = {
  async ordonnances(patientId) {
    try {
      const r = await fetch(`${REST_URL}/patients/${patientId}/ordonnances`, { signal: AbortSignal.timeout(3000) });
      return r.ok ? r.json() : [];
    } catch (e) { throw indisponible('REST portail', e); }
  },
  async derniereMesure(patientId) {
    const [m] = (await appelGrpc('DernieresMesures', { patient_id: patientId, limite: 1 })).mesures;
    return m && {
      horodatage: new Date(m.horodatage).toISOString(), frequenceCardiaque: m.frequence_cardiaque || null, spo2: m.spo2 || null,
      tensionSystolique: m.tension_systolique || null, temperature: m.temperature || null, chuteDetectee: m.chute_detectee,
    };
  },
  async alertes(patientId, limite) {
    return (await appelGrpc('ListerAlertes', { patient_id: patientId || '', limite })).alertes.map(versAlerte);
  },
};
