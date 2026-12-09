const crypto = require("crypto");
const id = process.env.SHOPEE_APP_ID;
const secret = process.env.SHOPEE_SECRET;
const url = "https://open-api.affiliate.shopee.com.br/graphql";
async function run(nome, query) {
  const ts = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ query });
  const sig = crypto.createHash("sha256").update(id + ts + body + secret).digest("hex");
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${id}, Timestamp=${ts}, Signature=${sig}`,
      },
      body,
    });
    const t = await r.text();
    console.log("== " + nome + " (HTTP " + r.status + ")\n" + t.slice(0, 700));
  } catch (e) {
    console.log("== " + nome + " ERRO " + e.message);
  }
}
const campos = "nodes { itemId productName }";
(async () => {
  await run("A sem busca", `{ productOfferV2(limit: 3) { ${campos} } }`);
  await run("B com busca", `{ productOfferV2(keyword: "liquidificador", limit: 3, page: 1) { ${campos} } }`);
  await run("C mais campos", `{ productOfferV2(keyword: "liquidificador", limit: 3, page: 1) { nodes { itemId productName price imageUrl offerLink } } }`);
  await run("D com ordem", `{ productOfferV2(keyword: "liquidificador", limit: 3, page: 1, sortType: 2) { ${campos} } }`);
})();
