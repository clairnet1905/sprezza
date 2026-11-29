// Bilan du mois : ce qui a été porté, ce qui dort, ce que coûte chaque port, ce qui a été dépensé face au budget.
// Pur et testé.
const ym = (d) => String(d || '').slice(0, 7);

/**
 * @param {{garments, wearlog, month: 'YYYY-MM', budget?: number|null, today?: string}} input
 */
export function monthReport({ garments = [], wearlog = [], month, budget = null, today = new Date().toISOString().slice(0, 10) }) {
  const inMonth = wearlog.filter((w) => ym(w.date) === month);
  const days = new Set(inMonth.map((w) => w.date)).size;
  const count = {}; for (const w of inMonth) for (const id of w.garmentIds || []) count[id] = (count[id] || 0) + 1;
  const allCount = {}; for (const w of wearlog) for (const id of w.garmentIds || []) allCount[id] = (allCount[id] || 0) + 1;
  const by = Object.fromEntries(garments.map((g) => [g.id, g]));
  const top = Object.entries(count).filter(([id]) => by[id]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ g: by[id], n }));
  // Pièces qui dorment : disponibles, déjà là avant le mois, jamais portées ce mois ni les 60 jours d'avant
  const start = `${month}-01`;
  const since = new Date(`${start}T12:00:00`); since.setDate(since.getDate() - 60); const sinceISO = since.toISOString().slice(0, 10);
  const recent = new Set(wearlog.filter((w) => w.date >= sinceISO).flatMap((w) => w.garmentIds || []));
  const wearable = garments.filter((g) => !['accessoire', 'ceinture'].includes(g.category) && !['unavailable', 'stored', 'alteration'].includes(g.availability));
  const sleeping = !recent.size ? [] : wearable.filter((g) => !recent.has(g.id) && (g.createdAt || '').slice(0, 10) < start).slice(0, 8);
  // Coût par port (prix ÷ nombre total de ports enregistrés)
  const cpw = garments.filter((g) => g.price && allCount[g.id]).map((g) => ({ g, n: allCount[g.id], cost: Math.round((g.price / allCount[g.id]) * 100) / 100 }));
  const best = [...cpw].sort((a, b) => a.cost - b.cost).slice(0, 3);
  const worst = [...cpw].sort((a, b) => b.cost - a.cost).filter((x) => x.cost > 5).slice(0, 3);
  // Achats du mois : date d'achat si renseignée, sinon date d'ajout de la fiche
  const bought = garments.filter((g) => g.price && ym(g.purchaseDate || g.createdAt) === month);
  const spent = Math.round(bought.reduce((a, g) => a + Number(g.price || 0), 0));
  const ratings = inMonth.map((w) => w.rating?.look).filter(Boolean);
  const avgLook = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  const compliments = inMonth.filter((w) => w.rating?.compliment).length;
  const tips = [];
  if (sleeping.length >= 3) tips.push(`${sleeping.length} pièces dorment depuis deux mois : ouvrez leur fiche pour voir avec quoi les porter, ou passez-les à la revue du dressing (garder, retoucher, donner).`);
  if (budget && spent > budget) tips.push(`Budget dépassé de ${spent - budget} € : le mois prochain, vérifiez chaque achat avec « Vérifier un article ».`);
  if (top[0] && top[0].n >= Math.max(6, days * 0.6) && days >= 8) tips.push(`${top[0].g.name} est portée presque tous les jours : une deuxième pièce du même type la ménagerait.`);
  if (days && days < 10 && month <= ym(today)) tips.push('Peu de jours enregistrés : touchez « Je la porte » chaque matin pour un bilan plus juste.');
  return { month, days, tracking: recent.size > 0, outfits: inMonth.length, top, sleeping, best, worst, bought, spent, budget, avgLook, compliments, tips };
}
