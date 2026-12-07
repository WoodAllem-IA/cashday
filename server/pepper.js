// Mensalidade por Pix pela Pepper (docs.pepper.com.br): o CashDay cria a cobrança Pix,
// mostra o QR code no app e libera 1 mês sozinho quando a Pepper avisa que foi pago.
//
// Variáveis (Railway > serviço > Variables):
//   PEPPER_TOKEN           token da API (Pepper > Configurações > API > Copiar token)
//   PEPPER_OFERTA          hash da oferta de R$ 97 criada na Pepper (o código da oferta)
//   PEPPER_WEBHOOK_SECRET  (recomendado) Pepper > Configurações > API > Webhook Secret > Gerar token secreto
//   PEPPER_URL             (opcional) padrão https://api.cloud.pepperpay.com.br/public/v1
//
// Segurança: mesmo com a assinatura HMAC conferida, o pagamento só é aceito depois de
// consultar a própria transação na API da Pepper (GET /transactions/{hash}) e ver "paid".
import crypto from "node:crypto";
import QRCode from "qrcode";
import { PLANO_VALOR, somaMes } from "./pagamento.js";

const env = k => (process.env[k] || "").trim();
export const pepperOk = () => !!(env("PEPPER_TOKEN") && env("PEPPER_OFERTA"));
const BASE = () => (env("PEPPER_URL") || "https://api.cloud.pepperpay.com.br/public/v1").replace(/\/+$/, "");
const REUSA_MIN = 30; // um Pix gerado há menos de 30 minutos e ainda não pago é mostrado de novo

async function pepper(method, p, body) {
  const r = await fetch(BASE() + p, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + env("PEPPER_TOKEN"), "User-Agent": "CashDay" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20e3)
  });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) {
    const msg = j.message || (j.errors && Object.values(j.errors).flat().join(" ")) || "A Pepper respondeu " + r.status;
    console.error("pepper:", method, p, r.status, msg);
    throw Object.assign(new Error(msg), { status: r.status, pepper: true });
  }
  return j;
}

const svgDe = copia => QRCode.toString(copia, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
const maior = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

// Pix em aberto (recente) da conta, para não criar uma cobrança nova a cada toque
export async function pixAberto(db, uid) {
  const r = (await db.query(`select id, link, valor, atualizado from pagamentos where usuario=$1 and status='PEPPER_ABERTO'
    and atualizado > now() - interval '${REUSA_MIN} minutes' order by atualizado desc limit 1`, [uid])).rows[0];
  return r && r.link ? { id: r.id, copia: r.link, svg: await svgDe(r.link), valor: Number(r.valor) } : null;
}

// cria a cobrança Pix na Pepper
export async function gerarPix(db, u, { doc, email, webhook }) {
  const ja = await pixAberto(db, u.id);
  if (ja) return ja;
  const centavos = Math.round(PLANO_VALOR * 100);
  const t = await pepper("POST", "/transactions", {
    api_token: env("PEPPER_TOKEN"),
    amount: centavos,
    payment_method: "pix",
    installments: 1,
    cart: [{ offer_hash: env("PEPPER_OFERTA"), price: centavos, quantity: 1, operation_type: 1, title: "CashDay - mensalidade" }],
    customer: { name: u.nome, email, phone_number: String(u.fone || "").replace(/^55(?=\d{10,11}$)/, ""), document: doc },
    tracking: { src: "cashday:" + u.id },
    webhook_url: webhook
  });
  const copia = t.pix && t.pix.pix_qr_code;
  if (!t.hash || !copia) throw Object.assign(new Error("A Pepper não devolveu o código Pix"), { status: 502, pepper: true });
  await db.query(`insert into pagamentos (id, usuario, valor, vencimento, status, link, atualizado) values ($1,$2,$3,to_char(now(),'YYYY-MM-DD'),'PEPPER_ABERTO',$4,now())
    on conflict (id) do nothing`, ["pepper:" + t.hash, u.id, PLANO_VALOR, copia]);
  return { id: "pepper:" + t.hash, copia, svg: await svgDe(copia), valor: PLANO_VALOR };
}

// consulta na Pepper e, se estiver pago, libera 1 mês (uma vez só por cobrança)
export async function conferir(db, id, hoje) {
  const hash = String(id).replace(/^pepper:/, "");
  if (!/^[\w-]{3,80}$/.test(hash)) return "inválido";
  const t = await pepper("GET", "/transactions/" + encodeURIComponent(hash));
  const st = String(t.payment_status || t.status || "");
  const client = await db.connect();
  try {
    await client.query("begin");
    const pg = (await client.query("select * from pagamentos where id=$1 for update", ["pepper:" + hash])).rows[0];
    if (!pg) { await client.query("rollback"); return "desconhecida"; }
    let r = st || "?";
    if (st === "paid" && !pg.contado) {
      const u = (await client.query("select login, liberado_ate from usuarios where id=$1 for update", [pg.usuario])).rows[0];
      const ate = somaMes(maior(u.liberado_ate, hoje));
      await client.query("update usuarios set liberado_ate=$2, pagou_em=now(), cobrar=true, aviso_pago_em=null where id=$1", [pg.usuario, ate]);
      await client.query("update pagamentos set status='PEPPER_PAGO', contado=true, atualizado=now() where id=$1", [pg.id]);
      r = "liberado até " + ate;
      console.log("pepper: " + u.login + " pagou, " + r);
    } else if (st !== "paid" && st !== "waiting_payment" && st !== "processing") {
      await client.query("update pagamentos set status=$2, atualizado=now() where id=$1", [pg.id, "PEPPER_" + st.toUpperCase().slice(0, 20)]);
      if (pg.contado) console.warn("pepper: cobrança " + hash + " já liberada mudou para " + st + ": confira no painel");
    }
    await client.query("commit");
    return r;
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
}

// confere as cobranças em aberto da conta (botão "Já paguei")
export async function conferirConta(db, uid, hoje) {
  const rs = (await db.query("select id from pagamentos where usuario=$1 and status='PEPPER_ABERTO' and atualizado > now() - interval '3 days' order by atualizado desc limit 5", [uid])).rows;
  let liberou = null;
  for (const r of rs) { const x = await conferir(db, r.id, hoje); if (x.startsWith("liberado")) liberou = x; }
  return liberou;
}

// aviso da Pepper: confere a assinatura HMAC (se houver secret) e o hash da transação
export function assinaturaOk(bruto, header) {
  const secret = env("PEPPER_WEBHOOK_SECRET");
  if (!secret) return true; // sem secret: vale a consulta na API, que é feita sempre
  const a = Buffer.from(String(header || "")), b = Buffer.from(crypto.createHmac("sha256", secret).update(bruto).digest("hex"));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function hashesDo(ev) {
  const hs = [ev && ev.hash, ev && ev.transaction && typeof ev.transaction === "object" && ev.transaction.id, ev && typeof ev.transaction === "string" && ev.transaction];
  return [...new Set(hs.filter(h => typeof h === "string" && /^[\w-]{3,80}$/.test(h)))];
}
