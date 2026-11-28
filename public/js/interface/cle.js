/*
 * cle.js
 * Écran de la clé, en ligne ou sur un serveur sans clé dans son .env : vérification
 * auprès d'Albert, enregistrement, puis le chat. Sinon l'écran ne s'affiche pas (Albert.pret).
 *
 * Une clé refusée n'est jamais enregistrée. La clé déjà enregistrée est
 * revérifiée au démarrage par chargerModeles (reglages.js).
 *
 * Projet : Albert Go, https://github.com/obook/albert-go
 * Auteur : O. Booklage
 * Date : Septembre 2026
 * Licence : GPL-3.0-or-later
 */
'use strict';

/**
 * Vérifie la clé saisie auprès d'Albert. Acceptée, elle est enregistrée et
 * le chat s'ouvre ; refusée ou non vérifiée, la boîte se ferme et l'accueil dit pourquoi.
 *
 * @returns {Promise<void>}
 */
async function validerCle() {
    const cle = $('cle').value.trim();
    const bouton = $('form-cle').querySelector('button[type="submit"]');
    bouton.disabled = true;
    /* Points animés à la place des points de suspension, que garde le bouton du kiosque. */
    messageCle(t('cle.verification').replace(/\.+$/, ''), false);
    const points = document.createElement('span');
    points.className = 'points';
    points.append(document.createElement('span'), document.createElement('span'), document.createElement('span'));
    $('message-cle').append(points);
    try {
        /* Espace, accent ou retour à la ligne : fetch refuse l'en-tête, et l'échec passerait pour une panne. */
        if (/[^\x21-\x7e]/.test(cle)) {
            throw new Error(t('erreur.cle-format'));
        }
        const liste = await Albert.modeles(cle);
        /* Réponse sans modèles : n8n a répondu sans passer par Albert, la clé n'est pas vérifiée. */
        if (!liste.length) {
            throw new Error(Albert.texte('erreur.relais-hs'));
        }
        modelesDispo = liste;
        afficherModeles();
    } catch (err) {
        const echec = messageEchec(err);
        /* Copie hors de l'adresse officielle : la boîte reste, avec le lien vers la bonne. */
        if (echec.lien) {
            messageCle(echec.texte, true, echec.lien);
        } else {
            messageCle('', false);
            $('dialogue-cle').close();
            /* Sur l'accueil et non en toast : un toast disparaît avant d'être lu. Délai dépassé : c'est le relais qui se tait. */
            $('echec-cle').textContent = err.name === 'TimeoutError' ? Albert.texte('erreur.relais-hs') : echec.texte;
        }
        return;
    } finally {
        bouton.disabled = false;
    }
    /* Cible pleine : le réglage n'a pas bougé, la case doit le dire. */
    if (!changerPartage(!$('partage-accueil').checked)) {
        $('partage-accueil').checked = !partage;
        toast(t('toast.partage-impossible'));
    }
    messageCle('', false);
    $('cle').value = '';
    /* Retiré le 28/11/2026 : la clé était écrite en clair.
    Albert.cle = cle;
    ecrire('cle', cle);
    */
    if (!await Coffre.enregistrerCle(cle)) {
        /* Ouvert avant la boîte de bienvenue, le message resterait sous son fond. */
        $('bienvenue-cle').addEventListener('close', () => toast(t('toast.cle-non-conservee')), { once: true });
    }
    afficherReglages();
    /* Ferme aussi la boîte. */
    afficher();
    placerVolet();
    $('bienvenue-cle').showModal();
}

$('form-cle').addEventListener('submit', (e) => {
    e.preventDefault();
    validerCle();
});

/* La boîte de saisie s'ouvre depuis l'accueil et se ferme après la vérification. */
$('ouvrir-cle').addEventListener('click', () => {
    $('echec-cle').textContent = '';
    $('dialogue-cle').showModal();
    $('cle').focus();
});

$('annuler-cle').addEventListener('click', () => {
    $('dialogue-cle').close();
});
