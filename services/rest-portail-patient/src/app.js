const fs = require('fs');
const path = require('path');
const express = require('express');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');
const db = require('./store');

const app = express();
app.use(express.json());

class ErreurHttp extends Error { constructor(status, message) { super(message); this.status = status; } }
const introuvable = (quoi, id) => new ErreurHttp(404, `${quoi} ${id} introuvable`);
function exiger(corps, champs) {
  const manquants = champs.filter((c) => corps?.[c] === undefined || corps[c] === '');
  if (manquants.length) throw new ErreurHttp(400, `Champs obligatoires manquants : ${manquants.join(', ')}`);
}
function patientOu404(id) { const p = db.patients.get(id); if (!p) throw introuvable('Patient', id); return p; }

// --- Santé + documentation OpenAPI ---
const specChemin = process.env.OPENAPI_PATH || path.resolve(__dirname, '../../../contracts/openapi/portail-patient.yaml');
app.get('/health', (req, res) => res.json({ service: 'rest-portail-patient', statut: 'UP' }));
app.get('/openapi.yaml', (req, res) => res.sendFile(specChemin));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(YAML.parse(fs.readFileSync(specChemin, 'utf8'))));

const api = express.Router();

// --- Patients ---
api.get('/patients', (req, res) => res.json([...db.patients.values()]));
api.get('/patients/:id', (req, res) => res.json(patientOu404(req.params.id)));
api.patch('/patients/:id', (req, res) => {
  const p = patientOu404(req.params.id);
  const autorises = ['telephone', 'adresse'];
  const inconnus = Object.keys(req.body || {}).filter((k) => !autorises.includes(k));
  if (inconnus.length || !Object.keys(req.body || {}).length) throw new ErreurHttp(400, `Seuls ${autorises.join(', ')} sont modifiables`);
  Object.assign(p, req.body);
  res.json(p);
});
api.get('/patients/:id/ordonnances', (req, res) => {
  patientOu404(req.params.id);
  res.json(db.ordonnances.filter((o) => o.patientId === req.params.id));
});

// --- Créneaux ---
api.get('/creneaux', (req, res) => {
  const { specialite, date } = req.query;
  res.json([...db.creneaux.values()]
    .filter((c) => c.disponible && (!specialite || c.specialite === specialite) && (!date || c.debut.startsWith(date)))
    .sort((a, b) => a.debut.localeCompare(b.debut))
    .slice(0, Number(req.query.limite) || 30));
});

// --- Rendez-vous (CRUD) ---
function reserver(patientId, creneauId, motif, type = 'CONSULTATION', alerteId = null) {
  patientOu404(patientId);
  const c = db.creneaux.get(creneauId);
  if (!c) throw introuvable('Créneau', creneauId);
  if (!c.disponible) throw new ErreurHttp(409, `Créneau ${creneauId} déjà réservé`);
  c.disponible = false;
  const rdv = { id: db.idRdv(), patientId, creneauId, medecinId: c.medecinId, specialite: c.specialite, debut: c.debut, motif: motif || '', type, statut: 'CONFIRME', alerteId };
  db.rendezVous.set(rdv.id, rdv);
  return rdv;
}
function rdvOu404(id) { const r = db.rendezVous.get(id); if (!r) throw introuvable('Rendez-vous', id); return r; }

api.get('/rendez-vous', (req, res) => res.json([...db.rendezVous.values()].filter((r) => !req.query.patientId || r.patientId === req.query.patientId)));
api.get('/rendez-vous/:id', (req, res) => res.json(rdvOu404(req.params.id)));
api.post('/rendez-vous', (req, res) => {
  exiger(req.body, ['patientId', 'creneauId']);
  const rdv = reserver(req.body.patientId, req.body.creneauId, req.body.motif);
  res.status(201).location(`/api/rendez-vous/${rdv.id}`).json(rdv);
});
api.put('/rendez-vous/:id', (req, res) => {
  const rdv = rdvOu404(req.params.id);
  if (rdv.statut === 'ANNULE') throw new ErreurHttp(409, 'Rendez-vous annulé');
  const { creneauId, motif } = req.body || {};
  if (creneauId && creneauId !== rdv.creneauId) {
    const nouveau = db.creneaux.get(creneauId);
    if (!nouveau) throw introuvable('Créneau', creneauId);
    if (!nouveau.disponible) throw new ErreurHttp(409, `Créneau ${creneauId} déjà réservé`);
    db.creneaux.get(rdv.creneauId).disponible = true;
    nouveau.disponible = false;
    Object.assign(rdv, { creneauId, medecinId: nouveau.medecinId, specialite: nouveau.specialite, debut: nouveau.debut });
  }
  if (motif !== undefined) rdv.motif = motif;
  res.json(rdv);
});
api.delete('/rendez-vous/:id', (req, res) => {
  const rdv = rdvOu404(req.params.id);
  if (rdv.statut === 'ANNULE') throw new ErreurHttp(409, 'Rendez-vous déjà annulé');
  rdv.statut = 'ANNULE';
  db.creneaux.get(rdv.creneauId).disponible = true;
  res.json(rdv);
});

// --- Urgences (utilisées par l'orchestrateur) ---
api.post('/urgences/rendez-vous', (req, res) => {
  exiger(req.body, ['patientId', 'motif']);
  const c = [...db.creneaux.values()].filter((x) => x.disponible && x.specialite === 'URGENCES').sort((a, b) => a.debut.localeCompare(b.debut))[0];
  if (!c) throw new ErreurHttp(409, 'Aucun créneau d\'urgence disponible');
  const rdv = reserver(req.body.patientId, c.id, req.body.motif, 'URGENCE', req.body.alerteId || null);
  res.status(201).json(rdv);
});
api.get('/urgences/ambulances', (req, res) => res.json([...db.ambulances.values()]));
api.post('/urgences/ambulances', (req, res) => {
  exiger(req.body, ['patientId', 'motif']);
  const p = patientOu404(req.body.patientId);
  const mission = { id: db.idAmb(), patientId: p.id, adresse: p.adresse, motif: req.body.motif, alerteId: req.body.alerteId || null,
    priorite: req.body.priorite || 'P1', statut: 'ENGAGEE', delaiEstimeMinutes: req.body.priorite === 'P2' ? 25 : 12, creeLe: db.maintenant() };
  db.ambulances.set(mission.id, mission);
  res.status(201).json(mission);
});

app.use('/api', api);

// --- Erreurs : format JSON unique { erreur, message } ---
app.use((req, res) => res.status(404).json({ erreur: 404, message: `Route ${req.method} ${req.path} inconnue` }));
app.use((err, req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 400, message: 'JSON invalide' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ erreur: err.status || 500, message: err.status ? err.message : 'Erreur interne' });
});

module.exports = app;
