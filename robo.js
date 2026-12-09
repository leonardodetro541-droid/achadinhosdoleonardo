const crypto = require("crypto");
const APP_ID = process.env.SHOPEE_APP_ID;
const SECRET = process.env.SHOPEE_SECRET;
const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SECRET_KEY;
const GRAVAR = process.env.GRAVAR === "sim";

// Edite aqui: [busca, categoria]. Categorias: tecnologia, casa, moda, beleza, games, acessorios, esportes, outros
const BUSCAS = [
  ["mini liquidificador portatil", "casa"],
  ["fone bluetooth", "tecnologia"],
  ["organizador de cozinha", "casa"],
  ["maquiagem", "beleza"],
  ["relogio inteligente", "tecnologia"],
];
const POR_BUSCA = 3;

async function shopee(query) {
  const ts = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ query });
  const sig = crypto.createHash("sha256").update(APP_ID + ts + body + SECRET).digest("hex");
  const r = await fetch("https://open-api.affiliate.shopee.com.br/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${APP_ID}, Timestamp=${ts}, Signature=${sig}`,
    },
    body,
  });
  return r.json();
}

(async () => {
  const mapa = new Map();
  for (const [busca, categoria] of BUSCAS) {
    const q = `{ productOfferV2(keyword: ${JSON.stringify(busca)}, limit: ${POR_BUSCA}, page: 1) { nodes { itemId productName price imageUrl offerLink } } }`;
    const j = await shopee(q);
    if (j.errors) {
      console.log("Busca falhou:", busca, JSON.stringify(j.errors).slice(0, 200));
      continue;
    }
    for (const n of j.data.productOfferV2.nodes) {
      const id = "shopee_" + n.itemId;
      mapa.set(id, {
        id,
        name: String(n.productName).slice(0, 140),
        description: "Achadinho da Shopee. Toque em Ver oferta para conferir preço e avaliações.",
        price: Number(n.price),
        oldPrice: 0,
        category: categoria,
        store: "Shopee",
        link: n.offerLink,
        image: n.imageUrl,
        featured: false,
        active: false,
        created: Date.now(),
      });
    }
  }
  const linhas = [...mapa.values()];
  console.log("Produtos encontrados:", linhas.length);
  for (const l of linhas) console.log("-", l.name.slice(0, 60), "| R$", l.price, "|", l.category);
  if (!GRAVAR) {
    console.log("MODO TESTE: nada foi gravado.");
    return;
  }
  const r = await fetch(SB_URL + "/rest/v1/products", {
    method: "POST",
    headers: {
      apikey: SB_KEY,
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify(linhas),
  });
  console.log("Supabase respondeu:", r.status, r.ok ? "OK, gravado como rascunho" : (await r.text()).slice(0, 300));
})();
