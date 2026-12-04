# Étapes 4 et 5, Partie A et Partie B : architecture et déploiement

## Architecture microservices

```mermaid
flowchart LR
    NAV["Navigateur<br/>client-web :3000"] -->|HTTP JSON, SSE| GW["api-gateway :8000"]
    GW -->|proxy| REST["rest-portail-patient :8002"]
    GW -->|proxy| GQL["graphql-tableau-bord :8003"]
    GW -->|proxy XML + façade JSON→SOAP| SOAP["soap-dossier-assurance :8001"]
    GW -->|REST/SSE → gRPC| GRPC["grpc-telemetrie :50051"]
    GW -->|proxy| ORCH["orchestrateur :8004"]
    CAP["capteur-iot"] -->|EnvoyerMesures| GRPC
    ORCH -->|1. SAbonnerAuxAlertes| GRPC
    ORCH -->|2. verifierDroitsCNAM / 4. emettreFeuilleDeSoins| SOAP
    ORCH -->|3. urgences| REST
    ORCH -->|5. creerFicheIntervention| GQL
    GQL -->|ordonnances| REST
    GQL -->|mesures, alertes| GRPC
```

## Étape 4 : API Gateway

Le client web ne connaît qu'une adresse : `http://localhost:8000`.

| Route publique | Destination | Mécanisme |
|---|---|---|
| `/api/rest/*` | REST `/api/*` | proxy |
| `/api/graphql` | GraphQL `/graphql` | proxy (GraphiQL accessible aussi) |
| `/api/soap` | SOAP `/soap/dossier-patient` | proxy XML brut (`?wsdl` disponible) |
| `/api/assurance/droits/:id`, `/historique/:id`, `/dossier/:id`, `/comparaison/:id?acteA=&acteB=`, `POST /feuilles` | SOAP | **façade** JSON → SOAP (le navigateur n'a pas à écrire de XML) |
| `/api/telemetrie/patients/:id/mesures`, `/alertes`, `POST /alertes/:id/acquittement` | gRPC | traduction JSON → gRPC unaire |
| `/api/telemetrie/alertes/flux` | gRPC `SAbonnerAuxAlertes` | traduction streaming gRPC → **Server-Sent Events** |
| `/api/orchestrateur/*` | orchestrateur | proxy |
| `/api/sante` | tous | santé agrégée (200 si tout est UP, sinon 503) |

La gateway gère aussi le CORS et journalise chaque requête (méthode, route, statut, durée). Un service arrêté renvoie une erreur 502 propre.

## Partie A : orchestrateur

- Au démarrage, il s'abonne au flux gRPC des alertes **CRITIQUES**, avec une reconnexion automatique.
- Pour chaque alerte, il exécute les 5 étapes décrites dans l'[étape 1](01-perimetre-fonctionnel.md#processus-métier-partie-a) et enregistre pour chacune le protocole, le statut (`OK`, `ECHEC`, `IGNOREE`), le résultat et la durée.
- Une étape en échec n'arrête pas la prise en charge (urgence vitale) : le workflow se termine en `TERMINE_AVEC_ERREURS`.
- Une même alerte n'est traitée qu'une fois.
- `GET /workflows` liste les exécutions. `POST /simulations/alerte {patientId, type}` injecte une mesure critique dans le service gRPC, comme un vrai capteur, pour la démonstration.

## Étape 5 : client web

Le client web est une page HTML/JS sans framework, servie par Express. Il n'appelle **que** la gateway. Il a trois onglets :

- **Espace patient** : profil (REST, modifiable), couverture CNAM, dossier institutionnel et feuilles de soins (SOAP via la façade), comparaison de deux prises en charge, rendez-vous (créer, annuler), ordonnances.
- **Tableau de bord médecin** : patients filtrables avec dernière mesure, alertes et traitement, obtenus en une requête GraphQL ; fiches d'intervention avec clôture.
- **Alertes & workflows** : flux d'alertes en direct (SSE) avec un bouton « Acquitter » par alerte, bouton de simulation d'alerte, et détail étape par étape de chaque workflow, avec un badge de couleur par protocole.

## Partie B : conteneurs

- Un Dockerfile par composant (`node:22-alpine`, `npm ci --omit=dev`, utilisateur non root, `HEALTHCHECK`).
- Le build se fait depuis la racine du dépôt pour embarquer `shared/` et `contracts/`.
- `docker-compose.yml` démarre tout dans l'ordre des dépendances grâce à `depends_on: service_healthy`. Le capteur continu est dans le profil `simulation`.

```bash
docker compose up --build                         # puis ouvrir http://localhost:3000
docker compose --profile simulation up --build    # + capteurs qui émettent en continu
```

Sans Docker : `demarrer.bat` (Windows), `./demarrer.sh` (Linux/macOS) ou `npm run demarrer`, qui lance les mêmes composants en local (voir le README).

| URL | Contenu |
|---|---|
| http://localhost:3000 | Client web |
| http://localhost:8000/api/sante | Santé de la plateforme |
| http://localhost:8002/docs | Swagger UI (OpenAPI) |
| http://localhost:8003/graphql | GraphiQL |
| http://localhost:8001/soap/dossier-patient?wsdl | WSDL |
| localhost:50051 | gRPC (Postman ou grpcurl avec `contracts/proto/telemetrie.proto`) |
