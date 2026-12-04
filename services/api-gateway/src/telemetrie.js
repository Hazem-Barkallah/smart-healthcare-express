// Passerelle REST/SSE -> gRPC : le navigateur ne parle pas gRPC, la gateway traduit.
const path = require('path');
const express = require('express');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const config = require('./config');

const PROTO = process.env.PROTO_PATH || path.resolve(__dirname, '../../../contracts/proto/telemetrie.proto');
const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, enums: String, defaults: true });
const { Telemetrie } = grpc.loadPackageDefinition(def).smarthealthcare.telemetrie;
const client = new Telemetrie(config.grpc, grpc.credentials.createInsecure());

const unaire = (methode, req) => new Promise((ok, ko) => client[methode](req, { deadline: Date.now() + 3000 }, (e, r) => (e ? ko(e) : ok(r))));
const router = express.Router();

router.get('/patients/:id/mesures', async (req, res) => {
  try { res.json((await unaire('DernieresMesures', { patient_id: req.params.id, limite: Number(req.query.limite) || 10 })).mesures); }
  catch (e) { res.status(502).json({ erreur: 502, message: `Télémétrie indisponible : ${e.details || e.message}` }); }
});

router.get('/alertes', async (req, res) => {
  try {
    res.json((await unaire('ListerAlertes', { patient_id: req.query.patientId || '', severite_min: req.query.severiteMin || 'INFO',
      limite: Number(req.query.limite) || 20, non_acquittees: req.query.nonAcquittees === 'true' })).alertes);
  } catch (e) { res.status(502).json({ erreur: 502, message: `Télémétrie indisponible : ${e.details || e.message}` }); }
});

router.post('/alertes/:id/acquittement', express.json(), async (req, res) => {
  try { res.json(await unaire('AcquitterAlerte', { alerte_id: req.params.id, par: req.body?.par || 'client-web' })); }
  catch (e) {
    if (e.code === grpc.status.NOT_FOUND) return res.status(404).json({ erreur: 404, message: e.details });
    res.status(502).json({ erreur: 502, message: `Télémétrie indisponible : ${e.details || e.message}` });
  }
});

// Flux temps réel : streaming serveur gRPC relayé en Server-Sent Events
router.get('/alertes/flux', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write(': connecté\n\n');
  const flux = client.SAbonnerAuxAlertes({ patient_id: req.query.patientId || '', severite_min: req.query.severiteMin || 'AVERTISSEMENT' });
  flux.on('data', (a) => res.write(`event: alerte\ndata: ${JSON.stringify(a)}\n\n`));
  flux.on('error', (e) => { if (e.code !== grpc.status.CANCELLED) res.write(`event: erreur\ndata: ${JSON.stringify({ message: e.details })}\n\n`); res.end(); });
  const battement = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => { clearInterval(battement); flux.cancel(); });
});

module.exports = { router, client, unaire };
