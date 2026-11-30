// SPREZZA — fonction serveur « shop-search » : recherche d'articles en vente (Google Shopping via SerpAPI).
// La clé SERPAPI_KEY est un secret Supabase : elle ne quitte jamais le serveur et n'est jamais envoyée à l'app.
// Réservée aux comptes connectés (session vérifiée auprès de Supabase Auth), limitée par compte et mise en cache 24 h.
// Déploiement : voir supabase/TROUVER-EN-LIGNE.md

const ALLOWED_ORIGINS = ["https://clairnet1905.github.io", "http://localhost:8000", "http://localhost:8001", "http://127.0.0.1:8000"];
const PER_USER_PER_DAY = Number(Deno.env.get("SHOP_SEARCH_PER_DAY") ?? "15");
const cache = new Map<string, { at: number; items: unknown[] }>();
const usage = new Map<string, { day: string; n: number }>();

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

// Vérifie la session auprès de Supabase Auth (fonctionne avec ou sans « Verify JWT », clés anciennes ou nouvelles).
async function userId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  }).catch(() => null);
  if (!r?.ok) return null;
  const u = await r.json().catch(() => null);
  return typeof u?.id === "string" ? u.id : null;
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "POST uniquement" }, 405, h);

  const uid = await userId(req);
  if (!uid) return json({ error: "Connectez-vous dans SPREZZA pour utiliser la recherche" }, 401, h);

  const key = Deno.env.get("SERPAPI_KEY");
  if (!key) return json({ error: "Clé SERPAPI_KEY absente des secrets Supabase" }, 503, h);

  let q = ""; let min = 0; let max = 0;
  try {
    const b = await req.json();
    q = String(b?.q ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
    min = Math.max(0, Math.min(100000, Math.round(Number(b?.min) || 0)));
    max = Math.max(0, Math.min(100000, Math.round(Number(b?.max) || 0)));
  } catch { /* corps invalide */ }
  if (q.length < 3) return json({ error: "Requête trop courte" }, 400, h);
  if (max && max < min) [min, max] = [max, min];
  const ck = `${q.toLowerCase()}|${min}|${max}`;

  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < 24 * 3600e3) return json({ items: hit.items, cached: true }, 200, h);

  const day = new Date().toISOString().slice(0, 10);
  const u = usage.get(uid);
  const n = u && u.day === day ? u.n : 0;
  if (n >= PER_USER_PER_DAY) return json({ error: "Limite quotidienne atteinte" }, 429, h);
  usage.set(uid, { day, n: n + 1 });

  const url = new URL("https://serpapi.com/search.json");
  const params: Record<string, string> = { engine: "google_shopping", q, gl: "fr", hl: "fr", google_domain: "google.fr", num: "40", api_key: key };
  if (min) params.min_price = String(min);
  if (max) params.max_price = String(max);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r) return json({ error: "Service de recherche injoignable" }, 502, h);
  if (r.status === 429) return json({ error: "Quota du service de recherche épuisé ce mois-ci" }, 429, h);
  if (!r.ok) return json({ error: `Service de recherche : erreur ${r.status}` }, 502, h);
  const d = await r.json();

  const items = (d.shopping_results ?? []).slice(0, 40).map((x: Record<string, unknown>) => ({
    title: String(x.title ?? "").slice(0, 140),
    shop: String(x.source ?? "").slice(0, 60),
    price: typeof x.extracted_price === "number" ? x.extracted_price : null,
    url: String(x.link ?? x.product_link ?? ""),
    image: String(x.thumbnail ?? ""),
    used: /occasion|reconditionn|vinted|vestiaire/i.test(`${x.second_hand_condition ?? ""} ${x.source ?? ""}`),
  })).filter((x: { title: string; url: string; price: number | null }) => x.title && x.url.startsWith("http")
    && (x.price === null || ((!min || x.price >= min) && (!max || x.price <= max))));

  cache.set(ck, { at: Date.now(), items });
  return json({ items }, 200, h);
});
