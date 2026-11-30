// Dressing — Bilan, statistiques, tri, entretien, saisons et « Trouver mieux ».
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
import { renderDetail, REPLACE_LABEL, replaceDialog } from './wardrobe.js';
import { tiersHref } from '../domain/tiers.js';
import { findHref } from '../domain/finds.js';

const LEVEL = { high: ['Prioritaire', 'tag-danger'], mid: ['Important', 'tag-warn'], low: ['À prévoir', ''] };
export async function renderBilan(main) {
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a><div class="page-head"><div class="eyebrow">Bilan du dressing</div><h1>Ce que votre dressing permet, et ce qui lui manque</h1></div><p class="muted"><span class="loader"></span> Analyse de toutes vos combinaisons…</p>`);
  const all = await loadGarments();
  if (!all.length) { setHTML(main, emptyState('Dressing vide', 'Ajoutez quelques pièces pour obtenir un bilan.', html`<a class="btn btn-primary" href="#/wardrobe/quick">Ajout rapide</a>`)); return; }
  await new Promise((r) => setTimeout(r, 30)); // laisse s'afficher le chargement
  const { wardrobeAudit, duplicates, orphanFixes } = await import('../domain/audit.js');
  const a = wardrobeAudit(all, { date: new Date() });
  const dups = duplicates(all); const orphans = orphanFixes(all);
  const okOcc = a.coverage.filter((r) => r.good >= 2).length;
  const names = (p) => ['top', 'layer', 'bottom', 'shoes', 'outer'].map((k) => p?.[k]?.name).filter(Boolean).join(' · ');
  const q = (c) => `${c.name.toLowerCase()} homme ${c.material.toLowerCase()}`;
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head"><div class="eyebrow">Bilan du dressing</div><h1>Ce que votre dressing permet, et ce qui lui manque</h1>
      <p class="lede">Calculé sur vos ${a.total} pièces, y compris celles au lavage ou rangées. Rien n'est inventé : les achats proposés sont des suggestions.</p></div>
    <div class="grid-3">
      <div class="card"><div class="stat">${a.outfits}</div><div class="stat-label">tenues de base harmonieuses (haut + bas + chaussures)</div></div>
      <div class="card"><div class="stat">${okOcc}/${a.coverage.length}</div><div class="stat-label">occasions bien couvertes (au moins 2 bonnes tenues)</div></div>
      <div class="card"><div class="stat">${a.gaps.filter((g) => g.level !== 'low').length}</div><div class="stat-label">manques importants</div></div>
    </div>

    <div class="callout" style="margin-top:16px">${icon('search')} <strong>Vous hésitez sur un article ?</strong> Collez son lien, une photo ou sa référence : <a href="#/shopping/check">Avant d'acheter</a> vous dit s'il est utile pour votre dressing.</div>
    <h2>Les achats les plus utiles</h2>
    ${a.buys.length ? html`<p class="small muted">Classés selon ce qu'ils améliorent vraiment dans vos tenues (pour la saison en cours) et les manques qu'ils comblent.</p>
    <div class="stack">${a.buys.map((b, i) => html`<div class="card"><div class="row" style="gap:12px;align-items:flex-start">
      <div class="stat" style="min-width:34px">${i + 1}</div>${swatch(colorHex(b.item.color), b.item.name)}
      <div style="flex:1"><strong>${b.item.name}</strong> <span class="small muted">· ${b.item.material} · ${b.item.budget[0]}–${b.item.budget[1]} €</span>
        <div class="small">${b.why}.</div>
        <div class="btn-row" style="margin-top:6px"><a class="btn btn-sm" href="#/shopping?q=${encodeURIComponent(q(b.item))}">${icon('search')} La chercher</a><a class="btn btn-sm btn-primary" href="${findHref({ sub: b.item.sub, name: b.item.name, color: b.item.color, material: b.item.material })}">🛍️ Trouver en ligne</a><a class="btn btn-sm" href="${tiersHref({ sub: b.item.sub, name: b.item.name, color: b.item.color, material: b.item.material })}">💶 3 gammes de prix</a><a class="btn btn-sm btn-ghost" href="#/wardrobe/new?capsule=${b.item.id}">Je l'ai déjà : créer la fiche</a></div></div></div></div>`)}</div>`
    : html`<div class="card"><p class="muted">Aucun achat ne changerait vraiment votre dressing : il est déjà bien construit.</p></div>`}

    <h2>Ce qui manque vraiment</h2>
    ${a.gaps.length ? html`<div class="card"><ul class="clean">${a.gaps.map((g) => html`<li style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:8px"><span class="tag ${LEVEL[g.level][1]}">${LEVEL[g.level][0]}</span><strong>${g.text}</strong></div><div class="small muted" style="margin-top:3px">${g.why}</div>${g.fix?.find ? html`<div class="btn-row" style="margin-top:6px"><a class="btn btn-sm btn-primary" href="${findHref(g.fix.find)}">🛍️ Trouver en ligne</a></div>` : ''}</li>`)}</ul></div>`
    : html`<div class="card"><p>${icon('check')} Aucun manque important : toutes les bases sont là.</p></div>`}

    <h2>Tenue de travail (ménage)</h2>
    ${workKitBlock(all)}

    <h2>Vos tenues par occasion</h2>
    <p class="small muted">Avec la météo estimée d'aujourd'hui. « Bonne tenue » = note d'au moins 70/100.</p>
    <div class="table-wrap"><table><thead><tr><th>Occasion</th><th class="num">Bonnes tenues</th><th>Meilleure proposition</th></tr></thead><tbody>
      ${a.coverage.map((r) => html`<tr><td><strong>${r.name}</strong>${r.missing.length ? html`<div class="small" style="color:var(--warn)">${r.missing.slice(0, 2).join(' · ')}</div>` : ''}</td>
        <td class="num"><span class="tag ${r.good >= 2 ? 'tag-ok' : r.good === 1 ? 'tag-warn' : 'tag-danger'}">${r.good}/3</span></td>
        <td class="small">${r.bestPieces ? html`${names(r.bestPieces)} <span class="muted">(${r.best}/100)</span>` : html`<span class="muted">Aucune tenue complète</span>`}</td></tr>`)}
    </tbody></table></div>

    <div class="grid-2" style="margin-top:8px">
      <div><h2>Vos pièces clés</h2><div class="card">${a.keys.length ? html`<ul class="clean">${a.keys.map(({ g, count }) => html`<li class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line)"><a href="#/wardrobe/${g.id}">${g.name}</a><span class="tag tag-gold">${count} tenues</span></li>`)}</ul><p class="small muted" style="margin-top:8px">À entretenir en priorité : ce sont elles qui portent votre dressing.</p>` : html`<p class="muted small">Pas encore assez de pièces pour former des tenues.</p>`}</div></div>
      <div><h2>Jamais proposées en ce moment</h2><div class="card">${a.underused.length ? html`<ul class="clean">${a.underused.slice(0, 10).map((u) => html`<li style="padding:6px 0;border-bottom:1px solid var(--line)"><a href="#/wardrobe/${u.g.id}">${u.g.name}</a><div class="small muted">${u.why}</div></li>`)}</ul>${a.underused.length > 10 ? html`<p class="small muted">… et ${a.underused.length - 10} autre(s).</p>` : ''}` : html`<p class="small">${icon('check')} Toutes vos pièces sont proposées au moins une fois.</p>`}
        <a class="small" href="#/wardrobe/review">Revue pièce par pièce (garder, retoucher, donner) →</a></div></div>
    </div>
    ${(() => { const reps = all.filter((g) => g.replace && !g.replace.done); return reps.length ? html`<h2>À remplacer (${reps.length})</h2><div class="card" style="margin-bottom:12px"><ul class="clean">${reps.map((g) => html`<li class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line)"><span><a href="#/wardrobe/${g.id}">${g.name}</a> <span class="small muted">${(g.replace.reasons || []).map((r) => REPLACE_LABEL[r]).join(', ')}</span></span><a class="btn btn-sm" href="#/wardrobe/${g.id}/upgrade">Trouver mieux</a></li>`)}</ul></div>` : ''; })()}
    <div class="grid-2" style="margin-top:8px">
      <div><h2>Pièces qui ne vont avec rien</h2><div class="card">${orphans.length ? html`<ul class="clean">${orphans.map(({ g, fix, gain }) => html`<li style="padding:8px 0;border-bottom:1px solid var(--line)"><a href="#/wardrobe/${g.id}"><strong>${g.name}</strong></a>
          <div class="small">${fix ? html`Achetez <strong>${fix.name.toLowerCase()}</strong> (${fix.budget[0]}–${fix.budget[1]} €) : elle devient portable dans <strong>${gain} tenue${gain > 1 ? 's' : ''}</strong>. <a href="#/shopping?q=${encodeURIComponent(q(fix))}">Chercher</a>` : html`<span class="muted">Aucune pièce de la capsule ne l'accorde : couleur ou niveau d'habillage trop à part. À garder pour une occasion précise, ou à donner.</span>`}</div></li>`)}</ul>`
        : html`<p class="small">${icon('check')} Chacune de vos pièces forme au moins une tenue.</p>`}</div></div>
      <div><h2>Doublons</h2><div class="card">${dups.length ? html`<ul class="clean">${dups.map((d) => html`<li style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row" style="gap:4px;flex-wrap:wrap">${d.items.map((g) => html`<a class="tag" href="#/wardrobe/${g.id}">${swatch(g.color?.hex, g.color?.name)} ${g.name}</a>`)}</div><div class="small ${d.rotationOk ? 'muted' : ''}" style="margin-top:4px">${d.text}</div></li>`)}</ul>`
        : html`<p class="small">${icon('check')} Aucun doublon : chaque pièce apporte quelque chose.</p>`}<p class="small muted" style="margin-top:8px">« Avant d'acheter » vous prévient aussi si un article ressemble à une pièce que vous avez déjà.</p></div></div>
    </div>`);
}

