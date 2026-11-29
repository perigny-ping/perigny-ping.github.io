// Barème officiel FFTT 2026/2027 (échange de points entre deux joueurs, coefficient 1).
// Source : règlements généraux FFTT, tableau « traitement des résultats ».
//
// Utilisation : bareme(ecart, victoire) où ecart = points adversaire − points joueur.
// « Normale » quand le joueur est mieux classé (écart ≤ 0), « anormale » sinon.

const BORNES = [24, 49, 99, 149, 199, 299, 399, 499, Infinity];

const VICTOIRE_NORMALE = [6, 5.5, 5, 4, 3, 2, 1, 0.5, 0];
const DEFAITE_NORMALE = [-5, -4.5, -4, -3, -2, -1, -0.5, 0, 0];
const VICTOIRE_ANORMALE = [6, 7, 8, 10, 13, 17, 22, 28, 40];
const DEFAITE_ANORMALE = [-5, -6, -7, -8, -10, -12.5, -16, -20, -29];

export function bareme(ecart, victoire) {
  const e = Math.abs(ecart);
  let i = BORNES.findIndex((b) => e <= b);
  if (i < 0) i = BORNES.length - 1;
  if (victoire) return ecart > 0 ? VICTOIRE_ANORMALE[i] : VICTOIRE_NORMALE[i];
  return ecart > 0 ? DEFAITE_NORMALE[i] : DEFAITE_ANORMALE[i];
}

// Points estimés d'un match, arrondis au dixième, coefficient de l'épreuve inclus.
export function pointsEstimes(ecart, victoire, coef = 1) {
  return Math.round(bareme(ecart, victoire) * coef * 10) / 10;
}
