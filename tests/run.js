// Mini-exécuteur de tests (navigateur, sans dépendance). Ouvrir /tests/ sur le serveur local.
import { suggestPalette, isValidHex, paletteNote, classifyHarmony, nearestColor, BOTTOM_IDS } from '../src/domain/colors.js';
import { MAIN_COLORS, ALL_COLORS, PALETTES_20, ORIGINAL_MATRIX, GARMENT_COLORS, COLOR_TRAITS, COLOR_BY_ID } from '../src/data/colors.js';
import { scoreOutfit, finalizeCriteria, MODE_STYLES } from '../src/domain/scoring.js';
import { recommend, outfitsUnlocked } from '../src/domain/recommend.js';
import { manualWeather, parseOpenMeteo, isStale } from '../src/domain/weather.js';
import { validateAnalysis, validateExport } from '../src/domain/validate.js';
import { capsuleProgress, templateStatus, exportMissingText, costPerWear, buildICS, buildQuery, shoppingUtility, siteSearchUrl } from '../src/domain/wardrobe-logic.js';
import { STYLES, SCHOOLS, TRADITIONS, CLOSE_STYLES } from '../src/data/styles.js';
import { OCCASIONS } from '../src/data/occasions.js';
import { ERRORS, SEASONS, GRID } from '../src/data/guide.js';
import { CHAPTERS } from '../src/data/chapters.js';
import { CAPSULE, TEMPLATES } from '../src/data/capsule.js';
import { RETAILERS } from '../src/data/retailers.js';
import { ALL_PHOTOS, PHOTO_BY_ID, STYLE_PHOTO_BRIEFS } from '../src/data/photos.js';
import { Repository } from '../src/repositories/db.js';
import { escapeHTML, html, safeUrl } from '../src/lib/html.js';
import { resetForBase } from '../src/features/colors.js';
import { mannequinSVG } from '../src/components/mannequin.js';
import { evaluateManual } from '../src/features/analysis.js';
import { identifyStyle, styleCoverage, STYLE_KITS, STYLE_SIGNS, SCHOOL_STYLES } from '../src/domain/style-id.js';
import { SyncService, shouldSync, remoteWins } from '../src/services/sync.js';
import { versatility, reviewGarment, keyThresholdOf } from '../src/domain/review.js';
import { defaultOccasion, preferredMode } from '../src/features/daily.js';
import { chooseAccessories, missingPieceFor } from '../src/domain/recommend.js';
import { shortQuery } from '../src/features/shopping.js';
import { closetOrder } from '../src/features/wardrobe.js';
import { wardrobeAudit, wardrobeGaps } from '../src/domain/audit.js';
import { detectCapsule, capsuleState } from '../src/domain/wardrobe-logic.js';
import { workKitStatus, workwearIssue } from '../src/domain/recommend.js';
import { evaluatePurchase } from '../src/domain/purchase.js';
import { parseICS, parseAgendaText, occasionForEvent, dayPlan } from '../src/domain/calendar-import.js';
import { mapGoogleEvents } from '../src/services/google-calendar.js';
import { mirror } from '../src/components/dressed.js';
import { lookbookHTML } from '../src/components/lookbook.js';
import { howToWear } from '../src/domain/how-to-wear.js';
import { planWeek } from '../src/domain/week-plan.js';
import { prepChecklist, laundryLoads, loadOf } from '../src/domain/prep.js';
import { decodeDressCode } from '../src/domain/dresscode.js';
import { upgradePlan, compareUpgrade, materialScore } from '../src/domain/upgrade.js';
import { contrastLevel, carnationAdvice, faceFit, colorForMe, describeCarnation } from '../src/domain/carnation.js';
import { duplicates, orphanFixes } from '../src/domain/audit.js';
import { protectionAdvice } from '../src/features/protect.js';
import { comboKey } from '../src/domain/recommend.js';
import { wearPrompt } from '../src/features/shared.js';
import { looksFor } from '../src/domain/explain.js';
import { afterWear as afterWear2 } from '../src/domain/care.js';
import { climateFeel } from '../src/domain/weather.js';
import { inspirationQuery, colorsQuery, searchPhotos } from '../src/services/pexels.js';
import { alphaBounds, deskewAngle, keepMainRegions } from '../src/services/cutout.js';
import { encodeImage, supportsWebP } from '../src/services/image.js';
import { careStatus, afterWear, afterWash, afterCare } from '../src/domain/care.js';
import { periodAt, nextChange, seasonClass, seasonalPlan } from '../src/domain/seasonal.js';
import { OCCASION_BY_ID } from '../src/data/occasions.js';
import { parseProduct, urlWords, parseComposition, readerToText, assistantPrompt, parseStructured, extractJSON, pageImages, colorVariants, currentColorCode, imagesForColor } from '../src/domain/product-parse.js';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`); };
const ok = (c, msg) => { if (!c) throw new Error(msg || 'assertion fausse'); };
const throws = (fn, msg) => { try { fn(); } catch { return; } throw new Error(msg || 'exception attendue'); };

// ---- Fabrique de vêtements de test
let n = 0;
const G = (sub, category, color, extra = {}) => ({ id: `t${++n}`, profileId: 'p', name: `${sub} ${color}`, sub, category, color: { id: color, hex: ALL_COLORS.find((c) => c.id === color).hex, name: color }, availability: 'clean', seasons: [], ...extra });
function businessWardrobe() {
  return [
    G('chemise', 'haut', 'white', { fit: 'regular', material: 'Coton Oxford', condition: 'very-good' }), G('chemise', 'haut', 'sky', { fit: 'regular', material: 'Coton' }), G('polo', 'haut', 'navy', { material: 'Maille coton' }),
    G('tee-shirt', 'haut', 'white'), G('chino', 'bas', 'beige', { fit: 'tapered' }), G('pantalon', 'bas', 'mid-gray', { fit: 'tapered', material: 'Laine' }), G('jean', 'bas', 'navy'),
    G('blazer', 'veste', 'navy', { material: 'Laine' }), G('mocassins', 'chaussures', 'chocolate', { material: 'Daim', rainResistance: 0 }), G('derbies', 'chaussures', 'chocolate', { material: 'Cuir', rainResistance: 2 }),
    G('baskets', 'chaussures', 'white', { rainResistance: 1 }), G('ceinture-cuir', 'ceinture', 'chocolate'), G('trench', 'manteau', 'beige', { rainResistance: 3, warmth: 3 }),
  ];
}

// ---------------- Couleurs
test('Pantalon beige → 5 hauts marine, blanc, olive, bleu ciel, chocolat ; veste marine ; chaussures marron foncé', () => {
  const s = suggestPalette('beige', 'bottom');
  eq(s.tops.map((t) => t.name), ['Marine', 'Blanc', 'Olive', 'Bleu ciel', 'Chocolat']);
  eq([s.jacket.name, s.jacket.hex], ['Marine', '#22344E']);
  eq([s.shoe.name, s.shoe.hex], ['Marron foncé', '#563B2E']);
});
test('Changement vers marine → haut écru par défaut et SVG actualisé', () => {
  const st = { mode: 'bottom' }; resetForBase(st, 'beige'); eq(st.top, 'navy');
  resetForBase(st, 'navy'); eq(st.top, 'ecru'); eq(st.shoe, 'cognac'); eq(st.jacket, 'taupe');
  const svg = String(mannequinSVG({ top: '#EFE8D7', pants: '#22344E', shoe: '#995B36' }));
  ok(svg.includes('fill="#EFE8D7"') && svg.includes('fill="#22344E"'), 'SVG non recoloré');
});
test('Tous les codes HEX sont valides (palette, auxiliaires, matrice, 20 palettes)', () => {
  ALL_COLORS.forEach((c) => ok(isValidHex(c.hex), c.id));
  ORIGINAL_MATRIX.forEach((m) => { ok(isValidHex(m.hex)); m.tops.forEach(([, h]) => ok(isValidHex(h))); });
  PALETTES_20.forEach((p) => p.hex.forEach((h) => ok(isValidHex(h), `palette ${p.n}`)));
});
test('Au moins cinq hauts conseillés pour chaque bas, y compris les couleurs hors matrice', () => {
  BOTTOM_IDS.forEach((id) => ok(suggestPalette(id, 'bottom').tops.length >= 5, id));
  MAIN_COLORS.forEach((c) => ok(BOTTOM_IDS.includes(c.id), `couleur ${c.id} sélectionnable`));
});
test('Mode « partir de mon haut » : écru → bas compatibles', () => {
  const s = suggestPalette('ecru', 'top'); ok(s.bottoms.length >= 3); ok(s.bottoms.some((b) => b.id === 'navy'));
});
test('20 palettes, ordre et notes conservés', () => { eq(PALETTES_20.length, 20); eq(PALETTES_20.map((p) => p.n), Array.from({ length: 20 }, (_, i) => i + 1)); eq(PALETTES_20[0].note, 9.8); });
test('Harmonies : camaïeu, complémentaire atténuée, contraste', () => {
  eq(classifyHarmony(['beige', 'ecru', 'taupe']).id, 'camaieu');
  eq(classifyHarmony(['navy', 'cognac']).id, 'complementary');
  eq(classifyHarmony(['black', 'white']).id, 'contrast');
});
test('Couleur personnalisée : proximité indiquée avec confiance', () => { const n2 = nearestColor('#23354F'); eq(n2.id, 'navy'); eq(n2.confidence, 'élevée'); });
test('Note de palette indicative bornée et palette 1 reconnue', () => { const r = paletteNote({ bottom: 'ecru', top: 'navy', shoe: 'chocolate' }); ok(r.note <= 9.9 && r.note >= 5); ok(r.matched.includes(1)); });

// ---------------- Score
test('Score : aucun critère n\'excède son maximum ; non évaluable = null', () => {
  const s = finalizeCriteria({ fit: 40, colors: 20, refinement: null, style: 10, occasion: 10, shoes: 10, presentation: null });
  eq(s.criteria.find((c) => c.id === 'fit').score, 25);
  eq(s.criteria.find((c) => c.id === 'refinement').score, null);
  eq(s.assessedWeight, 75);
});
test('Couverture < 70 : pas de note précise, plage affichée', () => {
  const s = finalizeCriteria({ colors: 18, style: 8, occasion: 9 });
  eq(s.score100, null); ok(Array.isArray(s.scoreRange)); eq(s.assessedWeight, 40);
});
test('Coupe non saisie : non évaluée (pas de note arbitraire)', () => {
  const w = businessWardrobe().map((g) => ({ ...g, fit: undefined }));
  const s = scoreOutfit({ top: w[0], bottom: w[4], shoes: w[9] }, {});
  eq(s.criteria.find((c) => c.id === 'fit').score, null);
});

// ---------------- Recommandations
test('Dressing vide : aucune pièce inventée', () => { const r = recommend({ garments: [], occasionId: 'client' }); eq(r.options.length, 0); ok(r.info.missing.length > 0); });
test('Rendez-vous client sans pluie : proposition business casual réaliste', () => {
  const w = businessWardrobe();
  const r = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 17 }), season: 'spring', now: Date.parse('2026-11-24') });
  ok(r.options.length >= 1, 'aucune option');
  const best = r.options[0];
  ok(['chemise', 'polo'].includes(best.pieces.top.sub), `haut ${best.pieces.top.sub}`);
  ok(['chino', 'pantalon'].includes(best.pieces.bottom.sub), `bas ${best.pieces.bottom.sub}`);
  ok(['derbies', 'mocassins'].includes(best.pieces.shoes.sub), `chaussures ${best.pieces.shoes.sub}`);
  ok(r.options.every((o) => o.pieces.top.sub !== 'tee-shirt'), 'tee-shirt proposé pour un client');
});
test('Pièce indisponible exclue', () => {
  const w = businessWardrobe(); w.forEach((g) => { if (g.sub === 'chemise') g.availability = 'to-wash'; });
  const r = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 17 }) });
  ok(r.options.every((o) => o.pieces.top.sub !== 'chemise'), 'chemise à laver proposée');
});
test('Pluie : chaussures en daim exclues et couche déperlante ajoutée', () => {
  const w = businessWardrobe();
  const r = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 13, rain: true }) });
  ok(r.options.length, 'aucune option');
  r.options.forEach((o) => { ok(o.pieces.shoes.sub !== 'mocassins', 'mocassins daim sous la pluie'); ok(o.pieces.outer?.sub === 'trench', 'pas de trench'); });
});
test('Trois modes distincts ou explication du nombre de combinaisons', () => {
  const r = recommend({ garments: businessWardrobe(), occasionId: 'daily', weather: manualWeather({ temp: 18 }) });
  const keys = new Set(r.options.map((o) => `${o.pieces.top.id}|${o.pieces.bottom.id}|${o.pieces.shoes.id}|${o.pieces.layer?.id}`));
  ok(keys.size === r.options.length || r.info.note, 'doublons sans explication');
  const small = recommend({ garments: businessWardrobe().slice(0, 1).concat(businessWardrobe().slice(4, 5), businessWardrobe().slice(9, 10)), occasionId: 'daily' });
  ok(small.info.note, 'pas d\'explication pour un petit dressing');
});
test('Déterministe pour les mêmes entrées', () => {
  const w = businessWardrobe(); const a = recommend({ garments: w, occasionId: 'office', now: 1 }); const b = recommend({ garments: w, occasionId: 'office', now: 1 });
  eq(a.options.map((o) => o.pieces.top.id + o.pieces.bottom.id), b.options.map((o) => o.pieces.top.id + o.pieces.bottom.id));
});
test('Mariage (dress code) : pas de casual incompatible', () => {
  const w = businessWardrobe(); const r = recommend({ garments: w, occasionId: 'wedding' });
  r.options.forEach((o) => ok(!['tee-shirt', 'jean', 'baskets'].includes(o.pieces.top.sub) && o.pieces.shoes.sub !== 'baskets', 'casual au mariage'));
  ok(r.info.missing.length || r.options.every((o) => o.pieces.layer), 'veste habillée non signalée');
});
test('Pièce imposée respectée', () => { const w = businessWardrobe(); const r = recommend({ garments: w, occasionId: 'daily', imposed: { bottom: w[6].id } }); r.options.forEach((o) => eq(o.pieces.bottom.id, w[6].id)); });
test('Utilité d\'achat : nombre de tenues supplémentaires calculé', () => { const nb = outfitsUnlocked({ name: 'Polo écru', category: 'haut', sub: 'polo', color: { id: 'ecru', hex: '#EFE8D7' } }, businessWardrobe()); ok(nb >= 1); });

// ---------------- Météo
test('Météo Open-Meteo parsée ; ancienne non affichée comme actuelle', () => {
  const w = parseOpenMeteo({ daily: { time: ['2026-11-24'], temperature_2m_min: [6], temperature_2m_max: [12], apparent_temperature_min: [3], apparent_temperature_max: [10], precipitation_sum: [4.2], precipitation_probability_max: [80], wind_speed_10m_max: [30] } }, { place: 'Bordeaux', fetchedAt: '2026-11-24T06:00:00Z' });
  ok(w.rain); ok(w.cold); ok(isStale(w, Date.parse('2026-11-24T20:00:00Z')));
});

// ---------------- IA
test('IA : JSON invalide intercepté', () => throws(() => validateAnalysis('{oops')));
test('IA : score hors limites intercepté', () => throws(() => validateAnalysis({ criteria: [{ id: 'fit', max: 25, score: 30 }] })));
test('IA : vêtement inexistant intercepté', () => throws(() => validateAnalysis({ criteria: [], ownedItemIds: ['inconnu'] }, { ownedIds: ['a'] })));
test('IA : score précis refusé sous le seuil de couverture', () => throws(() => validateAnalysis({ criteria: [{ id: 'colors', max: 20, score: 15 }], score100: 75 })));
test('IA : réponse valide normalisée avec critères non évalués à null', () => {
  const r = validateAnalysis({ criteria: [{ id: 'fit', max: 25, score: null, reason: 'Longueur non visible', confidence: 'low' }, { id: 'colors', max: 20, score: 18 }], score100: null, ownedItemIds: ['a'] }, { ownedIds: ['a'] });
  eq(r.criteria.length, 7); eq(r.score100, null); eq(r.assessedWeight, 20);
});
test('Aucune clé API dans le code client', async () => {
  for (const f of ['../src/services/ai.js', '../src/app.js', '../src/state.js', '../src/features/analysis.js']) {
    const t = await (await fetch(f)).text(); ok(!/sk-ant-|x-api-key|ANTHROPIC_API_KEY/.test(t), f);
  }
});
test('Questionnaire manuel : critères inconnus non pénalisés', () => {
  const r = evaluateManual({ top: 'navy', bottom: 'ecru', shoe: 'chocolate', shoulders: 'yes', ease: 'yes' }, null);
  eq(r.score.criteria.find((c) => c.id === 'refinement').score, null); ok(r.uncertainties.length > 0);
});

// ---------------- Données éditoriales
test('15 styles, 5 écoles notées, 8 traditions, 20 occasions × 3, 20 erreurs, 4 saisons, 20 chapitres', () => {
  eq(STYLES.length, 15); eq(SCHOOLS.length, 5); eq(TRADITIONS.length, 8); eq(OCCASIONS.length, 22); // 20 du guide + travail (ménage) + client + travail
  OCCASIONS.forEach((o) => eq(o.outfits.length, 3, o.id)); eq(ERRORS.length, 20); eq(SEASONS.length, 4); eq(CHAPTERS.length, 20); eq(GRID.reduce((a, c) => a + c.max, 0), 100);
});
test('Notes historiques des écoles = somme des critères', () => SCHOOLS.forEach((s) => eq(Object.values(s.scores).reduce((a, b) => a + b, 0), s.total, s.name)));
test('Styles proches référencent des styles existants', () => CLOSE_STYLES.forEach((c) => ok(STYLES.find((s) => s.id === c.a) && STYLES.find((s) => s.id === c.b))));
test('Photos : droits inconnus jamais transformés en autorisation ; licence et crédit pour les photos affichées', () => ALL_PHOTOS.forEach((p) => {
  ok(p.sourcePageUrl.startsWith('https://'), p.id); eq(p.verification, 'visually_checked', p.id);
  if (p.rights === 'unknown') eq(p.displayMode, 'link_only', p.id);
  if (p.displayMode === 'image') { eq(p.rights, 'licensed', p.id); ok(p.license && p.licenseUrl && p.photographer && p.imageUrl.startsWith('https://images.pexels.com/'), p.id); }
}));
test('Les 15 styles ont au moins une référence photo existante', () => STYLES.forEach((s) => { const b = STYLE_PHOTO_BRIEFS[s.id]; ok(b?.photos?.length, s.id); b.photos.forEach((id) => ok(PHOTO_BY_ID[id], id)); }));
test('38 boutiques avec URL https ; recherches directes vérifiées bien formées', () => {
  eq(RETAILERS.length, 38); RETAILERS.forEach((r) => ok(r.url.startsWith('https://')));
  const zara = RETAILERS.find((r) => r.name === 'Zara'); eq(zara.search('chino beige', 'homme'), 'https://www.zara.com/fr/fr/search?searchTerm=chino%20beige&section=MAN');
  ok(!RETAILERS.find((r) => r.name === 'Pull&Bear').search, 'Pull&Bear non vérifié ne doit pas avoir de recherche directe');
  eq(RETAILERS.find((r) => r.name === 'H&M').search('polo marine'), 'https://www2.hm.com/fr_fr/search-results.html?q=polo%20marine');
});

// ---------------- Capsule
test('30 pièces capsule et 30 modèles ; références valides', () => { eq(CAPSULE.length, 30); eq(TEMPLATES.length, 30); TEMPLATES.forEach((t) => t.ids.forEach((i) => ok(CAPSULE.find((c) => c.id === i)))); });
test('Progression par niveau et export des manquants', () => {
  const st = { 1: { owned: true }, 2: { owned: true } };
  eq(capsuleProgress(1, st).owned, 2); eq(capsuleProgress(2, st).total, 20);
  const txt = exportMissingText(1, st); ok(!txt.includes('1. Blazer marine')); ok(txt.includes('3. Chemise ciel'));
});
test('Modèle portable seulement si toutes les pièces existent et sont disponibles', () => {
  const tpl = TEMPLATES[3]; // Naples 4, 6, 9
  const gs = [{ id: 'a', availability: 'clean' }, { id: 'b', availability: 'clean' }, { id: 'c', availability: 'to-wash' }];
  const st = { 4: { owned: true, garmentId: 'a' }, 6: { owned: true, garmentId: 'b' }, 9: { owned: true, garmentId: 'c' } };
  eq(templateStatus(tpl, st, gs).portable, false); gs[2].availability = 'clean'; eq(templateStatus(tpl, st, gs).portable, true);
  eq(templateStatus(tpl, {}, gs).label, 'Inspiration');
});

// ---------------- Shopping, stats, calendrier
test('Requête produit construite depuis la pièce manquante', () => eq(buildQuery({ category: 'pantalon', color: 'ecru', fit: 'taille mi-haute coupe droite légèrement fuselée', material: 'coton', budgetMin: 60, budgetMax: 100 }), 'pantalon homme écru taille mi-haute coupe droite légèrement fuselée coton 60–100 €'));
test('Recherche web restreinte au domaine', () => ok(siteSearchUrl('https://www.uniqlo.com/', 'chino beige').includes('site%3Auniqlo.com')));
test('Score d\'utilité : critères inconnus signalés', () => { const u = shoppingUtility({ unlocked: 4 }); ok(u.unknown.includes('budget')); eq(u.assessedWeight, 35); });
test('Coût par port sans division par zéro', () => { eq(costPerWear({ price: 100, wearCount: 0 }), null); eq(costPerWear({ price: 100, wearCount: 4 }), 25); eq(costPerWear({ wearCount: 4 }), null); });
test('Export ICS valide', () => { const ics = buildICS([{ id: 'x', date: '2026-11-30', title: 'Client' }]); ok(ics.includes('DTSTART;VALUE=DATE:20261130') && ics.includes('DTEND;VALUE=DATE:20261201')); });

// ---------------- Sécurité
test('Échappement HTML (XSS) et URLs externes http(s) seulement', () => {
  eq(escapeHTML('<img src=x onerror=1>'), '&lt;img src=x onerror=1&gt;');
  ok(!String(html`<p>${'<script>'}</p>`).includes('<script>'));
  eq(safeUrl('javascript:alert(1)'), '#');
});

// ---------------- Persistance (IndexedDB réelle, base de test isolée)
test('Persistance : ajout, relecture après réouverture, modification, suppression', async () => {
  const name = 'style-studio-test-' + Date.now();
  let repo = await Repository.create(name);
  ok(!repo.isMemory, 'IndexedDB indisponible');
  await repo.put('garments', { id: 'g1', profileId: 'p', name: 'Pantalon écru', category: 'bas' });
  await repo.put('photos', { id: 'ph1', ownerId: 'g1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
  repo.close();
  repo = await Repository.create(name); // « rechargement »
  eq((await repo.get('garments', 'g1')).name, 'Pantalon écru');
  ok((await repo.get('photos', 'ph1')).blob instanceof Blob, 'photo perdue');
  const g = await repo.get('garments', 'g1'); await repo.put('garments', { ...g, name: 'Pantalon écru modifié' });
  eq((await repo.get('garments', 'g1')).rev, 2);
  await repo.remove('garments', 'g1'); await repo.remove('photos', 'ph1');
  eq(await repo.get('garments', 'g1'), undefined);
  repo.close(); indexedDB.deleteDatabase(name);
});
test('Export/import : validation, conflits et doublons', () => {
  const data = { app: 'sprezza', schemaVersion: 1, stores: { garments: [{ id: 'a' }, { id: 'b' }, { id: 'b' }] } };
  const p = validateExport(data, { garments: [{ id: 'a' }] }).find((x) => x.store === 'garments');
  eq([p.conflicts, p.dupes, p.newRows], [1, 1, 1]);
  throws(() => validateExport({ app: 'autre', schemaVersion: 1, stores: {} }));
  throws(() => validateExport({ app: 'style-studio', schemaVersion: 99, stores: {} }));
});

// ---------------- Revue du dressing
test('Polyvalence : nombre de tenues par pièce, accessoires non concernés', () => {
  const w = businessWardrobe(); const v = versatility(w);
  ok(v[w[4].id] > 0, 'chino beige isolé'); eq(v[w[11].id], null, 'ceinture comptée');
  const lone = G('chemise', 'haut', 'burgundy'); const v2 = versatility([lone]); eq(v2[lone.id], 0);
});
test('Revue : abîmée et isolée → donner ; abîmée mais polyvalente → retoucher ; « ne me va pas » respecté', () => {
  const g = G('pull', 'haut', 'navy', { condition: 'damaged' });
  eq(reviewGarment(g, { versatility: 0, total: 10 }).verdict, 'give');
  eq(reviewGarment(g, { versatility: 8, total: 10 }).verdict, 'alter');
  eq(reviewGarment(G('chino', 'bas', 'beige', { condition: 'good' }), { versatility: 1, total: 10, dislikedFit: { [`t${n}`]: 'x' } }).verdict, 'give');
  eq(reviewGarment(G('chino', 'bas', 'beige', { condition: 'good', fit: 'regular' }), { versatility: 9, keyThreshold: 6, total: 10 }).verdict, 'key');
  const isolated = reviewGarment(G('chemise', 'haut', 'burgundy', { condition: 'good' }), { versatility: 0, total: 10 });
  eq(isolated.verdict, 'think'); ok(isolated.missing.includes('coupe'), 'info manquante non signalée');
  ok(keyThresholdOf({ a: 1, b: 2 }) >= 4);
});

// ---------------- Tenue du jour
test('Tenue du jour : occasion par défaut (semaine client, week-end promenade) et mode selon l\'identité', () => {
  eq(defaultOccasion(new Date('2026-11-24T09:00:00'), 'main'), 'client'); // mardi
  eq(defaultOccasion(new Date('2026-11-29T09:00:00'), 'main'), 'walk'); // dimanche
  eq(defaultOccasion(new Date('2026-11-24T09:00:00'), 'woman'), 'daily');
  eq(preferredMode([{ id: 'italian', pct: 50 }, { id: 'british', pct: 10 }]), 'italian');
  eq(preferredMode([{ id: 'scandi', pct: 60 }, { id: 'italian', pct: 10 }]), 'modern');
  eq(preferredMode([]), 'italian');
});

// ---------------- Accessoires
test('Accessoires : lunettes toujours portées, bracelet cuir assorti aux chaussures, cravate si réunion', () => {
  const w = businessWardrobe();
  const glasses = G('lunettes-vue', 'accessoire', 'black'); const watch = G('montre-connectee', 'accessoire', 'black');
  const bandBrown = G('bracelet-montre', 'accessoire', 'chocolate', { material: 'Cuir' }); const bandBlack = G('bracelet-montre', 'accessoire', 'black', { material: 'Cuir' }); const bandSport = G('bracelet-montre', 'accessoire', 'white', { material: 'Sport silicone' });
  const tie = G('cravate', 'accessoire', 'burgundy');
  const pool = [glasses, watch, bandBrown, bandBlack, bandSport, tie];
  const p = { top: w[0], bottom: w[5], layer: w[7], shoes: w[9] }; // chemise blanche, pantalon gris, blazer, derbies marron
  const a = chooseAccessories(p, pool, OCCASION_BY_ID['important-meeting'], 'classic');
  ok(a.includes(glasses), 'lunettes absentes'); ok(a.includes(watch), 'montre absente');
  ok(a.includes(bandBrown) && !a.includes(bandBlack) && !a.includes(bandSport), 'mauvais bracelet');
  ok(a.includes(tie), 'cravate absente en réunion');
  const casual = chooseAccessories({ top: w[3], bottom: w[6], shoes: w[10] }, pool, OCCASION_BY_ID.walk, 'modern');
  ok(!casual.includes(tie), 'cravate en promenade'); ok(casual.includes(bandSport), 'bracelet sport attendu en décontracté');
});
test('Pexels : requêtes anglaises construites depuis la tenue et les couleurs', () => {
  const w = businessWardrobe();
  eq(inspirationQuery({ layer: w[7], top: w[0], bottom: w[4] }), 'men navy blazer white shirt beige chinos');
  eq(colorsQuery({ top: 'navy', bottom: 'ecru' }), 'men navy top cream trousers outfit');
});
test('Unsplash : réponse normalisée, crédit UTM, images non Unsplash rejetées', async () => {
  const realFetch = window.fetch;
  window.fetch = async (u, init) => {
    if (!String(u).startsWith('https://api.unsplash.com/')) return realFetch(u, init);
    ok(init.headers.Authorization === 'Client-ID test-key', 'en-tête Client-ID');
    return new Response(JSON.stringify({ results: [
      { id: 'a', alt_description: 'man in navy blazer', color: '#223', urls: { small: 'https://images.unsplash.com/a?w=400', regular: 'https://images.unsplash.com/a' }, links: { html: 'https://unsplash.com/photos/a' }, user: { name: 'Ana', links: { html: 'https://unsplash.com/@ana' } } },
      { id: 'b', urls: { small: 'https://evil.example/x.jpg' }, links: { html: 'x' }, user: {} },
    ] }), { status: 200 });
  };
  try {
    const r = await searchPhotos('men navy blazer', { key: 'test-key', provider: 'unsplash' });
    eq(r.length, 1); eq(r[0].provider, 'unsplash'); ok(r[0].page.includes('utm_source=sprezza'), 'UTM manquant'); eq(r[0].photographer, 'Ana');
  } finally { window.fetch = realFetch; }
});
test('Détourage : cadrage sur les pixels visibles', () => {
  const w = 10, h = 8, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y <= 5; y++) for (let x = 3; x <= 6; x++) d[(y * w + x) * 4 + 3] = 255;
  eq(alphaBounds(d, w, h), { x: 3, y: 2, w: 4, h: 4 }); eq(alphaBounds(new Uint8ClampedArray(w * h * 4), w, h), null);
});
test('Lessive : tee-shirt au panier après 1 port, jean après 8, manteau jamais', () => {
  const tee = G('tee-shirt', 'haut', 'white', { availability: 'clean' });
  eq(afterWear(tee).availability, 'to-wash');
  let jean = G('jean', 'bas', 'navy', { availability: 'clean' });
  for (let i = 0; i < 7; i++) jean = afterWear(jean); eq(jean.availability, 'worn'); jean = afterWear(jean); eq(jean.availability, 'to-wash');
  jean = afterWash(jean); eq([jean.availability, jean.wearsSinceWash], ['clean', 0]);
  let coat = G('manteau', 'manteau', 'navy', { availability: 'clean' }); for (let i = 0; i < 30; i++) coat = afterWear(coat); ok(coat.availability !== 'to-wash', 'manteau en machine');
  eq(afterWear(tee, { autoBasket: false }).availability, 'worn');
});
test('Entretien : cirage dû après 8 ports de chaussures en cuir, remis à zéro quand fait', () => {
  const sh = G('derbies', 'chaussures', 'chocolate', { material: 'Cuir', wearCount: 9 });
  ok(careStatus(sh).dueTasks.some((t) => t.id === 'polish'), 'cirage non signalé');
  ok(!careStatus(afterCare(sh, 'polish')).dueTasks.some((t) => t.id === 'polish'), 'cirage non remis à zéro');
  ok(careStatus(G('mocassins', 'chaussures', 'chocolate', { material: 'Daim', wearCount: 12 })).dueTasks.some((t) => t.id === 'suede'));
});
test('Saisons bordelaises : périodes et prochain changement', () => {
  eq(periodAt(new Date('2026-11-24T12:00:00')), 'cold'); eq(periodAt(new Date('2026-06-01T12:00:00')), 'warm');
  const n = nextChange(new Date('2026-11-24T12:00:00')); eq(n.period, 'warm'); eq(n.at.getMonth(), 3); eq(n.at.getFullYear(), 2027);
});
test('Rangement : manteau rangé l\'été, bermuda rangé l\'hiver, pièces toutes saisons jamais', () => {
  const coat = G('manteau', 'manteau', 'navy'); const shorts = G('bermuda', 'bas', 'beige'); const chino = G('chino', 'bas', 'beige'); const linen = G('chemise', 'haut', 'white', { material: 'Lin' });
  const winterKnit = G('pull', 'haut', 'ecru', { seasons: ['autumn', 'winter'] });
  eq([seasonClass(coat), seasonClass(shorts), seasonClass(chino), seasonClass(linen), seasonClass(winterKnit)], ['cold', 'warm', 'all', 'warm', 'cold']);
  const summer = seasonalPlan([coat, shorts, chino, winterKnit], 'warm');
  eq(summer.toStore.map((x) => x.g.id).sort(), [coat.id, winterKnit.id].sort());
  const stored = { ...shorts, availability: 'stored' };
  eq(seasonalPlan([stored, coat], 'warm').toBringOut.map((g) => g.id), [shorts.id]);
  eq(seasonalPlan([stored, coat], 'cold').toBringOut.length, 0);
  ok(seasonalPlan([{ ...coat, availability: 'to-wash' }], 'warm').toStore[0].washFirst, 'lavage avant rangement non signalé');
});
test('Requête courte boutique sans doublons', () => eq(shortQuery({ category: 'pantalon écru', color: 'ecru', material: 'coton' }), 'pantalon écru coton'));

// ---------------- Synchronisation (faux serveur Supabase, deux appareils réels IndexedDB)
test('Synchro : règles de sélection (profil enfant, réglages locaux, jetons)', () => {
  ok(shouldSync('garments', { id: 'g' })); ok(!shouldSync('kv', { key: 'sync:session' })); ok(!shouldSync('kv', { key: 'weather:p:0' })); ok(shouldSync('kv', { key: 'capsule:p' })); ok(shouldSync('kv', { key: 'pick:p' }) && shouldSync('kv', { key: 'proposed:p' }) && shouldSync('kv', { key: 'workstreak:p' }), 'tenue du jour partagée entre appareils');
  ok(!shouldSync('photos', { id: 'x', profileId: 'kid' }, { childProfileIds: ['kid'] }), 'photo enfant envoyée');
  ok(!shouldSync('photos', { id: 'x' }, { photos: false })); ok(remoteWins({ updatedAt: '2026-01-01' }, { updatedAt: '2026-02-01' })); ok(!remoteWins({ updatedAt: '2026-03-01' }, { updatedAt: '2026-02-01' }));
});
test('Synchro : ajout, photo, modification et suppression propagés entre iPhone et ordinateur', async () => {
  const rows = new Map(); const files = new Map(); let tick = 0;
  const realFetch = window.fetch;
  const J = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname !== 'test.supabase.co') return realFetch(input, init);
    const m = init.method || 'GET'; const p = url.pathname;
    ok(init.headers?.apikey === 'anon-key-0123456789abcdefghij', 'apikey manquante');
    if (p === '/auth/v1/token') return J({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: 'u1', email: 'moi@test.fr' } });
    if (p !== '/auth/v1/token') ok(init.headers?.Authorization === 'Bearer tok', 'jeton manquant');
    if (p === '/rest/v1/sprezza_records' && m === 'POST') {
      for (const r of JSON.parse(init.body)) { ok(r.user_id === 'u1'); ok(!JSON.stringify(r.data).includes('"blob"'), 'blob envoyé dans la table'); rows.set(`${r.store}|${r.key}`, { ...r, synced_at: new Date(Date.UTC(2026, 0, 1) + ++tick * 1000).toISOString() }); }
      return new Response(null, { status: 201 });
    }
    if (p === '/rest/v1/sprezza_records') {
      const since = url.searchParams.get('synced_at').replace('gt.', ''); const off = +url.searchParams.get('offset');
      return J([...rows.values()].filter((r) => r.synced_at > since).sort((a, b) => a.synced_at.localeCompare(b.synced_at)).slice(off, off + 500));
    }
    if (p.startsWith('/storage/v1/object/authenticated/sprezza-photos/')) { const b = files.get(p.split('sprezza-photos/')[1]); return b ? new Response(b) : new Response('', { status: 404 }); }
    if (p.startsWith('/storage/v1/object/sprezza-photos/') && m === 'POST') { files.set(p.split('sprezza-photos/')[1], init.body); return J({ Key: p }); }
    if (p === '/storage/v1/object/sprezza-photos' && m === 'DELETE') { JSON.parse(init.body).prefixes.forEach((k) => files.delete(k)); return J([]); }
    return J({ message: 'route inconnue ' + p }, 404);
  };
  const names = ['sync-a-' + Date.now(), 'sync-b-' + Date.now()];
  try {
    const [ra, rb] = [await Repository.create(names[0]), await Repository.create(names[1])];
    const [A, B] = [new SyncService(ra), new SyncService(rb)];
    for (const S of [A, B]) { await S.saveConfig({ url: 'https://test.supabase.co', anonKey: 'anon-key-0123456789abcdefghij' }); await S.signIn('moi@test.fr', 'motdepasse'); }
    await ra.put('garments', { id: 'g1', profileId: 'p', name: 'Pantalon écru', category: 'bas', photoIds: ['ph1'] });
    await ra.put('photos', { id: 'ph1', ownerId: 'g1', profileId: 'p', blob: new Blob(['IMG'], { type: 'image/jpeg' }), thumb: new Blob(['T'], { type: 'image/jpeg' }) });
    await ra.kvSet('capsule:p', { level: 2, items: { 1: { owned: true } } });
    await A.sync();
    await B.sync();
    eq((await rb.get('garments', 'g1'))?.name, 'Pantalon écru', 'fiche non reçue sur B');
    eq(await (await rb.get('photos', 'ph1')).blob.text(), 'IMG', 'photo non reçue');
    eq((await rb.kvGet('capsule:p')).level, 2, 'capsule non reçue');
    await new Promise((r) => setTimeout(r, 5));
    const g = await rb.get('garments', 'g1'); await rb.put('garments', { ...g, name: 'Pantalon écru retouché' });
    await B.sync(); await A.sync();
    eq((await ra.get('garments', 'g1')).name, 'Pantalon écru retouché', 'modification non propagée');
    await ra.remove('garments', 'g1'); await ra.remove('photos', 'ph1');
    await A.sync(); await B.sync();
    eq(await rb.get('garments', 'g1'), undefined, 'suppression non propagée'); eq(await rb.get('photos', 'ph1'), undefined);
    ok(!files.has('u1/ph1.jpg'), 'photo non supprimée en ligne');
    ra.close(); rb.close();
  } finally { window.fetch = realFetch; names.forEach((n) => indexedDB.deleteDatabase(n)); }
});

test('Fiche produit web : titre, composition, prix et lien lus', () => {
  const a = parseProduct('Chemise Oxford Regular Fit - Bleu ciel | Uniqlo\n29,90 €\nComposition : 100% coton');
  eq(a.sub, 'chemise'); eq(a.category, 'haut'); eq(a.color, 'sky'); eq(a.brand, 'Uniqlo'); eq(a.material, 'Coton Oxford'); eq(a.fit, 'regular'); eq(a.price, 29.9); eq(a.composition, '100 % coton');
  ok(a.name.startsWith('Chemise Oxford'), `nom : ${a.name}`);
  const b = parseProduct('https://www.zara.com/fr/fr/pull-col-roule-100-laine-merinos-p05755300.html');
  eq(b.brand, 'Zara'); eq(b.sub, 'col-roule'); eq(b.material, 'Mérinos'); eq(b.sourceUrl, 'https://www.zara.com/fr/fr/pull-col-roule-100-laine-merinos-p05755300.html');
  const c = parseProduct('Mocassins en daim marron foncé Massimo Dutti 119 €');
  eq(c.sub, 'mocassins'); eq(c.category, 'chaussures'); eq(c.color, 'dark-brown'); eq(c.material, 'Daim'); eq(c.brand, 'Massimo Dutti'); eq(c.price, 119);
  const d = parseProduct('Manteau en laine mélangée gris anthracite 70% laine 30% polyamide');
  eq(d.sub, 'manteau'); eq(d.color, 'charcoal'); eq(d.material, 'Laine'); eq(d.composition, '70 % laine, 30 % polyamide');
  const e = parseProduct('Bracelet Apple Watch boucle unique tressée bleu marine');
  eq(e.sub, 'bracelet-montre'); eq(e.color, 'navy'); eq(e.brand, 'Apple');
  eq(parseProduct('Jean Levi\'s 501 Original').color, 'mid-blue');
  eq(urlWords('https://www2.hm.com/fr_fr/productpage.1234567001.html').brand, 'H&M'); eq(parseProduct('https://www2.hm.com/fr_fr/productpage.0925212048.html').name, undefined);
  eq(parseProduct('').found.length, 0);
});

test('Étiquette lue : composition multilingue, taille, référence, origine', () => {
  const label = 'ZARA MAN\nEUR M  USA M  MEX 40\n0706/310/401\n100% COTON\n100% COTTON\n100% ALGODÓN\nMADE IN PORTUGAL\nFABRIQUÉ AU PORTUGAL';
  const a = parseProduct(label, { label: true });
  eq(a.composition, '100 % coton'); eq(a.material, 'Coton'); eq(a.size, 'M'); eq(a.ref, '0706/310/401'); eq(a.origin, 'Portugal'); eq(a.brand, 'Zara'); eq(a.name, undefined); eq(a.price, undefined);
  eq(parseComposition('EXTÉRIEUR 80% LAINE VIERGE 20% POLYAMIDE / OUTER 80% VIRGIN WOOL 20% POLYAMIDE / DOUBLURE 100% VISCOSE').text, '80 % laine vierge, 20 % polyamide');
  eq(parseComposition('97% CO 3% EA').text, '97 % coton, 3 % élasthanne');
  eq(parseProduct('Taille: 48 Made in Italy', { label: true }).size, '48');
  eq(parseProduct('Taille: 48 Made in Italy', { label: true }).origin, 'Italie');
  eq(parseComposition('aucune fibre'), null);
});

test('Lien produit : page réelle Uniqlo et Mango lue et convertie en fiche', async () => {
  const uq = readerToText(await (await fetch('./fixture-uq.json')).json());
  const a = parseProduct(`${uq.text}\nhttps://www.uniqlo.com/fr/fr/products/E450259-000/00?colorDisplayCode=06`);
  eq(uq.name, 'Chemise Oxford'); eq(a.brand, 'Uniqlo'); eq(a.sub, 'chemise'); eq(a.color, 'mid-gray'); eq(a.price, 39.9); eq(a.composition, '100 % coton'); eq(a.material, 'Coton Oxford');
  const mg = readerToText(await (await fetch('./fixture-mg.json')).json());
  const b = parseProduct(`${mg.text}\nhttps://shop.mango.com/fr/fr/p/homme/chemises/regular-fit/chemise-100-coton-oxford/37074438/01/00`);
  eq(mg.name, 'Chemise 100% coton Oxford'); eq(b.brand, 'Mango'); eq(b.sub, 'chemise'); eq(b.color, 'white'); eq(b.price, 45.99); eq(b.composition, '100 % coton'); eq(b.fit, 'regular');
});

