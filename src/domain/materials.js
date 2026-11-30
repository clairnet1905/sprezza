// Matières : saison (chaleur réelle d'une pièce) et style (italien, anglais…). Règles pures et testées.
// Le type donne une chaleur de base (pull 3, chemise 2) ; la matière la corrige : une chemise en flanelle tient chaud,
// un blazer en lin rafraîchit. L'étiquette « saisons » de la fiche, si elle est cochée, reste prioritaire.

const N = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** [id, regex, saison, ajustement de chaleur, libellé] — du plus précis au plus général. */
export const MATERIAL_CLIMATE = [
  ['seersucker', /seersucker/, 'summer', -1, 'seersucker'],
  ['lin', /\blin\b|linen|chanvre/, 'summer', -1, 'lin'],
  ['madras', /madras/, 'summer', -1, 'madras'],
  ['laine-froide', /laine froide|tropical|fresco|super 1[0-9]0/, 'all', 0, 'laine légère'],
  ['tweed', /tweed|harris|donegal/, 'winter', 1, 'tweed'],
  ['flanelle', /flanelle|flannel/, 'winter', 1, 'flanelle'],
  ['velours', /velours|corduroy|cotele/, 'winter', 1, 'velours côtelé'],
  ['cachemire', /cachemire|cashmere/, 'winter', 1, 'cachemire'],
  ['shetland', /shetland|lambswool|agneau|mohair|alpaga|angora|grosse maille|loden|duffle|boiled/, 'winter', 1, 'laine épaisse'],
  ['moleskine', /moleskine/, 'winter', 1, 'moleskine'],
  ['merinos', /merinos|merino/, 'all', 0, 'mérinos'],
  ['denim', /denim|\bjean/, 'all', 0, 'denim'],
  ['oxford', /oxford/, 'all', 0, 'Oxford'],
  ['laine', /laine|wool/, 'all', 0, 'laine'],
  ['coton', /coton|cotton|pique|jersey/, 'all', 0, 'coton'],
];

/** @returns {{id, season:'summer'|'winter'|'all', adj:number, label}|null} */
export function materialClimate(g) {
  const t = N(`${g?.material || ''} ${g?.composition || ''} ${g?.name || ''}`);
  if (!t.trim()) return null;
  const hit = MATERIAL_CLIMATE.find(([, re]) => re.test(t));
  return hit ? { id: hit[0], season: hit[2], adj: hit[3], label: hit[4] } : null;
}

/**
 * Accord matière / température ressentie pour une pièce portée (haut, veste, bas, manteau).
 * @returns {{delta:number, note:string|null}}
 */
export function materialWeatherFit(g, env = {}) {
  const m = materialClimate(g); if (!m || m.season === 'all') return { delta: 0, note: null };
  const feel = env.feel ?? 15;
  if (m.season === 'summer') {
    if (feel <= 10) return { delta: -2.5, note: `${m.label} : trop léger par ${Math.round(feel)} °C, à garder pour les beaux jours` };
    if (feel <= 15) return { delta: -1, note: null };
    if (feel >= 22) return { delta: 1.2, note: `${m.label} : léger et respirant, idéal par cette chaleur` };
  } else {
    if (feel >= 22) return { delta: -2.5, note: `${m.label} : trop chaud par ${Math.round(feel)} °C` };
    if (feel >= 18) return { delta: -1, note: null };
    if (feel <= 12) return { delta: 1.2, note: `${m.label} : idéal par ce froid` };
  }
  return { delta: 0, note: null };
}

/** Matières typiques de chaque grand style (pour l'étiquette de style et les conseils d'achat). */
export const STYLE_MATERIALS = {
  italian: { label: 'italien', mats: ['lin', 'merinos', 'cachemire', 'coton', 'laine-froide'], extra: /daim|suede/, text: 'lin, maille fine (mérinos, cachemire), daim, laine légère' },
  british: { label: 'anglais', mats: ['tweed', 'flanelle', 'oxford', 'shetland', 'velours', 'moleskine'], extra: /cuir grain|waxed|cire/, text: 'tweed, flanelle, Oxford, Shetland, velours côtelé, coton ciré' },
  french: { label: 'français', mats: ['coton', 'laine', 'lin', 'merinos'], extra: /mariniere|breton/, text: 'coton (marinière), laine, lin, maille simple' },
  ivy: { label: 'ivy', mats: ['oxford', 'madras', 'shetland', 'coton', 'seersucker'], extra: /chino|twill/, text: 'Oxford, madras, Shetland, seersucker, sergé de coton' },
  japanese: { label: 'japonais', mats: ['denim', 'coton', 'lin', 'laine'], extra: /selvedge|brut|raw/, text: 'denim brut, coton épais, lin lavé, laine bouillie' },
};
/** Mode de proposition (recommend) → style dont il s'inspire. */
const MODE_STYLE = { italian: 'italian', classic: 'british', modern: 'japanese' };

