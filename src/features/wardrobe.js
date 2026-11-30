// Dressing : liste rangée comme une penderie et fiche détaillée. L'éditeur (wardrobe-editor.js) et le Bilan, l'entretien,
// les saisons et « Trouver mieux » (wardrobe-tools.js) se chargent seulement quand on les ouvre.
import { html, raw, setHTML, safeUrl } from '../lib/html.js';
import { icon, toast, confirmDialog, swatch, emptyState, readForm, options, fmtDate, fmtEUR, openModal, todayISO } from '../components/ui.js';
import { store, pid, garments as loadGarments, hydratePhotos, forgetPhotoURL, wearlog as loadWearlog, outfits as loadOutfits } from '../state.js';
import { uid } from '../repositories/db.js';
import { isEveryday, CATEGORIES, CATEGORY_BY_ID, SUB_INFO, PATTERNS, FITS, SEASON_OPTS, CONDITIONS, AVAILABILITY, PHOTO_KINDS, MATERIALS, STYLE_OPTS, MEASURE_FIELDS } from '../data/taxonomy.js';
import { GARMENT_COLORS, COLOR_BY_ID } from '../data/colors.js';
import { CAPSULE } from '../data/capsule.js';
import { nearestColor, colorIdFromHex, luminance, colorHex } from '../domain/colors.js';
import { isAvailable, pairingsFor } from '../domain/recommend.js';
import { costPerWear, wardrobeStats } from '../domain/wardrobe-logic.js';
import { versatility, reviewGarment, keyThresholdOf, VERDICTS } from '../domain/review.js';
import { careStatus, afterWash, afterCare } from '../domain/care.js';
import { PERIODS, periodAt, nextChange, seasonalPlan, storageTip } from '../domain/seasonal.js';
import { parseProduct, identifyQuery, readerToText, assistantPrompt, parseStructured, extractJSON, pageImages, colorVariants, currentColorCode, imagesForColor } from '../domain/product-parse.js';
import { readLabel, OCR_DOWNLOAD_MB } from '../services/ocr.js';
import { RETAILERS, QUICK_SHOPS, priceCompareUrl } from '../data/retailers.js';
import { shopSearchUrl } from './shopping.js';
import { prefs as loadPrefs } from '../state.js';
import { checkImageFile, loadBitmap, processImage, renderToCanvas } from '../services/image.js';
import { aiStatus } from '../services/ai.js';
import { cutout, CUTOUT_DOWNLOAD_MB } from '../services/cutout.js';
import { garmentCard, AVAIL_LABEL, deleteGarment, proposalCard, saveOutfit, wearOutfit, workKitBlock } from './shared.js';
import { navigate } from '../app.js';

const filters = { q: '', cat: '', color: '', material: '', season: '', availableOnly: false, fav: false, sort: 'closet' };

export async function render(main, params, query) {
  const [a, b] = params;
  if (!a) return renderList(main);
  if (['new', 'import', 'quick'].includes(a) || b === 'edit') {
    const E = await import('./wardrobe-editor.js');
    if (a === 'new') return E.renderEditor(main, null, E.presetFromQuery(query));
    if (a === 'import') return E.renderImport(main);
    if (a === 'quick') return E.renderQuick(main);
    const g = await store.repo.get('garments', a); return g ? E.renderEditor(main, g) : notFound(main);
  }
  if (['stats', 'review', 'bilan', 'care', 'season', 'month'].includes(a) || b === 'upgrade') {
    const T = await import('./wardrobe-tools.js');
    if (a === 'month') return T.renderMonth(main, b);
    if (a === 'stats') return T.renderStats(main);
    if (a === 'review') return T.renderReview(main);
    if (a === 'bilan') return T.renderBilan(main);
    if (a === 'care') return T.renderCare(main);
    if (a === 'season') return T.renderSeason(main);
    const g = await store.repo.get('garments', a); return g && g.profileId === pid() ? T.renderUpgrade(main, g) : notFound(main);
  }
  const g = await store.repo.get('garments', a);
  return g && g.profileId === pid() ? renderDetail(main, g) : notFound(main);
}
/** Préremplissage depuis la capsule ou la liste d'envies (#/wardrobe/new?capsule=6 ou ?name=…&category=…). */
export function notFound(main) { setHTML(main, emptyState('Pièce introuvable', 'Elle a peut-être été supprimée.', html`<a class="btn" href="#/wardrobe">Retour au dressing</a>`)); }

