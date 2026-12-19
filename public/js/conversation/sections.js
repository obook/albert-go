/*
 * conversation/sections.js
 * Liste "Changer" au-dessus de la saisie : section du document de Composition visée par la demande.
 *
 * La section se choisit dans la liste, en touchant son titre dans le document, ou seule
 * d'après la demande ("Exercice 2 : ...", "Fais le corrigé"). app.js lit la cible à l'envoi.
 * Les fonctions qui découpent le document sont dans albert/sections.js.
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Décembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/* Rang de la section visée, 'fin' pour un ajout en fin de document, null pour tout le document. */
let cibleActuelle = null;

/* Cible choisie dans la liste ou dans le document : la saisie ne la change plus. */
let cibleChoisie = false;

/* Message du document dont la liste montre les sections : un autre document remet la cible à null. */
let documentVise = null;

/**
 * Vise une section, la fin ou tout le document, et le montre dans la liste.
 *
 * @param {?number|string} valeur - Rang de la section, 'fin', ou null pour tout le document.
 */
function choisirCible(valeur) {
    cibleActuelle = valeur;
    $('cible').value = valeur === null ? '' : String(valeur);
}

/**
 * Refait la liste d'après la dernière version du document ; cachée s'il n'a pas de section.
 */
function afficherSections() {
    const enCours = Albert.OUTILS[outilActuel].documents ? conversation.findLast(m => m.role === 'assistant') : undefined;
    const sections = enCours ? Albert.sectionsDocument(enCours.content) : [];
    /* Même document (envoi, échec, réglage changé) : la cible reste. */
    if (enCours !== documentVise) {
        documentVise = enCours;
        cibleActuelle = null;
        cibleChoisie = false;
    }
    const noms = sections.map((section) => {
        const nom = Albert.nomComplet(section);
        return new Option(section.vide ? t('sections.a-remplir', { nom: nom }) : nom, section.rang);
    });
    $('cible').replaceChildren(new Option(t('sections.tout'), ''), ...noms, new Option(t('sections.fin'), 'fin'));
    $('choix-section').hidden = !sections.length;
    choisirCible(cibleActuelle);
    afficherEtatSections(sections);
}

/**
 * Sous la liste : sections encore à remplir et total des points, en erreur s'il n'est pas celui annoncé.
 *
 * @param {Object[]} sections - Sections du document (Albert.sectionsDocument).
 */
function afficherEtatSections(sections) {
    const vides = sections.filter(s => s.vide).length;
    const points = sections.length ? Albert.pointsDocument(documentVise.content) : null;
    const nombre = n => n.toLocaleString(I18n.langue);
    const textes = vides ? [tn('sections.vides', vides, { n: vides })] : [];
    if (points) {
        const somme = tn('sections.points', points.somme, { n: nombre(points.somme) });
        textes.push(points.annonce === null ? somme : t('sections.points-sur', { points: somme, total: nombre(points.annonce) }));
    }
    $('etat-sections').textContent = textes.join(' - ');
    $('etat-sections').hidden = !textes.length;
    $('etat-sections').classList.toggle('erreur', Boolean(points) && points.annonce !== null && points.somme !== points.annonce);
}

/**
 * Vise la section que la demande nomme, ou la fin pour un corrigé, tant que rien n'est choisi à la main.
 */
function viserSelonDemande() {
    if (cibleChoisie || $('choix-section').hidden) {
        return;
    }
    const question = $('saisie').value;
    const nommee = Albert.sectionNommee(question, Albert.sectionsDocument(documentVise.content));
    choisirCible(nommee === null && Albert.demandeCorrige(question, documentVise.content) ? 'fin' : nommee);
}

$('saisie').addEventListener('input', viserSelonDemande);

$('cible').addEventListener('change', () => {
    const valeur = $('cible').value;
    cibleChoisie = true;
    choisirCible(['', 'fin'].includes(valeur) ? valeur || null : Number(valeur));
});

/* Toucher un titre ## du document choisit sa section ; au clavier, la liste fait de même. */
$('fil').addEventListener('click', (e) => {
    const titre = e.target.closest('h2');
    /* Titre sélectionné à la souris pour le copier : ce n'est pas un choix. */
    if (!titre || $('choix-section').hidden || String(getSelection())) {
        return;
    }
    const titres = [...titre.closest('li').querySelectorAll('h2')];
    /* Un titre dans une citation ou souligné de tirets décale les rangs : ne rien choisir plutôt que la mauvaise section. */
    if (titre.closest('li') === $('fil').lastElementChild
        && titres.length === Albert.sectionsDocument(documentVise.content).length) {
        cibleChoisie = true;
        choisirCible(titres.indexOf(titre));
    }
});