test('Réponse ChatGPT copiée : relue champ par champ, incertitudes ignorées', () => {
  const answer = `Voici l'identification :\n**Nom :** Blazer en laine anthracite\n**Marque :** inconnue\n**Type :** Veste : Blazer\n**Couleur :** Anthracite\n**Couleur secondaire :** aucune\n**Motif :** Chevrons\n**Matière :** Laine\n**Composition :** inconnue\n**Coupe :** Ajustée/slim\n**Saisons :** automne, hiver\n**Formalité :** 4\n**Confiance :** moyenne\n**Remarque :** Photographiez l'étiquette pour confirmer la composition.`;
  const p = parseProduct(answer);
  eq(p.name, 'Blazer en laine anthracite'); eq(p.brand, undefined); eq(p.category, 'veste'); eq(p.sub, 'blazer'); eq(p.color, 'charcoal'); eq(p.color2, undefined);
  eq(p.pattern, 'Chevrons'); eq(p.material, 'Laine'); eq(p.composition, undefined); eq(p.fit, 'slim'); eq(p.seasons.join(','), 'autumn,winter'); eq(p.formality, 4);
  eq(p.confidence, 'moyenne'); ok(/étiquette/.test(p.remark));
  const q = parseStructured('- Nom : Chino beige\n- Type : Bas : Chino\n- Couleur : Beige\n- Composition : 98 % coton, 2 % élasthanne\n- Saisons : toutes');
  eq(q.sub, 'chino'); eq(q.color, 'beige'); eq(q.composition, '98 % coton, 2 % élasthanne'); eq(q.seasons.length, 0);
  eq(parseStructured('Chemise Oxford bleu ciel 29,90 €'), null);
  ok(/Blazer/.test(assistantPrompt()) && /Anthracite/.test(assistantPrompt()), 'consigne incomplète');
});