// ---------------------------------------------------------------- Liste
/**
 * Rangement « penderie » : par catégorie (hauts, bas, vestes, manteaux, chaussures…), puis par type
 * (chemises ensemble, pulls ensemble…) et, dans chaque type, du plus clair au plus foncé.
 */
const PLURAL = { haut: 'Hauts', bas: 'Bas', veste: 'Vestes', manteau: 'Manteaux', chaussures: 'Chaussures', ceinture: 'Ceintures', accessoire: 'Accessoires' };
const SUB_ORDER = Object.fromEntries(CATEGORIES.flatMap((c) => c.subs.map(([id], i) => [id, i])));
const lightness = (g) => luminance(colorHex(g.color?.id));
export function closetOrder(list) {
  const catIdx = Object.fromEntries(CATEGORIES.map((c, i) => [c.id, i]));
  return [...list].sort((a, b) => (catIdx[a.category] ?? 99) - (catIdx[b.category] ?? 99) || (SUB_ORDER[a.sub] ?? 99) - (SUB_ORDER[b.sub] ?? 99)
    || lightness(b) - lightness(a) || a.name.localeCompare(b.name));
}
function closetSections(list, cards) {
  const sorted = closetOrder(list);
  return CATEGORIES.map((c) => {
    const items = sorted.filter((g) => g.category === c.id);
    if (!items.length) return '';
    const subs = [...new Set(items.map((g) => g.sub || ''))];
    return html`<section class="closet-section"><h2 class="closet-h">${PLURAL[c.id] || c.name} <span class="muted">· ${items.length}</span></h2>
      ${subs.length > 1 ? subs.map((sub) => { const l = items.filter((g) => (g.sub || '') === sub); return html`<h3 class="closet-sub">${SUB_INFO[sub]?.name || 'Autres'} <span class="muted">· ${l.length}</span></h3>${cards(l)}`; }) : cards(items)}</section>`;
  });
}

