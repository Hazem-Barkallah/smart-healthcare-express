# Smart Healthcare (version Express)

Projet Service Oriented Computing, 3e année ING GINF (2026-2027). Plateforme d'hôpital connecté et de suivi à domicile : **4 services SOAP, REST, GraphQL et gRPC**, un **orchestrateur**, une **API Gateway** et un **client web**, conteneurisés avec Docker.

## Démarrer

### Sans Docker (Node.js 20 ou plus)

| Système | Commande, depuis la racine du projet |
|---|---|
| Windows | `demarrer.bat` (double-clic possible) |
| Linux / macOS | `./demarrer.sh` |
| Tous | `npm run demarrer` |

Le script installe les dépendances manquantes, démarre les 6 services puis le client web dans le bon ordre, attend que chacun réponde et affiche tous les journaux dans le même terminal. **Ctrl+C arrête tout.** Ouvrir ensuite http://localhost:3000.

Options : `--capteur` ajoute les capteurs IoT simulés en continu (`npm run demarrer:capteur`), `--sans-installation` saute l'étape `npm install`.

### Avec Docker

```bash
docker compose up --build        # puis http://localhost:3000
```

## Plan de travail

| Étape | Où |
|---|---|
| 1. Périmètre fonctionnel | [docs/01-perimetre-fonctionnel.md](docs/01-perimetre-fonctionnel.md) |
| 2. Services et rôles | [docs/02-services-et-roles.md](docs/02-services-et-roles.md) |
| 3. Services | `services/soap-dossier-assurance`, `rest-portail-patient`, `graphql-tableau-bord`, `grpc-telemetrie` + `simulateurs/capteur-iot` |
| Partie A. Orchestration | `services/orchestrateur` |
| 4. API Gateway | `services/api-gateway` |
| 5. Client web | `client-web` |
| Partie B. Conteneurs | un `Dockerfile` par composant + `docker-compose.yml` ([docs/03](docs/03-architecture-et-deploiement.md)) |
| 6. Tests et documentation | `npm test`, `npm run test:e2e` ([docs/04-tests.md](docs/04-tests.md)) ; contrats dans `contracts/` |

## Contrats

| Service | Contrat |
|---|---|
| SOAP | [contracts/wsdl/dossier-patient.wsdl](contracts/wsdl/dossier-patient.wsdl) |
| REST | [contracts/openapi/portail-patient.yaml](contracts/openapi/portail-patient.yaml) |
| GraphQL | [contracts/graphql/tableau-bord.graphql](contracts/graphql/tableau-bord.graphql) |
| gRPC | [contracts/proto/telemetrie.proto](contracts/proto/telemetrie.proto) |

## Ports

3000 client web · 8000 gateway · 8001 SOAP · 8002 REST · 8003 GraphQL · 8004 orchestrateur · 50051 gRPC
