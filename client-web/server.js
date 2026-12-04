const path = require('path');
const express = require('express');

const PORT = Number(process.env.PORT || 3000);
// URL de la gateway vue depuis le NAVIGATEUR (donc localhost:8000, pas le nom du conteneur)
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:8000';

const app = express();
app.get('/config.js', (req, res) => res.type('application/javascript').send(`window.GATEWAY_URL = ${JSON.stringify(GATEWAY_URL)};`));
app.get('/health', (req, res) => res.json({ service: 'client-web', statut: 'UP' }));
app.use(express.static(path.join(__dirname, 'public')));
app.listen(PORT, () => console.log(`[client-web] http://localhost:${PORT} (gateway : ${GATEWAY_URL})`));
