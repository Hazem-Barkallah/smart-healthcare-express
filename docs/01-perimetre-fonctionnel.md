# Étape 1 : périmètre fonctionnel

## Contexte

Un hôpital connecté suit à domicile des patients chroniques équipés d'objets connectés (holter, oxymètre, tensiomètre, bracelet anti-chute). La plateforme relie quatre systèmes hétérogènes et un processus métier central : **la prise en charge automatisée d'une alerte médicale à domicile**.

## Acteurs

| Acteur | Ce qu'il fait |
|---|---|
| Patient | Consulte son profil, ses ordonnances et sa couverture CNAM ; prend, déplace ou annule un rendez-vous |
| Médecin | Suit ses patients sur le tableau de bord (risque, constantes, alertes, traitement), clôture les interventions |
| CNAM (simulée) | Indique les droits et le taux de remboursement, certifie les feuilles de soins |
| Capteur IoT (script) | Envoie les constantes vitales en continu |
| Orchestrateur | Enchaîne automatiquement les services quand une alerte critique arrive |

## Fonctionnalités retenues (version allégée)

| Domaine | Fonctionnalités |
|---|---|
| Assurance (SOAP) | Vérifier les droits CNAM ; émettre une feuille de soins certifiée ; consulter l'historique ; consulter le dossier patient institutionnel ; comparer les garanties de deux prises en charge |
| Portail patient (REST) | Profil (lecture, mise à jour du téléphone et de l'adresse) ; ordonnances ; créneaux ; CRUD des rendez-vous ; urgences (ambulance, rendez-vous d'urgence) |
| Tableau de bord (GraphQL) | Dossier consolidé en une requête ; filtrage par service, pathologie, risque ; fiches d'intervention |
| Télémétrie (gRPC) | Flux de mesures ; détection de seuils ; flux d'alertes ; consultation des mesures et alertes ; acquittement d'une alerte par un soignant |

**Hors périmètre** : comptes utilisateurs et authentification, base de données (données en mémoire, remises à zéro au redémarrage), normes HL7/FHIR, vraie connexion CNAM. Les valeurs médicales et tarifaires sont fictives.

## Données communes

Le dossier `shared/` définit une seule fois les 5 patients (`PAT-0001` à `PAT-0005`) et les 5 médecins (`MED-001` à `MED-005`) utilisés par tous les services.

| Patient | Service | Risque | CNAM | Crise simulée |
|---|---|---|---|---|
| PAT-0001 Ahmed Ben Salah | Cardiologie | Élevé | Active, APCI-08 (100 %) | Tachycardie |
| PAT-0002 Fatma Trabelsi | Endocrinologie | Moyen | Active, APCI-05 | Hypertension |
| PAT-0003 Youssef Gharbi | Pneumologie | Élevé | Active, sans APCI (80 %) | Désaturation |
| PAT-0004 Salma Haddad | Pneumologie | Faible | **Suspendue** (droits fermés) | Désaturation légère |
| PAT-0005 Karim Jebali | Gériatrie | Élevé | Active, APCI-17 | Chute |

## Règles métier

- **CNAM** : droits ouverts si la couverture est active. Prix d'un acte = valeur de la lettre-clé × coefficient (ex. ECG = `K 10` = 25 TND). Taux de 80 % ou 50 % selon l'acte, 100 % si le patient a une APCI.
- **Seuils d'alerte** : FC > 130 ou < 40, SpO2 < 88 %, TA systolique > 180, chute = **CRITIQUE** ; FC > 110, SpO2 < 92 %, température > 39,5 °C = **AVERTISSEMENT**. Une même alerte n'est pas répétée pendant 30 s, sauf si elle s'aggrave.
- **Rendez-vous** : créneaux de 30 min sur 5 jours (9h-12h, Urgences 8h-20h). Un créneau pris n'est plus proposé ; annuler ou déplacer libère l'ancien.

## Processus métier (Partie A)

1. Le capteur envoie une mesure critique → le service **gRPC** émet une alerte.
2. L'orchestrateur vérifie la couverture du patient (**SOAP** `verifierDroitsCNAM`).
3. Il envoie une ambulance (chute, désaturation, bradycardie) ou réserve un rendez-vous d'urgence (autres cas) (**REST**).
4. Si les droits sont ouverts, il fait émettre la feuille de soins (**SOAP** `emettreFeuilleDeSoins`).
5. Il publie la fiche d'intervention sur le tableau de bord (**GraphQL** `creerFicheIntervention`), et le patient passe en risque CRITIQUE.
