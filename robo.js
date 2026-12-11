const crypto = require("crypto");
const APP_ID = process.env.SHOPEE_APP_ID;
const SECRET = process.env.SHOPEE_SECRET;
const SB_URL = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SECRET_KEY;
const GRAVAR = process.env.GRAVAR === "sim";

// Edite aqui: [busca, categoria]. Categorias: tecnologia, casa, moda, beleza, games, acessorios, esportes, natal, outros
const BUSCAS = [
  ["mini liquidificador portatil", "casa"],
  ["fone bluetooth", "tecnologia"],
  ["organizador de cozinha", "casa"],
  ["maquiagem", "beleza"],
  ["relogio inteligente", "tecnologia"],
  ["decoracao de natal", "natal"],
  ["pisca pisca natal", "natal"],
  ["enfeite arvore de natal", "natal"],
  ["presente de natal", "natal"],
  ["mouse gamer", "games"],
  ["controle gamer celular", "games"],
  ["capinha celular", "acessorios"],
  ["garrafa squeeze academia", "esportes"],
  ["skincare", "beleza"],
];
const POR_BUSCA_AUTO = 2; // produtos novos por busca (rotina diaria)
const LIMITE_DIA = 20; // maximo de rascunhos novos por dia
const MIN_VENDAS = 50;
const MIN_ESTRELAS = 4.5;

// Muda a cada dia: assim o robo olha paginas e buscas diferentes e acha produtos novos
const DIA = Math.floor(Date.now() / 86400000);