export async function renderStats(main) {
  const [all, wl, outs] = await Promise.all([loadGarments(), loadWearlog(), loadOutfits()]);
  const s = wardrobeStats(all, wl);
  const maxCat = Math.max(1, ...Object.values(s.byCat));
  const unusedOutfits = outs.filter((o) => !wl.some((w) => w.outfitId === o.id));
  const withCpw = all.map((g) => ({ g, cpw: costPerWear(g) })).filter((x) => x.g.price);
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head"><div class="eyebrow">Statistiques utiles</div><h1>Usage du dressing</h1></div>
    <div class="grid-3">
      <div class="card"><div class="stat">${s.total}</div><div class="stat-label">pièces</div></div>
      <div class="card"><div class="stat">${s.available}</div><div class="stat-label">disponibles maintenant</div></div>
      <div class="card"><div class="stat">${s.wearDays}</div><div class="stat-label">jours de port enregistrés</div></div>
    </div>
    <h2>Répartition par catégorie</h2>
    <div class="card">${Object.entries(s.byCat).map(([cat, n]) => html`<div class="bar-row"><span>${CATEGORY_BY_ID[cat]?.name || cat}</span><div class="bar-track" aria-hidden="true"><span style="width:${raw(Math.round((n / maxCat) * 100))}%"></span></div><span class="num">${n}</span></div>`)}${!s.total ? html`<p class="muted">Aucune donnée.</p>` : ''}</div>
    ${s.toWash ? html`<div class="callout callout-warn" style="margin-top:16px">${s.toWash} pièce(s) à laver. <button class="btn btn-sm" id="allclean">Tout marquer propre</button></div>` : ''}
    <div class="grid-2" style="margin-top:8px">
      <div><h2>Les plus portées</h2><div class="card">${s.top.filter((r) => r.wears).length ? html`<ul class="clean">${s.top.filter((r) => r.wears).map((r) => html`<li class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line)"><a href="#/wardrobe/${r.g.id}">${r.g.name}</a><span class="tag">${r.wears} port(s)</span></li>`)}</ul>` : html`<p class="muted small">Utilisez « Je porte cette tenue » pour alimenter l'historique.</p>`}</div></div>
      <div><h2>Peu ou pas utilisées</h2><div class="card">${s.unused.length ? html`<ul class="clean">${s.unused.slice(0, 12).map((r) => html`<li class="row-between" style="padding:6px 0;border-bottom:1px solid var(--line)"><a href="#/wardrobe/${r.g.id}">${r.g.name}</a><span class="small muted">${r.days === null ? 'jamais portée' : `il y a ${r.days} j`}</span></li>`)}</ul><p class="small muted" style="margin-top:8px">Ouvrez une fiche puis « Avec quoi le porter ? » pour la remettre en rotation.</p>` : html`<p class="muted small">Tout est utilisé.</p>`}</div></div>
    </div>
    <h2>Coût par port</h2>
    <div class="table-wrap"><table><thead><tr><th>Pièce</th><th class="num">Prix</th><th class="num">Ports</th><th class="num">Coût/port</th></tr></thead><tbody>
      ${withCpw.length ? withCpw.map(({ g, cpw }) => html`<tr><td>${g.name}</td><td class="num">${fmtEUR(g.price)}</td><td class="num">${g.wearCount || 0}</td><td class="num">${cpw === null ? '—' : fmtEUR(cpw)}</td></tr>`) : html`<tr><td colspan="4" class="muted">Renseignez un prix sur vos fiches pour calculer le coût par port.</td></tr>`}
    </tbody></table></div>
    <h2>Tenues sauvegardées jamais portées</h2>
    <div class="card">${unusedOutfits.length ? html`<ul class="clean">${unusedOutfits.map((o) => html`<li style="padding:5px 0"><a href="#/outfits/${o.id}">${o.name}</a></li>`)}</ul>` : html`<p class="muted small">Aucune.</p>`}</div>`);
  main.querySelector('#allclean')?.addEventListener('click', async () => {
    for (const g of all.filter((x) => x.availability === 'to-wash')) await store.repo.put('garments', afterWash(g), { silent: true });
    toast('Pièces marquées propres'); navigate('#/wardrobe/stats');
  });
}

// ---------------------------------------------------------------- Revue du dressing
export async function renderReview(main) {
  const [all, p] = await Promise.all([loadGarments(), loadPrefs()]);
  const vmap = versatility(all); const keyThreshold = keyThresholdOf(vmap);
  const rows = all.map((g) => ({ g, v: vmap[g.id], r: reviewGarment(g, { versatility: vmap[g.id], keyThreshold, dislikedFit: p.dislikedFit || {}, total: all.length }) }));
  const order = ['give', 'think', 'alter', 'keep', 'key'];
  const st = { f: '' };
  const counts = Object.fromEntries(order.map((k) => [k, rows.filter((x) => (x.r.decision || x.r.verdict) === k).length]));
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head" style="margin-top:8px"><div class="eyebrow">Revue du dressing</div><h1>Garder, retoucher ou donner ?</h1>
    <p class="lede">Suggestions fondées sur la polyvalence réelle de chaque pièce dans votre dressing, son état, vos retours (« ne me va pas ») et son usage. Ce sont des pistes argumentées : vous décidez.</p></div>
    ${!all.length ? emptyState('Dressing vide', 'Ajoutez vos pièces pour lancer la revue.', html`<a class="btn btn-primary" href="#/wardrobe/quick">Ajout rapide</a>`) : html`
    <div class="chips" role="group" aria-label="Filtrer par verdict" style="margin-bottom:14px"><button class="chip" data-f="" aria-pressed="true">Toutes (${all.length})</button>${order.map((k) => html`<button class="chip" data-f="${k}" aria-pressed="false">${VERDICTS[k].label} (${counts[k]})</button>`)}</div>
    ${all.length < 6 ? html`<div class="callout small" style="margin-bottom:12px">Avec moins de 6 pièces, la polyvalence est mécaniquement faible : la revue devient plus fiable à mesure que le dressing se complète.</div>` : ''}
    <div class="stack" id="rlist"></div>`}`);
  if (!all.length) return;
  const draw = () => {
    const list = rows.filter((x) => !st.f || (x.r.decision || x.r.verdict) === st.f).sort((a, b) => order.indexOf(a.r.decision || a.r.verdict) - order.indexOf(b.r.decision || b.r.verdict) || (a.v ?? 99) - (b.v ?? 99));
    setHTML(main.querySelector('#rlist'), list.map(({ g, v, r }) => html`<article class="card"><div class="row" style="flex-wrap:nowrap;align-items:flex-start">
      <a class="mini-thumb" style="width:70px" href="#/wardrobe/${g.id}">${g.photoIds?.length ? html`<img data-photo="${g.photoIds[0]}" alt="${g.name}">` : html`<span class="small muted">—</span>`}</a>
      <div style="flex:1;min-width:0"><div class="row-between"><a href="#/wardrobe/${g.id}"><strong>${g.name}</strong></a><span class="tag ${VERDICTS[r.verdict].tone}">Suggestion : ${VERDICTS[r.verdict].label}</span></div>
        <ul class="ticks small" style="margin-top:6px">${r.reasons.map((x) => html`<li>${x}</li>`)}</ul>
        ${r.missing.length ? html`<p class="small muted">Infos manquantes pour affiner : ${r.missing.join(', ')}. <a href="#/wardrobe/${g.id}/edit">Compléter</a></p>` : ''}
        <div class="row small" style="gap:6px"><span class="muted">Ma décision :</span>${['keep', 'alter', 'give'].map((k) => html`<button class="chip" data-dec="${k}" data-id="${g.id}" aria-pressed="${r.decision === k}">${VERDICTS[k].label}</button>`)}
          ${r.decision === 'give' ? html`<a class="chip" href="https://www.vinted.fr/" target="_blank" rel="noopener noreferrer">Vendre sur Vinted ${icon('external')}</a>` : ''}</div>
      </div></div></article>`));
    hydratePhotos(main);
    main.querySelectorAll('[data-dec]').forEach((b) => b.onclick = async () => {
      const g = all.find((x) => x.id === b.dataset.id); const same = g.review?.verdict === b.dataset.dec;
      const updated = { ...g, review: same ? null : { verdict: b.dataset.dec, at: new Date().toISOString() } };
      await store.repo.put('garments', updated); Object.assign(g, updated);
      const row = rows.find((x) => x.g.id === g.id); row.r.decision = updated.review?.verdict || null;
      toast(same ? 'Décision retirée' : `Décision : ${VERDICTS[b.dataset.dec].label}`); draw();
    });
  };
  main.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { st.f = b.dataset.f; main.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); });
  draw();
}

