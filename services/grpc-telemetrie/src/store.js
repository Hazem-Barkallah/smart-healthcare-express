const { EventEmitter } = require('events');
const { detecter } = require('./detection');

const NIVEAU = { INFO: 0, AVERTISSEMENT: 1, CRITIQUE: 2 };
const ANTI_RAFALE_MS = Number(process.env.ANTI_RAFALE_MS || 30000);

class Store extends EventEmitter {
  constructor(patientsConnus) {
    super();
    this.setMaxListeners(0);
    this.patients = new Set(patientsConnus);
    this.mesures = new Map();
    this.alertes = [];
    this.dernieres = new Map();
    this.seq = 0;
  }

  enregistrer(mesure) {
    if (!this.patients.has(mesure.patient_id)) return null;
    const m = { ...mesure, horodatage: mesure.horodatage || Date.now() };
    const liste = this.mesures.get(m.patient_id) || [];
    liste.push(m);
    if (liste.length > 200) liste.shift();
    this.mesures.set(m.patient_id, liste);

    const creees = [];
    for (const a of detecter(m)) {
      const cle = `${m.patient_id}:${a.type}`;
      const prec = this.dernieres.get(cle);
      // anti-rafale : même alerte ignorée pendant 30 s sauf aggravation
      if (prec && m.horodatage - prec.t < ANTI_RAFALE_MS && NIVEAU[a.severite] <= NIVEAU[prec.sev]) continue;
      this.dernieres.set(cle, { t: m.horodatage, sev: a.severite });
      const alerte = { id: `ALR-${String(++this.seq).padStart(6, '0')}`, patient_id: m.patient_id, horodatage: m.horodatage, acquittee: false, acquittee_par: '', ...a };
      this.alertes.push(alerte);
      creees.push(alerte);
      this.emit('alerte', alerte);
    }
    return creees;
  }

  correspond(a, f = {}) {
    return (!f.patient_id || a.patient_id === f.patient_id) && NIVEAU[a.severite] >= NIVEAU[f.severite_min || 'INFO']
      && (!f.non_acquittees || !a.acquittee);
  }

  acquitter(id, par) {
    const a = this.alertes.find((x) => x.id === id);
    if (a) Object.assign(a, { acquittee: true, acquittee_par: par || 'inconnu' });
    return a || null;
  }

  dernieresMesures(id, limite = 10) { return (this.mesures.get(id) || []).slice(-limite).reverse(); }
  listerAlertes(f = {}) { return this.alertes.filter((a) => this.correspond(a, f)).slice(-(f.limite || 20)).reverse(); }
}

module.exports = { Store };