// Busca digitada no botao do Admin (vem do GitHub Actions). Vazio = rotina normal.
const CATS_OK = ["tecnologia", "casa", "moda", "beleza", "games", "acessorios", "esportes", "natal", "outros"];
const BUSCA_MANUAL = String(process.env.BUSCA || "").trim().slice(0, 60);
const CAT_PEDIDA = String(process.env.CATEGORIA || "").trim();
const CAT_MANUAL = CATS_OK.includes(CAT_PEDIDA) ? CAT_PEDIDA : "outros";
const MANUAL = BUSCA_MANUAL.length > 0;
const PAGINA = (DIA % 5) + 1;
const QTD_RAW = Math.floor(Number(process.env.QUANTIDADE)) || 0; // vazio = padrao
const EXTRA = QTD_RAW > 0; // pediu uma quantidade (mesmo sem digitar busca)
const QTD_MANUAL = Math.max(1, Math.min(100, QTD_RAW || 8)); // quantos produtos novos no pedido manual
const LIM = EXTRA || MANUAL ? QTD_MANUAL : LIMITE_DIA;
const POR_BUSCA = POR_BUSCA_AUTO;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function shopeeUma(query) {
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

async function shopee(query) {
  for (let i = 1; i <= 5; i++) {
    try {
      const j = await shopeeUma(query);
      if (!j.errors) return j;
      console.log("  tentativa", i, "erro", j.errors[0].extensions && j.errors[0].extensions.code);
    } catch (e) {
      console.log("  tentativa", i, "falha", e.message);
    }
    await espera(2000 * i);
  }
  return null;
}

function sb(path, opts) {
  return fetch(SB_URL + "/rest/v1/" + path, {
    ...opts,
    headers: Object.assign(
      { apikey: SB_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
      opts.headers || {}
    ),
  });
}

(async () => {
  // ids que ja estao no site (ativos ou rascunho), para nao repetir
  const rEx = await sb("products?select=id,name&id=like.shopee_*&limit=5000", { method: "GET" });
  const jaTem = rEx.ok ? await rEx.json() : [];
  const existentes = new Set(jaTem.map((x) => x.id));
  // chave do nome: evita o mesmo produto de vendedores diferentes (nome quase igual)
  const chave = (nome) =>
    String(nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "").slice(0, 30);
  const nomesVistos = new Set(jaTem.map((x) => chave(x.name)));
  console.log("Ja cadastrados:", existentes.size, "| pagina de hoje:", PAGINA);

  // gira a lista a cada dia, para todas as buscas terem vez
  const ini = DIA % BUSCAS.length;
  const ordem = MANUAL ? [[BUSCA_MANUAL, CAT_MANUAL]] : BUSCAS.slice(ini).concat(BUSCAS.slice(0, ini));
  if (MANUAL) console.log("BUSCA MANUAL:", BUSCA_MANUAL, "| categoria:", CAT_MANUAL, "| quantidade:", QTD_MANUAL);
  else if (EXTRA) console.log("PEDIDO DE QUANTIDADE usando a lista do robo:", QTD_MANUAL);

  const mapa = new Map();
  const falhas = [];
  const POR_BUSCA_EXTRA = Math.ceil(LIM / ordem.length); // pedido de quantidade sem busca: divide entre as buscas da lista
  const MULTI = MANUAL || EXTRA; // varre varias paginas (20 produtos cada)

  async function rodar(busca, categoria) {
    console.log("Buscando:", busca);
    const primeira = MULTI ? 1 : PAGINA;
    const ultima = MULTI ? 8 : PAGINA;
    for (let pag = primeira; pag <= ultima; pag++) {
      if (mapa.size >= LIM) break;
      const q = `{ productOfferV2(keyword: ${JSON.stringify(busca)}, sortType: 2, limit: 20, page: ${pag}) { nodes { itemId productName price imageUrl offerLink sales ratingStar priceDiscountRate } } }`;
      const j = await shopee(q);
      await espera(800);
      if (!j) {
        console.log("  desistiu desta busca");
        return false;
      }
      const todos = j.data.productOfferV2.nodes;
      const falta = MANUAL ? LIM - mapa.size : EXTRA ? Math.min(POR_BUSCA_EXTRA, LIM - mapa.size) : POR_BUSCA;
      const bons = [];
      for (const n of todos) {
        if (bons.length >= falta) break;
        const k = chave(n.productName);
        if (Number(n.sales) < MIN_VENDAS || Number(n.ratingStar) < MIN_ESTRELAS) continue;
        if (existentes.has("shopee_" + n.itemId) || mapa.has("shopee_" + n.itemId)) continue;
        if (nomesVistos.has(k)) continue;
        nomesVistos.add(k);
        bons.push(n);
      }
      console.log("  pagina", pag + ":", bons.length, "novos bons de", todos.length);
      for (const n of bons) {
        const preco = Number(n.price);
        const desc = Number(n.priceDiscountRate) || 0;
        console.log("   -", String(n.productName).slice(0, 50), "| R$", preco, "|", n.sales, "vendas |", n.ratingStar, "estrelas");
        mapa.set("shopee_" + n.itemId, {
          id: "shopee_" + n.itemId,
          name: String(n.productName).slice(0, 140),
          description: "Achadinho da Shopee. Toque em Ver oferta para conferir preço e avaliações.",
          price: preco,
          oldPrice: desc > 0 && desc < 90 ? Math.round((preco * 10000) / (100 - desc)) / 100 : 0,
          category: categoria,
          store: "Shopee",
          link: n.offerLink,
          image: n.imageUrl,
          featured: false,
          active: false,
          created: Date.now(),
        });
      }
      if (todos.length < 20 || (!MANUAL && bons.length >= falta && falta > 0 && !MULTI)) break;
      if (!MANUAL && EXTRA && bons.length >= POR_BUSCA_EXTRA) break;
    }
    return true;
  }

  for (const [busca, categoria] of ordem) {
    if (mapa.size >= LIM) break;
    const ok = await rodar(busca, categoria);
    if (!ok) falhas.push([busca, categoria]);
  }
  if (falhas.length && mapa.size < LIM) {
    console.log("Tentando de novo as buscas que falharam:", falhas.length);
    await espera(5000);
    for (const [busca, categoria] of falhas) {
      if (mapa.size >= LIM) break;
      await rodar(busca, categoria);
    }
  }
  const linhas = [...mapa.values()].slice(0, LIM);
  console.log("Total para cadastrar:", linhas.length);
  if (GRAVAR && linhas.length) {
    const r = await sb("products", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(linhas),
    });
    console.log("Supabase respondeu:", r.status, r.ok ? "OK, gravado como rascunho" : (await r.text()).slice(0, 300));
  } else if (!GRAVAR) {
    console.log("MODO TESTE: nada foi gravado.");
  }

  const r2 = await sb("products?select=id&active=eq.true&id=like.shopee_*", { method: "GET" });
  const ativos = r2.ok ? await r2.json() : [];
  console.log("Produtos Shopee ativos no site:", ativos.length);
  for (const item of ativos) {
    const num = item.id.replace("shopee_", "");
    const j = await shopee(`{ productOfferV2(itemId: ${num}, limit: 1, page: 1) { nodes { itemId } } }`);
    await espera(500);
    if (!j) {
      console.log("  nao deu para checar", item.id);
      continue;
    }
    if (j.data.productOfferV2.nodes.length === 0) {
      console.log("  saiu do ar:", item.id, GRAVAR ? "-> desativado" : "-> desativaria");
      if (GRAVAR) await sb("products?id=eq." + item.id, { method: "PATCH", body: JSON.stringify({ active: false }) });
    }
  }
})();
