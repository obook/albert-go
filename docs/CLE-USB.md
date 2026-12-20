# Albert Go sur clé USB

Albert Go démarre sans installation en mode kiosque depuis une clé USB, sous Linux et sous Windows ; une seule clé API suffit à tout un groupe pour se former à l'IA sans attendre. L'application embarque son serveur et Python : l'ordinateur n'a besoin que d'un accès à Internet.

<p align="center"><a href="https://github.com/obook/albert-go/releases/latest"><b>Télécharger la version autonome</b></a></p>

## Préparer la clé USB

Sur la page de téléchargement, prenez l'archive de votre système, décompressez-la et copiez le dossier obtenu sur la clé USB. Une même clé USB peut porter les deux versions : chacune lit le fichier `.env` posé à côté d'elle.

- Linux : archive `Albert-Go-...-linux.zip`, puis lancez `Albert-Go.AppImage` (au besoin, autorisez son exécution dans les propriétés du fichier). L'AppImage ne se lance pas depuis une clé formatée en FAT32 : formatez-la en exFAT, que Windows lit aussi.
- Windows : archive `Albert-Go-...-win64.zip`, clic droit, "Extraire tout", puis lancez `Albert-Go.exe`. Gardez le dossier entier. L'exécutable n'est pas signé : si Windows affiche "Windows a protégé votre ordinateur", cliquez sur "Informations complémentaires", puis sur "Exécuter quand même".

Sur un Mac à puce Apple, installez la version autonome sur l'ordinateur : décompressez l'archive `Albert-Go-...-macos-arm64.zip` et glissez Albert Go dans Applications. L'application n'est pas validée par Apple : autorisez-la dans Réglages Système, Confidentialité et sécurité.

## La clé API

Au premier lancement, Albert Go crée le fichier `.env` à côté de l'application. Ouvrez-le avec un éditeur de texte, collez votre clé après `ALBERT_API_KEY=`, puis enregistrez : la clé sert aussitôt. Sous Linux, Ctrl+H affiche ce fichier caché. Sur Mac, le menu Albert Go, "Ouvrir le fichier .env", l'ouvre.

Pour créer une clé, connectez-vous avec vos identifiants d'agent de l'État sur la [page d'Albert API](https://ia.numerique.gouv.fr/outils-ia/albert-api/).

## En formation : le kiosque

Avec `ALBERT_KIOSQUE=oui` dans le `.env` (ou `--kiosque` au lancement de l'AppImage), le poste du formateur ouvre une session avec sa clé API et les participants la rejoignent depuis leur navigateur avec un code, sans clé API. Sous Windows, le pare-feu peut bloquer les postes invités quand Albert Go tourne depuis une clé USB : lancé depuis une copie sur l'ordinateur, il déclenche en principe la demande d'autorisation.

[INTRANET.md](INTRANET.md#installation) décrit les autres réglages du `.env`, sauf `ALBERT_MISE_A_JOUR`. Après un changement du kiosque, du port ou de HTTPS, relancez l'application.

Mode d'emploi complet, aussi présent dans chaque archive : [documentation.pdf](documentation.pdf).
