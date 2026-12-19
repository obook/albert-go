# Feuille de route

Ce qui reste à faire, du plus simple au plus long. Le détail des failles est dans [SECURITE.md](docs/SECURITE.md).

## Sécurité

- [ ] **I13** : passer à Mermaid 12.2.0, qui embarque sa propre copie de KaTeX (KaTeX 0.18.11 fait le 26/10/2026). Mermaid 12 exige Safari 17.4 et change l'allure des diagrammes (`layout: 'dagre'` pour garder l'ancienne) : vérifier d'abord la version des iPad des élèves (Réglages > Général > Informations > Version d'iPadOS, 17.4 au moins).
- [ ] albert-atelier : passer aussi KaTeX de 0.16.47 à 0.18.11, même avis (GHSA-238p-pmpm-9mq7).
- [ ] **E1** : demander aux administrateurs n8n une limite de débit par adresse IP sur le relais.
- [ ] **E3, E5** : signaler à l'équipe de la Forge les en-têtes de sécurité manquants sur Pages.
- [x] Version en ligne : clé chiffrée par une clé non exportable du navigateur (28/11/2026). Phrase de passe écartée : saisie à chaque ouverture, gain limité à la copie du profil.
- [x] Relire `SECURITE.md` depuis le compteur d'appels : certaines lignes disent encore que le relais ne garde rien.

## Outils du modèle