async function renderList(main) {
  const all = await loadGarments();
  const materials = [...new Set(all.map((g) => g.material).filter(Boolean))].sort();
  const usedColors = GARMENT_COLORS.filter((c) => all.some((g) => g.color?.id === c.id));
  setHTML(main, html`
    <div class="page-head row-between"><div><div class="eyebrow">Dressing numérique</div><h1>Mon dressing</h1>
      <p class="lede">${all.length} pièce${all.length > 1 ? 's' : ''} · ${all.filter(isAvailable).length} disponible${all.filter(isAvailable).length > 1 ? 's' : ''} immédiatement. Vos photos restent privées sur cet appareil.</p></div>
      <div class="btn-row"><a class="btn btn-primary" href="#/wardrobe/quick">${icon('camera')} Ajout rapide</a><a class="btn btn-gold" href="#/wardrobe/new?web=1">${icon('search')} Ajouter depuis un lien ou ChatGPT</a><a class="btn" href="#/wardrobe/new">${icon('plus')} Fiche complète</a><a class="btn" href="#/wardrobe/import">${icon('upload')} Import multiple</a><a class="btn" href="#/wardrobe/care">${icon('rotate')} Lessive & entretien${all.filter((g) => g.availability === 'to-wash').length ? ` (${all.filter((g) => g.availability === 'to-wash').length})` : ''}</a><a class="btn" href="#/wardrobe/bilan">${icon('check')} Bilan du dressing</a><a class="btn" href="#/wardrobe/month">📊 Bilan du mois</a><a class="btn" href="#/shopping/check">Vérifier un article</a><a class="btn" href="#/wardrobe/season">Rangement saisonnier</a><a class="btn" href="#/wardrobe/review">Revue du dressing</a><a class="btn" href="#/wardrobe/stats">Statistiques</a></div></div>
    ${all.length ? html`
    <div class="card" style="margin-bottom:16px">
      <div class="field"><label for="wq">Rechercher</label><input id="wq" type="search" placeholder="Nom, marque, matière, tag…" value="${filters.q}"></div>
      <div class="chips" role="group" aria-label="Catégorie" style="margin-bottom:10px"><button class="chip" data-cat="" aria-pressed="${!filters.cat}">Tout</button>${CATEGORIES.map((c) => html`<button class="chip" data-cat="${c.id}" aria-pressed="${filters.cat === c.id}">${c.name}</button>`)}</div>
      ${usedColors.length ? html`<div class="chips" role="group" aria-label="Couleur" style="margin-bottom:10px"><button class="chip" data-color="" aria-pressed="${!filters.color}">Toutes couleurs</button>${usedColors.map((c) => html`<button class="chip" data-color="${c.id}" aria-pressed="${filters.color === c.id}">${swatch(c.hex)} ${c.name}</button>`)}</div>` : ''}
      <div class="form-grid">
        <div class="field"><label for="wmat">Matière</label><select id="wmat">${options(materials, filters.material, { empty: 'Toutes' })}</select></div>
        <div class="field"><label for="wseason">Saison</label><select id="wseason">${options(SEASON_OPTS, filters.season, { empty: 'Toutes' })}</select></div>
        <div class="field"><label for="wsort">Trier</label><select id="wsort">${options([['closet', 'Rangé (comme une penderie)'], ['recent', 'Ajout récent'], ['name', 'Nom'], ['worn', 'Moins porté récemment']], filters.sort)}</select></div>
        <div class="field" style="display:flex;flex-direction:column;justify-content:flex-end"><label class="check"><input type="checkbox" id="wavail" ${filters.availableOnly ? raw('checked') : ''}> Disponibles uniquement</label><label class="check"><input type="checkbox" id="wfav" ${filters.fav ? raw('checked') : ''}> Favoris</label></div>
      </div>
    </div>
    <p class="small muted" id="wcount" aria-live="polite"></p>
    <div id="wgrid"></div>` : emptyState('Votre dressing est vide', 'Ajoutez vos vêtements (photo ou saisie manuelle) : le styliste ne proposera que des pièces réellement possédées.', html`<a class="btn btn-primary" href="#/wardrobe/new">${icon('plus')} Ajouter une pièce</a><a class="btn" href="#/wardrobe/import">Import multiple</a><a class="btn" href="#/capsule">Partir de la capsule</a>`)}`);
  if (!all.length) return;
  const grid = main.querySelector('#wgrid');
  const vmap = versatility(all);
  const apply = () => {
    const q = filters.q.toLowerCase();
    let list = all.filter((g) => (!filters.cat || g.category === filters.cat) && (!filters.color || g.color?.id === filters.color || (g.pattern && g.pattern !== 'Uni' && g.color2?.id === filters.color))
      && (!filters.material || g.material === filters.material) && (!filters.season || !g.seasons?.length || g.seasons.includes(filters.season))
      && (!filters.availableOnly || isAvailable(g)) && (!filters.fav || g.favorite)
      && (!q || [g.name, g.brand, g.material, g.composition, g.notes, ...(g.tags || []), g.color?.name, SUB_INFO[g.sub]?.name].join(' ').toLowerCase().includes(q)));
    const sorters = { recent: (x, y) => (y.createdAt || '').localeCompare(x.createdAt || ''), name: (x, y) => x.name.localeCompare(y.name), worn: (x, y) => (x.lastWornAt || '').localeCompare(y.lastWornAt || ''), category: (x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name) };
    main.querySelector('#wcount').textContent = `${list.length} résultat${list.length > 1 ? 's' : ''}`;
    const cards = (l) => html`<div class="grid-cards">${l.map((g) => garmentCard(g, { versatility: vmap[g.id] }))}</div>`;
    if (!list.length) setHTML(grid, html`<div class="empty">Aucune pièce ne correspond à ces filtres.</div>`);
    else if (filters.sort === 'closet') setHTML(grid, closetSections(list, cards));
    else setHTML(grid, cards(list.sort(sorters[filters.sort] || sorters.recent)));
    hydratePhotos(grid);
  };
  main.querySelector('#wq').addEventListener('input', (e) => { filters.q = e.target.value; apply(); });
  main.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { filters.cat = b.dataset.cat; main.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', x === b)); apply(); }));
  main.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => { filters.color = b.dataset.color; main.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', x === b)); apply(); }));
  main.querySelector('#wmat').onchange = (e) => { filters.material = e.target.value; apply(); };
  main.querySelector('#wseason').onchange = (e) => { filters.season = e.target.value; apply(); };
  main.querySelector('#wsort').onchange = (e) => { filters.sort = e.target.value; apply(); };
  main.querySelector('#wavail').onchange = (e) => { filters.availableOnly = e.target.checked; apply(); };
  main.querySelector('#wfav').onchange = (e) => { filters.fav = e.target.checked; apply(); };
  apply();
}

// ---------------------------------------------------------------- Galerie photo (défilement)
const PHOTO_LABEL = (p) => (p.cutout ? 'Version boutique' : ({ product: 'Photo de l\'article', real: 'Photo réelle', back: 'Dos', detail: 'Détail', label: 'Étiquette', worn: 'Portée', wardrobe: 'Photo réelle', single: 'Photo réelle' })[p.kind] || 'Photo');
function gallery(photos, name) {
  return html`<div class="gallery" id="gallery">
    <div class="gallery-track" tabindex="0" aria-label="Photos de ${name} (faites défiler)">${photos.map((p, i) => html`<figure class="gallery-slide" data-i="${i}"><img data-photo="${p.id}" data-full alt="${name} — ${PHOTO_LABEL(p)}"><figcaption>${i === 0 && photos.length > 1 ? '★ ' : ''}${PHOTO_LABEL(p)}${photos.length > 1 ? ` · ${i + 1}/${photos.length}` : ''}</figcaption></figure>`)}</div>
    ${photos.length > 1 ? html`<button type="button" class="gallery-nav prev" aria-label="Photo précédente">‹</button><button type="button" class="gallery-nav next" aria-label="Photo suivante">›</button>
      <div class="gallery-dots">${photos.map((p, i) => html`<button type="button" data-dot="${i}" aria-label="${PHOTO_LABEL(p)}" aria-current="${i === 0}"></button>`)}</div>` : ''}
  </div>`;
}
function setupGallery(main, onMakeMain) {
  const box = main.querySelector('#gallery'); if (!box) return;
  const track = box.querySelector('.gallery-track'); const n = track.children.length;
  const cur = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const go = (i) => track.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * track.clientWidth, behavior: 'smooth' });
  box.querySelector('.prev')?.addEventListener('click', () => go(cur() - 1));
  box.querySelector('.next')?.addEventListener('click', () => go(cur() + 1));
  box.querySelectorAll('[data-dot]').forEach((d) => d.onclick = () => go(+d.dataset.dot));
  const mm = main.querySelector('#makemain');
  const sync = () => { const i = cur(); box.querySelectorAll('[data-dot]').forEach((d) => d.setAttribute('aria-current', String(+d.dataset.dot === i))); mm?.classList.toggle('hidden', i === 0); };
  track.addEventListener('scroll', sync, { passive: true });
  if (mm && onMakeMain) mm.onclick = () => onMakeMain(cur());
  track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go(cur() + 1); if (e.key === 'ArrowLeft') go(cur() - 1); });
  // Toucher une photo : plein écran pour bien voir la matière (zoom avec deux doigts).
  track.querySelectorAll('img').forEach((img) => img.addEventListener('click', () => {
    if (!img.src) return;
    openModal({ title: img.alt, body: html`<div class="zoom-box"><img src="${img.src}" alt="${img.alt}"></div>` });
  }));
}

