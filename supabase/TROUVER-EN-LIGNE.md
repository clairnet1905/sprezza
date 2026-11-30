# Activer la recherche automatique « Trouver en ligne »

Sans cette mise en place, « Trouver en ligne » passe par ChatGPT (gratuit, deux gestes de plus).
Une fois les 4 étapes faites, un seul toucher suffit : l'app affiche directement les articles en vente.

Durée : environ 10 minutes. Coût : gratuit jusqu'au quota mensuel de l'offre gratuite de SerpAPI, puis payant si vous choisissez une offre supérieure.

---

## Étape 1 : créer le compte SerpAPI (vous)

1. Ouvrez https://serpapi.com et touchez **Register**.
2. Créez le compte avec votre e-mail et choisissez l'offre **Free**.
3. Confirmez l'e-mail reçu.
4. Dans le tableau de bord, ouvrez **Api Key** et copiez la clé.

> 🔒 Cette clé est secrète. Ne la collez **ni dans l'app, ni dans une conversation**, seulement dans Supabase (étape 3).

## Étape 2 : installer la fonction dans Supabase

1. Ouvrez https://supabase.com/dashboard puis votre projet SPREZZA.
2. Menu de gauche : **Edge Functions**, puis **Deploy a new function** et **Via Editor**.
3. Nom de la fonction : `shop-search` (exactement).
4. Effacez le code d'exemple et collez tout le contenu du fichier `supabase/functions/shop-search/index.ts`.
5. Touchez **Deploy function**.
6. Dans les réglages de la fonction, laissez **Verify JWT** (« Enforce JWT verification ») **activé**.

Cette étape ne demande aucun mot de passe ni aucune clé : je peux la faire pour vous dans le navigateur, avec votre accord, une fois que vous êtes connecté à Supabase.

## Étape 3 : enregistrer la clé dans Supabase (vous)

1. Toujours dans **Edge Functions**, ouvrez l'onglet **Secrets**.
2. **Add new secret**, avec :
   - Name : `SERPAPI_KEY`
   - Value : la clé copiée à l'étape 1
3. Touchez **Save**.

Facultatif : un secret `SHOP_SEARCH_PER_DAY` (par exemple `15`) limite le nombre de recherches par jour et par compte. La valeur par défaut est 15.

## Étape 4 : essayer dans l'app

1. Dans SPREZZA, vérifiez que vous êtes connecté : **Réglages › Synchronisation**.
2. Ouvrez **Dressing › Bilan**, puis une pièce qui manque, puis **🛍️ Trouver en ligne**.
3. Le bouton **Chercher les articles** apparaît et la recherche se lance seule.

Si un message « indisponible » s'affiche, l'app repasse automatiquement par ChatGPT. Dites-moi le message affiché et je corrige.

---

### Ce qui est protégé

- La clé SerpAPI reste dans les secrets Supabase. Elle n'est jamais dans l'app, ni sur GitHub, ni dans le navigateur.
- Seuls les comptes connectés à SPREZZA peuvent lancer une recherche.
- Chaque recherche identique est mise en cache 24 heures, ce qui économise le quota.
- L'app n'envoie que la description de la pièce (par exemple « pull marine mérinos homme »), jamais votre e-mail ni votre profil.
