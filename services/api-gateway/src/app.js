const express = require('express');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');
const config = require('./config');
const telemetrie = require('./telemetrie');
const assurance = require('./assurance');

const app = express();
app.use(cors({ origin: config.origines.includes('*') ? true : config.origines }));

// Journal d'accès
app.use((req, res, next) => {
  const debut = Date.now();
  res.on('finish', () => console.log(`[gateway] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - debut} ms)`));
  next();
});

// Table de routage : préfixe public -> service interne
const proxy = (cible) => createProxyMiddleware({ target: cible, changeOrigin: true,
  on: { error: (err, req, res) => res.writeHead?.(502, { 'Content-Type': 'application/json' }) && res.end(JSON.stringify({ erreur: 502, message: `Service indisponible : ${err.code || err.message}` })) } });

app.use('/api/rest', proxy(`${config.rest}/api`));                       // REST
app.use('/api/graphql', proxy(`${config.graphql}/graphql`));             // GraphQL
app.use('/api/soap', proxy(`${config.soap}/soap/dossier-patient`));      // SOAP brut (XML)
app.use('/api/orchestrateur', proxy(config.orchestrateur));              // workflows Partie A
app.use('/api/assurance', assurance.router);                             // façade JSON -> SOAP
app.use('/api/telemetrie', telemetrie.router);                           // REST/SSE -> gRPC

// Santé agrégée de la plateforme
app.get('/api/sante', async (req, res) => {
  const http = async (nom, url) => {
    try { const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) }); return [nom, r.ok ? 'UP' : 'DOWN']; } catch { return [nom, 'DOWN']; }
  };
  const grpcEtat = telemetrie.unaire('ListerAlertes', { limite: 1 }).then(() => ['grpc-telemetrie', 'UP'], () => ['grpc-telemetrie', 'DOWN']);
  const etats = Object.fromEntries(await Promise.all([
    http('soap-dossier-assurance', config.soap), http('rest-portail-patient', config.rest),
    http('graphql-tableau-bord', config.graphql), http('orchestrateur', config.orchestrateur), grpcEtat,
  ]));
  const ok = Object.values(etats).every((e) => e === 'UP');
  res.status(ok ? 200 : 503).json({ gateway: 'UP', services: etats });
});

app.get('/health', (req, res) => res.json({ service: 'api-gateway', statut: 'UP' }));
app.get('/', (req, res) => res.json({
  message: 'API Gateway Smart Healthcare',
  routes: ['/api/rest/*', '/api/graphql', '/api/soap', '/api/assurance/*', '/api/telemetrie/*', '/api/orchestrateur/*', '/api/sante'],
}));
app.use((req, res) => res.status(404).json({ erreur: 404, message: `Route ${req.originalUrl} inconnue de la gateway` }));

module.exports = app;
