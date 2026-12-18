# Tests du skill mathématiques

Essais du 8 décembre 2026 par llm-proxy, avec la consigne de Discussion
d'albert-go, les compétences d'écriture, les outils locaux, Internet coupé et
une température de 0,2. Le skill était placé dans la consigne système.

## Appel de la calculatrice (Medium)

| Consigne donnée | Réponses avec calculatrice |
|---|---|
| "Vérifie tes résultats à la calculatrice avant de répondre" | 0 sur 28 |
| La même, en forçant l'outil (`tool_choice: required`) | 0 sur 6 |
| Le skill | 58 sur 58 |

Le skill demande de calculer avant d'écrire les propositions. La première
consigne demandait de vérifier après coup et Medium s'en passait.

À la question "Tu as vérifié ?", posée après un QCM écrit sans calculatrice,
Medium avec le skill l'a appelée 3 fois sur 4 et a répondu "non" la quatrième.

## Bonne réponse dans les QCM (Medium)

Avec la version actuelle du skill, 18 QCM de 6e sur les priorités opératoires
et le périmètre : les 90 lignes contiennent la bonne réponse.

Sans le skill, sur 6 QCM des mêmes sujets, Medium la donnait aussi dans les 30
lignes, en calculant de tête. Le skill fait appeler la calculatrice, mais ces
essais ne montrent pas qu'il réduit les erreurs.

## Comparaison des modèles

6 QCM par modèle, avec le skill.

| Modèle | Temps moyen | Calculs demandés par QCM | Défauts vus |
|---|---|---|---|
| Medium | 13 s | 5 ou plus | aucun |
| Large | 13 s | 2 au plus | solutions écrites au-dessus du tableau 2 fois sur 6 |
| Code | 18 s | 5 | 1 réponse sur 6 sans retour après 180 s, hors moyenne |
| Small | 3 s | 5 ou plus | au moins 4 lignes sans la bonne réponse |

Large demande un calcul à la fois et l'application n'accorde que deux tours
d'outils. Medium reste le meilleur choix sur ces sujets.

## Arrondis et nombres repris (Medium)

QCM de 6 questions, 6 essais par sujet, avant et après les règles sur les
arrondis et les valeurs. Les deux dernières lignes comptent des paires de
nombres sur les 6 QCM, constantes des formules comprises.

| Défaut | Avant | Après |
|---|---|---|
| Longueur de cercle arrondie sans le dire | 4 sur 4 | 0 sur 6 |
| Même nombre dans deux questions (périmètre / priorités) | 9 / 104 | 5 / 53 |
| Nombres à 1 près (périmètre / priorités) | 61 / 158 | 11 / 110 |

Sur les priorités opératoires, une vingtaine de nombres par QCM, la règle
réduit les reprises sans les supprimer.

## Limites

- La calculatrice ne vérifie que le calcul envoyé. Dans un essai, Medium a
  envoyé `2 * 8` pour le périmètre d'un carré de côté 8.
- Dans l'application, un QCM contenait une question mal posée sans bonne
  réponse. La règle sur les énoncés date de ce cas, qui n'a pas été reproduit.
- Une question sur le périmètre s'est réduite à `E = 4 × 3,5`, sans énoncé.
- Skill ajouté par la bibliothèque (09/12/2026, QCM de 6e, Medium) : envoyé
  comme un fichier, ses règles étaient lues comme du contenu. Il part
  maintenant avec la consigne. Questions sur le cercle sans arrondi demandé :
  2 sur 6 avant, 1 sur 11 après en Imprimerie, 0 sur 9 en Discussion. Trop peu
  d'essais pour conclure à un gain.
- Évaluation longue de 6e sur les périmètres et le cercle (09/12/2026, Medium,
  BO du cycle 3 et skill cochés, en alternance avec un témoin). La section QCM
  donnait un calcul nu en exemple, et Albert l'appliquait à $\pi$. Depuis la
  règle "un calcul pur a un résultat exact" et la ligne d'exemple sur le cercle :
  calculs nus avec $\pi$, 17 % des questions de QCM contre 31 % ; périmètres sans
  précision, 18 % contre 56 % ; 3 évaluations sans défaut sur 10 contre 0 sur 9.
- Aire du disque en 5e (skill seul, 5 essais) : la calculatrice marque ses
  valeurs approchées, aucun chiffre brut ; mais 13 questions de QCM sur 30
  restent des calculs nus avec $\pi$ ("$E = \pi \times 7^2$"), dont 5 disent la
  précision. Une règle reformulée avec un exemple sur l'aire n'a rien changé
  (13 sur 30, aucune avec la précision) : non retenue.
- Restent à tester : la racine carrée, Internet activé et les niveaux au-dessus
  de la 6e.

Relisez un QCM avant de le distribuer. Les scripts de mesure ne sont pas dans
le dépôt.
