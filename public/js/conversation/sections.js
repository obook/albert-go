/*
 * conversation/sections.js
 * Section du document d'Imprimerie visée par la prochaine demande.
 *
 * app.js lit la cible à l'envoi. Les fonctions qui découpent le document sont dans
 * albert/sections.js.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/* Rang de la section visée, 'fin' pour un ajout en fin de document, null pour tout le document. */
let cible = null;
