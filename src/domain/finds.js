// « Trouver en ligne » : articles réels trouvés pour une pièce qui manque, classés par gamme de prix.
// Deux sources possibles, même format de résultat :
//  - automatique : fonction serveur Supabase « shop-search » (clé du service de recherche gardée côté serveur) ;
//  - ChatGPT : l'app copie une demande, ChatGPT cherche sur Internet et renvoie un JSON que l'app relit.
// Pur et testé.

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v ?? '').replace(/\s/g, '').replace(/(\d)[.,](\d{3})(?!\d)/, '$1$2').match(/\d+(?:[.,]\d{1,2})?/);
  return m ? Number(m[0].replace(',', '.')) : null;
};
const httpsUrl = (u) => { try { const x = new URL(String(u || '').trim()); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; } };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** Fiche d'offre Google Shopping (lien renvoyé par la recherche automatique) : la boutique s'ouvre depuis cette fiche. */
export const isOffer = (u) => /google\.[a-z.]+\/(search\?.*(ibp=oshop|prds=)|shopping\/product)/.test(String(u || ''));

const N = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const NOT_CLOTHES = /\b(cabinet|drawer|knob|handle|hardware|bearings?|poignee|meuble|tiroir|bouton de porte|coque|housse|tapis|jouet|poupee|chien|chat)\b/;
const OTHER_GENDER = { homme: /\b(femme|women|woman|womens|fille|dame)\b/, femme: /\b(homme|men|mens|garcon)\b/, enfant: /\b(adulte)\b/ };
/**
 * Écarte les résultats hors sujet d'une recherche automatique : autre genre, objets qui ne sont pas des vêtements,
 * titres sans rapport avec la pièce (au moins un mot du type de pièce, ou un synonyme courant).
 */
export function relevantFinds(items, { kind = '', gender = 'homme', synonyms = [] } = {}) {
  const words = [...N(kind).split(/[^a-z]+/), ...synonyms.map(N)].filter((w) => w.length >= 3);
  return items.filter((it) => {
    const t = N(it.title);
    if (NOT_CLOTHES.test(t) || OTHER_GENDER[gender]?.test(t)) return false;
    return !words.length || words.some((w) => t.includes(w));
  });
}
/** Synonymes utiles pour reconnaître une pièce dans un titre de boutique. */
export const KIND_SYNONYMS = {
  pull: ['pullover', 'maille', 'sweater', 'jumper', 'tricot'], 'col-roule': ['col roule', 'roll', 'turtleneck', 'pull'], cardigan: ['gilet'], 'cardigan-epais': ['gilet', 'cardigan'],
  'tee-shirt': ['t-shirt', 'tshirt', 'tee'], chemise: ['shirt', 'oxford'], 'chemise-lin': ['chemise', 'shirt'], pantalon: ['trousers', 'chino'], chino: ['pantalon'], jean: ['denim', 'jeans'],
  blazer: ['veste', 'jacket'], 'veste-costume': ['veste', 'blazer'], manteau: ['coat', 'pardessus'], caban: ['peacoat', 'manteau'], doudoune: ['puffer', 'down'], baskets: ['sneakers', 'tennis'],
  mocassins: ['loafers', 'mocassin'], derbies: ['derby', 'chaussures'], richelieus: ['richelieu', 'oxford'], chelsea: ['boots', 'bottines'], bottines: ['boots', 'chelsea'], surchemise: ['overshirt', 'chemise'],
};

/** Gamme d'un prix d'après les fourchettes [entrée, milieu, haut] de priceTiers. */
export function tierOfPrice(price, tiers) {
  if (!price || !tiers?.length) return null;
  const [e, m] = tiers;
  if (price <= (e.price[1] + m.price[0]) / 2) return 'entry';
  const h = tiers[2];
  if (price < (m.price[1] + h.price[0]) / 2) return 'mid';
  return 'high';
}