// ---------------------------------------------------------------- Fiche
export async function renderDetail(main, g) {
  const sub = SUB_INFO[g.sub];
  const allG = await loadGarments();
  const vers = versatility(allG)[g.id] ?? null;
  const mates = g.setId ? allG.filter((x) => x.setId === g.setId && x.id !== g.id) : [];
  const photos = (await Promise.all((g.photoIds || []).map((id) => store.repo.get('photos', id)))).filter(Boolean);
  const ph0 = photos[0] || null;
  // Pièce détourée avant cette version : la vraie photo n'existait qu'en local (originalBlob). On en fait une photo à part entière, synchronisée.
  if (ph0?.cutout && ph0.originalBlob && !photos.some((p) => p.kind === 'real')) {
    const realId = uid('ph');
    await store.repo.put('photos', { id: realId, ownerId: g.id, profileId: g.profileId, blob: ph0.originalBlob, thumb: ph0.originalThumb || ph0.originalBlob, mime: ph0.originalBlob.type || 'image/jpeg', kind: 'real', private: true, rights: 'user_owned', alt: `${g.name} — photo réelle` });
    await store.repo.put('photos', { ...ph0, originalBlob: null, originalThumb: null });
    const next = { ...g, photoIds: [realId, ph0.id, ...g.photoIds.slice(1)] }; // la vraie photo d'abord
    await store.repo.put('garments', next);
    return renderDetail(main, next);
  }
  const shop = photos.find((p) => p.cutout) || null;
  const real = photos.find((p) => !p.cutout && ['real', 'single', 'wardrobe', 'worn', undefined].includes(p.kind)) || null;
  const cpw = costPerWear(g);
  setHTML(main, html`
    <a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head row-between" style="margin-top:8px"><div><div class="eyebrow">${CATEGORY_BY_ID[g.category]?.name} · ${sub?.name || ''}</div><h1>${g.name}</h1>
      <div class="row"><span class="tag ${isAvailable(g) ? 'tag-ok' : 'tag-warn'}">${AVAIL_LABEL[g.availability] || 'Propre'}</span>${g.favorite ? html`<span class="tag tag-gold">Favori</span>` : ''}</div></div>
      <div class="btn-row"><button class="btn" id="fav">${icon('heart', { filled: g.favorite })} ${g.favorite ? 'Retirer des favoris' : 'Favori'}</button><a class="btn" href="#/wardrobe/${g.id}/edit">${icon('edit')} Modifier</a><button class="btn btn-danger" id="del">${icon('trash')} Supprimer</button></div></div>
    ${g.tags?.includes('à compléter') ? html`<div class="callout" style="margin-bottom:14px"><strong>Fiche à compléter.</strong> Type, nom, matière ou prix à vérifier ? Retrouvez la pièce sur internet (photo ou lien de l'article) pour tout remplir.
      <div class="btn-row" style="margin-top:8px"><button class="btn btn-sm btn-gold" id="goweb">${icon('search')} Compléter avec internet</button><a class="btn btn-sm" href="#/wardrobe/${g.id}/edit">Modifier à la main</a></div></div>` : ''}
    <div class="grid-2" style="align-items:start">
      <div class="stack">
        ${photos.length ? gallery(photos, g.name) : html`<div class="card-flat small muted">Aucune photo. Ajoutez-en une depuis « Modifier ».</div>`}
        ${photos.length > 1 ? html`<button class="btn btn-sm btn-ghost hidden" type="button" id="makemain">★ Mettre cette photo en principale</button>` : ''}
        ${real || shop ? html`<div class="card-flat"><p class="small" style="margin-top:0"><strong>Version boutique</strong> (facultative) : fond ivoire, pièce détourée et redressée. Votre vraie photo reste toujours gardée.</p>
          <div class="btn-row"><button class="btn btn-sm" id="cutbtn">${shop ? 'Refaire la version boutique' : 'Créer la version boutique'}</button>${shop && (real || shop.originalBlob) ? html`<button class="btn btn-sm btn-ghost" id="uncut">Supprimer la version boutique</button>` : ''}</div>
          <p class="small muted" id="cutmsg" aria-live="polite">Traitement sur votre appareil, aucune photo envoyée. ${shop ? '' : `Premier usage : téléchargement unique d'environ ${CUTOUT_DOWNLOAD_MB} Mo.`}</p></div>` : ''}
        ${g.setId ? html`<div class="card"><h3>Ensemble</h3>${mates.length ? html`<p class="small">Se porte avec : ${mates.map((m, i) => html`${i ? ', ' : ''}<a href="#/wardrobe/${m.id}">${m.name}</a>`)}.</p>` : html`<p class="small">La pièce assortie n'a pas encore de fiche. <a href="#/wardrobe/${g.id}/edit">Modifier</a> puis enregistrer pour la créer.</p>`}
          <p class="small muted">Ensemble complet pour les occasions habillées ; séparément le reste du temps (la veste en blazer avec un chino ou un jean, le pantalon avec un pull fin). Lavez et pressez les deux pièces ensemble pour garder la même teinte.</p></div>` : ''}
        <div class="card"><h3>${g.replace && !g.replace.done ? html`À remplacer <span class="tag tag-warn">${(g.replace.reasons || []).map((r) => REPLACE_LABEL[r]).filter(Boolean).join(', ') || 'à améliorer'}</span>` : 'Pas satisfait de cette pièce ?'}</h3>
          <p class="small muted">${g.replace && !g.replace.done ? 'Vous cherchez la même en mieux. Elle reste dans le dressing en attendant.' : 'Dites ce qui ne va pas : l\'application cherche la même pièce en mieux (matière, coupe, finitions) et vous dit quoi vérifier avant d\'acheter.'}</p>
          <div class="btn-row">${g.replace && !g.replace.done ? html`<a class="btn btn-primary btn-sm" href="#/wardrobe/${g.id}/upgrade">${icon('search')} Voir les alternatives</a><button class="btn btn-ghost btn-sm" id="unreplace">Finalement je la garde</button>` : html`<button class="btn btn-sm" id="toreplace">😕 À remplacer : trouver mieux</button>`}</div></div>
        <div class="card"><h3>Disponibilité</h3><div class="chips">${AVAILABILITY.map(([id, label]) => html`<button class="chip" data-avail="${id}" aria-pressed="${(g.availability || 'clean') === id}">${label}</button>`)}</div>
          <p class="small muted" style="margin-top:8px">Une pièce « à laver », « indisponible » ou « en retouche » n'est jamais proposée comme immédiatement portable.</p></div>
      </div>
      <div class="card"><h3>Fiche</h3><dl class="small" style="display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0">
        ${row('Couleur principale', g.color ? html`${swatch(g.color.hex)} ${g.color.name} <span class="mono muted">${g.color.hex}</span>` : null)}
        ${g.noWork || g.workOnly ? row('Travail', g.workOnly ? '🧹 Uniquement pour travailler' : '🚫 Jamais pour travailler') : ''}
        ${row('Deuxième couleur du motif', g.color2 && g.pattern !== 'Uni' ? html`${swatch(g.color2.hex)} ${g.color2.name}` : null)}
        ${row('Motif', g.pattern)}${row('Matière', g.material)}${row('Composition', g.composition)}${row('Coupe', FITS.find((f) => f[0] === g.fit)?.[1])}
        ${row('Taille', g.size)}${row('Marque', g.brand)}${row('Saisons', g.seasons?.length ? g.seasons.map((s) => SEASON_OPTS.find((x) => x[0] === s)?.[1]).join(', ') : 'Toutes')}
        ${row('Formalité', g.formality ? `${g.formality}/5` : null)}${row('Chaleur', g.warmth ? `${g.warmth}/5` : null)}${row('Confort', g.comfort ? `${g.comfort}/5` : null)}
        ${row('Pluie / vent', `${g.rainResistance ?? 0}/3 · ${g.windResistance ?? 0}/3`)}${row('État', CONDITIONS.find((c) => c[0] === g.condition)?.[1])}
        ${row('Mesures', Object.entries(g.measures || {}).filter(([, v]) => v).map(([k, v]) => `${MEASURE_FIELDS.find((m) => m[0] === k)?.[1]} ${v} cm`).join(', ') || null)}
        ${row('Achat', g.purchaseDate ? fmtDate(g.purchaseDate) : null)}${row('Prix', g.price ? fmtEUR(g.price) : null)}
        ${row('Polyvalence', vers === null ? null : `${vers} tenue${vers > 1 ? 's' : ''} de base possible${vers > 1 ? 's' : ''} avec votre dressing`)}
        ${row('Port', `${g.wearCount || 0} fois${g.lastWornAt ? ` · dernier le ${fmtDate(g.lastWornAt)}` : ''}`)}
        ${row('Coût par port', cpw !== null ? fmtEUR(cpw) : g.price ? 'Pas encore porté' : 'Prix inconnu')}
        ${row('Tags', g.tags?.length ? g.tags.join(', ') : null)}${row('Notes', g.notes)}
        ${row('Lien d\'origine', g.sourceUrl ? html`<a href="${g.sourceUrl}" target="_blank" rel="noopener noreferrer">Ouvrir ${icon('external')}</a>` : null)}
      </dl></div>
    </div>
    <h2>Avec quoi le porter ?</h2>
    <p class="lede">Combinaisons issues de votre dressing avant toute suggestion d'achat.</p>
    <div class="grid-2" id="pairings"><p class="muted"><span class="loader"></span> Calcul…</p></div>`);
  function row(label, value) { return value === null || value === undefined || value === '' ? '' : html`<dt class="muted">${label}</dt><dd style="margin:0">${value}</dd>`; }
  hydratePhotos(main);
  setupGallery(main, async (i) => { // photo principale = celle des cartes, tenues et listes
    const ids = [g.photoIds[i], ...g.photoIds.filter((_, j) => j !== i)];
    await store.repo.put('garments', { ...g, photoIds: ids }); toast('Photo principale changée'); navigate(`#/wardrobe/${g.id}`);
  });
  main.querySelector('#cutbtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; const msg = main.querySelector('#cutmsg'); btn.disabled = true;
    try {
      const source = real?.blob || shop?.originalBlob || shop?.blob;
      const out = await cutout(source, ({ step, pct }) => { msg.textContent = `${step}${pct !== null ? ` — ${pct} %` : '…'}`; });
      if (shop) { // nouvelle version boutique à partir de la vraie photo
        await store.repo.put('photos', { ...shop, blob: out.blob, thumb: out.thumb, mime: out.blob.type, width: out.width, height: out.height });
        forgetPhotoURL(shop.id);
      } else { // la vraie photo reste en premier ; la version boutique est ajoutée juste après
        const shopId = uid('ph');
        await store.repo.put('photos', { id: shopId, ownerId: g.id, profileId: g.profileId, blob: out.blob, thumb: out.thumb, mime: out.blob.type, width: out.width, height: out.height, kind: 'single', cutout: true, private: true, rights: 'user_owned', alt: `${g.name} — version boutique` });
        if (real.kind !== 'real') await store.repo.put('photos', { ...real, kind: 'real', alt: `${g.name} — photo réelle` });
        const at = g.photoIds.indexOf(real.id) + 1;
        await store.repo.put('garments', { ...g, photoIds: [...g.photoIds.slice(0, at), shopId, ...g.photoIds.slice(at)] });
      }
      toast(out.straightened ? `Présentation boutique prête (redressée de ${Math.abs(out.straightened)}°)` : 'Présentation boutique prête'); navigate(`#/wardrobe/${g.id}`);
    } catch (err) { msg.textContent = err.message; btn.disabled = false; }
  });
  main.querySelector('#uncut')?.addEventListener('click', async () => {
    if (real) { // on garde la vraie photo, la version boutique est supprimée
      await store.repo.remove('photos', shop.id); forgetPhotoURL(shop.id);
      await store.repo.put('garments', { ...g, photoIds: g.photoIds.filter((id) => id !== shop.id) });
    } else {
      await store.repo.put('photos', { ...shop, blob: shop.originalBlob, thumb: shop.originalThumb, originalBlob: null, originalThumb: null, cutout: false });
      forgetPhotoURL(shop.id);
    }
    toast('Version boutique supprimée : la vraie photo est conservée'); navigate(`#/wardrobe/${g.id}`);
  });
  main.querySelector('#goweb')?.addEventListener('click', () => { import('./wardrobe-editor.js').then((E) => { E.requestWebFocus(); navigate(`#/wardrobe/${g.id}/edit`); }); });
  main.querySelector('#fav').onclick = async () => { await store.repo.put('garments', { ...g, favorite: !g.favorite }); navigate(`#/wardrobe/${g.id}`); };
  main.querySelector('#toreplace')?.addEventListener('click', () => replaceDialog(g));
  main.querySelector('#unreplace')?.addEventListener('click', async () => { const { replace, ...rest } = g; void replace; await store.repo.put('garments', rest); toast('Pièce gardée'); navigate(`#/wardrobe/${g.id}`); });
  main.querySelectorAll('[data-avail]').forEach((b) => b.onclick = async () => { await store.repo.put('garments', b.dataset.avail === 'clean' && g.availability === 'to-wash' ? afterWash(g) : { ...g, availability: b.dataset.avail }); toast(`Disponibilité : ${AVAIL_LABEL[b.dataset.avail]}`); navigate(`#/wardrobe/${g.id}`); });
  main.querySelector('#del').onclick = async () => {
    if (await confirmDialog({ title: 'Supprimer cette pièce ?', message: `« ${g.name} » et ses photos seront supprimées de cet appareil. Les tenues qui l'utilisent la signaleront comme pièce supprimée. Cette action est irréversible.`, confirmLabel: 'Supprimer', danger: true })) {
      (g.photoIds || []).forEach(forgetPhotoURL);
      await deleteGarment(g); toast('Pièce supprimée'); navigate('#/wardrobe');
    }
  };
  const all = await loadGarments();
  const box = main.querySelector('#pairings');
  if (!isAvailable(g)) { setHTML(box, html`<div class="callout callout-warn" style="grid-column:1/-1">Cette pièce est actuellement « ${AVAIL_LABEL[g.availability]} » : marquez-la disponible pour calculer des combinaisons portables.</div>`); return; }
  const res = pairingsFor(g, all, { profileId: pid() });
  if (!res.options.length) {
    setHTML(box, html`<div class="callout" style="grid-column:1/-1">${(res.info.missing || []).map((m) => html`<div>${m.text}</div>`)}<div style="margin-top:6px">Ajoutez les pièces manquantes au dressing, ou consultez les <a href="#/outfits/templates">modèles de tenues</a> en mode inspiration.</div></div>`);
    return;
  }
  setHTML(box, res.options.slice(0, 2).map((o, i) => proposalCard(o, i, { actions: false })));
  hydratePhotos(box);
  setHTML(box, html`${raw(box.innerHTML)}<div class="btn-row" style="grid-column:1/-1">${res.options.slice(0, 2).map((o, i) => html`<button class="btn btn-sm" data-save="${i}">Sauvegarder l'option ${i + 1}</button><button class="btn btn-sm" data-wear="${i}">Porter l'option ${i + 1}</button>`)}</div>`);
  hydratePhotos(box);
  box.querySelectorAll('[data-save]').forEach((b) => b.onclick = () => { const o = res.options[+b.dataset.save]; saveOutfit(o.pieces, { mode: o.mode, occasionId: res.info.occasion.id, score: o.score }); });
  box.querySelectorAll('[data-wear]').forEach((b) => b.onclick = () => { const o = res.options[+b.dataset.wear]; wearOutfit(o.pieces, { occasionId: res.info.occasion.id }); });
}

