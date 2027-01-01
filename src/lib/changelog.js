import { load, save } from './store.js';

// Nouveautés affichées à l'ouverture. À CHAQUE mise en ligne visible : ajouter une entrée EN HAUT, avec un id + 1.
// teamOnly: 'qlik' = visible seulement par l'équipe qui a les thèmes Qlik.
export const CHANGELOG = [
  { id: 13, date: '1er janvier', title: 'Caméra : une pointe mieux placée 🎯', items: [
    'Elle prend aussi en photo les fléchettes sombres sur un secteur noir, qui passaient parfois inaperçues',
    'Une pointe plantée juste avant un secteur noir n\'est plus comptée dans ce secteur',
    'La caméra n\'invente presque plus de fléchettes à partir d\'un reste d\'image ou du rideau qui bouge',
    'Son pourcentage de réussite repart de zéro, pour mesurer cette nouvelle version',
  ] },
  { id: 12, date: '31 décembre', title: 'Mes autres jeux 🎮', items: [
    'Un bouton en bas des Réglages ouvre la page de mes autres jeux : quiz, petit bac, course sur la télé…',
  ] },
  { id: 11, date: '27 décembre', title: 'Caméra : un bandeau plus calme', items: [
    'Le bandeau caméra ne clignote plus en orange : après une coupure, la liaison se rouvre une bonne fois',
    'L\'aperçu ne clignote plus et garde sa taille quand le message change',
  ] },
  { id: 10, date: '27 décembre', title: 'Caméra : on chronomètre les ratés ⏱️', items: [
    'Les erreurs envoyées racontent maintenant quand chaque chose s\'est passée, pas seulement les images',
    'Quand la place des images est pleine, ce journal part quand même',
  ] },
  { id: 9, date: '23 décembre', title: 'La voix suit ton rythme 🗣️', items: [
    'Une nouvelle fléchette coupe l\'annonce en cours : tu n\'entends plus l\'ancienne combinaison',
    'Quand le finish n\'est plus possible, elle annonce ce qu\'il reste',
    'Avec la caméra, la ligne finish et la ligne caméra restent affichées toutes les deux, sans saut d\'écran',
  ] },
  { id: 8, date: '23 décembre', title: 'Caméra : petites corrections', items: [
    'Les images partent toutes seules à la fin de chaque leg, sans arrêter la caméra',
    'Tes fléchettes restent affichées en bas quand un finish est possible',
  ] },
  { id: 7, date: '23 décembre', title: 'La caméra lit bien mieux 🎯', items: [
    'Réglée sur de vraies photos : elle trouve la vraie pointe, même dans l\'ombre',
    'Elle mesure les anneaux de ta cible au lieu de supposer leur taille',
    'Les images des erreurs partent toutes seules, plus besoin d\'envoyer le zip (à couper dans les Réglages)',
    'Au Shanghai et autres, « Raté » veut dire « ailleurs dans la cible » : ce n\'est plus compté comme une erreur',
  ] },
  { id: 5, date: '23 décembre', title: 'La caméra observe, toi tu saisis 📷', items: [
    'Pendant la bêta, tu saisis tes scores avec Cible ou Boutons et la caméra se compare à toi',
    'Le choix « Auto » la laisse compter toute seule',
    'Corrigé : la caméra restait bloquée après la première volée, et ratait les fléchettes lancées vite',
  ] },
  { id: 4, date: '23 décembre', title: 'Score à la caméra, en bêta 📷', items: [
    'Un deuxième téléphone sur trépied lit les fléchettes, et tu gardes la partie en main',
    'À activer dans les Réglages, puis choisis « Caméra » pendant une partie',
    'Une lecture douteuse s\'affiche en orange : touche-la pour corriger',
  ] },
  { id: 3, date: '14 décembre', title: 'Un peu de musique 🔔', items: [
    'Les thèmes de Noël ont leur petite musique, qui démarre au premier tap',
    'Pour la couper : le bouton ♪ en haut de l\'écran (ton choix est gardé)',
  ] },
  { id: 2, date: '14 décembre', title: "C'est Noël sur Oche 🎄", items: [
    'Deux thèmes : Noël et Noël sombre, avec guirlande, boules et neige qui tombe',
    'Une cible de Noël assortie',
    'Ce petit encart, qui te résume les nouveautés depuis ta dernière visite',
  ], looks: [['Noël clair', { theme: 'noel', board: 'noel' }], ['Noël sombre', { theme: 'noel-sombre', board: 'noel' }]] },
  { id: 1, date: '14 décembre', title: 'Thèmes Qlik', teamOnly: 'qlik', items: [
    'Deux thèmes Qlik, clair et sombre, et une cible assortie (Réglages)',
  ] },
];

const LATEST = CHANGELOG[0].id;

// Au démarrage : un tout nouveau joueur n'a rien « manqué »
export function initSeen() {
  if (load('seenNews', null) === null && !load('team', null) && !load('code', null)) save('seenNews', LATEST);
}

// Tout ce qui est paru depuis la dernière fois, le plus récent d'abord
export const unseenNews = (isQlikTeam) => CHANGELOG.filter((e) => e.id > load('seenNews', 0) && (e.teamOnly !== 'qlik' || isQlikTeam));

export const markNewsSeen = () => save('seenNews', LATEST);
