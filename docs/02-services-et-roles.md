# Étape 2 : services et rôles

## Vue d'ensemble

| Composant | Technologie | Port | Rôle | Contrat |
|---|---|---|---|---|
| `soap-dossier-assurance` | Express + node-soap | 8001 | Droits CNAM, feuilles de soins certifiées | [WSDL](../contracts/wsdl/dossier-patient.wsdl) |
| `rest-portail-patient` | Express | 8002 | Profil, ordonnances, créneaux, rendez-vous, urgences | [OpenAPI](../contracts/openapi/portail-patient.yaml) |
| `graphql-tableau-bord` | Express + GraphQL Yoga | 8003 | Vue consolidée pour les médecins, fiches d'intervention | [SDL](../contracts/graphql/tableau-bord.graphql) |
| `grpc-telemetrie` | @grpc/grpc-js | 50051 | Flux IoT, détection de seuils, alertes en streaming | [.proto](../contracts/proto/telemetrie.proto) |
| `orchestrateur` | Express | 8004 | Workflow de prise en charge d'une alerte (Partie A) | API JSON `/workflows` |
| `api-gateway` | Express + http-proxy-middleware | 8000 | Point d'entrée unique du client web | voir [03](03-architecture-et-deploiement.md) |
| `client-web` | Express (fichiers statiques) + HTML/JS | 3000 | Interface patient et médecin | |
| `capteur-iot` | script Node.js | | Capteurs virtuels | même `.proto` |

**Pourquoi Express partout ?** Un seul framework pour tous les services HTTP : SOAP (node-soap se branche sur l'application Express), REST, GraphQL (Yoga monté comme middleware Express), la gateway, l'orchestrateur et le serveur du client web. Seul le service gRPC n'utilise pas Express : gRPC repose sur HTTP/2 avec son propre serveur, ce qu'Express ne sait pas faire.

## Service 1 : dossier patient & assurance (SOAP)

SOAP convient à un système institutionnel : contrat strict (WSDL + XSD), types validés, fautes normalisées.

| Opération | Entrée | Sortie |
|---|---|---|
| `verifierDroitsCNAM` | identifiantPatient, codeActe (facultatif) | droitsOuverts, statut, taux, APCI, motif |
| `emettreFeuilleDeSoins` | patient, médecin, codeActe (1..n), referenceExterne | feuille : lignes cotées, montants, ticket modérateur, empreinte HMAC |
| `consulterHistorique` | identifiantPatient | nombre de feuilles, total remboursé, feuilles |
| `consulterDossierPatient` | identifiantPatient | identité, matricule et statut CNAM, APCI, service, pathologie, médecin référent, nombre de feuilles |
| `comparerGaranties` | identifiantPatient, codeActeA, codeActeB | pour chaque acte : cotation, montant, taux, remboursé, reste à charge ; écart et conclusion |

Actes : `CONS-S`, `CONS-URG`, `VISITE-DOM`, `ECG`, `SOINS-INF`, `TRANSP-URG`. Erreurs : `soap:Fault` avec `detail/code` (`PATIENT_INCONNU`, `ACTE_INCONNU`, `DROITS_FERMES`).

## Service 2 : portail patient & rendez-vous (REST)

REST convient aux ressources manipulées en CRUD par un navigateur.

| Méthode et route | Rôle |
|---|---|
| `GET /api/patients`, `GET /api/patients/{id}`, `PATCH /api/patients/{id}` | Profil |
| `GET /api/patients/{id}/ordonnances` | Ordonnances |
| `GET /api/creneaux?specialite=&date=` | Créneaux libres |
| `GET/POST /api/rendez-vous`, `GET/PUT/DELETE /api/rendez-vous/{id}` | CRUD des rendez-vous |
| `POST /api/urgences/rendez-vous`, `GET/POST /api/urgences/ambulances` | Urgences (orchestrateur) |

Codes : 200, 201, 400 (champ manquant), 404, 409 (créneau déjà pris, rendez-vous déjà annulé). Swagger UI sur `/docs`.

## Service 3 : tableau de bord médical (GraphQL)

GraphQL permet au médecin de demander exactement les champs voulus, issus de trois sources, en une seule requête.

- `patient(id)` et `patients(service, pathologie, niveauRisque)` : champs locaux + `traitementEnCours` (REST) + `derniereMesure`, `alertesRecentes` (gRPC).
- `alertes(limite)`, `interventions(statut)`.
- Mutations `creerFicheIntervention` et `cloturerIntervention`.
- Si un service distant est arrêté, la réponse arrive quand même, avec une erreur `SERVICE_INDISPONIBLE` sur le champ concerné.

## Service 4 : télémétrie & alertes (gRPC)

gRPC convient au temps réel : HTTP/2, messages binaires compacts, streaming natif.

| RPC | Type | Utilisé par |
|---|---|---|
| `EnvoyerMesures` | streaming client | capteur IoT, simulation de l'orchestrateur |
| `SAbonnerAuxAlertes` | streaming serveur | orchestrateur, gateway (relais SSE vers le navigateur) |
| `DernieresMesures`, `ListerAlertes` | unaire | GraphQL, gateway (`ListerAlertes` peut ne garder que les alertes non acquittées) |
| `AcquitterAlerte` | unaire | gateway (bouton « Acquitter » du client web) ; `NOT_FOUND` si l'alerte n'existe pas |

## Conventions

- Identifiants : `PAT-0000`, `MED-000`, `RDV-0000`, `AMB-0000`, `ALR-000000`, `INT-0000`, `WF-0000`, `FS-000000`.
- L'identifiant d'alerte (`ALR-…`) suit le workflow : `alerteId` dans REST et GraphQL, `referenceExterne` dans la feuille de soins SOAP.
- Configuration par variables d'environnement uniquement ; `GET /health` sur chaque service HTTP.
- Erreurs : JSON `{ erreur, message }` (REST, gateway, orchestrateur), `soap:Fault`, `extensions.code` en GraphQL, codes de statut gRPC.
