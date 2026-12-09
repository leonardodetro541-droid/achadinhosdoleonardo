const crypto = require("crypto");
const id = process.env.SHOPEE_APP_ID;
const secret = process.env.SHOPEE_SECRET;
async function run(nome, args, campos) {
  const query = `{ productOfferV2(${args}) { nodes { ${campos} } } }`;
  const ts = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ query });
  const sig = crypto.createHash("sha256").update(id + ts + body + secret).digest("hex");
  try {
    const r = await fetch("https://open-api.affiliate.shopee.com.br/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${id}, Timestamp=${ts}, Signature=${sig}`,
      },
      body,
    });
    const j = await r.json();
    if (j.errors) {
      console.log(nome, "-> ERRO", j.errors[0].extensions && j.errors[0].extensions.code);
    } else {
      const n = j.data.productOfferV2.nodes;
      console.log(nome, "-> OK", n.length, "itens |", JSON.stringify(n[0] || {}).slice(0, 220));
    }
  } catch (e) {
    console.log(nome, "-> FALHA", e.message);
  }
}
const base = "itemId productName";
const testes = [
  ["E espaco", `keyword: "fone bluetooth", limit: 3, page: 1`, base],
  ["F %20", `keyword: "fone%20bluetooth", limit: 3, page: 1`, base],
  ["G mais", `keyword: "fone+bluetooth", limit: 3, page: 1`, base],
  ["H hifen", `keyword: "fone-bluetooth", limit: 3, page: 1`, base],
  ["I sort1", `keyword: "fone", limit: 3, page: 1, sortType: 1`, base],
  ["J sort5", `keyword: "fone", limit: 3, page: 1, sortType: 5`, base],
  ["K sort2", `keyword: "fone", limit: 3, page: 1, sortType: 2`, base],
  ["L itemId", `itemId: 53669499696, limit: 1, page: 1`, base],
  ["M campos", `keyword: "fone", limit: 2, page: 1`, "itemId productName sales ratingStar priceDiscountRate"],
];
(async () => {
  for (const t of testes) {
    await run(t[0], t[1], t[2]);
    await new Promise((r) => setTimeout(r, 500));
  }
})();
