// Recherche automatique d'articles via la fonction serveur Supabase « shop-search ».
// La clé du service de recherche (SerpAPI) reste dans les secrets Supabase : l'app n'envoie que la requête
// (type de pièce, couleur, matière) avec la session de l'utilisateur connecté. Jamais d'e-mail ni de profil.
import { store } from '../state.js';

/** 'ready' | 'signed-out' | 'off' (synchro non configurée) | 'missing' (fonction pas encore installée). */
export async function shopSearchStatus() {
  const cfg = await store.sync.config(); if (!cfg.configured) return 'off';
  if (!(await store.sync.session())) return 'signed-out';
  const known = await store.repo.kvGet('shopsearch:missing', 0);
  return known && Date.now() - known < 6 * 3600e3 ? 'missing' : 'ready';
}

/** @returns {Promise<Array<{title, shop, price, url, image, used}>>} */
export async function searchOnline(query, { min = 0, max = 0 } = {}) {
  try {
    const d = await store.sync.http('/functions/v1/shop-search', { method: 'POST', body: { q: query, min, max }, timeout: 25000 });
    await store.repo.kvSet('shopsearch:missing', 0);
    return Array.isArray(d?.items) ? d.items : [];
  } catch (e) {
    if (e.status === 404) { await store.repo.kvSet('shopsearch:missing', Date.now()); throw Object.assign(new Error('Recherche automatique pas encore installée'), { code: 'missing' }); }
    if (e.status === 429) throw Object.assign(new Error('Limite de recherches atteinte pour aujourd\'hui'), { code: 'quota' });
    throw e;
  }
}
