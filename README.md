# Albert Go

![Licence](badges/licence.svg)
[![Version](badges/version.svg)](https://github.com/obook/albert-go/releases)
![IA](badges/ia.svg)
[![Web](badges/web.svg)](https://obook.github.io/albert-go/)
![Linux](badges/linux.svg)
![Windows](badges/windows.svg)
![macOS](badges/macos.svg)

Chatbot pour [Albert](https://ia.numerique.gouv.fr/outils-ia/albert-api/), l'IA de l'État portée par la DINUM, destiné aux agents publics et à l'éducation. Sur une clé USB, il démarre sans installation. Ses outils calculent, lisent les tableurs et cherchent sur le web et dans les données de l'État ; des compétences ajoutées à la bibliothèque lui donnent vos règles.

> [!IMPORTANT]
> **Utilisez Albert Go en ligne** → [obook.github.io/albert-go](https://obook.github.io/albert-go/)
>
>
> <p align="center"><a href="https://obook.github.io/albert-go/"><img src="media/qrcode.svg" width="120" alt="QR code de la version en ligne"></a></p>
>
><p align="center"><img src="media/albert-go.png" width="500" alt="Albert Go : une réponse d'Albert avec le schéma du parcours d'une loi et une photo du palais de l'Élysée"></p>
> <p align="center"><i>sur téléphone ou tablette, ajoutez-le à votre marque-pages !</i></p>

## Utiliser Albert Go

<p align="center">
<a href="docs/CLE-USB.md"><img src="media/bouton-cle-usb.svg" alt="Clé USB : formation à l'IA en groupe"></a>
<a href="docs/EN-LIGNE.md"><img src="media/bouton-en-ligne.svg" alt="En ligne : rien à installer"></a>
<a href="docs/INTRANET.md"><img src="media/bouton-intranet.svg" alt="Serveur intranet : pour un établissement"></a>
</p>

- Clé USB : Albert Go démarre sans installation en mode kiosque ; une seule clé API suffit à tout un groupe pour se former à l'IA sans attendre.
- En ligne : rien à installer ni à héberger ; chacun ouvre la page avec sa propre clé API, que son navigateur garde, sur un site externe (GitHub Pages ou ForgeÉdu).
- Serveur intranet : un poste du réseau (PC, Raspberry Pi, etc.) sert tout l'établissement ; il garde une clé API commune ou, en mode kiosque, demande un accès par clé individuelle.

Le mode d'emploi est dans la notice : [docs/documentation.pdf](docs/documentation.pdf) (installation, discussion, Composition, outils, kiosque, dépannage).

## Fonctionnement

Sur un serveur, la page passe par lui : il ajoute la clé et relaie la requête vers Albert. Sur Pages, sans le `serveur.js` qu'écrit le serveur, la page envoie la clé de l'utilisateur au relais n8n (`public/js/albert.js`).

```
Serveur :  Navigateur -> serveur d'Albert Go -> API Albert
En ligne : Navigateur -> relais n8n -> API Albert
```

- `serveur/` : le serveur Python (relais, configuration, régulation du débit par modèle), repris de L'Atelier d'Albert.
- `public/` : la page (HTML, CSS, JavaScript), servie par le serveur ou publiée sur Pages, avec les bibliothèques embarquées dans `public/vendor/`.
- `public/pages/` : menus et boîtes de dialogue, un fichier par élément. `public/js/socle/chargement.js` les place dans `index.html`, puis charge les scripts dans l'ordre.
- `public/js/albert.js` et `public/js/albert/` : le client de l'API Albert.
- `public/js/socle/` : stockage, thème, langue et version, utilisés par tous les autres scripts.
- `public/js/interface/` : écrans, menu, réglages et saisie de la clé.
- `public/js/conversation/` : envoi des questions, réponses, historique et lecture à voix haute. `app.js`, chargé en dernier, lance l'application.
- `public/js/bibliotheque/` : documents déposés et fichiers joints.
- `public/js/modules/` : modules du menu (Discuter, Reformuler, Rédiger...).
- `public/js/kiosque/` : page de connexion du kiosque et mode partagé.
- `public/js/rendu/` : le rendu des réponses (schémas, courbes, images) et leur export : `export.js` parcourt la réponse affichée, `docx.js` et `odt.js` écrivent le fichier.
- `public/js/tools/` : les outils proposés au modèle (calculs, tableurs, jours ouvrés, recherche web, images de Commons, services de l'État).
- `n8n/albert-proxy.json` : le relais n8n de la version en ligne, installation dans `n8n/README.md`.

Albert Go est un harnais agentique limité : dans Discussion, le modèle choisit un outil, la page l'exécute et lui rend le résultat, deux tours au plus (`public/js/tools/recherche/outils-modele.js`). Les outils, activés dans Réglages, lisent ou calculent sans rien modifier.

## Développement

```bash
./local.sh     # lance le serveur sur http://localhost:8913 et ouvre le navigateur
python3 -m http.server 8642 -d public    # la version en ligne, sans serveur (origine acceptée par le relais n8n)
node --test    # tests de la page
.venv/bin/python -m pytest    # tests du serveur (.venv créé par local.sh)
node --test tests/webkit/*.webkit.js    # la page dans WebKit, le moteur de l'iPad (Playwright, voir tests/webkit/outils.js)
outils/images-lancement.sh    # refait les images de lancement iOS (nouvel écran : une ligne dans ECRANS)
```

GitHub lance ces tests à chaque pull request (`.github/workflows/tests.yml`). Un manque relevé sur un vrai iPad s'ajoute à `SAFARI_ANCIEN` dans `tests/webkit/outils.js` : le WebKit de Playwright est plus récent que Safari sur un iPad pas à jour.

### Versions autonomes

La CI fabrique les paquets sur un tag `vX.Y.Z` (jobs `paquet-linux`, `paquet-windows` et `paquet-mac`, ce dernier dans `macos.yml`). Avant le tag, changer `\version` dans `docs/documentation.tex` et recompiler le PDF (commande en tête du fichier) : la CI refuse une notice qui annonce une autre version. En local : `standalone/construire-linux.sh` fabrique l'AppImage et, sous Windows, `standalone\construire-windows.bat` le dossier et l'archive, tous deux dans `standalone/dist/`. Dans `standalone/`, `npm start` lance l'application depuis le dépôt.

### Traductions

- `public/js/langues/<langue>.js` : tout le texte visible, un fichier par langue, plus les phrases envoyées au modèle (demandes des outils, description de l'outil de recherche). Dans `index.html` et `public/pages/`, un texte porte `data-t`, `data-t-html` (texte avec un lien) ou `data-t-attr` (`aria-label`, `title`, `placeholder`...), relus par `I18n.appliquer()` (`public/js/socle/i18n.js`). `tests/i18n.test.js` vérifie qu'aucune langue n'oublie de clé.
- `public/prompts/<langue>/*.txt` : les consignes système, une par outil et par langue.

Ajouter une langue : un code dans `I18n.LANGUES`, son fichier `public/js/langues/<code>.js` chargé dans `index.html`, un dossier dans `public/prompts/`, sa table dans `Lecture.FORMULES`, son drapeau et son option dans `index.html` et le domaine Wikipédia dans la CSP.

## Sécurité

Audit, modèle de menaces et plan d'action : [docs/SECURITE.md](docs/SECURITE.md).

- Sur un serveur, la clé API reste dans le fichier `.env` : la page ne la voit jamais. En ligne, la clé saisie reste dans le navigateur et ne part que vers le relais n8n, qui ne l'enregistre pas.
- Conversations, documents et bibliothèque restent dans le navigateur, effacés à la fermeture de l'onglet sauf si l'utilisateur choisit de les garder.
- La page ne charge aucun script externe, limite ses connexions par une politique CSP et assainit le HTML des réponses d'Albert.

## Accessibilité

La page vise la conformité [RGAA](https://accessibilite.numerique.gouv.fr/), sans audit à ce jour : tout se fait au clavier et les lecteurs d'écran annoncent les nouveaux messages ; le texte garde un contraste d'au moins 4,5:1 dans les deux thèmes.

## Auteur

Olivier Booklage, [olivier.booklage@ac-bordeaux.fr](mailto:olivier.booklage@ac-bordeaux.fr)

Le serveur et le kiosque viennent de L'Atelier d'Albert, écrit par Romain P., Luce P.B. et Théossian S.D. (Trophées NSI 2026).

## Licences

| Composant | Licence |
|---|---|
| Albert Go | GPL 3.0 ou ultérieure, texte dans `LICENSE` ; le serveur reprend le code de L'Atelier d'Albert, écrit par Romain P., Luce P.B. et Théossian S.D. (Trophées NSI 2026) |
| [Marked](https://github.com/markedjs/marked), [KaTeX](https://katex.org/), [Mermaid](https://mermaid.js.org/), [Pico](https://picocss.com/), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | MIT |
| [PDF.js](https://mozilla.github.io/pdf.js/), [math.js](https://mathjs.org/) | Apache 2.0 |
| [highlight.js](https://highlightjs.org/) | BSD 3-Clause |
| [Giac](https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac_fr.html), le moteur de calcul formel de Xcas | GPL 3.0 ou ultérieure, texte dans `public/vendor/giac/LICENSE` |
| Icônes des titres des Réglages et des boîtes Empreinte et Obtenir Albert Go, de [Lucide](https://lucide.dev/) | ISC |
| Logos des éditeurs de modèles (`public/images/editeurs/`) | Marques de leurs éditeurs, reprises de la [page des modèles d'Albert API](https://ia.numerique.gouv.fr/outils-ia/albert-api/mod%C3%A8les/) |
| Logos des moteurs de recherche (`public/images/moteurs/`) | Marques de leurs éditeurs, reprises de leurs sites ; OpenAlex depuis [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:OpenAlex_logo_icon.svg) (MIT) ; Wiktionnaire depuis [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Wiktionary-logo.svg), par Smurrayinchester (CC BY-SA 3.0) |

Les sources de Giac sont sur le site de son auteur : [giac_stable.tgz](https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac/giac_stable.tgz).

Versions et provenance des bibliothèques : `public/vendor/README.md`.