test('JSON collé (ChatGPT) : clés françaises ou anglaises, bloc de code, valeurs inconnues ignorées', () => {
  const fr = 'Voici le résultat :\n```json\n{\n  "nom": "Pantalon flanelle gris moyen",\n  "marque": "inconnue",\n  "type": "Pantalon flanelle",\n  "couleur": "Gris moyen",\n  "couleur_secondaire": "aucune",\n  "motif": "Uni",\n  "matiere": "Flanelle",\n  "composition": "100 % laine",\n  "coupe": "Droite légèrement fuselée",\n  "saisons": ["automne", "hiver"],\n  "formalite": 4,\n  "chaleur": 4,\n  "confiance": "élevée",\n  "remarque": "Vérifier la composition sur l\'étiquette."\n}\n```';
  const a = parseProduct(fr);
  eq(a.name, 'Pantalon flanelle gris moyen'); eq(a.brand, undefined); eq(a.sub, 'flanelle'); eq(a.category, 'bas'); eq(a.color, 'mid-gray'); eq(a.color2, undefined);
  eq(a.material, 'Flanelle'); eq(a.composition, '100 % laine'); eq(a.fit, 'tapered'); eq(a.seasons.join(','), 'autumn,winter'); eq(a.formality, 4); eq(a.warmth, 4); eq(a.confidence, 'elevee');
  const en = parseProduct('{"name":"Navy cotton chinos","brand":"Uniqlo","type":"chinos","color":"navy","material":"cotton","fit":"slim","seasons":"all","price":"39.90","size":"32"}');
  eq(en.brand, 'Uniqlo'); eq(en.sub, 'chino'); eq(en.color, 'navy'); eq(en.material, 'Coton'); eq(en.fit, 'slim'); eq(en.seasons.length, 0); eq(en.price, 39.9); eq(en.size, '32');
  eq(extractJSON('pas de json'), null); eq(extractJSON('{"nom": "x",}').nom, 'x');
  ok(/```json/.test(assistantPrompt()), 'la consigne doit demander du JSON');
  eq(parseStructured(assistantPrompt()), null);
  eq(parseStructured('{"type": "pull col roulé", "couleur": "écru"}').sub, 'col-roule');
});

test('Couleurs du dressing : palette étendue, JSON, code hexadécimal, couleur inconnue signalée', () => {
  GARMENT_COLORS.forEach((c) => { ok(isValidHex(c.hex), c.id); ok(COLOR_TRAITS[c.id], `traits manquants : ${c.id}`); eq(COLOR_BY_ID[c.id].name, c.name); });
  eq(new Set(GARMENT_COLORS.map((c) => c.id)).size, GARMENT_COLORS.length, 'identifiants en double');
  const j = (o) => parseProduct(JSON.stringify({ nom: 'x', type: 'Pull', ...o }));
  eq(j({ couleur: 'Vert bouteille' }).color, 'bottle-green'); eq(j({ couleur: 'rose pâle' }).color, 'pale-pink'); eq(j({ couleur: 'Bordeaux' }).color, 'burgundy');
  eq(j({ color: 'mustard yellow' }).color, 'mustard'); eq(j({ couleur: 'Kaki' }).color, 'khaki'); eq(j({ couleur: 'Rouille' }).color, 'rust'); eq(j({ couleur: 'violet' }).color, 'purple');
  const h = j({ couleur: 'Bleu glacier', couleur_hex: '#a8c8d8' });
  eq(h.color, undefined); eq(h.colorHex, '#A8C8D8'); eq(h.colorNearest, 'sky'); eq(h.colorUnknown, 'Bleu glacier');
  const u = j({ couleur: 'chartreuse fluo' }); eq(u.color, undefined); eq(u.colorUnknown, 'chartreuse fluo');
  eq(parseProduct('Pull col rond en laine vert').color, 'green'); eq(parseProduct('Jean droit indigo brut').color, 'indigo'); eq(parseProduct('Montre bracelet acier').color, 'silver');
  ok(/Vert bouteille/.test(assistantPrompt()) && /couleur_hex/.test(assistantPrompt()), 'consigne sans les nouvelles couleurs');
});

test('JSON réel (jean NEXT) : catégorie « Bas » ≠ chaussures, sous-catégorie, clés camelCase, composition en objet, notes', () => {
  const a = parseProduct("{\"name\": \"Jean bleu délavé NEXT Straight Fit\", \"brand\": \"NEXT\", \"model\": \"Blue Mid Tint Straight Fit Vintage Wash Denim Jeans\", \"reference\": \"AD0-970\", \"category\": \"Bas\", \"subcategory\": \"Jean\", \"size\": \"W30 / L29 (30S)\", \"fit\": \"Straight Fit\", \"primaryColor\": \"Bleu denim moyen délavé\", \"secondaryColor\": null, \"colorHex\": \"#486B83\", \"colorTone\": \"Froid\", \"pattern\": \"Uni avec délavage vintage\", \"material\": \"Denim stretch\", \"composition\": {\"cotton\": 99, \"elastane\": 1}, \"collection\": null, \"seasons\": [\"Printemps\", \"Été\", \"Automne\", \"Hiver\"], \"styles\": [\"Casual Chic\", \"Smart Casual\", \"Mediterranean Chic\", \"Élégance italienne décontractée\", \"Minimalisme\", \"Contemporary Classic\"], \"occasions\": [\"Quotidien\"], \"formalityLevel\": 2, \"originalPrice\": null, \"currentPrice\": null, \"currency\": \"EUR\", \"productUrl\": \"https://www.nextdirect.com/fr/en/style/st924502/ad0970\", \"imageUrls\": [], \"matchingColors\": [\"Écru\"], \"styleScore\": 82, \"identificationConfidence\": 99, \"identificationStatus\": \"verified\", \"sources\": [\"https://www.nextdirect.com/fr/en/style/st924502/ad0970\"], \"notes\": \"Référence complète sur étiquette AD0-970-138. Fabriqué au Pakistan. Tour de taille 76 cm et entrejambe 74 cm. Modèle et composition confirmés. Anciennes fiches commerciales redirigeant vers le catalogue. Code HEX estimé.\"}");
  eq(a.category, 'bas'); eq(a.sub, 'jean'); eq(a.name, 'Jean bleu délavé NEXT Straight Fit'); eq(a.brand, 'NEXT'); eq(a.ref, 'AD0-970'); eq(a.size, 'W30 / L29 (30S)');
  eq(a.fit, 'regular'); eq(a.color, 'mid-blue'); // « bleu délavé » #486B83 : le nom (bleu) et la nuance concordent
   eq(a.pattern, 'Uni'); eq(a.material, 'Denim'); eq(a.composition, '99 % coton, 1 % élasthanne');
  eq(a.seasons.length, 0); eq(a.formality, 2); eq(a.confidence, 'elevee'); eq(a.sourceUrl, 'https://www.nextdirect.com/fr/en/style/st924502/ad0970');
  eq(a.origin, 'Pakistan'); eq(a.measures.waist, 76); eq(a.measures.inseam, 74); ok(a.styles.includes('casual-chic') && a.styles.includes('italian') && a.styles.includes('scandi'), a.styles.join());
  ok(/Pakistan/.test(a.notes));
  eq(parseProduct('{"category": "Bas", "color": "navy"}').sub, 'pantalon'); eq(parseProduct('{"category": "Bas", "color": "navy"}').subGuessed, true);
  eq(parseStructured('Type : Bas\nCouleur : Marine\nMatière : Coton').category, 'bas');
  eq(parseProduct('{"type": "Baskets", "couleur": "Blanc", "nom": "Baskets cuir"}').sub, 'baskets');
});

test('Photo boutique : redressement automatique et encodage WebP/JPEG', async () => {
  const mask = (deg, w = 200, h = 300) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    x.translate(w / 2, h / 2); x.rotate((deg * Math.PI) / 180); x.fillStyle = '#000'; x.fillRect(-40, -110, 80, 220);
    return x.getImageData(0, 0, w, h).data;
  };
  const r6 = deskewAngle(mask(6), 200, 300); ok(Math.abs(r6 + 6) < 0.8, `attendu ≈ -6°, obtenu ${r6}`);
  const rm4 = deskewAngle(mask(-4), 200, 300); ok(Math.abs(rm4 - 4) < 0.8, `attendu ≈ 4°, obtenu ${rm4}`);
  eq(deskewAngle(mask(0), 200, 300), 0); eq(deskewAngle(mask(30), 200, 300), 0, 'pose volontaire non corrigée');
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillRect(0, 0, 32, 32);
  const b = await encodeImage(c, 0.8);
  eq(b.type, (await supportsWebP()) ? 'image/webp' : 'image/jpeg');
});

test('Photo boutique : petits îlots effacés, pièce (même en deux parties) conservée', () => {
  const w = 400, h = 500; const d = new Uint8ClampedArray(w * h * 4);
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[(y * w + x) * 4 + 3] = 255; };
  fill(100, 50, 190, 450); fill(210, 50, 300, 450); // deux jambes (pantalon) : deux grandes zones
  fill(10, 10, 16, 16); fill(380, 480, 386, 486); fill(30, 300, 34, 303); // poussières
  eq(keepMainRegions(d, w, h), 3);
  eq(d[(12 * w + 12) * 4 + 3], 0); eq(d[(200 * w + 150) * 4 + 3], 255); eq(d[(200 * w + 250) * 4 + 3], 255);
});

test('Lien produit : photos de l\'article et coloris proposés (Mango, Uniqlo)', async () => {
  const mg = await (await fetch('./fixture-mg.json')).json();
  const mi = pageImages(mg.content); ok(mi.length >= 5, `photos Mango : ${mi.length}`); ok(mi.every((i) => !/wid=40\b/.test(i.url)), 'pastilles exclues');
  const mv = colorVariants(mg.content); eq(mv.map((v) => v.name).join(','), 'Blanc,Kaki,Beige,Bleu ciel'); eq(mv[0].selected, true); eq(mv[1].code, '37'); ok(/37074438\/37\/00/.test(mv[1].href));
  const murl = 'https://shop.mango.com/fr/fr/p/homme/chemises/regular-fit/chemise-100-coton-oxford/37074438/01/00';
  eq(currentColorCode(murl, mi), '01');
  const kaki = imagesForColor(mi, '01', '37'); ok(kaki.length && kaki.every((i) => /37074438-37-/.test(i.url)), kaki.map((i) => i.url).join(' '));
  const uq = await (await fetch('./fixture-uq.json')).json();
  eq(colorVariants('![Image 9: 06](https://x.com/chip/goods_06_1_chip.jpg) ![Image 10: default image](https://x.com/chip/goods_00_1_chip.jpg) ![Image 3: GRIS](https://x.com/chip/goods_06_1_chip.jpg)').map((v) => v.name).join(), 'Gris');
  const uv = colorVariants(uq.content); ok(uv.some((v) => v.name === 'Bleu marine' && v.code === '69'), uv.map((v) => `${v.name}:${v.code}`).join(','));
  const ui = pageImages(uq.content); ok(ui.some((i) => /eugoods_06_450259/.test(i.url)), 'photo Uniqlo manquante');
  eq(currentColorCode('https://www.uniqlo.com/fr/fr/products/E450259-000/00?colorDisplayCode=06', ui), '06');
  ok(imagesForColor(ui, '06', '69').every((i) => /goods_69_450259/.test(i.url)));
});

test('Occasions : chaque moment de la journée a sa propre tenue (le style ne l\'emporte plus sur l\'occasion)', () => {
  const C = (id) => ({ id }); let n = 0;
  const G = (category, sub, name, color) => ({ id: `o${++n}`, category, sub, name, color: C(color), availability: 'clean' });
  const W = [
  G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'chemise', 'Oxford ciel', 'sky'), G('haut', 'polo', 'Polo maille marine', 'navy'),
  G('haut', 'pull', 'Pull taupe', 'taupe'), G('haut', 'tee-shirt', 'Tee-shirt blanc', 'white'), G('haut', 'col-roule', 'Col roulé noir', 'black'), G('haut', 'sweat', 'Sweat gris', 'mid-gray'),
  G('bas', 'chino', 'Chino cognac', 'camel'), G('bas', 'chino', 'Chino taupe Zara', 'taupe'), G('bas', 'jean', 'Jean NEXT', 'denim'), G('bas', 'pantalon', 'Pantalon gris', 'mid-gray'),
  G('veste', 'blazer', 'Blazer marine', 'navy'), G('veste', 'veste-costume', 'Veste costume anthracite', 'charcoal'), G('bas', 'pantalon-costume', 'Pantalon costume anthracite', 'charcoal'), G('veste', 'surchemise', 'Surchemise olive', 'olive'),
  G('chaussures', 'mocassins', 'Mocassins marron', 'chocolate'), G('chaussures', 'baskets', 'Baskets blanches', 'white'), G('chaussures', 'derbies', 'Derbies noires', 'black'), G('chaussures', 'chelsea', 'Chelsea daim', 'chocolate'),
  G('manteau', 'manteau', 'Manteau camel', 'camel'),
  G('ceinture', 'ceinture-cuir', 'Ceinture marron', 'chocolate'),
];
  const best = (occ) => { const r = recommend({ garments: W, occasionId: occ, season: 'autumn', date: new Date('2026-11-27') }); return r.options.find((o) => o.mode === 'italian') || r.options[0]; };
  const keys = ['daily', 'client', 'office', 'restaurant', 'walk', 'elegant-dinner'].map((o) => best(o));
  // Un seul polo en maille : le vrai look italien peut revenir d'une occasion à l'autre, mais jamais un faux titre « à l'italienne »
  ok(new Set(keys.map((o) => ['top', 'bottom', 'layer', 'shoes'].map((k) => o.pieces[k]?.id).join('|'))).size >= 4, 'des occasions donnent la même tenue');
  for (const o of keys) ok(MODE_STYLES.italian.includes(o.style.id) || !/italien/i.test(o.title), `titre italien sur une tenue ${o.style.id} : ${o.title}`);
  ok(['blazer', 'veste-costume'].includes(keys[5].pieces.layer?.sub), 'dîner élégant sans veste');
  ok(keys[5].pieces.top.sub !== 'polo' && keys[1].pieces.layer, 'client/dîner trop décontractés');
  ok(['baskets', 'bottines', 'chelsea'].includes(keys[4].pieces.shoes.sub), 'promenade trop habillée');
});

test('La pièce qui manque : blazer suggéré pour un dîner élégant sans veste, jamais une pièce déjà possédée', () => {
  const C = (id) => ({ id }); let n = 0;
  const G = (category, sub, name, color) => ({ id: `m${++n}`, category, sub, name, color: C(color), availability: 'clean' });
  const W = [G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'polo', 'Polo marine', 'navy'), G('bas', 'chino', 'Chino taupe', 'taupe'), G('bas', 'jean', 'Jean', 'denim'),
    G('chaussures', 'mocassins', 'Mocassins', 'chocolate'), G('chaussures', 'baskets', 'Baskets', 'white'), G('manteau', 'manteau', 'Manteau camel', 'camel')];
  const r = recommend({ garments: W, occasionId: 'elegant-dinner', season: 'autumn', date: new Date('2026-11-27') });
  const u = r.options[0].upgrade;
  ok(u, 'aucune suggestion');
  eq(u.role, 'layer'); ok(['blazer'].includes(u.item.sub), u.item.name);
  ok(/veste est attendue/.test(u.text), u.text);
  // Pièce déjà possédée : jamais proposée.
  const W2 = [...W, G('veste', 'blazer', 'Blazer marine', 'navy')];
  const r2 = recommend({ garments: W2, occasionId: 'elegant-dinner', season: 'autumn', date: new Date('2026-11-27') });
  r2.options.forEach((o) => ok(!(o.upgrade && o.upgrade.item.sub === 'blazer' && o.upgrade.item.color === 'navy'), 'blazer marine déjà possédé proposé'));
  // Tenue déjà complète et juste : pas de suggestion forcée.
  ok(missingPieceFor(r2.options[0], W2, { occasionId: 'elegant-dinner', season: 'autumn', minGain: 99 }) === null);
});

test('Rotation : sur 14 jours sans noter les ports, les pantalons et les hauts tournent, et le manteau sort en novembre', () => {
  let n = 0;
  const G = (category, sub, name, color) => ({ id: `r${++n}`, category, sub, name, color: { id: color }, availability: 'clean' });
  const W = () => { n = 0; return [
  G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'chemise', 'Oxford ciel', 'sky'), G('haut', 'polo', 'Polo maille marine', 'navy'),
  G('haut', 'pull', 'Pull taupe', 'taupe'), G('haut', 'tee-shirt', 'Tee-shirt blanc', 'white'), G('haut', 'col-roule', 'Col roulé noir', 'black'), G('haut', 'pull', 'Pull bordeaux', 'burgundy'),
  G('bas', 'chino', 'Chino cognac', 'camel'), G('bas', 'chino', 'Chino taupe Zara', 'taupe'), G('bas', 'jean', 'Jean NEXT', 'indigo'), G('bas', 'pantalon', 'Pantalon gris', 'mid-gray'), G('bas', 'chino', 'Chino beige', 'beige'), G('bas', 'chino', 'Chino olive', 'olive'),
  G('veste', 'blazer', 'Blazer marine', 'navy'), G('veste', 'surchemise', 'Surchemise olive', 'olive'),
  G('chaussures', 'mocassins', 'Mocassins marron', 'chocolate'), G('chaussures', 'baskets', 'Baskets blanches', 'white'), G('chaussures', 'chelsea', 'Chelsea daim', 'chocolate'), G('chaussures', 'derbies', 'Derbies noires', 'black'),
  G('manteau', 'manteau', 'Manteau camel', 'camel'), G('manteau', 'trench', 'Trench beige', 'beige'),
]; };
  const gs = W(); const proposed = {}; const bottoms = {}; const tops = {}; let coats = 0;
  for (let d = 0; d < 14; d++) {
    const date = new Date(2026, 10, 16 + d, 8);
    const r = recommend({ garments: gs, occasionId: 'daily', date, now: date.getTime(), proposed });
    const o = r.options.find((x) => x.mode === 'italian') || r.options[0];
    bottoms[o.pieces.bottom.name] = (bottoms[o.pieces.bottom.name] || 0) + 1; tops[o.pieces.top.name] = (tops[o.pieces.top.name] || 0) + 1; if (o.pieces.outer) coats++;
    for (const k of ['top', 'bottom', 'shoes']) (proposed[o.pieces[k].id] ||= []).push(date.toISOString());
  }
  ok(Object.keys(bottoms).length >= 4, JSON.stringify(bottoms));
  ok(Math.max(...Object.values(bottoms)) <= 7, JSON.stringify(bottoms));
  ok(Object.keys(tops).length >= 4, JSON.stringify(tops));
  eq(coats, 14);
  ok(climateFeel(new Date(2026, 10, 27)) <= 10 && climateFeel(new Date(2026, 6, 15)) >= 20);
});
test('Couleurs : un pull taupe sur un chino beige n\'est plus pénalisé ; un jean indigo profite de la matrice', () => {
  ok(paletteNote({ top: 'taupe', bottom: 'beige' }).note >= 8.4);
  ok(paletteNote({ top: 'white', bottom: 'indigo' }).note > 8.4);
});
test('Dressing rangé : catégories dans l\'ordre, types groupés, du clair au foncé', () => {
  const g = (id, category, sub, color) => ({ id, name: id, category, sub, color: { id: color } });
  const o = closetOrder([g('a', 'chaussures', 'baskets', 'white'), g('b', 'haut', 'pull', 'navy'), g('c', 'haut', 'chemise', 'navy'), g('d', 'haut', 'chemise', 'white'), g('e', 'accessoire', 'montre', 'black'), g('f', 'bas', 'chino', 'beige')]).map((x) => x.id).join('');
  eq(o, 'dcbfae');
});

test('Bilan : vrais manques, achats utiles de saison, aucun achat déjà possédé', () => {
  let n = 0; const G = (category, sub, name, color, x = {}) => ({ id: `b${++n}`, category, sub, name, color: { id: color }, availability: 'clean', ...x });
  const W = [G('haut', 'chemise', 'Chemise anthracite', 'charcoal'), G('haut', 'polo', 'Polo marine', 'navy'), G('haut', 'tee-shirt', 'Tee blanc', 'white'), G('haut', 'chemise', 'Chemise blanche', 'white'),
    G('bas', 'chino', 'Chino cognac', 'camel'), G('bas', 'chino', 'Chino taupe', 'taupe'), G('bas', 'jean', 'Jean', 'indigo'),
    G('chaussures', 'baskets', 'Baskets', 'white'), G('chaussures', 'mocassins', 'Mocassins daim', 'suede-brown', { material: 'Daim' })];
  const ids = wardrobeGaps(W).map((g) => g.id);
  ['no-coat', 'no-warm-top', 'no-rain-shoes', 'no-blazer'].forEach((id) => ok(ids.includes(id), id));
  const a = wardrobeAudit(W, { date: new Date(2026, 10, 27, 9) });
  ok(a.buys.length >= 3, 'pas assez d\'achats');
  ok(a.buys.slice(0, 3).some((b) => b.item.role === 'outer'), 'manteau absent du top 3 en novembre');
  ok(a.buys.every((b) => b.item.sub !== 'bermuda'), 'bermuda proposé en novembre');
  ok(a.buys.every((b) => !(b.item.sub === 'chino' && ['camel', 'taupe'].includes(b.item.color))), 'achat déjà possédé');
  eq(new Set(a.buys.map((b) => b.item.id)).size, a.buys.length);
  ok(a.coverage.length === 9 && a.outfits > 0);
  ok(a.keys.every((k) => ['haut', 'bas', 'chaussures'].includes(k.g.category)));
});

test('Travail (ménage) : pièces robustes et foncées, jamais de laine, de daim ni de pièce chère ; kit proposé s\'il manque', () => {
  let n = 0; const G = (category, sub, name, color, x = {}) => ({ id: `w${++n}`, category, sub, name, color: { id: color }, availability: 'clean', ...x });
  const W = [G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'pull', 'Pull mérinos', 'navy', { material: 'Mérinos' }), G('haut', 'tee-shirt', 'Tee marine', 'navy'), G('haut', 'polo-sport', 'Polo piqué noir', 'black'),
    G('bas', 'chino', 'Chino beige', 'beige'), G('bas', 'jogging', 'Jogging anthracite', 'charcoal'), G('bas', 'jean', 'Jean cher', 'indigo', { price: 120 }),
    G('chaussures', 'mocassins', 'Mocassins daim', 'suede-brown', { material: 'Daim' }), G('chaussures', 'baskets', 'Baskets noires', 'black'), G('veste', 'blazer', 'Blazer', 'navy')];
  const r = recommend({ garments: W, occasionId: 'work-cleaning', date: new Date(2026, 10, 27, 9) });
  ok(r.options.length, 'aucune tenue de travail');
  for (const o of r.options) {
    ok(!['chemise', 'pull', 'blazer'].includes(o.pieces.top.sub) && !o.pieces.layer, 'pièce inadaptée');
    eq(o.pieces.shoes.sub, 'baskets'); ok(o.pieces.bottom.sub !== 'jean', 'jean à 120 € proposé');
  }
  eq(r.options[0].pieces.bottom.sub, 'jogging');
  ok(/chère/.test(workwearIssue(W[6])) && /fragile/.test(workwearIssue(W[1])));
  const kit = workKitStatus(W);
  ok(!kit.find((k) => k.item.id === 'w3').ok, 'chaussures de sécurité');
  eq(kit.find((k) => k.item.id === 'w1').have.length, 2); // tee-shirt marine + polo piqué noir
  ok(!r.options[0].upgrade);
});
test('Capsule : pièces détectées dans le dressing (même type, couleur exacte ou proche), une seule fois chacune', () => {
  let n = 0; const G = (category, sub, color, x = {}) => ({ id: `c${++n}`, category, sub, name: sub, color: { id: color }, ...x });
  const W = [G('veste', 'blazer', 'navy'), G('haut', 'chemise', 'white'), G('haut', 'chemise', 'sky'), G('bas', 'jean', 'indigo'), G('bas', 'chino', 'camel'),
    G('chaussures', 'mocassins', 'suede-brown'), G('haut', 'polo', 'navy'), G('bas', 'chino', 'olive')];
  const d = detectCapsule(W);
  eq(d[1].quality, 2); eq(d[2].quality, 2); eq(d[3].quality, 2); eq(d[8].quality, 2); eq(d[4].quality, 2);
  ok(d[9], 'mocassins marron (daim) non détectés');
  ok(!d[23], 'la même chemise blanche comptée deux fois');
  ok(!d[16], 'chemise ordinaire prise pour du lin');
  const st = capsuleState({ 1: { owned: false } }, W);
  eq(st[1].owned, false); eq(st[2].auto, true);
  const st2 = capsuleState({ 3: { owned: true } }, W); eq(st2[3].garmentId, d[3].garmentId);
});

test('Avant d\'acheter : doublon déconseillé, manque prioritaire conseillé, pièce isolée refusée', () => {
  let n = 0; const G = (category, sub, name, color, x = {}) => ({ id: `p${++n}`, category, sub, name, color: { id: color }, availability: 'clean', ...x });
  const W = [G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'polo', 'Polo marine', 'navy'), G('haut', 'tee-shirt', 'Tee blanc', 'white'), G('haut', 'chemise', 'Chemise ciel', 'sky'),
    G('bas', 'chino', 'Chino beige', 'beige'), G('bas', 'jean', 'Jean', 'indigo'), G('bas', 'chino', 'Chino marine', 'navy'),
    G('chaussures', 'mocassins', 'Mocassins', 'chocolate'), G('chaussures', 'baskets', 'Baskets', 'white')];
  const date = new Date(2026, 10, 27, 9);
  const dup = evaluatePurchase({ sub: 'chino', color: 'beige', price: 40 }, W, { date });
  eq(dup.verdict, 'skip'); ok(dup.similar.length === 1);
  const coat = evaluatePurchase({ sub: 'manteau', color: 'navy', material: 'Laine', price: 180 }, W, { date });
  eq(coat.verdict, 'buy'); ok(coat.gapsClosed.some((g) => g.id === 'no-coat'));
  const odd = evaluatePurchase({ sub: 'pantalon', color: 'burgundy', price: 60 }, W, { date });
  ok(odd.verdict !== 'buy', odd.verdict);
  ok(coat.costPerWear > 0 && coat.examples.length >= 1);
  eq(parseProduct('Uniqlo tee-shirt de travail noir 9,90 €').sub, 'tee-shirt-travail');
  eq(parseProduct('Chaussures de sécurité S1P SRC légères').sub, 'chaussures-travail');
  eq(parseProduct('Pantalon de travail stretch genoux renforcés').sub, 'pantalon-travail');
});
test('Tenue de travail gardée plusieurs jours : pas de panier à linge avant le nombre de jours choisi', () => {
  const g = { id: 't', sub: 'tee-shirt-travail', availability: 'clean', wearsSinceWash: 0 };
  eq(afterWear2(g, { minWears: 3 }).availability, 'worn');
  eq(afterWear2({ ...g, wearsSinceWash: 2 }, { minWears: 3 }).availability, 'to-wash');
  eq(afterWear2(g).availability, 'to-wash');
});
test('Choisir « sans veste » est respecté', () => {
  let n = 0; const G = (category, sub, color) => ({ id: `n${++n}`, category, sub, name: sub, color: { id: color }, availability: 'clean' });
  const W = [G('haut', 'chemise', 'white'), G('bas', 'pantalon', 'mid-gray'), G('chaussures', 'derbies', 'chocolate'), G('veste', 'blazer', 'navy')];
  const r = recommend({ garments: W, occasionId: 'client', season: 'autumn', imposed: { layer: null } });
  ok(r.options.length && r.options.every((o) => !o.pieces.layer));
});

test('Agenda : fichier .ics (répétition hebdomadaire, annulé ignoré) et texte collé, occasion reconnue', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a1', 'SUMMARY:Rendez-vous client Dupont', 'DTSTART:20261201T130000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a2', 'SUMMARY:Ménage bureaux', 'LOCATION:Mérignac', 'DTSTART;TZID=Europe/Paris:20261130T080000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH;COUNT=4', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a3', 'SUMMARY:Dîner annulé', 'STATUS:CANCELLED', 'DTSTART;VALUE=DATE:20261205', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a4', 'SUMMARY:Mariage de L\\, et P', 'DTSTART;VALUE=DATE:20261212', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const ev = parseICS(ics, { from: new Date(2026, 10, 27), days: 60 });
  eq(ev.filter((e) => /Ménage/.test(e.title)).map((e) => e.date).join(','), '2026-11-30,2026-12-03,2026-12-07,2026-12-10');
  ok(!ev.some((e) => /annulé/.test(e.title)));
  eq(occasionForEvent(ev.find((e) => /client/.test(e.title))).occasionId, 'client');
  eq(occasionForEvent(ev.find((e) => /Ménage/.test(e.title))).occasionId, 'work-cleaning');
  eq(occasionForEvent(ev.find((e) => /Mariage/.test(e.title))).occasionId, 'wedding');
  const tx = parseAgendaText('28/11 14h rendez-vous client Dupont\ndemain 8h30 ménage bureaux\n12 décembre dîner au restaurant\nrien ici', { now: new Date(2026, 10, 27, 10) });
  eq(tx.length, 3);
  eq(tx[0].date, '2026-11-28'); eq(tx[0].time, '08:30'); ok(/ménage bureaux/.test(tx[0].title), tx[0].title);
  eq(tx[1].time, '14:00'); eq(tx[1].title, 'rendez-vous client Dupont');
  eq(tx[2].date, '2026-12-12'); eq(occasionForEvent(tx[2]).occasionId, 'restaurant');
  eq(occasionForEvent({ title: 'Entretien d\'embauche chez X' }).occasionId, 'interview');
});
test('Styles et raisons propres à l\'événement (pas les mêmes partout)', () => {
  let n = 0; const G = (category, sub, name, color) => ({ id: `e${++n}`, category, sub, name, color: { id: color }, availability: 'clean' });
  const W = [G('haut', 'chemise', 'Chemise blanche', 'white'), G('haut', 'col-roule', 'Col roulé noir', 'black'), G('haut', 'tee-shirt', 'Tee blanc', 'white'), G('haut', 'polo', 'Polo marine', 'navy'),
    G('bas', 'pantalon', 'Pantalon gris', 'mid-gray'), G('bas', 'jean', 'Jean', 'indigo'), G('bas', 'chino', 'Chino beige', 'beige'),
    G('veste', 'blazer', 'Blazer marine', 'navy'), G('chaussures', 'derbies', 'Derbies', 'chocolate'), G('chaussures', 'baskets', 'Baskets', 'white'), G('chaussures', 'chelsea', 'Chelsea', 'chocolate')];
  const date = new Date(2026, 10, 27, 9);
  const c = recommend({ garments: W, occasionId: 'client', date }); const w = recommend({ garments: W, occasionId: 'walk', date });
  eq(c.options[0].title, looksFor({ id: 'client' })[0].name); eq(w.options[0].title, looksFor({ id: 'walk' })[0].name);
  ok(c.options[0].reasons[0] !== w.options[0].reasons[0]);
  ok(/Pièce/.test(c.options[0].reasons[1]), c.options[0].reasons[1]);
  ok(!c.options[0].reasons.some((r) => /^Formalité/.test(r)), 'phrase générique de formalité');
});

test('Client + travail : une seule tenue nette et pratique, veste à enfiler pour le rendez-vous ; agenda combiné', () => {
  let n = 0; const G = (category, sub, name, color, x = {}) => ({ id: `cw${++n}`, category, sub, name, color: { id: color }, availability: 'clean', ...x });
  const W = [G('haut', 'polo-sport', 'Polo piqué marine', 'navy'), G('haut', 'col-roule', 'Col roulé mérinos', 'black', { material: 'Mérinos' }), G('haut', 'chemise', 'Oxford ciel', 'sky'),
    G('bas', 'chino', 'Chino anthracite', 'charcoal'), G('bas', 'jogging', 'Jogging', 'mid-gray'), G('bas', 'pantalon', 'Pantalon laine', 'mid-gray', { material: 'Laine' }),
    G('chaussures', 'baskets', 'Baskets noires', 'black'), G('chaussures', 'derbies', 'Derbies', 'chocolate'), G('veste', 'blazer', 'Blazer laine', 'navy', { material: 'Laine' })];
  const r = recommend({ garments: W, occasionId: 'client-work', date: new Date(2026, 10, 27, 9) });
  const o = r.options[0];
  eq(o.pieces.bottom.sub, 'chino'); eq(o.pieces.shoes.sub, 'baskets'); ok(['polo-sport', 'chemise'].includes(o.pieces.top.sub), o.pieces.top.sub);
  ok(r.options.every((x) => x.pieces.bottom.sub !== 'jogging' && x.pieces.top.sub !== 'col-roule'));
  ok(!o.layer || o.reasons.some((x) => /enfilez/.test(x)));
  const plan = dayPlan([{ date: '2026-12-01', title: 'Client Dupont', occasionId: 'client' }, { date: '2026-12-01', title: 'Ménage bureaux', occasionId: 'work-cleaning' }], () => 3);
  eq(plan[0].main.occasionId, 'client-work'); eq(plan[0].main.title, 'Client Dupont + Ménage bureaux');
  const g = mapGoogleEvents([{ id: 'x', summary: 'RDV client', start: { dateTime: '2026-12-02T14:00:00+01:00' } }, { id: 'y', summary: 'Mariage', start: { date: '2026-12-12' } }, { id: 'z', summary: 'Annulé', status: 'cancelled', start: { date: '2026-12-03' } }]);
  eq(g.length, 2); eq(g[1].date, '2026-12-12'); eq(g[1].allDay, true); eq(g[0].date, '2026-12-02');
  eq(mirror('M10 20 L30 40'), 'M210 20 L190 40');
});

test('Zara : pantalon « taille jogging » = chino, « marron clair chiné », prix soldé, taille et référence écrites', () => {
  const r = readerToText({ title: 'PANTALON TAILLE JOGGING EASY CARE', description: '', content: '# PANTALON TAILLE JOGGING EASY CARE\n\n~~35,95 EUR~~-40,00%21,57 EUR\n\nComposition : 77% polyester 20% viscose 3% élasthanne' });
  eq(r.text.includes('21,57 €'), true, r.text);
  const own = 'MARRON CLAIR CHINÉ 0347/890/723 taille S';
  const p = parseProduct(`${r.text}\nhttps://www.zara.com/fr/fr/pantalon-regular-fit-easy-care-p00347890.html?v1=545490301 ${own}`);
  eq(p.sub, 'chino'); eq(p.category, 'bas'); eq(p.price, 21.57); eq(p.size, 'S'); eq(p.ref, '0347/890/723'); eq(p.brand, 'Zara'); eq(p.fit, 'regular');
  eq(parseProduct(own).color, 'taupe'); eq(parseProduct('chino marron clair').color, 'camel'); eq(parseProduct('Jogging en molleton gris').sub, 'jogging');
});


test('Style reconnu de la tenue (italien, français, britannique…) et pièces manquantes par style', () => {
  const G = (id, sub, color, material = '') => ({ id, name: `${sub} ${color}`, sub, color: { id: color, hex: COLOR_BY_ID[color].hex, name: color }, material });
  eq(identifyStyle({ top: G('a', 'polo', 'navy', 'Maille coton'), bottom: G('b', 'pantalon', 'ecru'), shoes: G('c', 'mocassins', 'chocolate', 'Daim') }).id, 'italian');
  eq(identifyStyle({ top: G('a', 'chemise', 'white'), bottom: G('b', 'jean', 'indigo'), layer: G('l', 'blazer', 'black'), shoes: G('c', 'chelsea', 'black') }).id, 'french');
  eq(identifyStyle({ top: G('a', 'chemise', 'sky'), bottom: G('b', 'flanelle', 'mid-gray', 'Flanelle'), layer: G('l', 'blazer', 'chocolate', 'Tweed'), shoes: G('c', 'derbies', 'dark-brown'), accessories: [G('t', 'cravate', 'burgundy')] }).id, 'british');
  eq(identifyStyle({ top: G('a', 'chemise', 'sky', 'Coton Oxford'), bottom: G('b', 'chino', 'beige'), shoes: G('c', 'bateau', 'chocolate'), belt: G('d', 'ceinture-tressee', 'navy') }).id, 'ivy');
  eq(identifyStyle({ top: G('a', 'tee-shirt', 'white') }, { occasion: { workwear: true } }).id, 'workwear');
  const it = identifyStyle({ top: G('a', 'polo', 'navy'), bottom: G('b', 'chino', 'beige'), shoes: G('c', 'mocassins', 'chocolate') });
  ok(it.label && it.origin && it.why, JSON.stringify(it));
  ok(Object.keys(STYLE_SIGNS).every((k) => STYLE_KITS[k]?.length >= 4), 'un kit par style');
  const cov = styleCoverage([G('a', 'polo', 'navy'), G('b', 'mocassins', 'chocolate'), G('c', 'chino', 'olive')], [{ id: 'italian', pct: 50 }, { id: 'scandi', pct: 5 }]);
  eq(cov[0].owned, 3); ok(cov[0].toBuy.some((x) => /lin/.test(x.name)));
  eq(cov[1].owned, 0); eq(cov[1].near, 1); eq(cov[1].status, 'missing'); eq(cov[1].toBuy.length, STYLE_KITS.scandi.length - 1);
  eq(styleCoverage([], SCHOOL_STYLES.map((id) => ({ id }))).length, 5);
});


test('Tenue à plat : vraies photos des pièces, veste à gauche, haut et pantalon à droite', () => {
  const G = (id, sub, photos = []) => ({ id, name: sub, sub, color: { id: 'navy', hex: '#22344E' }, photoIds: photos });
  const h = String(lookbookHTML({ layer: G('l', 'blazer', ['p1', 'p2']), top: G('t', 'chemise', ['p3']), bottom: G('b', 'chino'), shoes: G('s', 'mocassins', ['p4']) }));
  ok(h.includes('lb-layered') && h.includes('data-photo-list="p1,p2"') && h.includes('data-photo="p3"'), h);
  ok(h.indexOf('lb-layer') < h.indexOf('lb-shoes') && h.indexOf('lb-top') < h.indexOf('lb-bottom'));
  const h2 = String(lookbookHTML({ outer: G('o', 'manteau', ['m']), layer: G('l', 'blazer', ['n']), top: G('t', 'pull', ['k']) }));
  ok(h2.indexOf('lb-outer') < h2.indexOf('lb-small lb-layer') || h2.includes('lb-layer lb-small'), h2);
  ok(h.includes('g-placeholder'), 'pièce sans photo : silhouette dans sa couleur');
  ok(String(lookbookHTML({ top: G('t', 'polo', ['x']), bottom: G('b', 'chino', ['y']) })).includes('lb-simple'));
});


test('Consigne ChatGPT : toutes les pièces, façon de porter, décor selon l\'occasion', () => {
  const G = (sub, name, color, extra = {}) => ({ id: sub, name, sub, color: { id: color, name: color === 'navy' ? 'Marine' : 'Blanc' }, ...extra });
  const t = wearPrompt({ layer: G('blazer', 'Blazer marine (démo)', 'navy', { material: 'Laine' }), top: G('chemise', 'Chemise blanche', 'white'), bottom: G('chino', 'Chino', 'navy'), belt: G('ceinture-cuir', 'Ceinture', 'navy'), shoes: G('derbies', 'Derbies', 'navy') }, { occasion: { id: 'client', name: 'Rencontre client' }, style: { label: 'business casual', why: 'blazer, chemise' }, date: new Date(2026, 10, 28) });
  ok(/1\. Veste : Blazer marine \(marine, laine\)/.test(t), t);
  ok(!/démo/.test(t)); ok(/- Haut : rentrée dans le pantalon/.test(t), t); ok(/- Veste : bouton du haut fermé/.test(t)); ok(/- Pantalon : sans cassure/.test(t));
  ok(/bureaux/.test(t) && /en automne/.test(t) && /Style : business casual/.test(t));
});


test('Comment porter : chemise rentrée avec ceinture, polo piqué dehors, ourlet du jean, chaussettes', () => {
  const C = (sub, color = 'navy') => G(sub, 'x', color);
  const a = howToWear({ top: C('chemise', 'white'), bottom: C('pantalon', 'mid-gray'), layer: C('blazer'), belt: C('ceinture-cuir', 'chocolate'), shoes: C('derbies', 'chocolate') }, { occasion: { formality: [4, 5] }, env: { cold: true } });
  const by = Object.fromEntries(a.map((x) => [x.role, x]));
  ok(/^Rentrée/.test(by.top.short) && /dépassent d'environ 1 cm/.test(by.top.tip), by.top.tip);
  ok(/Bouton du haut fermé/.test(by.layer.short)); ok(/Légère cassure/.test(by.bottom.short)); ok(/mi-mollet/.test(by.shoes.short)); ok(/Assortie/.test(by.belt.short));
  const b = Object.fromEntries(howToWear({ top: C('polo-sport'), bottom: C('jean'), shoes: C('baskets', 'white') }, { env: { hot: true } }).map((x) => [x.role, x]));
  ok(/dehors/.test(b.top.short)); ok(/Revers|ourlet/i.test(b.bottom.short)); ok(/invisibles/.test(b.shoes.short));
  const c = Object.fromEntries(howToWear({ top: C('pull', 'ecru'), bottom: C('chino', 'beige'), shoes: C('mocassins', 'chocolate') }, { env: { hot: true } }).map((x) => [x.role, x]));
  ok(/jamais rentré/.test(c.top.short)); ok(/roulé 2 fois/.test(c.bottom.short));
  const bad = howToWear({ top: C('chemise', 'white'), bottom: C('chino', 'beige'), belt: C('ceinture-cuir', 'black'), shoes: C('mocassins', 'chocolate') }, {});
  ok(bad.find((x) => x.role === 'belt').short.startsWith('Attention'));
});

test('Semaine : 7 tenues sans répétition, même tenue de travail 3 jours, « je n\'aime pas » respecté', () => {
  const w = [G('chemise', 'haut', 'white'), G('chemise', 'haut', 'sky'), G('polo', 'haut', 'navy'), G('pull', 'haut', 'ecru'), G('chino', 'bas', 'beige'), G('pantalon', 'bas', 'mid-gray'), G('chino', 'bas', 'navy'), G('derbies', 'chaussures', 'chocolate'), G('mocassins', 'chaussures', 'chocolate'), G('blazer', 'veste', 'navy'),
    G('tee-shirt-travail', 'haut', 'navy'), G('pantalon-travail', 'bas', 'charcoal'), G('chaussures-travail', 'chaussures', 'black')];
  const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((date) => ({ date, occasionId: 'client', weather: manualWeather({ temp: 10 }) }));
  const plan = planWeek({ garments: w, days });
  eq(plan.length, 5); ok(plan.every((p) => p.option));
  eq(new Set(plan.map((p) => comboKey(p.option.pieces))).size, 5);
  const work = planWeek({ garments: w, days: days.map((d) => ({ ...d, occasionId: 'work-cleaning' })), workDays: 3 });
  const k = work.map((p) => comboKey(p.option.pieces));
  eq(k[0], k[1]); eq(k[1], k[2]); eq(work[2].workDay, 3); ok(k[3] !== k[2] || work[3].workDay === 1);
  const r0 = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 10 }) });
  const key = comboKey(r0.options[0].pieces);
  const r1 = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 10 }), prefs: { dislikedCombos: [key] } });
  ok(comboKey(r1.options[0].pieces) !== key);
  const top = r0.options[0].pieces.top;
  const r2 = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 10 }), prefs: { snoozed: { [top.id]: '2099-01-01' } } });
  ok(r2.options.every((o) => o.pieces.top.id !== top.id));
  ok(r0.options[0].howTo.length >= 3);
});


