// Clients des 4 services, un par protocole
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const soap = require('soap');

const cfg = {
  soapWsdl: process.env.SOAP_WSDL_URL || 'http://localhost:8001/soap/dossier-patient?wsdl',
  restUrl: process.env.REST_URL || 'http://localhost:8002/api',
  graphqlUrl: process.env.GRAPHQL_URL || 'http://localhost:8003/graphql',
  grpcAddr: process.env.GRPC_ADDR || 'localhost:50051',
};

// --- gRPC ---
const PROTO = process.env.PROTO_PATH || path.resolve(__dirname, '../../../contracts/proto/telemetrie.proto');
const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, enums: String, defaults: true });
const { Telemetrie } = grpc.loadPackageDefinition(def).smarthealthcare.telemetrie;
const telemetrie = new Telemetrie(cfg.grpcAddr, grpc.credentials.createInsecure());

// --- SOAP (client créé à la première utilisation, à partir du WSDL publié) ---
let clientSoap;
async function soapAppel(operation, args) {
  if (!clientSoap) clientSoap = await soap.createClientAsync(cfg.soapWsdl);
  const [resultat] = await clientSoap[`${operation}Async`](args);
  return resultat;
}

// --- REST ---
async function restPost(chemin, corps) {
  const r = await fetch(`${cfg.restUrl}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), signal: AbortSignal.timeout(5000) });
  const json = await r.json();
  if (!r.ok) throw new Error(`REST ${r.status} : ${json.message}`);
  return json;
}

// --- GraphQL ---
async function graphql(query, variables) {
  const r = await fetch(cfg.graphqlUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(5000) });
  const json = await r.json();
  if (json.errors) throw new Error(`GraphQL : ${json.errors[0].message}`);
  return json.data;
}

module.exports = { telemetrie, soapAppel, restPost, graphql };
