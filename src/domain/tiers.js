// Trois gammes pour une pièce à acheter : entrée, milieu, haut de gamme. Prix indicatifs (marché français),
// ce qui change vraiment d'une gamme à l'autre, boutiques de chaque gamme et la gamme qui vaut le coup pour cette pièce.
import { SUB_INFO } from '../data/taxonomy.js';
import { COLOR_BY_ID } from '../data/colors.js';
import { RETAILERS } from '../data/retailers.js';
import { pickShops } from './upgrade.js';
import { siteSearchUrl } from './wardrobe-logic.js';

/** Fourchettes indicatives [entrée, milieu, haut] en euros. */
const P = {
  tee: [[10, 25], [30, 60], [80, 150]], polo: [[25, 45], [60, 120], [150, 300]], poloSport: [[15, 35], [50, 100], [110, 200]],
  shirt: [[25, 45], [60, 120], [130, 250]], knit: [[30, 55], [80, 160], [200, 450]], sweat: [[25, 45], [60, 120], [130, 250]],
  trousers: [[30, 50], [70, 140], [160, 320]], suitTrousers: [[40, 70], [90, 160], [180, 350]], shorts: [[20, 35], [45, 90], [100, 200]],
  blazer: [[70, 130], [180, 350], [450, 1000]], suitJacket: [[120, 220], [300, 600], [800, 2000]], overshirt: [[35, 60], [90, 180], [200, 400]],
  leatherJacket: [[120, 220], [300, 600], [700, 1500]], coat: [[80, 150], [200, 450], [600, 1500]], tech: [[40, 80], [100, 220], [250, 600]],
  leatherShoes: [[50, 90], [150, 300], [400, 900]], sneakers: [[40, 80], [100, 200], [250, 500]], light: [[20, 40], [50, 100], [120, 250]],
  belt: [[15, 30], [40, 90], [120, 250]], acc: [[10, 25], [30, 70], [90, 250]],
};
const GROUP = {
  'tee-shirt': 'tee', polo: 'polo', 'polo-sport': 'poloSport', chemise: 'shirt', 'chemise-lin': 'shirt', pull: 'knit', 'col-roule': 'knit', cardigan: 'knit', 'cardigan-epais': 'knit',
  sweat: 'sweat', polaire: 'sweat', pantalon: 'trousers', chino: 'trousers', jean: 'trousers', flanelle: 'trousers', 'pantalon-costume': 'suitTrousers', bermuda: 'shorts', short: 'shorts',
  blazer: 'blazer', 'veste-costume': 'suitJacket', surchemise: 'overshirt', 'veste-denim': 'overshirt', 'veste-daim': 'leatherJacket', 'veste-cuir': 'leatherJacket',
  manteau: 'coat', caban: 'coat', trench: 'coat', parka: 'coat', doudoune: 'tech', impermeable: 'tech', 'veste-technique': 'tech',
  mocassins: 'leatherShoes', derbies: 'leatherShoes', richelieus: 'leatherShoes', chelsea: 'leatherShoes', bottines: 'leatherShoes', baskets: 'sneakers', espadrilles: 'light', bateau: 'light', sandales: 'light',
};
/** Ce que l'on gagne en montant en gamme, par famille. */
const QUALITY = {
  knit: ['Fil plus épais ou mélangé (acrylique possible) : bouloche et se déforme vite', 'Mérinos ou laine d\'agneau, maille dense : garde sa forme, ne gratte pas', 'Fil fin d\'exception (cachemire, mérinos extra-fin), finitions remaillées : des années de port'],
  shirt: ['Coton correct mais col qui ramollit, coutures simples', 'Popeline ou Oxford dense, col qui tient seul, boutons nacre parfois', 'Coton à fil long (deux plis), coupe précise, coutures très serrées'],
  polo: ['Maille fine qui se détend au lavage', 'Fil d\'Écosse ou mérinos, col qui garde sa forme', 'Maille d\'exception, col cousu main, tombé parfait'],
  trousers: ['Toile plus fine, élasthanne fréquent : poches qui s\'ouvrent, tissu qui marque', 'Sergé de coton épais ou laine, braguette et ceinture renforcées', 'Laine ou coton d\'exception, finitions main, retouches faciles (ourlet, taille)'],
  tailoring: ['Veste collée (thermocollée) : bulles après pressing, épaules rigides', 'Demi-entoilée : tombé naturel, revers qui roule, laine de qualité', 'Entièrement entoilée, souvent faite main : épouse le corps et dure des décennies'],
  coat: ['Laine mélangée (30–50 % de synthétique) : bouloche, tient moins chaud', 'Laine majoritaire (80 % et plus), doublure soignée', 'Laine ou cachemire purs, coupe et finitions d\'exception'],
  shoes: ['Semelle collée et cuir rectifié : se marque vite, ne se ressemelle pas', 'Cousu Blake ou Goodyear, cuir pleine fleur : se ressemelle, se patine', 'Goodyear fait main, cuirs de tannerie réputée : vingt ans avec de l\'entretien'],
  basic: ['Le bon basique : à remplacer plus souvent', 'Coton plus dense, coupe plus nette, tient mieux au lavage', 'Matière et finition d\'exception : différence visible surtout de près'],
  belt: ['Cuir reconstitué ou croûte de cuir : se fendille', 'Cuir pleine fleur d\'une seule pièce, boucle solide', 'Cuir de tannerie réputée, bord peint main, boucle en laiton massif'],
};
const QGROUP = { knit: 'knit', shirt: 'shirt', polo: 'polo', trousers: 'trousers', suitTrousers: 'trousers', blazer: 'tailoring', suitJacket: 'tailoring', coat: 'coat', leatherJacket: 'coat', leatherShoes: 'shoes', belt: 'belt' };
/** Pièces portées très souvent ou longtemps : la qualité se rentabilise. Pièces vite usées : l'entrée suffit. */
const WORTH = {
  high: ['leatherShoes', 'coat', 'blazer', 'suitJacket', 'belt', 'leatherJacket'],
  entry: ['tee', 'poloSport', 'sweat', 'shorts', 'light', 'acc'],
};

