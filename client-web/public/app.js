// Client web : tous les appels passent par l'API Gateway (window.GATEWAY_URL)
const API = `${window.GATEWAY_URL}/api`;
const $ = (s) => document.querySelector(s);
const echapper = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const badge = (v) => `<span class="badge ${echapper(v)}">${echapper(v)}</span>`;
const heure = (t) => new Date(t).toLocaleTimeString('fr-FR');

function toast(message, erreur = false) {
  const t = $('#toast');
  t.textContent = message;
  t.className = `visible ${erreur ? 'erreur' : ''}`;
  setTimeout(() => { t.className = ''; }, 3000);
}

async function api(chemin, options = {}) {
  const r = await fetch(API + chemin, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const corps = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corps.message || `HTTP ${r.status}`);
  return corps;
}

async function graphql(query, variables) {
  const r = await api('/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) });
  if (r.errors && !r.data) throw new Error(r.errors[0].message);
  return r.data;
}

// ---------------- Navigation et état des services ----------------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav button, .onglet').forEach((x) => x.classList.remove('actif'));
  b.classList.add('actif');
  $(`#${b.dataset.onglet}`).classList.add('actif');
  if (b.dataset.onglet === 'medecin') chargerDashboard();
  if (b.dataset.onglet === 'alertes') chargerWorkflows();
}));

async function chargerSante() {
  try {
    const r = await fetch(`${API}/sante`).then((x) => x.json());
    $('#sante').innerHTML = Object.entries(r.services).map(([s, e]) => `<span class="${e}" title="${s}">${s.split('-')[0]}</span>`).join('');
  } catch { $('#sante').innerHTML = '<span class="DOWN">gateway</span>'; }
}

// ---------------- Espace patient (REST + façade SOAP) ----------------
const patientCourant = () => $('#choixPatient').value;

async function chargerPatients() {
  const patients = await api('/rest/patients');
  const options = patients.map((p) => `<option value="${p.id}">${p.id} · ${echapper(p.prenom)} ${echapper(p.nom)}</option>`).join('');
  $('#choixPatient').innerHTML = options;
  $('#simPatient').innerHTML = options;
  chargerEspacePatient();
}