test('Veille au soir : repasser, cirer, laver, ceinture, parapluie', () => {
  const C = (sub, color = 'navy', extra = {}) => G(sub, 'x', color, extra);
  const l = prepChecklist({ top: C('chemise', 'white', { availability: 'to-wash' }), bottom: C('pantalon', 'mid-gray'), layer: C('blazer'), belt: C('ceinture-cuir', 'chocolate'), shoes: C('derbies', 'chocolate', { material: 'Cuir' }) }, { occasion: { id: 'client', formality: [4, 5] }, env: { rain: true, cold: true } });
  const t = l.map((x) => x.text).join(' | ');
  ok(/Laver ce soir/.test(t) && /Repasser/.test(t) && /pli/.test(t) && /Cirer/.test(t) && /ceinture/.test(t) && /parapluie/.test(t) && /écharpe/.test(t), t);
  ok(prepChecklist({ top: C('tee-shirt-travail'), bottom: C('pantalon-travail'), shoes: C('chaussures-travail', 'black') }, { occasion: { id: 'work-cleaning', workwear: true, formality: [1, 2] } }).some((x) => /gants/.test(x.text)));
});

test('Machines : travail à part, laine, foncés, urgence si la pièce est prévue', () => {
  const C = (sub, color, material = '') => G(sub, 'x', color, { availability: 'to-wash', material });
  const w = [C('tee-shirt-travail', 'navy'), C('pull', 'ecru', 'Mérinos'), C('jean', 'navy', 'Denim'), C('chemise', 'white', 'Coton'), C('chino', 'olive', 'Coton'), C('manteau', 'navy', 'Laine')];
  eq(loadOf(w[0]), 'work'); eq(loadOf(w[1]), 'wool'); eq(loadOf(w[2]), 'dark'); eq(loadOf(w[3]), 'light'); eq(loadOf(w[5]), 'dry');
  const loads = laundryLoads(w, { needed: [w[3].id] });
  eq(loads[0].id, 'light'); eq(loads[0].urgent.length, 1); ok(loads.find((x) => x.id === 'work').how.includes('séparés'));
});