// ---------------------------------------------------------------- Ajout rapide (photo + type + couleur, le reste plus tard)
export async function renderCare(main) {
  const [all, cal, outs] = await Promise.all([loadGarments(), store.repo.all('calendar', (c) => c.profileId === pid() && c.status === 'planned'), store.repo.all('outfits')]);
  const { laundryLoads } = await import('../domain/prep.js');
  const soonDate = todayISO(new Date(Date.now() + 3 * 864e5));
  const needed = cal.filter((c) => c.date >= todayISO() && c.date <= soonDate).flatMap((c) => outs.find((o) => o.id === c.outfitId)?.garmentIds || []);
  const loads = laundryLoads(all, { needed });
  const autoBasket = await store.repo.kvGet('pref:autobasket', true);
  const rows = all.map((g) => ({ g, c: careStatus(g) }));
  const basket = rows.filter((r) => r.g.availability === 'to-wash');
  const soon = rows.filter((r) => r.g.availability !== 'to-wash' && r.c.washable && r.c.wearsSinceWash > 0 && r.c.washAfter - r.c.wearsSinceWash <= 1);
  const tasks = rows.flatMap((r) => r.c.dueTasks.map((t) => ({ g: r.g, t })));
  const thumb = (g) => html`<a class="mini-thumb" href="#/wardrobe/${g.id}">${g.photoIds?.length ? html`<img data-photo="${g.photoIds[0]}" alt="${g.name}">` : html`<span class="small muted">—</span>`}</a>`;
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head" style="margin-top:8px"><div class="eyebrow">Lessive & entretien</div><h1>Des vêtements toujours prêts</h1>
    <p class="lede">Bella figura : des vêtements propres, entretenus, adaptés. Les pièces à laver ne sont jamais proposées comme portables. Repères généraux : l'étiquette de chaque vêtement prime.</p></div>
    <label class="check" style="margin-bottom:14px"><input type="checkbox" id="autob" ${autoBasket ? raw('checked') : ''}> Mettre automatiquement au panier une pièce après son nombre de ports habituel (tee-shirt et chemise 1, polo 2, chino 4, pull 5, jean 8…)</label>
    <div class="stat-grid">
      <div class="card"><div class="stat">${basket.length}</div><div class="stat-label">au panier à linge</div></div>
      <div class="card"><div class="stat">${soon.length}</div><div class="stat-label">à laver après le prochain port</div></div>
      <div class="card"><div class="stat">${tasks.length}</div><div class="stat-label">soins à faire (cirage, défeutrage…)</div></div>
    </div>
    ${loads.length ? html`<h2>Machines à lancer</h2><div class="stack">${loads.map((l) => html`<div class="card ${l.urgent.length ? 'card-accent' : ''}"><div class="row-between"><strong>${l.name} · ${l.items.length} pièce${l.items.length > 1 ? 's' : ''}</strong>${l.urgent.length ? html`<span class="tag tag-warn">Urgent</span>` : l.ready ? html`<span class="tag tag-ok">Machine pleine</span>` : html`<span class="tag">Attendre d'en avoir plus</span>`}</div>
      <p class="small" style="margin:4px 0">${l.how}.</p>${l.urgent.length ? html`<p class="small" style="color:var(--warn);margin:2px 0">Prévu dans les 3 prochains jours : ${l.urgent.join(', ')}.</p>` : ''}
      <div class="chips">${l.items.map((g) => html`<span class="tag">${swatch(g.color?.hex, g.color?.name)} ${g.name}</span>`)}</div>
      ${l.id !== 'dry' ? html`<button class="btn btn-sm" style="margin-top:8px" data-load="${l.id}">${icon('check')} Machine faite : tout est propre</button>` : ''}</div>`)}</div>` : ''}
    <h2>Panier à linge</h2>
    ${basket.length ? html`<div class="btn-row" style="margin-bottom:10px"><button class="btn btn-primary" id="allwashed">${icon('check')} Tout est lavé</button></div>
      <div class="stack">${basket.map(({ g, c }) => html`<div class="card row" style="flex-wrap:nowrap">${thumb(g)}<div style="flex:1;min-width:0"><strong>${g.name}</strong><p class="small muted" style="margin:2px 0">${c.tips}</p></div><button class="btn btn-sm" data-wash="${g.id}">Lavé</button></div>`)}</div>`
      : html`<p class="muted">Panier vide : tout est prêt à porter.</p>`}
    ${soon.length ? html`<h2>Bientôt à laver</h2><div class="chips">${soon.map(({ g, c }) => html`<span class="tag">${g.name} · ${c.wearsSinceWash}/${c.washAfter} ports</span>`)}</div>` : ''}
    <h2>Soins à faire</h2>
    ${tasks.length ? html`<div class="stack">${tasks.map(({ g, t }) => html`<div class="card row" style="flex-wrap:nowrap">${thumb(g)}<div style="flex:1;min-width:0"><strong>${t.label}</strong> — ${g.name}<p class="small muted" style="margin:2px 0">${t.how} (${t.wearsSince} ports depuis le dernier soin)</p></div><button class="btn btn-sm" data-care="${g.id}" data-task="${t.id}">Fait</button></div>`)}</div>`
      : html`<p class="muted">Aucun soin en retard. Les rappels apparaissent selon l'usage réel de chaque pièce.</p>`}
    <details class="disclosure" style="margin-top:18px"><summary>Conseils d'entretien par pièce</summary>
      <div class="table-wrap"><table><thead><tr><th>Pièce</th><th>Lavage</th><th>Soins réguliers</th></tr></thead><tbody>
      ${rows.map(({ g, c }) => html`<tr><td>${g.name}</td><td class="small">${c.washable ? `Tous les ${c.washAfter} port${c.washAfter > 1 ? 's' : ''} · ` : 'Pas de machine · '}${c.tips}</td><td class="small">${c.tasks.map((t) => `${t.label} (tous les ${t.every} ports)`).join(' ; ') || '—'}</td></tr>`)}
      </tbody></table></div></details>`);
  hydratePhotos(main);
  main.querySelector('#autob').onchange = async (e) => { await store.repo.kvSet('pref:autobasket', e.target.checked); toast(e.target.checked ? 'Panier automatique activé' : 'Panier automatique désactivé'); };
  main.querySelector('#allwashed')?.addEventListener('click', async () => { for (const { g } of basket) await store.repo.put('garments', afterWash(g), { silent: true }); store.repo.emit('garments', 'bulk', null); toast(`${basket.length} pièce(s) remise(s) au propre`); renderCare(main); });
  main.querySelectorAll('[data-load]').forEach((b) => b.onclick = async () => { const l = loads.find((x) => x.id === b.dataset.load); for (const g of l.items) await store.repo.put('garments', afterWash(g), { silent: true }); store.repo.emit('garments', 'bulk', null); toast(`${l.name} : ${l.items.length} pièce(s) propres`); renderCare(main); });
  main.querySelectorAll('[data-wash]').forEach((b) => b.onclick = async () => { const g = all.find((x) => x.id === b.dataset.wash); await store.repo.put('garments', afterWash(g)); toast(`${g.name} : propre`); renderCare(main); });
  main.querySelectorAll('[data-care]').forEach((b) => b.onclick = async () => { const g = all.find((x) => x.id === b.dataset.care); await store.repo.put('garments', afterCare(g, b.dataset.task)); toast('Soin noté'); renderCare(main); });
}

// ---------------------------------------------------------------- Rangement saisonnier
export async function renderSeason(main, forced) {
  const all = await loadGarments();
  const now = new Date();
  const current = periodAt(now); const nxt = nextChange(now);
  const target = forced || current;
  const plan = seasonalPlan(all, target);
  const opposite = target === 'warm' ? 'cold' : 'warm';
  const row = (g, attr, extra = '') => html`<label class="card row" style="flex-wrap:nowrap;cursor:pointer"><input type="checkbox" ${raw(attr)}="${g.id}" checked>
    <span class="mini-thumb">${g.photoIds?.length ? html`<img data-photo="${g.photoIds[0]}" alt="">` : html`<span class="small muted">—</span>`}</span>
    <span style="flex:1;min-width:0"><strong>${g.name}</strong>${extra}<br><span class="small muted">${storageTip(g)}</span></span></label>`;
  setHTML(main, html`<a href="#/wardrobe" class="small">← Dressing</a>
    <div class="page-head" style="margin-top:8px"><div class="eyebrow">Rangement saisonnier</div><h1>Garde-robe ${PERIODS[target].name.toLowerCase()}</h1>
    <p class="lede">Période actuelle : <strong>${PERIODS[current].name}</strong>. Prochain changement : ${PERIODS[nxt.period].name.toLowerCase()} à partir du ${nxt.at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} (dans ${nxt.days} jour${nxt.days > 1 ? 's' : ''}). Une pièce rangée n'est plus proposée dans vos tenues ; elle reste dans le dressing.</p></div>
    <div class="chips" role="group" aria-label="Préparer la garde-robe" style="margin-bottom:14px">${['warm', 'cold'].map((id) => html`<button class="chip" data-target="${id}" aria-pressed="${target === id}">Préparer ${PERIODS[id].name.toLowerCase()}</button>`)}</div>
    <div class="callout small" style="margin-bottom:14px">Climat bordelais : gardez accessibles une couche intermédiaire et un trench toute l'année (pluie et fraîcheur possibles en toute saison). Une pièce « toutes saisons » n'est jamais proposée au rangement ; précisez les saisons sur sa fiche pour affiner.</div>
    <h2>À ranger (${plan.toStore.length})</h2>
    ${plan.toStore.length ? html`<div class="stack" id="tostore">${plan.toStore.map(({ g, washFirst }) => row(g, 'data-store', washFirst ? html` <span class="tag tag-warn">à laver d'abord</span>` : ''))}</div>
      <div class="btn-row" style="margin-top:10px"><button class="btn btn-primary" id="dostore">Ranger la sélection</button></div>`
      : html`<p class="muted">Rien à ranger : aucune pièce réservée à ${PERIODS[opposite].name.toLowerCase()} n'est sortie.</p>`}
    <h2>À ressortir (${plan.toBringOut.length})</h2>
    ${plan.toBringOut.length ? html`<div class="stack">${plan.toBringOut.map((g) => row(g, 'data-out'))}</div>
      <div class="btn-row" style="margin-top:10px"><button class="btn btn-primary" id="doout">Ressortir la sélection</button></div>`
      : html`<p class="muted">Rien à ressortir pour cette période.</p>`}
    ${plan.stored.length ? html`<details class="disclosure" style="margin-top:18px"><summary>Actuellement rangé (${plan.stored.length})</summary><div class="chips" style="margin-top:8px">${plan.stored.map((g) => html`<a class="chip" href="#/wardrobe/${g.id}">${g.name}</a>`)}</div></details>` : ''}`);
  hydratePhotos(main);
  main.querySelectorAll('[data-target]').forEach((b) => b.onclick = () => renderSeason(main, b.dataset.target));
  main.querySelector('#dostore')?.addEventListener('click', async () => {
    const ids = [...main.querySelectorAll('[data-store]:checked')].map((c) => c.dataset.store);
    for (const id of ids) { const g = all.find((x) => x.id === id); await store.repo.put('garments', { ...g, availability: 'stored', storedAt: new Date().toISOString(), wearsSinceWash: 0 }, { silent: true }); }
    store.repo.emit('garments', 'bulk', null);
    await store.repo.kvSet(`season:done:${target}:${new Date().getFullYear()}`, true);
    toast(`${ids.length} pièce${ids.length > 1 ? 's' : ''} rangée${ids.length > 1 ? 's' : ''}`); renderSeason(main, target);
  });
  main.querySelector('#doout')?.addEventListener('click', async () => {
    const ids = [...main.querySelectorAll('[data-out]:checked')].map((c) => c.dataset.out);
    for (const id of ids) { const g = all.find((x) => x.id === id); await store.repo.put('garments', { ...g, availability: 'clean', storedAt: null }, { silent: true }); }
    store.repo.emit('garments', 'bulk', null);
    await store.repo.kvSet(`season:done:${target}:${new Date().getFullYear()}`, true);
    toast(`${ids.length} pièce${ids.length > 1 ? 's' : ''} ressortie${ids.length > 1 ? 's' : ''} : pensez à les aérer`); renderSeason(main, target);
  });
}

// ---------------------------------------------------------------- À remplacer : trouver la même pièce en mieux
export async function renderUpgrade(main, g) {
  const { upgradePlan } = await import('../domain/upgrade.js');
  if (!g.replace) { replaceDialog(g); return renderDetail(main, g); }
  const plan = upgradePlan(g, g.replace.reasons, { profile: store.profile, budgets: store.profile.budgets });
  const wished = (await store.repo.all('wishlist')).some((w) => w.replacesId === g.id && w.status === 'wanted');
  setHTML(main, html`<a href="#/wardrobe/${g.id}" class="small">← ${g.name}</a>
    <div class="page-head" style="margin-top:8px"><div class="eyebrow">À remplacer</div><h1>Trouver mieux que « ${g.name} »</h1>
      <p class="lede">Raisons : ${(g.replace.reasons || []).map((r) => REPLACE_LABEL[r]).join(', ')}${g.replace.note ? ` — ${g.replace.note}` : ''}. <a href="#" id="editr">Modifier</a></p></div>
    <div class="grid-2" style="align-items:start">
      <div class="card"><div class="row" style="gap:12px;flex-wrap:nowrap">${g.photoIds?.length ? html`<img data-photo="${g.photoIds[0]}" data-photo-list="${g.photoIds.join(',')}" alt="${g.name}" style="width:90px;border-radius:10px">` : ''}
        <div><div class="eyebrow">Votre pièce actuelle</div><strong>${g.name}</strong><div class="small muted">${[g.brand, g.material, g.size ? `taille ${g.size}` : '', g.price ? `${g.price} €` : ''].filter(Boolean).join(' · ')}</div></div></div>
        <h3 style="margin-top:14px">Ce qu'il faut chercher</h3>
        <p><strong>${plan.better}</strong>${plan.priceRange ? html` · <span class="tag tag-gold">${plan.priceRange[0]}–${plan.priceRange[1]} €</span>` : ''}</p>
        <ul class="ticks small">${plan.why.map((w) => html`<li>${w}</li>`)}</ul>
        <p class="small muted">Recherche dans les boutiques : « ${plan.shortQuery} »</p></div>
      <div class="card"><h3 style="margin-top:0">À vérifier avant d'acheter</h3><ul class="clean">${plan.checks.map((c) => html`<li><label class="check"><input type="checkbox"> ${c}</label></li>`)}</ul>
        <p class="small muted">Sur le site, ouvrez « Composition » ou « Détails » : la matière exacte y est toujours indiquée.</p></div>
    </div>
    <h2>Où chercher</h2>
    <div class="stack">${plan.shops.map((s) => html`<a class="card card-link row-between" href="${safeUrl(s.url)}" target="_blank" rel="noopener"><span><strong>${s.name}</strong>${s.secondHand ? html` <span class="tag">Occasion</span>` : ''}<div class="small muted">${s.why}</div></span><span class="btn btn-sm">${icon('search')} Chercher</span></a>`)}
      <a class="card card-link row-between" href="${safeUrl(plan.googleShopping)}" target="_blank" rel="noopener"><span><strong>Comparer les prix (Google Shopping)</strong><div class="small muted">Toutes les boutiques d'un coup, triables par prix</div></span><span class="btn btn-sm">${icon('search')} Comparer</span></a></div>
    <div class="callout" style="margin-top:16px"><strong>Vous avez trouvé un article ?</strong> Collez son lien : je vérifie s'il est vraiment mieux que votre pièce actuelle (matière, prix, couleur) et s'il va avec votre dressing.
      <div class="btn-row" style="margin-top:8px"><a class="btn btn-primary" href="#/shopping/check?replace=${g.id}">Vérifier un article</a>${wished ? html`<a class="btn" href="#/shopping/wishlist">Dans mes envies ✓</a>` : html`<button class="btn" id="upwish">${icon('heart')} Ajouter à mes envies</button>`}</div></div>`);
  hydratePhotos(main);
  main.querySelector('#editr').onclick = (e) => { e.preventDefault(); replaceDialog(g); };
  main.querySelector('#upwish')?.addEventListener('click', async () => {
    await store.repo.put('wishlist', { id: uid('wish'), profileId: pid(), name: `${SUB_INFO[g.sub]?.name || g.name} (remplace ${g.name})`, query: plan.query, color: g.replace.reasons.includes('color') ? null : g.color?.id || null, budgetMax: plan.priceRange?.[1] || null, material: plan.better, priority: 1, status: 'wanted', candidates: [], replacesId: g.id, notes: plan.checks.join(' ; ') });
    toast('Ajouté à vos envies'); renderUpgrade(main, g);
  });
}


// ---------------------------------------------------------------- Bilan du mois
export async function renderMonth(main, monthArg) {
  const { monthReport } = await import('../domain/month.js');
  const now = new Date(); const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = /^\d{4}-\d{2}$/.test(monthArg || '') ? monthArg : cur;
  const shift = (k) => { const d = new Date(`${month}-15T12:00:00`); d.setMonth(d.getMonth() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const [all, wl] = await Promise.all([loadGarments(), loadWearlog()]);
  const r = monthReport({ garments: all, wearlog: wl, month, budget: store.profile.monthlyBudget || null });
  const label = new Date(`${month}-15T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const gLink = (g, extra = '') => html`<a href="#/wardrobe/${g.id}">${g.name}</a>${extra}`;
  setHTML(main, html`<div class="page-head"><div class="eyebrow">Bilan du mois</div><h1 style="text-transform:capitalize">${label}</h1>
    <div class="btn-row"><a class="btn btn-sm" href="#/wardrobe/month/${shift(-1)}">← Mois précédent</a>${month < cur ? html`<a class="btn btn-sm" href="#/wardrobe/month/${shift(1)}">Mois suivant →</a>` : ''}</div></div>
    <div class="grid-3">
      <div class="card"><div class="stat">${r.days}</div><div class="small muted">jours avec une tenue enregistrée</div></div>
      <div class="card"><div class="stat">${r.spent} €</div><div class="small muted">${r.budget ? `dépensés sur ${r.budget} € de budget` : 'dépensés (budget mensuel : à fixer dans Profil)'}</div></div>
      <div class="card"><div class="stat">${r.avgLook ?? '—'}${r.avgLook ? html`<span class="small">/5</span>` : ''}</div><div class="small muted">note moyenne de vos tenues${r.compliments ? ` · ${r.compliments} compliment${r.compliments > 1 ? 's' : ''}` : ''}</div></div>
    </div>
    ${r.tips.length ? html`<div class="callout" style="margin-top:14px"><strong>Mes conseils</strong><ul class="ticks small">${r.tips.map((t) => html`<li>${t}</li>`)}</ul></div>` : ''}
    <div class="grid-2" style="align-items:start;margin-top:14px">
      <section class="card"><h2 style="margin-top:0">Les plus portées</h2>${r.top.length ? html`<ul class="clean">${r.top.map(({ g, n }) => html`<li style="padding:5px 0">${swatch(g.color?.hex, g.color?.name)} ${gLink(g)} <span class="muted small">· ${n} fois</span></li>`)}</ul>` : html`<p class="small muted">Aucune tenue enregistrée ce mois-ci. Touchez « Je la porte » sur la tenue du jour.</p>`}</section>
      <section class="card"><h2 style="margin-top:0">Celles qui dorment</h2>${r.sleeping.length ? html`<p class="small muted">Pas portées depuis au moins deux mois.</p><ul class="clean">${r.sleeping.map((g) => html`<li style="padding:5px 0">${swatch(g.color?.hex, g.color?.name)} ${gLink(g)}</li>`)}</ul>` : r.tracking ? html`<p class="small">${icon('check')} Toutes vos pièces ont servi récemment.</p>` : html`<p class="small muted">Je saurai lesquelles dorment quand vous enregistrerez vos tenues (« Je la porte »).</p>`}</section>
      <section class="card"><h2 style="margin-top:0">Coût par port</h2>${r.best.length ? html`<p class="small"><strong>Les plus rentables :</strong></p><ul class="clean small">${r.best.map((x) => html`<li style="padding:3px 0">${gLink(x.g)} : ${fmtEUR(x.cost)} par port (${x.n} ports)</li>`)}</ul>${r.worst.length ? html`<p class="small"><strong>À porter plus souvent :</strong></p><ul class="clean small">${r.worst.map((x) => html`<li style="padding:3px 0">${gLink(x.g)} : ${fmtEUR(x.cost)} par port</li>`)}</ul>` : ''}` : html`<p class="small muted">Renseignez le prix de vos pièces sur leur fiche pour voir ce que coûte chaque port.</p>`}</section>
      <section class="card"><h2 style="margin-top:0">Achats du mois</h2>${r.bought.length ? html`<ul class="clean small">${r.bought.map((g) => html`<li style="padding:3px 0">${gLink(g)} · ${fmtEUR(g.price)}</li>`)}</ul>` : html`<p class="small muted">Aucun achat enregistré ce mois-ci.</p>`}</section>
    </div>`);
}