async function chargerEspacePatient() {
  const id = patientCourant();
  const [profil, ordonnances, rdvs] = await Promise.all([api(`/rest/patients/${id}`), api(`/rest/patients/${id}/ordonnances`), api(`/rest/rendez-vous?patientId=${id}`)]);
  $('#profil').innerHTML = `<dl><dt>Nom</dt><dd>${echapper(profil.prenom)} ${echapper(profil.nom)}</dd><dt>Naissance</dt><dd>${profil.dateNaissance}</dd>
    <dt>Téléphone</dt><dd>${echapper(profil.telephone)}</dd><dt>Adresse</dt><dd>${echapper(profil.adresse)}</dd></dl>`;
  $('#ordonnances').innerHTML = ordonnances.length ? ordonnances.map((o) => `<p><b>${o.id}</b> du ${o.date}<br>${o.medicaments.map(echapper).join('<br>')}</p>`).join('') : '<p class="vide">Aucune ordonnance</p>';
  $('#rendezVous').innerHTML = rdvs.length ? `<ul class="liste">${rdvs.map((r) => `<li><span><b>${r.debut.replace('T', ' ')}</b> · ${r.specialite} ${badge(r.type)}<br><span class="doux">${echapper(r.motif)}</span></span>
    <span>${badge(r.statut)} ${r.statut === 'CONFIRME' ? `<button class="secondaire" data-annuler="${r.id}">Annuler</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="vide">Aucun rendez-vous</p>';
  chargerCreneaux();
  chargerAssurance(id);
}

async function chargerAssurance(id) {
  try {
    const d = await api(`/assurance/droits/${id}`);
    $('#droits').innerHTML = `<dl><dt>Matricule</dt><dd>${d.matriculeCNAM}</dd><dt>Droits</dt><dd>${badge(d.droitsOuverts ? 'OK' : 'ECHEC')} ${echapper(d.motif)}</dd>
      <dt>Taux</dt><dd>${d.tauxRemboursement} %</dd></dl>`;
    const dp = await api(`/assurance/dossier/${id}`);
    $('#dossier').innerHTML = `<dl><dt>Service</dt><dd>${dp.serviceHospitalier}</dd><dt>Pathologie</dt><dd>${echapper(dp.pathologie)}</dd>
      <dt>Médecin</dt><dd>${echapper(dp.medecinReferent)}</dd><dt>APCI</dt><dd>${dp.codeAPCI || 'aucune'}</dd></dl>`;
    const h = await api(`/assurance/historique/${id}`);
    const feuilles = h.feuille || [];
    $('#historique').innerHTML = feuilles.length ? feuilles.map((f) => `<p><b>${f.numeroFeuille}</b> · ${f.dateSoin} · ${f.ligne.map((l) => l.cotation).join(' + ')} · total ${f.montantTotal} TND, remboursé ${f.montantRembourse} TND</p>`).join('') : '<p class="vide">Aucune feuille de soins</p>';
  } catch (e) { $('#droits').innerHTML = `<p class="vide">${echapper(e.message)}</p>`; }
}

// Comparaison de deux prises en charge (SOAP comparerGaranties)
const ACTES = { 'CONS-S': 'Consultation spécialiste', 'CONS-URG': "Consultation d'urgence", 'VISITE-DOM': 'Visite à domicile', 'ECG': 'ECG', 'SOINS-INF': 'Soins infirmiers', 'TRANSP-URG': 'Transport urgent' };
document.querySelectorAll('.actes').forEach((sel, i) => {
  sel.innerHTML = Object.entries(ACTES).map(([c, l]) => `<option value="${c}">${l}</option>`).join('');
  sel.selectedIndex = i === 0 ? 2 : 4;
});
$('#formComparaison').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { acteA, acteB } = Object.fromEntries(new FormData(e.target));
  try {
    const c = await api(`/assurance/comparaison/${patientCourant()}?acteA=${acteA}&acteB=${acteB}`);
    const ligne = (g) => `<tr><td>${echapper(g.libelle)}<br><span class="doux">${g.cotation}</span></td><td>${g.montant} TND</td><td>${g.tauxRemboursement} %</td><td>${g.montantRembourse} TND</td><td><b>${g.resteACharge} TND</b></td></tr>`;
    $('#comparaison').innerHTML = `<table><thead><tr><th>Acte</th><th>Montant</th><th>Taux</th><th>Remboursé</th><th>Reste</th></tr></thead>
      <tbody>${ligne(c.garantieA)}${ligne(c.garantieB)}</tbody></table><p>${echapper(c.conclusion)}</p>`;
  } catch (err) { toast(err.message, true); }
});

async function chargerCreneaux() {
  const creneaux = await api(`/rest/creneaux?specialite=${$('#specialite').value}&limite=12`);
  $('#creneaux').innerHTML = creneaux.map((c) => `<button data-creneau="${c.id}">${c.debut.slice(5).replace('T', ' ')}</button>`).join('') || '<p class="vide">Aucun créneau</p>';
}

$('#choixPatient').addEventListener('change', chargerEspacePatient);
$('#specialite').addEventListener('change', chargerCreneaux);
$('#creneaux').addEventListener('click', async (e) => {
  const creneauId = e.target.dataset.creneau;
  if (!creneauId) return;
  try {
    await api('/rest/rendez-vous', { method: 'POST', body: JSON.stringify({ patientId: patientCourant(), creneauId, motif: $('#motif').value }) });
    toast('Rendez-vous confirmé');
    chargerEspacePatient();
  } catch (err) { toast(err.message, true); }
});
$('#rendezVous').addEventListener('click', async (e) => {
  if (!e.target.dataset.annuler) return;
  try { await api(`/rest/rendez-vous/${e.target.dataset.annuler}`, { method: 'DELETE' }); toast('Rendez-vous annulé'); chargerEspacePatient(); } catch (err) { toast(err.message, true); }
});
$('#formProfil').addEventListener('submit', async (e) => {
  e.preventDefault();
  const donnees = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v));
  if (!Object.keys(donnees).length) return toast('Renseignez un champ', true);
  try { await api(`/rest/patients/${patientCourant()}`, { method: 'PATCH', body: JSON.stringify(donnees) }); e.target.reset(); toast('Profil mis à jour'); chargerEspacePatient(); } catch (err) { toast(err.message, true); }
});

// ---------------- Tableau de bord médecin (GraphQL) ----------------
async function chargerDashboard() {
  const variables = { service: $('#filtreService').value || null, niveauRisque: $('#filtreRisque').value || null, pathologie: $('#filtrePathologie').value || null };
  const data = await graphql(`query ($service: String, $niveauRisque: NiveauRisque, $pathologie: String) {
    patients(service: $service, niveauRisque: $niveauRisque, pathologie: $pathologie) {
      id nomComplet age service pathologie niveauRisque medecinReferent traitementEnCours
      derniereMesure { horodatage frequenceCardiaque spo2 tensionSystolique chuteDetectee }
      alertesRecentes(limite: 3) { type severite horodatage }
    }
    interventions { id typeAlerte severite action referenceAction droitsOuverts tauxRemboursement numeroFeuilleSoins statut creeLe patient { nomComplet } }
  }`, variables);
  $('#tablePatients tbody').innerHTML = data.patients.map((p) => {
    const m = p.derniereMesure;
    return `<tr><td><b>${echapper(p.nomComplet)}</b> (${p.age} ans)<br><span class="doux">${p.id} · ${echapper(p.pathologie)} · ${echapper(p.medecinReferent)}</span></td>
      <td>${p.service}</td><td>${badge(p.niveauRisque)}</td>
      <td>${m ? `FC ${m.frequenceCardiaque ?? '-'} · SpO2 ${m.spo2 ?? '-'} · TA ${m.tensionSystolique ?? '-'}${m.chuteDetectee ? ' · <b>CHUTE</b>' : ''}<br><span class="doux">${heure(m.horodatage)}</span>` : '<span class="vide">aucune</span>'}</td>
      <td>${(p.alertesRecentes || []).map((a) => `${badge(a.severite)} ${a.type}`).join('<br>') || '<span class="vide">aucune</span>'}</td>
      <td class="doux">${(p.traitementEnCours || []).map(echapper).join('<br>')}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="vide">Aucun patient pour ces filtres</td></tr>';
  $('#interventions').innerHTML = data.interventions.length ? `<table><thead><tr><th>Fiche</th><th>Patient</th><th>Alerte</th><th>Action (REST)</th><th>Couverture (SOAP)</th><th>Statut</th></tr></thead><tbody>
    ${data.interventions.map((i) => `<tr><td><b>${i.id}</b><br><span class="doux">${heure(i.creeLe)}</span></td><td>${echapper(i.patient.nomComplet)}</td>
      <td>${badge(i.severite)} ${i.typeAlerte}</td><td>${i.action}<br><span class="doux">${i.referenceAction ?? ''}</span></td>
      <td>${i.droitsOuverts ? `${i.tauxRemboursement} %` : 'droits fermés'}<br><span class="doux">${i.numeroFeuilleSoins ?? ''}</span></td>
      <td>${badge(i.statut)} ${i.statut === 'OUVERTE' ? `<button class="secondaire" data-cloturer="${i.id}">Clôturer</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="vide">Aucune intervention. Simulez une alerte dans l\'onglet « Alertes & workflows ».</p>';
}

$('#rafraichirDashboard').addEventListener('click', () => chargerDashboard().catch((e) => toast(e.message, true)));
['#filtreService', '#filtreRisque'].forEach((s) => $(s).addEventListener('change', () => chargerDashboard()));
$('#interventions').addEventListener('click', async (e) => {
  if (!e.target.dataset.cloturer) return;
  await graphql('mutation ($id: ID!) { cloturerIntervention(id: $id) { id } }', { id: e.target.dataset.cloturer });
  chargerDashboard();
});

// ---------------- Alertes temps réel + orchestrateur ----------------
function ecouterAlertes() {
  const source = new EventSource(`${API}/telemetrie/alertes/flux?severiteMin=AVERTISSEMENT`);
  source.addEventListener('alerte', (e) => {
    const a = JSON.parse(e.data);
    const li = document.createElement('li');
    li.innerHTML = `${badge(a.severite)} <b>${a.type}</b> · ${a.patient_id} · ${heure(a.horodatage)}
      <button class="secondaire" data-acquitter="${a.id}">Acquitter</button><br><span class="doux">${echapper(a.message)}</span>`;
    $('#fluxAlertes').prepend(li);
    if (a.severite === 'CRITIQUE') setTimeout(() => { chargerWorkflows(); if ($('#medecin').classList.contains('actif')) chargerDashboard(); }, 1200);
  });
}

// Acquittement d'une alerte (gRPC AcquitterAlerte via la gateway)
$('#fluxAlertes').addEventListener('click', async (e) => {
  const id = e.target.dataset.acquitter;
  if (!id) return;
  try {
    const a = await api(`/telemetrie/alertes/${id}/acquittement`, { method: 'POST', body: JSON.stringify({ par: 'MED-005' }) });
    e.target.outerHTML = `<span class="badge OK">acquittée par ${echapper(a.acquittee_par)}</span>`;
  } catch (err) { toast(err.message, true); }
});

async function chargerWorkflows() {
  const workflows = await api('/orchestrateur/workflows');
  $('#workflows').innerHTML = workflows.map((w) => `<div class="workflow"><b>${w.id}</b> ${badge(w.statut)} · ${w.alerte.type} · ${w.alerte.patient_id}
    <ol>${w.etapes.map((e) => `<li><span class="proto ${e.protocole}">${e.protocole}</span>${echapper(e.nom)} ${badge(e.statut)}
      ${e.resultat?.id ? `<span class="doux">${e.resultat.id}</span>` : ''}${e.erreur ? `<span class="doux"> ${echapper(e.erreur)}</span>` : ''}</li>`).join('')}</ol></div>`).join('')
    || '<p class="vide">Aucun workflow pour le moment</p>';
}

$('#formSimulation').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/orchestrateur/simulations/alerte', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
    toast('Mesure critique envoyée au service de télémétrie');
  } catch (err) { toast(err.message, true); }
});

// ---------------- Démarrage ----------------
chargerSante();
setInterval(chargerSante, 15000);
chargerPatients().catch((e) => toast(`Gateway injoignable : ${e.message}`, true));
ecouterAlertes();