test('Dress code : black tie, tenue de ville, cocktail, smart casual, tenue correcte', () => {
  eq(decodeDressCode('Gala — Black tie').id, 'black-tie'); eq(decodeDressCode('Tenue de soirée exigée').id, 'black-tie');
  eq(decodeDressCode('tenue de ville').occasionId, 'important-meeting'); eq(decodeDressCode('Cocktail dînatoire').id, 'cocktail');
  eq(decodeDressCode('Smart casual').occasionId, 'restaurant'); eq(decodeDressCode('Tenue correcte exigée').id, 'correcte');
  eq(decodeDressCode('blabla'), null); eq(decodeDressCode(''), null);
});

test('Doublons et pièces qui ne vont avec rien', () => {
  const w = [G('chino', 'bas', 'beige'), G('chino', 'bas', 'beige'), G('chino', 'bas', 'navy'), G('chemise', 'haut', 'white'), G('chemise', 'haut', 'white'), G('mocassins', 'chaussures', 'chocolate'), G('pantalon', 'bas', 'burgundy')];
  const d = duplicates(w);
  ok(d.some((x) => x.sub === 'chino' && x.items.length === 2 && !x.rotationOk), JSON.stringify(d.map((x) => x.sub)));
  ok(d.some((x) => x.sub === 'chemise' && x.rotationOk));
  const o = orphanFixes(w);
  ok(o.every((x) => x.g.sub !== 'chino'));
});