/** Petit bonus quand la matière est celle du style visé. */
export function materialStyleFit(g, mode) {
  const s = STYLE_MATERIALS[MODE_STYLE[mode]]; if (!s) return 0;
  const m = materialClimate(g);
  if (m && s.mats.includes(m.id)) return 0.6;
  return s.extra.test(N(`${g?.material || ''} ${g?.name || ''}`)) ? 0.4 : 0;
}

/** Conseil d'achat selon le mois : une matière d'été en hiver (ou l'inverse) peut attendre les soldes. */
export function materialBuyTiming(material, date = new Date()) {
  const m = materialClimate({ material }); if (!m || m.season === 'all') return null;
  const mo = date.getMonth(); // 0 = janvier
  if (m.season === 'summer' && (mo >= 9 || mo <= 1)) return `${m.label[0].toUpperCase()}${m.label.slice(1)} : une matière d'été. En ${['janvier', 'février', '', '', '', '', '', '', '', 'octobre', 'novembre', 'décembre'][mo]}, mieux vaut attendre le printemps, ou l'acheter en soldes s'il est en promotion`;
  if (m.season === 'winter' && mo >= 4 && mo <= 7) return `${m.label[0].toUpperCase()}${m.label.slice(1)} : une matière d'hiver. Achat à garder pour l'automne, ou en soldes d'été`;
  return null;
}

/** Saison d'une pièce d'après sa matière (ou son type quand le type dit la matière). */
export function pieceSeason(g) {
  const m = materialClimate(g);
  if (m && m.season !== 'all') return m.season;
  if (g?.sub === 'chemise-lin') return 'summer';
  if (g?.sub === 'flanelle') return 'winter';
  return m ? 'all' : null;
}

/** Matière conseillée pour la « jumelle » d'une pièce dans l'autre saison (même type, même couleur). */
const TWIN_MATERIAL = {
  winter: { chino: 'velours côtelé', pantalon: 'flanelle', 'pantalon-costume': 'flanelle', jean: 'denim épais', chemise: 'flanelle', 'chemise-lin': 'flanelle', polo: 'maille de mérinos',
    pull: 'laine d\'agneau', 'col-roule': 'mérinos', cardigan: 'laine d\'agneau', 'cardigan-epais': 'laine épaisse', blazer: 'tweed', 'veste-costume': 'flanelle', surchemise: 'laine' },
  summer: { chino: 'coton léger', pantalon: 'lin', 'pantalon-costume': 'laine froide', flanelle: 'laine froide', jean: 'denim léger', chemise: 'lin', polo: 'coton piqué',
    pull: 'coton', 'col-roule': 'coton fin', cardigan: 'coton', 'cardigan-epais': 'coton', blazer: 'lin', 'veste-costume': 'laine froide', surchemise: 'lin' },
};
/**
 * La même pièce dans la matière de l'autre saison.
 * @returns {{season:'summer'|'winter', material:string, sub:string}|null}
 */
export function seasonTwin(g) {
  const s = pieceSeason(g); if (s !== 'summer' && s !== 'winter') return null;
  const other = s === 'summer' ? 'winter' : 'summer';
  const sub = g.sub === 'chemise-lin' && other === 'winter' ? 'chemise' : g.sub === 'flanelle' && other === 'summer' ? 'pantalon' : g.sub;
  const material = TWIN_MATERIAL[other][g.sub]; if (!material) return null;
  return { season: other, material, sub };
}

/** Deux pièces de saisons opposées (lin / flanelle) : complémentaires, pas des doublons. */
export const oppositeSeasons = (a, b) => { const x = pieceSeason(a); const y = pieceSeason(b); return (x === 'summer' && y === 'winter') || (x === 'winter' && y === 'summer'); };

/**
 * Pièce portée malgré une matière peu adaptée : le style reste bon, on explique et on compense au lieu d'écarter.
 * @returns {string|null}
 */
export function materialCompromise(g, env = {}, role = 'top') {
  const fit = materialWeatherFit(g, env); const kept = !!env.softKept?.has(g?.id);
  if (fit.delta > -2 && !kept) return null;
  const s = pieceSeason(g); const feel = Math.round(env.feel ?? 15);
  const tooWarm = fit.delta < 0 ? s === 'winter' : feel >= 18;
  const mc = materialClimate(g);
  const what = mc && mc.season !== 'all' ? `le tissu en ${mc.label}` : 'le tissu';
  const tip = tooWarm ? 'Gardez le reste léger (tee-shirt ou chemise fine) et pas de couche en plus.'
    : role === 'bottom' ? 'Le haut chaud et le manteau compensent ; évitez de rester longtemps dehors.' : 'Ajoutez un pull ou une veste chaude par-dessus.';
  const twin = seasonTwin(g);
  return `${g.name} : la couleur et le style vont bien, mais ${what} est ${tooWarm ? 'chaud' : 'léger'} pour ${feel} °C${kept ? ' (gardée faute d\'autre choix)' : ''}. ${tip}${twin ? ` À terme, la même pièce en ${twin.material} irait mieux en ${twin.season === 'winter' ? 'hiver' : 'été'}.` : ''}`;
}
