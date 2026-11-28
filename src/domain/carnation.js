// Carnation : teint, cheveux, yeux et sous-ton déclarés par la personne (jamais devinés d'une photo).
// Ils ne changent pas le style (coupes, pièces) mais les couleurs et le contraste à porter près du visage.
// Règles pures et testées ; elles ajustent légèrement le classement, sans jamais imposer une tenue.
import { luminance, colorHex, deltaE } from './colors.js';

export const SKINS = [['light', 'Claire'], ['medium', 'Mate / olive'], ['dark', 'Foncée']];
export const HAIRS = [['blond', 'Blonds'], ['chestnut', 'Châtains'], ['brown', 'Bruns'], ['black', 'Noirs'], ['red', 'Roux'], ['grey', 'Gris / blancs']];
export const EYES = [['brown', 'Marron'], ['hazel', 'Noisette'], ['green', 'Verts'], ['blue', 'Bleus'], ['grey', 'Gris']];
export const UNDERTONES = [['', 'Je ne sais pas'], ['warm', 'Chaud (veines vertes, l\'or me va)'], ['cool', 'Froid (veines bleues, l\'argent me va)'], ['neutral', 'Neutre (les deux)']];

const SKIN_L = { light: 0.62, medium: 0.36, dark: 0.12 };
const HAIR_L = { blond: 0.5, red: 0.3, chestnut: 0.22, brown: 0.07, black: 0.03, grey: 0.5 };
const HAIR_HEX = { blond: '#C9A66B', red: '#9A4A2A', chestnut: '#6B4426', brown: '#3B2A20', black: '#1A1A1A', grey: '#A3A3A3' };
const label = (list, id) => list.find((x) => x[0] === id)?.[1]?.toLowerCase().replace(/ \(.*/, '') || '';
const lumOf = (g) => (g ? luminance(g.color?.hex || colorHex(g.color?.id)) : null);
const hexOf = (g) => g.color?.hex || colorHex(g.color?.id);
const WARM_COLORS = ['camel', 'cognac', 'rust', 'orange', 'mustard', 'beige', 'suede-brown'];
const COOL_COLORS = ['light-gray', 'mid-gray', 'charcoal', 'black', 'white', 'burgundy', 'sky'];

export const hasCarnation = (c) => !!(c && c.skin && c.hair);

/** Niveau de contraste naturel entre cheveux et peau : 'high' | 'medium' | 'low'. */
export function contrastLevel(c) {
  if (!hasCarnation(c)) return null;
  const d = Math.abs(SKIN_L[c.skin] - HAIR_L[c.hair]);
  return d >= 0.45 ? 'high' : d >= 0.2 ? 'medium' : 'low';
}

/** Phrase courte pour la consigne ChatGPT : « peau claire, cheveux bruns, yeux marron ». */
export function describeCarnation(c) {
  if (!hasCarnation(c)) return '';
  return [`peau ${label(SKINS, c.skin)}`, `cheveux ${label(HAIRS, c.hair)}`, c.eyes ? `yeux ${label(EYES, c.eyes)}` : ''].filter(Boolean).join(', ');
}

/** Ce qui vous va : couleurs conseillées, associations et prudences. */
export function carnationAdvice(c) {
  const lvl = contrastLevel(c); if (!lvl) return null;
  const base = {
    high: { title: 'Contraste fort', pairs: ['Marine + blanc', 'Anthracite + bleu ciel', 'Marine + écru', 'Vert bouteille ou bordeaux + chemise claire'], face: ['white', 'sky', 'mid-blue', 'navy', 'bottle-green', 'burgundy', 'charcoal'],
      avoid: ['Le tout-beige ou tout-pastel : il vous « éteint ». Ajoutez une pièce sombre (veste marine, chaussures marron foncé).'] },
    medium: { title: 'Contraste moyen', pairs: ['Camel + marine', 'Olive + écru', 'Marron + bleu ciel', 'Gris + bleu moyen'], face: ['sky', 'ecru', 'mid-blue', 'olive', 'navy', 'camel'],
      avoid: ['Le noir et blanc très tranché près du visage : il durcit. Préférez marine et écru.'] },
    low: { title: 'Contraste doux', pairs: ['Beige + bleu ciel', 'Gris clair + marine doux', 'Écru + taupe', 'Camel + écru'], face: ['ecru', 'sky', 'beige', 'light-gray', 'taupe', 'mid-blue'],
      avoid: ['Le noir et blanc très tranché : il écrase vos traits. Les tons moyens et doux vous vont mieux.'] },
  }[lvl];
  const out = { level: lvl, ...base, face: [...base.face], avoid: [...base.avoid] };
  if (c.skin === 'dark') { out.face = ['white', 'ecru', 'burgundy', 'bottle-green', 'mid-blue', 'camel']; out.pairs = ['Blanc ou crème + marine', 'Bordeaux + gris', 'Vert bouteille + écru', 'Cobalt + beige']; out.avoid = ['Un marron foncé juste sous le visage : il se confond avec la peau. Gardez-le pour le bas ou les chaussures.']; }
  if (['brown', 'black', 'chestnut'].includes(c.hair)) out.avoid.push(`Un haut de la même couleur que vos cheveux (${c.hair === 'black' ? 'noir' : 'marron foncé'}) sans rien autour : il fait bloc avec la coiffure. Ouvrez avec une chemise claire ou gardez cette couleur pour le bas.`);
  if (['brown', 'hazel', 'green'].includes(c.eyes)) out.tip = c.eyes === 'brown' ? 'Un bleu (ciel, moyen, marine) ou un vert près du visage fait ressortir des yeux marron.' : 'Le vert, le bordeaux et le marron chaud font ressortir les yeux verts ou noisette.';
  else if (['blue', 'grey'].includes(c.eyes)) out.tip = 'Le bleu (ciel, marine) et le gris près du visage font ressortir des yeux clairs.';
  if (c.undertone === 'warm') out.undertone = 'Sous-ton chaud : écru plutôt que blanc optique ; camel, olive et marron vous vont bien.';
  if (c.undertone === 'cool') out.undertone = 'Sous-ton froid : blanc pur, gris et bordeaux ; limitez camel et orangés près du visage.';
  return out;
}

/**
 * Ajustement d'une tenue selon la carnation : couleurs près du visage et contraste général.
 * @returns {{delta: number, notes: string[]}}
 */
export function faceFit(pieces, c) {
  const lvl = contrastLevel(c); if (!lvl) return { delta: 0, notes: [] };
  const { top, layer, outer, bottom } = pieces;
  if (!top) return { delta: 0, notes: [] };
  let delta = 0; const notes = [];
  const frame = layer || outer || null;
  const lt = lumOf(top); const lf = frame ? lumOf(frame) : null; const lb = lumOf(bottom);
  const near = [lt, lf].filter((x) => x !== null);
  const all = [lt, lf, lb].filter((x) => x !== null);
  const spread = Math.max(...all) - Math.min(...all);
  // Contraste près du visage (haut seul, ou haut + veste)
  const faceContrast = frame ? Math.abs(lt - lf) : Math.max(Math.abs(lt - SKIN_L[c.skin]), 0);
  if (lvl === 'high') {
    if (all.every((x) => x > 0.35) && spread < 0.45) { delta -= 2; notes.push('Tout est clair et doux : sur votre contraste naturel, ça vous éteint un peu ; une veste ou des chaussures sombres aideraient'); }
    else if (frame && faceContrast >= 0.45) { delta += 1.5; notes.push('Contraste net près du visage, comme votre contraste naturel'); }
  } else if (lvl === 'low') {
    if (frame && faceContrast >= 0.75) { delta -= 1.5; notes.push('Contraste très tranché près du visage : un peu dur pour votre teint doux'); }
    else if (spread < 0.4) { delta += 1; notes.push('Contrastes doux, en accord avec votre teint'); }
  } else if (frame && faceContrast >= 0.2 && faceContrast < 0.6) { delta += 1; notes.push('Contraste moyen près du visage, idéal pour vous'); }
  // Haut de la couleur des cheveux, sans rien qui l'ouvre
  if (!frame && deltaE(hexOf(top), HAIR_HEX[c.hair]) < 14) { delta -= 2; notes.push('Le haut a presque la couleur de vos cheveux : il fait bloc avec la coiffure'); }
  // Peau foncée : un marron foncé juste sous le visage se confond
  if (c.skin === 'dark' && near.length && Math.abs(lt - SKIN_L.dark) < 0.06 && !frame) { delta -= 1.5; notes.push('Haut très proche de votre teint : un ton plus clair ou plus vif vous mettrait en valeur'); }
  // Sous-ton : petite préférence seulement
  const tc = top.color?.id;
  if (c.undertone === 'cool' && WARM_COLORS.includes(tc)) { delta -= 0.8; notes.push('Couleur chaude près du visage : moins flatteuse avec un sous-ton froid'); }
  if (c.undertone === 'warm' && tc === 'white' && !frame) { delta -= 0.5; }
  if (c.undertone === 'warm' && tc === 'ecru') delta += 0.4;
  if (c.undertone === 'cool' && COOL_COLORS.includes(tc)) delta += 0.4;
  if (['brown', 'hazel'].includes(c.eyes) && ['sky', 'mid-blue', 'navy'].includes(tc)) delta += 0.4;
  return { delta: Math.round(delta * 10) / 10, notes };
}

/** Avis sur la couleur d'un article à acheter (pièces portées près du visage uniquement). */
export function colorForMe(colorId, role, c) {
  const adv = carnationAdvice(c); if (!adv || !['top', 'layer', 'outer'].includes(role)) return null;
  const hex = colorHex(colorId); const l = luminance(hex);
  if (role === 'top' && deltaE(hex, HAIR_HEX[c.hair]) < 14) return { tone: 'warn', text: 'Presque la couleur de vos cheveux : à porter ouvert sur une chemise claire, ou sous une veste plus claire' };
  if (c.undertone === 'cool' && WARM_COLORS.includes(colorId) && role === 'top') return { tone: 'warn', text: 'Couleur chaude près du visage : moins flatteuse avec votre sous-ton froid' };
  if (adv.face.includes(colorId)) return { tone: 'ok', text: `Couleur qui vous met en valeur près du visage (${adv.title.toLowerCase()})` };
  if (adv.level === 'high' && l > 0.4 && l < 0.7 && ['beige', 'taupe', 'light-gray', 'sage'].includes(colorId)) return { tone: 'warn', text: 'Ton doux et moyen : sur votre contraste fort, à associer à une pièce sombre pour ne pas vous éteindre' };
  if (adv.level === 'low' && (colorId === 'black' || l < 0.03)) return { tone: 'warn', text: 'Noir près du visage : un peu dur pour votre teint doux, préférez marine ou anthracite' };
  return null;
}