/**
 * @param {{sub, category?, color?, material?, name?}} item
 * @returns {{name, query, tiers: Array<{id, label, price:[number,number], quality, shops, secondHand?}>, worth:'entry'|'mid'|'high', worthWhy, googleShopping}}
 */
export function priceTiers(item, { gender = 'homme' } = {}) {
  const info = SUB_INFO[item.sub] || {};
  const g = GROUP[item.sub] || (info.category === 'ceinture' ? 'belt' : info.category === 'accessoire' ? 'acc' : 'tee');
  const prices = P[g];
  const qual = QUALITY[QGROUP[g]] || QUALITY.basic;
  const colorTxt = item.color ? (COLOR_BY_ID[item.color]?.name || '').toLowerCase() : '';
  const kind = (info.name || item.name || '').toLowerCase();
  const query = [kind, colorTxt].filter(Boolean).join(' ');
  const category = info.category || item.category || 'haut';
  const shops = (tiers) => pickShops({ sub: item.sub, category, query, gender, tiers, max: 4 });
  const enc = encodeURIComponent;
  const vinted = RETAILERS.find((r) => r.name === 'Vinted');
  const vc = RETAILERS.find((r) => r.name === 'Vestiaire Collective');
  const worth = WORTH.high.includes(g) ? 'high' : WORTH.entry.includes(g) ? 'entry' : 'mid';
  const worthWhy = worth === 'high' ? 'Pièce portée des centaines de fois ou des années : la qualité se rentabilise. Le haut de gamme d\'occasion (Vinted, Vestiaire Collective) est souvent le meilleur rapport qualité-prix.'
    : worth === 'entry' ? 'Pièce qui s\'use vite ou se porte en dessous : l\'entrée de gamme bien choisie (bonne composition, bonne coupe) suffit.'
      : 'Le milieu de gamme est le meilleur compromis : nettement plus durable que l\'entrée, sans le prix du haut de gamme.';
  return {
    name: item.name || info.name, query, worth, worthWhy,
    tiers: [
      { id: 'entry', label: 'Entrée de gamme', price: prices[0], quality: qual[0], shops: shops([1, 2]) },
      { id: 'mid', label: 'Milieu de gamme', price: prices[1], quality: qual[1], shops: shops([3]) },
      { id: 'high', label: 'Haut de gamme', price: prices[2], quality: qual[2], shops: shops([4, 5]),
        secondHand: [vinted && { name: 'Vinted', url: vinted.search(query) }, vc && { name: 'Vestiaire Collective', url: siteSearchUrl(vc.url, query) }].filter(Boolean) },
    ],
    googleShopping: `https://www.google.com/search?udm=28&q=${enc(`${query} ${gender}`)}`,
  };
}

/** Lien vers la page « 3 gammes » depuis n'importe quel conseil d'achat. */
export function tiersHref({ sub, name = '', color = '', material = '' }) {
  const q = new URLSearchParams(Object.entries({ sub, name, color, material }).filter(([, v]) => v));
  return `#/shopping/tiers?${q}`;
}