/** Demande à coller dans ChatGPT (avec recherche web). */
export function findPrompt({ name, color = '', material = '', gender = 'homme', size = '', tiers = [], range = null, carnation = '' }) {
  const ranges = tiers.map((t) => `${t.label.toLowerCase()} ${t.price[0]}–${t.price[1]} €`).join(', ');
  return [
    `Cherche sur Internet, dans des boutiques en ligne qui livrent en France, 8 articles réellement en vente : ${[name, color, material && `en ${material}`].filter(Boolean).join(' ')}, pour ${gender}.`,
    size ? `Taille habituelle : ${size} (privilégie les articles disponibles dans cette taille).` : '',
    range && (range.min || range.max) ? `Uniquement des articles dont le prix actuel est ${range.min && range.max ? `entre ${range.min} et ${range.max} €` : range.max ? `inférieur à ${range.max} €` : `supérieur à ${range.min} €`} (neuf ou d'occasion).`
      : ranges ? `Répartis-les entre les gammes : ${ranges}, plus 1 ou 2 d'occasion (Vinted, Vestiaire Collective) si pertinent.` : '',
    carnation ? `Pour info, la personne a : ${carnation}.` : '',
    'Pour chaque article, donne le lien direct de la page produit (pas une page de recherche), le prix actuel et la composition si elle est indiquée.',
    'Réponds UNIQUEMENT avec un bloc de code JSON valide, sans texte avant ou après :',
    '```json',
    JSON.stringify([{ titre: 'nom exact de l\'article', boutique: 'nom de la boutique', prix: 49.9, lien: 'https://…page produit…', image: 'https://…photo produit… (si trouvée)', matiere: 'composition, ex. 100 % laine', couleur: 'couleur', occasion: false }], null, 2),
    '```',
    'N\'invente aucun lien ni prix : uniquement des articles que tu as vus sur la page de la boutique.',
  ].filter(Boolean).join('\n');
}

/** Relit la réponse JSON (tableau d'articles), tolérante aux clés anglaises et aux virgules en trop. */
export function parseFinds(text) {
  const t = String(text || '');
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const cands = [fenced, t.slice(t.indexOf('['), t.lastIndexOf(']') + 1), t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)].filter((x) => x && /^[[{]/.test(x.trim()));
  let arr = null;
  for (const c of cands) {
    try {
      const v = JSON.parse(c.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1'));
      arr = Array.isArray(v) ? v : Array.isArray(v?.articles) ? v.articles : Array.isArray(v?.items) ? v.items : Array.isArray(v?.results) ? v.results : [v];
      break;
    } catch { /* essai suivant */ }
  }
  if (!arr) return [];
  const pick = (o, ...keys) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return ''; };
  const seen = new Set();
  return arr.filter((o) => o && typeof o === 'object').map((o) => {
    const url = httpsUrl(pick(o, 'lien', 'url', 'link', 'product_link', 'lien_produit'));
    const image = httpsUrl(pick(o, 'image', 'photo', 'thumbnail', 'img', 'image_url'));
    const used = /true|oui|yes/i.test(String(pick(o, 'occasion', 'second_hand', 'used', 'seconde_main'))) || /vinted|vestiairecollective|leboncoin|ebay/.test(host(url));
    return {
      title: String(pick(o, 'titre', 'title', 'nom', 'name')).slice(0, 140),
      shop: String(pick(o, 'boutique', 'shop', 'source', 'store', 'seller', 'marchand') || host(url)).slice(0, 60),
      price: num(pick(o, 'prix', 'price', 'extracted_price', 'prix_actuel')),
      url, image: image.startsWith('https:') ? image : '',
      material: String(pick(o, 'matiere', 'material', 'composition')).slice(0, 80),
      color: String(pick(o, 'couleur', 'color')).slice(0, 40),
      used,
    };
  }).filter((x) => x.title && x.url && (isOffer(x.url) || !/google\.[a-z.]+\/search|\/search\?|\/recherche\?/.test(x.url)) && !seen.has(x.url) && seen.add(x.url));
}

/** Range les articles par gamme (l'occasion à part) et les trie par prix. */
export function groupFinds(items, tiers) {
  const out = { entry: [], mid: [], high: [], used: [] };
  for (const it of items) {
    const k = it.used ? 'used' : tierOfPrice(it.price, tiers) || 'mid';
    out[k].push({ ...it, tier: k });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9));
  return out;
}

/** Lien vers la page « Trouver en ligne ». */
export function findHref({ sub, name = '', color = '', material = '' }) {
  const q = new URLSearchParams(Object.entries({ sub, name, color, material }).filter(([, v]) => v));
  return `#/shopping/find?${q}`;
}
