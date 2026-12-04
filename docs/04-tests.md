# Étape 6 : tests

## Tests unitaires et d'intégration (sans Docker, sans autre service)

```bash
npm run install:all
npm test
```

| Service | Ce qui est vérifié | Tests |
|---|---|---|
| SOAP | taux APCI à 100 %, taux de base, couverture suspendue (faute `DROITS_FERMES`), cotation et montants d'une feuille, historique, dossier patient, comparaison de garanties | 6 |
| REST | CRUD complet d'un rendez-vous, conflit 409, validation 400, 404, urgences (ambulance, rendez-vous d'urgence) | 3 |
| GraphQL | filtres, fiche d'intervention (passage en CRITIQUE, clôture), dégradation propre si la télémétrie est arrêtée | 3 |
| gRPC | seuils de détection, chute, rejet d'un patient inconnu, anti-rafale, acquittement | 5 |
| Orchestrateur | ordre des appels pour une chute et pour une tachycardie, droits fermés (feuille ignorée), étape en échec, alerte traitée une seule fois | 3 |

L'orchestrateur est testé avec des services simulés (injection de dépendances), donc sans réseau.

## Tests de bout en bout (plateforme démarrée)

```bash
docker compose up --build -d
npm run test:e2e                    # GATEWAY_URL=http://localhost:8000 par défaut
```

Tout passe par la gateway, comme le client web : santé des 5 services, CRUD REST, SOAP en façade JSON et en XML brut, dossier patient et comparaison de garanties, GraphQL consolidé, acquittement d'une alerte, **workflow complet de la Partie A** (vérifie les 5 étapes et retrouve l'alerte dans GraphQL et dans l'historique SOAP), flux SSE.

## Résultats obtenus

- 20 tests unitaires et d'intégration : tous réussis.
- 8 tests de bout en bout : tous réussis, avec les services lancés comme dans les images (`npm ci --omit=dev`, même arborescence `/app`).
- Client web vérifié dans un navigateur : réservation d'un rendez-vous, comparaison de garanties, simulation et acquittement d'une alerte, workflow affiché, tableau de bord mis à jour.
- `docker compose config` est valide. Les images n'ont pas pu être construites dans l'environnement de développement (pas de démon Docker) : lancer `docker compose up --build` une première fois.

## Tests manuels conseillés

- **SoapUI** : importer `http://localhost:8001/soap/dossier-patient?wsdl`.
- **Postman** : importer `contracts/openapi/portail-patient.yaml` ; nouvelle requête gRPC avec `contracts/proto/telemetrie.proto`.
- **GraphiQL** : http://localhost:8003/graphql, par exemple :

```graphql
{ patient(id: "PAT-0005") { nomComplet niveauRisque derniereMesure { chuteDetectee } alertesRecentes { type severite } interventions { action referenceAction } } }
```