- [ ] Tester avec un vrai modèle : outils locaux (groupes, statistiques, compteur), jours ouvrés, services de l'État, courbes (dont l'exemple à trois courbes de l'accueil), calcul formel (Giac).
- [ ] Calcul formel : essayer le chargement de Giac sur iPad (19 Mo, 256 Mo de mémoire réservés au démarrage).
- [ ] Calcul formel dans albert-atelier : son outil calcul est en Python, côté serveur, sans Giac. SymPy, déjà en option dans le projet, est le moteur naturel ; le tableau de variations y reste à construire. Reprendre aussi les libellés "Calculatrice scientifique" et "Générateur aléatoire".
- [ ] API ouvertes à étudier : Tabular API de data.gouv.fr (lire les lignes d'un fichier publié), géocodage inverse et itinéraire de l'IGN, Géorisques.
- [ ] Légifrance et Judilibre : il faut des identifiants PISTE et une route n8n, car la clé ne peut pas rester dans le navigateur.
- [ ] Wiktionnaire et autres services externes : en réflexion, car les mots cherchés partent chez un tiers.
- [ ] Images : Albert écrit parfois "Les sources fournies ne donnent aucune information" en parlant des résultats d'`image_commons`. La règle "Sources" de `discuter.txt`, faite pour la Bibliothèque, s'applique à tort aux résultats des outils (vu le 11/11/2026). Non reproduit le même jour sur 42 réponses de Large (images simulées, pertinentes ou non) : à son retour, noter la question et les sources cochées.
- [x] Tableurs : la ligne "Albert n'a pas lu le tableur" ne s'affiche plus pour un chiffre sans rapport avec le tableur (19/12/2026, `Tableur.concerne`). Elle compare des mots : une question tournée autrement peut lui échapper.
- [ ] Numéros d'aide : Large donne encore le 3919 à un homme frappé dans son couple, 2 fois sur 3 (19/12/2026), au lieu du 116 006. Medium donne le bon numéro. Avant de publier une autre formulation, lancer `node outils/essais.js detresse` avec les deux modèles : deux essais ont fait donner les numéros du couple à un élève, dont un sans le 119.
- [ ] Le banc `outils/essais.js` ne teste que la consigne en français : ajouter l'anglais, l'espagnol et l'allemand.
- [ ] Relecture du 19/12/2026, points mineurs (note Obsidian "relecture-ponytail-qualite-revue") : description d'un tableur recalculée à chaque clic, tri des sources sans skills ni tableurs écrit trois fois, grands nombres arrondis sans le dire, 2^64 et 20! rendus approchés, Ctrl+P hors de la discussion (à vérifier), fichiers du tableur trop longs.

## Documents et exports

- [ ] PDF illisible sur iPad, relevé le 14/10/2026 : `getTextContent` de pdf.js parcourt un flux par `for await`, que WebKit ne sait pas faire, donc aucun navigateur de l'iPad. `lirePdf` lit maintenant le flux à la main (`tests/pdf.test.js`). Reste à le confirmer sur l'iPad, puis à retirer l'erreur de pdf.js recopiée entre parenthèses après "Document illisible" (`lireContenu`, `piece-jointe.js`).
- [x] Imprimerie par sections (19/12/2026) : un devoir commence par son squelette, puis chaque demande change une section, choisie dans la liste "Changer". 160 essais justes sur 160 avec Medium et Large pour remplir, retoucher, ajouter le corrigé ou changer tout le document.
- [ ] Composition : avec Large, un compte rendu sans informations a parfois des parties nommées "Partie 1" et une phrase avant le titre (20/12/2026). Medium n'a pas ce défaut.
- [ ] Le banc `outils/essais.js` n'envoie ni les outils ni les rappels que la page ajoute à la question : des défauts ne se voient que dans la page (20/12/2026). Lui faire envoyer les mêmes messages.
- [ ] Composition : mise en page d'un sujet (en-tête, pied de page, points à droite, annexe sur sa page, corrigé dans un autre fichier), en Word et LibreOffice d'abord.
- [ ] Composition : essayer un long document avec un vrai modèle. Le rendu du document entier n'est vérifié que sur un sujet court, avec Small et Medium.
- [ ] Ouvrir un .docx et un .odt produits dans Microsoft Word : seul LibreOffice a servi aux essais.
- [ ] Modèle de l'utilisateur : son propre .odt, avec son en-tête et une balise `{contenu}` où Albert Go insère le document, sur le principe d'odtPHP.
- [ ] Stockage : passer à IndexedDB (directement ou avec Dexie) ou à OPFS si le quota du localStorage gêne ou pour garder images et PDF avec les conversations. OPFS n'écrit hors d'un worker que depuis Safari 26.
- [ ] Mineurs connus : un élément de liste qui commence par un bloc de code ou une image perd son numéro dans le fichier exporté ; le refus d'un fichier ne dit pas lequel ; les grands opérateurs d'une équation Word ne grandissent pas avec leur contenu.

## Bibliothèque

- [x] Fiche de lecture de chaque source : à son dépôt, un court résumé, ses thèmes clés et quelques questions à lui poser, cliquables. Fait le 10/11/2026, ouvert par le nom de la source.
- [x] Fiche de lecture : coût mesuré le 10/11/2026, celui d'une question posée avec la source cochée. 50 pages (35 000 caractères) : 11 000 jetons, 2 s avec Small, 15 s avec Large. 150 000 caractères avec Large : 46 000 jetons, 10 s. S'il gêne, ne le rédiger qu'à la première ouverture, comme le fait déjà le repli.
- [ ] Fiche de lecture : l'essayer sur iPad (boîte, tiroir de la bibliothèque, question placée dans la saisie) et dans la version en ligne, par le relais n8n.
- [x] Fiche de lecture : un bouton "Refaire la fiche", si elle déçoit ou après un changement de langue. Elle reste dans la langue de l'interface au moment du dépôt. Température 0,7, sinon la fiche refaite est presque la même.
- [x] Fiche de lecture : un échec au dépôt ne se voit pas (le nom cesse de pulser). Gardé ainsi : le repli à l'ouverture le rattrape, et une erreur sur une action non demandée ferait du bruit.
- [ ] Supports en un clic à partir des sources cochées : fiche de révision, FAQ, chronologie, quiz, cartes mémoire et carte mentale (Mermaid). Les proposer aussi dans la boîte de la fiche de lecture, pour cette seule source.
- [x] Notes : épingler une réponse dans la bibliothèque, puis la cocher comme une source. Fait le 10/11/2026 : bouton sous la réponse, note non cochée, fiche de lecture rédigée à l'ouverture.
- [x] Citations (21/11/2026) : en Discussion, les sources partent en passages numérotés ; la réponse affiche la page citée, (p. 8) ou (p. 4 à 6), qui ouvre le ou les passages sous la réponse. Titres et pages des PDF écrits au dépôt : redéposer les anciens PDF. Programme de cycle 4 avec Large : 10 réponses justes sur 10. Pas de surlignage.
- [x] Titres des PDF vérifiés sur les 37 BO (21/11/2026) : en-têtes et pieds de page retirés, texte en colonnes plus pris pour des titres.
- [x] Texte collé comme source, fait le 10/11/2026.
- [ ] Autres sources que les fichiers : page web par son adresse (le navigateur ne peut pas la lire seul : passer par le relais), transcription d'une vidéo.
- [ ] Composition et grosses sources : pas de RAG automatique (avis du 24/11/2026). Une demande de Composition ("mets au présent") ne ressemble à aucun passage, et chaque version réécrit tout le document : des passages qui changent d'une version à l'autre feraient perdre des faits sans le dire. L'aide renvoie vers Discussion, puis Ajouter à la bibliothèque. Si ça ne suffit pas : une action qui condense une grosse source par morceaux et range le résultat comme nouvelle source. En dernier recours, un RAG à cocher, avec les mêmes passages d'une version à l'autre et leur liste sous la version.
- [ ] Carnets : plusieurs bibliothèques séparées, chacune avec ses sources, au lieu d'une seule filtrée par les cases.
- [ ] Résumé audio à deux voix, comme une émission de radio : dialogue écrit par le modèle à partir des sources, lu par la synthèse vocale du navigateur.
- [x] RAG dans le navigateur (21/11/2026) : au-delà du contexte, Discussion n'envoie que les passages des mots rares et les plus proches de la question (`/v1/embeddings`, vecteurs gardés dans IndexedDB). 37 BO : 2 383 passages indexés en 10 s. Écartée : les collections d'Albert, qui gardent les sources chez lui.
- [ ] RAG en ligne : flux n8n réimporté le 21/11/2026, la route `embeddings` répond (401 sans clé, comme `models`). Reste à poser une question avec une vraie clé sur des sources qui dépassent le contexte.
- [ ] Programmes officiels par la recherche d'Albert (`/v1/search`), après le filet de Composition et le rendu des seules parties modifiées. La collection publique `programmes-scolaires-fr` (n° 219446) répond en moins d'une seconde : 4 passages font environ 900 jetons, contre 18 450 pour le BO du cycle 4. Il faut filtrer par cycle, sinon une recherche de 3e rend du cycle 3 et du lycée : la page doit donc connaître le cycle et la discipline. Chercher le thème seul, pas la demande. Les sources des enseignants restent hors des collections. Non testé : filtre cycle et discipline, passage par le relais n8n, effet sur un devoir, durée de vie de la collection (compte tiers).
- [ ] RAG : le texte des sources reste dans le localStorage. WebKit y accepte 5,2 millions de caractères (mesuré le 21/11/2026), les 37 BO en font 1,6 million. Chrome et Firefox non mesurés. Passer à IndexedDB seulement si la bibliothèque se remplit.
- [ ] Sources contradictoires : avec les 37 BO, le modèle a pris le cosinus en 4e dans les attendus de fin de 4e (antérieurs au programme, date à vérifier), contre la 3e dans le programme de 2026. Dater les sources, ou ne cocher que les textes en vigueur.

## Serveur

- [ ] Niveau et matière (MR 2 du plan de fusion avec l'atelier) : choix dans le volet, consigne du serveur avec les extraits des programmes du BO dans `programmes/`.
- [x] llm-proxy : inutile, `regulation.py` gère déjà le quota. À revoir si d'autres outils partagent le compte Albert sur radio-host.
- [ ] Régulation : lire les limites de chaque modèle dans `/v1/limits` au lieu de la table `RPM_PAR_MODELE` de `regulation.py`.

## Relais n8n et API Albert

- [ ] Longues réponses en ligne : l'hébergeur de l'instance n8n (Scalingo) couperait une requête restée sans réponse au-delà de 30 à 60 s (non vérifié). Le relais attend 120 s. Poser depuis Pages une question à longue réponse. Si la coupure se confirme : la page dépose la demande, n8n interroge Albert en arrière-plan et garde la réponse dans une Data table, la page la relève par appels de moins de 30 s.
- [ ] Consommation : ajouter au relais les routes `me/usage` (consommation jour par jour) et `limits` (limites par modèle et reste), puis les afficher dans Réglages. Noms des routes à confirmer dans la spécification d'Albert.
- [ ] Consigner dans `docs/` les écarts vérifiés entre l'API Albert et celle d'OpenAI (champs refusés, valeurs par défaut, limites), chacun avec sa date de vérification.

## Réglages du modèle

Paramètres de l'API standard d'OpenAI, déclarés par Albert (spécification 0.8.0, lue le 25/10/2026). Tous acceptés par Albert, essayés par le relais le 26/10/2026 avec Medium et Large.

- [ ] `logprobs` et `top_logprobs` : montrer, quand on touche un mot (les élèves sont sur iPad : pas de survol), les autres mots possibles et leur probabilité. Avec Large, la liste commence par les tokens de sa réflexion, à sauter.
- [ ] `seed` : rejouer la même réponse avec la même graine. Albert ne promet qu'un "best effort", mais le texte est revenu identique deux fois sur les deux modèles.
- [ ] `n` : plusieurs réponses côte à côte, pour voir l'effet de la température. Chaque réponse compte dans le quota.
- [ ] `frequency_penalty` et `presence_penalty` (-2 à 2) : comparer les deux. Une valeur négative devrait faire répéter le modèle.
- [ ] `max_completion_tokens` : couper la réponse, pour montrer les tokens et la raison d'arrêt `length`. Avec Large, la coupure tombe dans la réflexion : réponse vide.
- [ ] `stop` : arrêter la réponse sur une séquence choisie. Même limite avec Large.
- [ ] `top_p` : un second filtre à côté du curseur `top_k`, qui garde les mots les plus probables jusqu'à p % de probabilité cumulée.
- [x] Vérifier que le relais n8n transmet ces paramètres à Albert.

## Compétences

Mesure du 11/11/2026 avec Large, 6 questions x 3, sans outils : les réponses sont relues pour chaque défaut.

- [ ] Style direct : les tirets longs remontent (6 contre 3 avec Écriture soignée seule) et la virgule décimale tombe (3 contre 14). Lire les réponses pour savoir pourquoi, puis corriger `style-direct.txt`.
- [ ] Sans redite : mesurer son effet sur un document de Composition construit par ajouts, avec et sans la compétence.
- [ ] Compétence personnalisée : une boîte de saisie dans Réglages, Compétences, où l'utilisateur écrit sa propre règle. Albert la suit à chaque réponse, comme les autres compétences.

## Interface

- [ ] Script perdu au lancement : sur le Pixel 8, `rendu/images.js` et `rendu/export.js` n'étaient pas arrivés (10/11/2026), plus d'images ni d'exports. La page se recharge maintenant d'elle-même, mais la cause reste inconnue. Si ça revient, lire l'état par adb et CDP avant de recharger (note Obsidian "debogage-pixel8").
- [ ] Accessibilité : passer axe-core (WCAG 2.1 AA) dans les tests Playwright, en thème clair et en thème sombre. Premier pas vers un audit RGAA.
- [x] Grand écran : le titre de la conversation dans le bouton du volet, comme sur L'Assistant de la DINUM. Fait le 14/10/2026, dans l'en-tête à côté du bouton.

## À surveiller

- Albert n'annonce plus quels modèles lisent les images (type `text-generation` pour tous depuis OpenGateLLM 0.9.0). albert-go lit déjà `input_modalities` si Albert le fournit ; sinon la liste `MODELES` décide. Quand [OpenGateLLM #641](https://github.com/etalab-ia/OpenGateLLM/issues/641) sera livré, vérifier le nom du champ et alléger `MODELES`.

- Une conversation Rédac (devenu Courrier) réaffichée en fil Trad après un rechargement forcé, vue une fois. Si elle revient, lancer dans la console du même onglet, avant de le fermer :

  ```js
  [sessionStorage, localStorage].map(s => JSON.parse(s.getItem('albert-go.conversations') || '[]').map(c => [c.id, c.outil, c.titre.slice(0, 30)])).concat([sessionStorage.getItem('albert-go.conversation-courante')])
  ```

## Raccourcis assumés

Marqués `ponytail:` dans le code, chacun avec ce qui déclencherait une version plus complète.
