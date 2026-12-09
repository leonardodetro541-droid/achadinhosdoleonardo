const crypto = require("crypto");
const id = process.env.SHOPEE_APP_ID;
const secret = process.env.SHOPEE_SECRET;
const ts = Math.floor(Date.now() / 1000);
const query = `{ productOfferV2(keyword: "mini liquidificador portatil", limit: 5) { nodes { itemId productName price imageUrl offerLink } } }`;
const body = JSON.stringify({ query });
const sig = crypto.createHash("sha256").update(id + ts + body + secret).digest("hex");
fetch("https://open-api.affiliate.shopee.com.br/graphql", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `SHA256 Credential=${id}, Timestamp=${ts}, Signature=${sig}`,
  },
  body,
})
  .then((r) => r.text())
  .then((t) => console.log(t))
  .catch((e) => console.log("ERRO", e.message));