// ---------------------------------------------------------------- Éditeur
export const REPLACE_LABEL = { quality: 'qualité', worn: 'usée', fit: 'coupe', size: 'taille', color: 'couleur', style: 'élégance' };
export async function replaceDialog(g) {
  const { REPLACE_REASONS } = await import('../domain/upgrade.js');
  openModal({ title: `Qu'est-ce qui ne va pas avec « ${g.name} » ?`, body: html`<p class="small muted">Plusieurs choix possibles. La pièce reste dans votre dressing jusqu'à ce que vous ayez trouvé mieux.</p>
    <div class="kbd-list">${REPLACE_REASONS.map(([id, label]) => html`<label class="check"><input type="checkbox" data-r="${id}" ${g.replace?.reasons?.includes(id) ? raw('checked') : ''}> ${label}</label>`)}</div>
    <div class="field" style="margin-top:8px"><label for="rnote">Précision (facultatif)</label><input id="rnote" placeholder="Ex. : le col se roule, trop court aux manches…" value="${g.replace?.note || ''}"></div>
    <button class="btn btn-primary" data-ok style="margin-top:10px">${icon('search')} Trouver mieux</button>`,
  onMount(body, close) {
    body.querySelector('[data-ok]').onclick = async () => {
      const reasons = [...body.querySelectorAll('[data-r]:checked')].map((c) => c.dataset.r);
      if (!reasons.length) { toast('Choisissez au moins une raison'); return; }
      await store.repo.put('garments', { ...g, replace: { reasons, note: body.querySelector('#rnote').value.trim(), at: new Date().toISOString() } });
      close(); navigate(`#/wardrobe/${g.id}/upgrade`);
    };
  } });
}