test('Protection : installer sur iPhone, sauvegarde chaque semaine, rien si synchronisé', () => {
  const now = Date.parse('2026-11-28T10:00:00Z');
  eq(protectionAdvice({ garments: 0, now }), null);
  eq(protectionAdvice({ garments: 20, synced: true, ios: true, installed: false, now }), null);
  const a = protectionAdvice({ garments: 20, synced: false, lastBackup: null, ios: true, installed: false, now });
  ok(a.needInstall && a.needBackup && a.days === null);
  eq(protectionAdvice({ garments: 20, lastBackup: '2026-11-25T10:00:00Z', ios: true, installed: true, now }), null);
  eq(protectionAdvice({ garments: 20, lastBackup: '2026-11-10T10:00:00Z', ios: false, installed: false, now }).days, 18);
  eq(protectionAdvice({ garments: 20, snoozeUntil: '2026-11-30T00:00:00Z', ios: true, now }), null);
});


test('À remplacer : la même pièce en mieux (recherche, prix, boutiques, vérifications, comparaison)', () => {
  const old = G('polo', 'haut', 'navy', { name: 'Polo marine H&M', material: '60 % coton 40 % polyester', price: 20, brand: 'H&M', replace: { reasons: ['quality', 'worn'] } });
  const p = upgradePlan(old, old.replace.reasons, { profile: { kind: 'main' } });
  ok(/polo en maille homme maille coton fil d'Écosse ou mérinos marine/.test(p.query), p.query);
  eq(p.priceRange[0], 26); eq(p.priceRange[1], 50);
  ok(p.shops.length >= 3 && p.shops.every((x) => x.url.startsWith('https://')) && p.shops.some((x) => x.secondHand));
  ok(p.checks.some((c) => /acrylique/.test(c)) && p.why.some((w) => /rendez-vous/.test(w)));
  ok(!upgradePlan({ ...old, replace: { reasons: ['color'] } }, ['color']).query.includes('marine'));
  eq(materialScore('100 % mérinos'), 4); eq(materialScore('60 % coton 40 % polyester'), 2); eq(materialScore('simili cuir'), 1); eq(materialScore(''), null);
  const better = compareUpgrade(old, { sub: 'polo', color: 'navy', material: 'mérinos', price: 45 });
  ok(better[0].tone === 'ok', JSON.stringify(better));
  const worse = compareUpgrade({ ...old, material: 'laine' }, { sub: 'polo', color: 'navy', material: '100 % polyester', price: 15 });
  ok(worse.some((x) => x.tone === 'bad'));
  const w = [old, G('polo', 'haut', 'ecru'), G('pantalon', 'bas', 'mid-gray'), G('derbies', 'chaussures', 'chocolate'), G('blazer', 'veste', 'navy')];
  const r = recommend({ garments: w, occasionId: 'client', weather: manualWeather({ temp: 15 }) });
  ok(r.options.every((o) => o.pieces.top.id !== old.id) && r.info.excluded.some(([g, why]) => g.id === old.id && /usée/.test(why)));
});

test('Carnation : contraste naturel, couleurs près du visage, avis d\'achat', () => {
  const me = { skin: 'light', hair: 'brown', eyes: 'brown', undertone: '' };
  eq(contrastLevel(me), 'high'); eq(contrastLevel({ skin: 'light', hair: 'blond' }), 'low'); eq(contrastLevel({ skin: 'medium', hair: 'brown' }), 'medium'); eq(contrastLevel({ skin: 'light' }), null);
  eq(describeCarnation(me), 'peau claire, cheveux bruns, yeux marron');
  const a = carnationAdvice(me); ok(a.face.includes('white') && a.face.includes('navy') && /bleu/.test(a.tip) && a.avoid.some((x) => /cheveux/.test(x)));
  const pale = faceFit({ top: G('chemise', 'haut', 'ecru'), layer: G('cardigan', 'haut', 'beige'), bottom: G('chino', 'bas', 'beige') }, me);
  ok(pale.delta < 0 && /éteint/.test(pale.notes[0]), JSON.stringify(pale));
  const crisp = faceFit({ top: G('chemise', 'haut', 'white'), layer: G('blazer', 'veste', 'navy'), bottom: G('pantalon', 'bas', 'mid-gray') }, me);
  ok(crisp.delta > 0, JSON.stringify(crisp));
  ok(faceFit({ top: G('pull', 'haut', 'dark-brown'), bottom: G('jean', 'bas', 'navy') }, me).notes.some((n) => /cheveux/.test(n)));
  eq(faceFit({ top: G('pull', 'haut', 'dark-brown') }, null).delta, 0);
  eq(colorForMe('sky', 'top', me).tone, 'ok'); eq(colorForMe('dark-brown', 'top', me).tone, 'warn'); eq(colorForMe('beige', 'bottom', me), null);
  // Le classement préfère le contraste net quand tout le reste est égal
  const w = [G('chemise', 'haut', 'white'), G('chemise', 'haut', 'ecru'), G('chino', 'bas', 'beige'), G('pantalon', 'bas', 'navy'), G('derbies', 'chaussures', 'chocolate')];
  const r = recommend({ garments: w, occasionId: 'office', weather: manualWeather({ temp: 20 }), prefs: { carnation: me } });
  ok(r.options[0] && !(r.options[0].pieces.top.color.id === 'ecru' && r.options[0].pieces.bottom.color.id === 'beige'));
});

test('Vérifier un article : demande ChatGPT quand la page est bloquée, réponse relue', async () => {
  const { linkPrompt, parseStructured } = await import('../src/domain/product-parse.js');
  const u = 'https://www.zara.com/fr/fr/chino-p0123.html';
  const pr = linkPrompt(u); ok(pr.includes(u) && /JSON/.test(pr) && /Types possibles/.test(pr));
  const x = parseStructured('```json\n{"nom":"Pantalon chino slim","marque":"Zara","type":"Chino","couleur":"Beige","matiere":"Coton","composition":"98 % coton, 2 % élasthanne","prix":"29,95","lien":"' + u + '"}\n```');
  eq(x.sub, 'chino'); eq(x.color, 'beige'); eq(x.price, 29.95); eq(x.brand, 'Zara');
});

test('Hors ligne : chaque module de l\'app est dans la liste mise en cache par le service worker', async () => {
  const sw = await (await fetch('../sw.js', { cache: 'no-store' })).text();
  const shell = new Set([...sw.slice(sw.indexOf('const SHELL'), sw.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const seen = new Set(); const todo = ['src/app.js']; const missing = [];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    if (!shell.has(f)) missing.push(f);
    const src = await (await fetch(`../${f}`, { cache: 'no-store' })).text();
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) todo.push(new URL(m[1], `https://x/${f}`).pathname.slice(1));
  }
  ok(seen.size > 40, `modules trouvés : ${seen.size}`);
  eq(missing.join(', '), '', 'modules absents du hors-ligne');
});

test('Matières : saison (lin l\'été, flanelle l\'hiver), style et conseil d\'achat selon le mois', async () => {
  const { materialClimate, materialWeatherFit, materialBuyTiming } = await import('../src/domain/materials.js');
  eq(materialClimate({ material: 'Flanelle de coton' }).season, 'winter'); eq(materialClimate({ material: 'Lin' }).season, 'summer'); eq(materialClimate({ material: 'Laine froide' }).season, 'all'); eq(materialClimate({ material: '' }), null);
  ok(materialWeatherFit({ material: 'Lin' }, { feel: 5 }).delta < 0 && materialWeatherFit({ material: 'Tweed' }, { feel: 28 }).delta < 0 && materialWeatherFit({ material: 'Lin' }, { feel: 28 }).delta > 0);
  ok(/printemps/.test(materialBuyTiming('Lin', new Date('2026-11-20T12:00:00')))); eq(materialBuyTiming('Lin', new Date('2026-04-20T12:00:00')), null);
  const w = [G('blazer', 'veste', 'navy', { material: 'Lin' }), G('blazer', 'veste', 'charcoal', { material: 'Tweed de laine' }), G('chemise', 'haut', 'white', { material: 'Lin' }), G('chemise', 'haut', 'sky', { material: 'Flanelle de coton' }),
    G('pantalon', 'bas', 'beige', { material: 'Lin' }), G('pantalon', 'bas', 'charcoal', { material: 'Flanelle de laine' }), G('derbies', 'chaussures', 'chocolate'), G('manteau', 'manteau', 'navy', { material: 'Laine' })];
  const cold = recommend({ garments: w, occasionId: 'restaurant', weather: manualWeather({ temp: 5 }) }).options[0];
  const hot = recommend({ garments: w, occasionId: 'restaurant', weather: manualWeather({ temp: 29 }) }).options[0];
  ok(/Flanelle/.test(cold.pieces.bottom.material) && /Tweed/.test(cold.pieces.layer.material), cold.pieces.bottom.material);
  ok(hot.pieces.top.material === 'Lin' && hot.pieces.bottom.material === 'Lin' && hot.reasons.some((r) => /Matières/.test(r)));
});

test('3 gammes : prix, qualité, boutiques par gamme et gamme conseillée', async () => {
  const { priceTiers } = await import('../src/domain/tiers.js');
  const shoes = priceTiers({ sub: 'mocassins', color: 'chocolate' });
  eq(shoes.worth, 'high'); eq(shoes.tiers.length, 3); ok(shoes.tiers[0].price[1] < shoes.tiers[1].price[0] && shoes.tiers[2].shops.some((s) => /Paraboot|Crockett|Carmina/.test(s.name)));
  ok(shoes.tiers[2].secondHand.some((s) => s.name === 'Vinted') && shoes.tiers.every((t) => t.shops.every((s) => s.url.startsWith('https://'))));
  eq(priceTiers({ sub: 'tee-shirt' }).worth, 'entry'); eq(priceTiers({ sub: 'pull' }).worth, 'mid');
  ok(/acrylique/.test(priceTiers({ sub: 'pull' }).tiers[0].quality));
});

test('JSON : le nom de la couleur prime sur le code hex ; deuxième couleur seulement pour un motif', () => {
  const mk = (o) => parseStructured('```json\n' + JSON.stringify({ nom: 'Surchemise', type: 'Surchemise', matiere: 'Laine', ...o }) + '\n```');
  eq(mk({ couleur: 'Bleu marine', couleur_hex: '#2C3E50' }).color, 'navy');
  eq(mk({ couleur: 'Gris chiné', couleur_hex: '#9A9A9A' }).color, 'mid-gray');
  eq(mk({ couleur: 'Vert olive', couleur_hex: '#556B2F' }).color, 'olive');
  ok(!mk({ couleur: 'Marine', couleur_secondaire: 'Blanc', motif: 'Uni' }).color2, 'boutons blancs ≠ deuxième couleur');
  ok(!mk({ couleur: 'Marine', couleur_secondaire: 'Blanc' }).color2, 'motif inconnu : rien');
  eq(mk({ couleur: 'Marine', couleur_motif: 'Blanc', motif: 'Rayures' }).color2, 'white');
  ok(mk({ couleur: 'Turquoise fluo', couleur_hex: '#00E5D0' }).colorHex === '#00E5D0', 'couleur inconnue : code hex gardé');
});

test('Superposition : surchemise + manteau par le froid seulement, pas de manteau épais par temps doux', () => {
  const W = [G('chemise', 'haut', 'white'), G('pull', 'haut', 'navy', { material: 'Laine' }), G('chino', 'bas', 'beige'), G('jean', 'bas', 'mid-blue'), G('surchemise', 'veste', 'olive', { material: 'Laine' }), G('blazer', 'veste', 'navy'), G('manteau', 'manteau', 'camel', { material: 'Laine' }), G('parka', 'manteau', 'navy'), G('chelsea', 'chaussures', 'chocolate'), G('derbies', 'chaussures', 'chocolate')];
  const at = (t) => recommend({ garments: W, occasionId: 'daily', profileId: 'p', weather: { temp: t, feel: t, tempMax: t + 2, tempMin: t - 2, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z') }).options.slice(0, 3);
  const casualPlusCoat = (o) => o.pieces.layer && o.pieces.outer && !['blazer', 'veste-costume'].includes(o.pieces.layer.sub);
  ok(!at(12).some(casualPlusCoat) && !at(15).some(casualPlusCoat), 'surchemise sous un manteau par temps doux');
  ok(!at(15).some((o) => o.pieces.outer?.sub === 'manteau'), 'manteau en laine par 15 °C');
  ok(at(-2).some(casualPlusCoat), 'la superposition reste proposée par grand froid');
});

test('Veste et pantalon presque de la même couleur évités (sauf vrai costume)', () => {
  const W = [G('chemise', 'haut', 'white'), G('surchemise', 'veste', 'camel', { material: 'Laine' }), G('chino', 'bas', 'cognac'), G('flanelle', 'bas', 'charcoal'), G('derbies', 'chaussures', 'navy')];
  const r = recommend({ garments: W, occasionId: 'daily', profileId: 'p', weather: { temp: 12, feel: 12, tempMax: 14, tempMin: 10, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z') });
  ok(r.options[0].pieces.bottom.color.id === 'charcoal' || !r.options[0].pieces.layer, 'veste camel + chino cognac en tête');
  ok(r.options.filter((o) => o.pieces.layer && o.pieces.bottom.color.id === 'cognac').every((o) => o.bonus.some((x) => /dépareillé/.test(x))), 'malus expliqué');
  const set = [G('veste-costume', 'veste', 'navy', { setId: 's1' }), G('pantalon-costume', 'bas', 'navy', { setId: 's1' }), G('chemise', 'haut', 'white'), G('derbies', 'chaussures', 'chocolate')];
  const r2 = recommend({ garments: set, occasionId: 'office', profileId: 'p', weather: { temp: 15, feel: 15, tempMax: 16, tempMin: 12, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z') });
  ok(!(r2.options[0].bonus || []).some((b) => /dépareillé/.test(b)), 'un vrai costume n\'est pas pénalisé');
});

test('Surchemise épaisse (chaleur 4) : portée seule en blouson par le frais, jamais sous un manteau sauf grand froid', () => {
  const mk = (warmth) => [G('chemise', 'haut', 'white'), G('pull', 'haut', 'navy'), G('chino', 'bas', 'beige'), G('jean', 'bas', 'mid-blue'), G('surchemise', 'veste', 'olive', { material: 'Laine', warmth }), G('manteau', 'manteau', 'navy', { material: 'Laine' }), G('chelsea', 'chaussures', 'chocolate')];
  const at = (w, t) => recommend({ garments: mk(w), occasionId: 'daily', profileId: 'p', weather: { temp: t, feel: t, tempMax: t + 2, tempMin: t - 2, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z') }).options;
  ok(at(4, 8).some((o) => o.pieces.layer?.sub === 'surchemise' && !o.pieces.outer), 'épaisse : seule par 8 °C');
  ok(!at(3, 8).some((o) => o.pieces.layer && !o.pieces.outer && o.rank > at(3, 8)[0].rank - 0.01) || at(3, 8)[0].pieces.outer, 'fine : manteau par 8 °C');
  ok(!at(4, 8).some((o) => o.pieces.layer?.sub === 'surchemise' && o.pieces.outer), 'épaisse sous un manteau par 8 °C');
  ok(at(4, 1).every((o) => o.pieces.outer), 'grand froid : manteau obligatoire');
});

test('« Jamais pour travailler » : pièce exclue des tenues de ménage et client + travail, gardée ailleurs', () => {
  const W = [G('tee-shirt', 'haut', 'navy', { material: 'Coton' }), G('polo-sport', 'haut', 'charcoal', { material: 'Coton', noWork: true }), G('pantalon-travail', 'bas', 'charcoal'), G('chaussures-travail', 'chaussures', 'black')];
  const r = recommend({ garments: W, occasionId: 'work-cleaning', profileId: 'p', weather: { temp: 15, feel: 15, tempMax: 16, tempMin: 12, pop: 0, wind: 5, code: 1 } });
  ok(r.options.length && r.options.every((o) => o.pieces.top.sub === 'tee-shirt'), 'pièce exclue proposée');
  ok(workwearIssue(W[1]) && /exclue/.test(workwearIssue(W[1])) && !workwearIssue(W[0]));
  const d = recommend({ garments: [...W, G('chino', 'bas', 'beige'), G('baskets', 'chaussures', 'white')], occasionId: 'daily', profileId: 'p', weather: { temp: 15, feel: 15, tempMax: 16, tempMin: 12, pop: 0, wind: 5, code: 1 } });
  ok(d.options.some((o) => o.pieces.top.noWork) || d.info.counts.top === 2, 'la pièce reste disponible en dehors du travail');
});

test('« Uniquement pour travailler » : pièce réservée aux tenues de travail, préférée là, jamais ailleurs', () => {
  const wx = { temp: 15, feel: 15, tempMax: 16, tempMin: 12, pop: 0, wind: 5, code: 1 };
  const W = [G('chemise', 'haut', 'sky', { material: 'Coton Oxford', workOnly: true }), G('polo-sport', 'haut', 'navy', { material: 'Coton' }), G('chino', 'bas', 'charcoal'), G('baskets', 'chaussures', 'black')];
  const d = recommend({ garments: W, occasionId: 'daily', profileId: 'p', weather: wx });
  ok(d.options.length && d.options.every((o) => !o.pieces.top.workOnly), 'proposée hors travail');
  ok(d.info.excluded.some(([g, why]) => g.workOnly && /réservée/.test(why)));
  const c = recommend({ garments: W, occasionId: 'client-work', profileId: 'p', weather: wx });
  ok(c.options.some((o) => o.pieces.top.workOnly), 'pas proposée pour client + travail');
  ok(!workwearIssue({ ...W[0], price: 200 }), 'votre choix prime sur le prix');
});

test('Trouver en ligne : demande ChatGPT, lecture des articles, classement par gamme', async () => {
  const { priceTiers } = await import('../src/domain/tiers.js');
  const { findPrompt, parseFinds, groupFinds, tierOfPrice, findHref } = await import('../src/domain/finds.js');
  const t = priceTiers({ sub: 'pull', color: 'navy' });
  const p = findPrompt({ name: 'Pull', color: 'marine', material: 'mérinos', tiers: t.tiers, carnation: 'peau claire, cheveux bruns' });
  ok(/Pull marine en mérinos/.test(p) && /30–55 €/.test(p) && /peau claire/.test(p) && /```json/.test(p));
  const reply = 'Voici :\n```json\n[{"titre":"Pull mérinos marine","boutique":"Uniqlo","prix":"39,90 €","lien":"https://www.uniqlo.com/fr/p/1","image":"https://img.example/1.jpg"},\n{"title":"Pull extra-fin","shop":"Asket","price":120,"url":"https://www.asket.com/p/2"},\n{"titre":"Pull Loro","boutique":"Vinted","prix":95,"lien":"https://www.vinted.fr/items/3"},\n{"titre":"Recherche","prix":10,"lien":"https://www.google.com/search?q=pull"},\n{"titre":"Doublon","lien":"https://www.uniqlo.com/fr/p/1"},]\n```';
  const items = parseFinds(reply);
  eq(items.length, 3); eq(items[0].price, 39.9); eq(items[0].shop, 'Uniqlo'); ok(items[2].used, 'Vinted = occasion');
  eq(tierOfPrice(39.9, t.tiers), 'entry'); eq(tierOfPrice(120, t.tiers), 'mid'); eq(tierOfPrice(300, t.tiers), 'high');
  const g = groupFinds(items, t.tiers); eq(g.entry.length, 1); eq(g.mid.length, 1); eq(g.used.length, 1);
  eq(parseFinds(p).length, 0, 'la demande elle-même ne donne aucun article');
  ok(findHref({ sub: 'pull', color: 'navy' }).startsWith('#/shopping/find?sub=pull'));
  ok(/entre 10 et 40 €/.test(findPrompt({ name: 'Pull', tiers: t.tiers, range: { min: 10, max: 40 } })) && !/Répartis/.test(findPrompt({ name: 'Pull', tiers: t.tiers, range: { min: 10, max: 40 } })));
  ok(/inférieur à 60 €/.test(findPrompt({ name: 'Pull', range: { min: 0, max: 60 } })));
  const { relevantFinds, KIND_SYNONYMS, isOffer } = await import('../src/domain/finds.js');
  const offer = 'https://www.google.fr/search?ibp=oshop&q=pull&prds=catalogid:1,productid:2';
  ok(isOffer(offer) && parseFinds(JSON.stringify([{ title: 'Pull laine homme', source: 'Boggi', url: offer }])).length === 1, 'fiche Google Shopping gardée');
  const raw = [{ title: 'Boggi Milano Pull Col Rond Laine Mérinos Homme' }, { title: 'Pull Kaporal Femme' }, { title: 'Cumberland Cabinet Pull Bronze' }, { title: 'MASSIMO DUTTI Maille col V' }, { title: 'Ceinture cuir' }];
  eq(relevantFinds(raw, { kind: 'Pull', gender: 'homme', synonyms: KIND_SYNONYMS.pull }).map((x) => x.title.split(' ')[0]).join(','), 'Boggi,MASSIMO');
});

test('Bilan du mois : portées, qui dorment, coût par port, achats face au budget', async () => {
  const { monthReport } = await import('../src/domain/month.js');
  const a = G('chemise', 'haut', 'white', { price: 60, createdAt: '2026-01-10T10:00:00Z' }); const b = G('pull', 'haut', 'navy', { createdAt: '2026-01-10T10:00:00Z' });
  const c = G('chino', 'bas', 'beige', { price: 80, purchaseDate: '2026-11-05', createdAt: '2026-11-05T10:00:00Z' });
  const wl = [1, 2, 3, 4].map((d) => ({ date: `2026-11-0${d}`, garmentIds: [a.id, c.id], rating: { look: 4, compliment: d === 2 } }));
  const r = monthReport({ garments: [a, b, c], wearlog: wl, month: '2026-11', budget: 50, today: '2026-11-29' });
  eq(r.days, 4); eq(r.top[0].n, 4); eq(r.sleeping.map((g) => g.id).join(), b.id); eq(r.spent, 80); eq(r.avgLook, 4); eq(r.compliments, 1);
  ok(r.tips.some((t) => /Budget dépassé de 30/.test(t))); eq(r.best[0].cost, 15);
  eq(monthReport({ garments: [a, b], wearlog: [], month: '2026-11' }).sleeping.length, 0);
});

test('Météo à l\'heure du rendez-vous : ressenti et pluie de l\'heure', async () => {
  const { parseOpenMeteo, weatherAtHour } = await import('../src/domain/weather.js');
  const hours = Array.from({ length: 24 }, (_, i) => `2026-12-01T${String(i).padStart(2, '0')}:00`);
  const w = parseOpenMeteo({ daily: { time: ['2026-12-01'], temperature_2m_min: [2], temperature_2m_max: [14], apparent_temperature_min: [0], apparent_temperature_max: [12], precipitation_sum: [0], precipitation_probability_max: [70], wind_speed_10m_max: [10] },
    hourly: { time: hours, apparent_temperature: hours.map((_, i) => (i < 10 ? 1 : 12)), precipitation_probability: hours.map((_, i) => (i === 19 ? 80 : 5)) } });
  eq(Object.keys(w.hours).length, 24);
  const morning = weatherAtHour(w, '08:30'); eq(morning.feel, 1); ok(morning.cold && !morning.rain);
  const afternoon = weatherAtHour(w, '14:00'); eq(afternoon.feel, 12); ok(!afternoon.cold); eq(afternoon.atTime, '14 h');
  ok(weatherAtHour(w, '18:00').rain); eq(weatherAtHour(w, null), w);
});

test('Matière peu adaptée : la pièce reste proposée (bon style), avec explication et compensation', async () => {
  const W = [G('chemise-lin', 'haut', 'white', { material: 'Lin' }), G('chino', 'bas', 'navy', { material: 'Coton' }), G('derbies', 'chaussures', 'chocolate'), G('manteau', 'manteau', 'charcoal', { material: 'Laine' })];
  const r = recommend({ garments: W, occasionId: 'daily', profileId: 'p', weather: { temp: 6, feel: 6, tempMax: 8, tempMin: 3, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z') });
  ok(r.options.length && r.options[0].pieces.top.sub === 'chemise-lin', 'chemise en lin écartée alors que c\'est le seul haut');
  const w = r.options[0].warnings.find((x) => /couleur et le style vont bien/.test(x));
  ok(w && /léger pour 6 °C/.test(w) && /pull ou une veste chaude/.test(w) && /flanelle/.test(w), w || 'pas d\'explication');
  // Forte chaleur : un pantalon chaud n'est plus éliminé s'il n'y a pas d'autre bas
  const H = [G('tee-shirt', 'haut', 'white', { material: 'Coton' }), G('flanelle', 'bas', 'charcoal', { material: 'Flanelle de laine' }), G('baskets', 'chaussures', 'white')];
  const h = recommend({ garments: H, occasionId: 'daily', profileId: 'p', weather: { temp: 31, feel: 31, tempMax: 33, tempMin: 22, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-07-01T08:00:00Z') });
  ok(h.options.length && h.options[0].pieces.bottom.sub === 'flanelle', 'aucune tenue avec le seul pantalon');
  ok(h.options[0].warnings.some((x) => /chaud pour 31 °C/.test(x) && /faute d'autre choix/.test(x)), 'compromis non expliqué');
  // Avec un autre bas léger, le pantalon chaud reste écarté
  const h2 = recommend({ garments: [...H, G('chino', 'bas', 'beige', { material: 'Coton' }), G('bermuda', 'bas', 'navy')], occasionId: 'daily', profileId: 'p', weather: { temp: 31, feel: 31, tempMax: 33, tempMin: 22, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-07-01T08:00:00Z') });
  ok(!h2.options.some((o) => o.pieces.bottom.sub === 'flanelle'), 'pantalon chaud proposé alors qu\'il y a mieux');
});

test('Bilan : lin + flanelle de même couleur ne sont pas des doublons ; pièce appréciée sans version de l\'autre saison', async () => {
  const { duplicates, seasonTwinGaps } = await import('../src/domain/audit.js');
  const { seasonTwin } = await import('../src/domain/materials.js');
  const linen = G('chino', 'bas', 'beige', { material: 'Lin', favorite: true, name: 'Chino beige lin' });
  const cord = G('chino', 'bas', 'beige', { material: 'Velours côtelé', name: 'Chino beige velours' });
  const cotton = G('chino', 'bas', 'beige', { material: 'Coton', name: 'Chino beige coton' });
  eq(duplicates([linen, cord]).length, 0);
  eq(duplicates([cotton, { ...cotton, id: 'dup2' }]).length, 1);
  eq(seasonTwin(linen).material, 'velours côtelé'); eq(seasonTwin(cord).material, 'coton léger'); eq(seasonTwin(cotton), null);
  const base = [G('chemise', 'haut', 'white'), G('pull', 'haut', 'navy'), G('derbies', 'chaussures', 'chocolate')];
  const gaps = seasonTwinGaps([...base, linen]);
  ok(gaps.length === 1 && gaps[0].g.id === linen.id && /velours côtelé/.test(gaps[0].why), JSON.stringify(gaps.map((x) => x.text)));
  eq(seasonTwinGaps([...base, linen, cord]).length, 0);
  eq(seasonTwinGaps([...base, linen, cotton]).length, 0, 'un chino coton quatre saisons suffit');
  const wg = wardrobeGaps([...base, linen]).find((x) => x.id === `twin-${linen.id}`);
  ok(wg && wg.fix.find.material === 'velours côtelé' && wg.fix.find.color === 'beige');
});

test('Style annoncé = style réel : titre honnête, pas de doublon de titre, bonus pour vos styles du profil', () => {
  const W = [G('chemise', 'haut', 'white'), G('chemise', 'haut', 'sky'), G('col-roule', 'haut', 'black'), G('chino', 'bas', 'beige'), G('pantalon', 'bas', 'mid-gray'), G('jean', 'bas', 'navy'),
    G('blazer', 'veste', 'navy'), G('derbies', 'chaussures', 'black'), G('chelsea', 'chaussures', 'chocolate'), G('baskets', 'chaussures', 'white')];
  const wx = { temp: 15, feel: 15, tempMax: 17, tempMin: 12, pop: 0, wind: 5, code: 1 };
  for (const occ of ['daily', 'restaurant', 'elegant-dinner', 'client', 'walk']) {
    const r = recommend({ garments: W, occasionId: occ, profileId: 'p', weather: wx, now: Date.parse('2026-12-01T08:00:00Z'), noUpgrade: true });
    eq(new Set(r.options.map((o) => o.title)).size, r.options.length, `titres en double pour ${occ}`);
    for (const o of r.options) {
      const coherent = MODE_STYLES[o.mode].includes(o.style.id);
      ok(coherent || / · /.test(o.title), `${occ} : « ${o.title} » annoncé ${o.mode} mais tenue ${o.style.id}`);
      if (!coherent) ok(o.reasons.some((x) => /plutôt « /.test(x)), 'écart de style non expliqué');
    }
  }
  const mix = [{ id: 'italian', pct: 60 }, { id: 'british', pct: 40 }];
  const P = [G('polo', 'haut', 'navy', { material: 'Maille mérinos' }), G('pantalon', 'bas', 'beige'), G('mocassins', 'chaussures', 'chocolate')];
  const r = recommend({ garments: P, occasionId: 'daily', profileId: 'p', prefs: { styleMix: mix }, weather: wx, now: Date.parse('2026-12-01T08:00:00Z'), noUpgrade: true });
  ok(r.options.some((o) => o.bonus.some((b) => /dans vos styles : Élégance italienne \(60 %\)/.test(b))), 'vos styles du profil ne comptent pas');
});

test('Chaleur : pas de pull ni de veste décontractée par 27 °C quand il y a plus léger ; pantalon de costume pas avec un autre blazer', () => {
  const W = [G('pull', 'haut', 'ecru'), G('col-roule', 'haut', 'charcoal'), G('polo', 'haut', 'navy'), G('chemise', 'haut', 'white'), G('chino', 'bas', 'beige'),
    G('surchemise', 'veste', 'olive'), G('mocassins', 'chaussures', 'chocolate')];
  const r = recommend({ garments: W, occasionId: 'daily', profileId: 'p', weather: { temp: 27, feel: 27, tempMax: 29, tempMin: 20, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-07-01T08:00:00Z'), noUpgrade: true });
  ok(r.options.every((o) => !['pull', 'col-roule'].includes(o.pieces.top.sub)), 'pull par 27 °C');
  ok(r.options.every((o) => !o.pieces.layer), 'surchemise par 27 °C');
  const S = [G('chemise', 'haut', 'white'), G('pantalon-costume', 'bas', 'charcoal'), G('pantalon', 'bas', 'mid-gray'), G('blazer', 'veste', 'navy'), G('derbies', 'chaussures', 'black')];
  const d = recommend({ garments: S, occasionId: 'elegant-dinner', profileId: 'p', weather: { temp: 15, feel: 15, tempMax: 17, tempMin: 12, pop: 0, wind: 5, code: 1 }, now: Date.parse('2026-12-01T08:00:00Z'), noUpgrade: true });
  ok(d.options[0].pieces.bottom.sub === 'pantalon', 'pantalon de costume avec un blazer dépareillé en tête');
});

// ---------------- Exécution
const out = document.getElementById('out'); let pass = 0; const fails = [];
for (const t of tests) {
  const li = document.createElement('li');
  try { await t.fn(); li.className = 'ok'; li.textContent = `✓ ${t.name}`; pass++; }
  catch (e) { li.className = 'ko'; li.textContent = `✗ ${t.name} — ${e.message}`; fails.push(t.name); }
  out.appendChild(li);
}
document.getElementById('summary').textContent = `${pass}/${tests.length} tests réussis${fails.length ? ` — échecs : ${fails.join(' | ')}` : ''}`;
window.__TEST_RESULT__ = { pass, total: tests.length, fails };
