// Mensalidade por Pix pela Pepper (docs.pepper.com.br): o CashDay cria a cobrança Pix,
// mostra o QR code no app e libera 1 mês sozinho quando a Pepper avisa que foi pago.
//
// Variáveis (Railway > serviço > Variables):
//   PEPPER_TOKEN           token da API (Pepper > Configurações > API > Copiar token)
//   PEPPER_OFERTA          hash da oferta de R$ 97 criada na Pepper (o código da oferta). Pode ter mais de um,
//                          separados por vírgula (ex.: o código do link e o id do produto); vale se o aviso bater com algum.
//   PEPPER_WEBHOOK_SECRET  (recomendado) Pepper > Configurações > API > Webhook Secret > Gerar token secreto
//   PEPPER_URL             (opcional) padrão https://api.cloud.pepperpay.com.br/public/v1
//   PEPPER_CHECKOUT_URL    (assinatura) link do checkout da oferta de ASSINATURA mensal (Pix ou cartão).
//                          Com ele, a Pepper cobra todo mês sozinha e o CashDay libera a cada pagamento.
//                          Na Pepper, cadastre o webhook https://<seu domínio>/api/pepper marcando "Produto do tipo assinatura".
//
// Segurança: mesmo com a assinatura HMAC conferida, o pagamento só é aceito depois de
// consultar a própria transação na API da Pepper (GET /transactions/{hash}) e ver "paid".
import crypto from "node:crypto";
import QRCode from "qrcode";
import { PLANO_VALOR, somaMes } from "./pagamento.js";

const env = k => (process.env[k] || "").trim();
const ofertas = () => env("PEPPER_OFERTA").split(",").map(x => x.trim()).filter(Boolean);
export const pepperOk = () => !!(env("PEPPER_TOKEN") && env("PEPPER_OFERTA"));
export const checkoutOk = () => !!(env("PEPPER_CHECKOUT_URL") && env("PEPPER_TOKEN"));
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
    cart: [{ offer_hash: ofertas()[0], price: centavos, quantity: 1, operation_type: 1, title: "CashDay - mensalidade" }],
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

// aviso da Pepper: confere a assinatura HMAC (se houver secret) e o hash da transação.
// Os avisos de assinatura (subscription.*) podem vir sem assinatura HMAC; aí vale só a consulta na API.
export function assinaturaOk(bruto, header, semHmacPode) {
  const secret = env("PEPPER_WEBHOOK_SECRET");
  if (!secret || (!header && semHmacPode)) return true; // a consulta na API é feita sempre
  const a = Buffer.from(String(header || "")), b = Buffer.from(crypto.createHmac("sha256", secret).update(bruto).digest("hex"));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function hashesDo(ev) {
  const hs = [ev && ev.hash, ev && ev.transaction && typeof ev.transaction === "object" && ev.transaction.id, ev && typeof ev.transaction === "string" && ev.transaction];
  return [...new Set(hs.filter(h => typeof h === "string" && /^[\w-]{3,80}$/.test(h)))];
}

/* ---------- assinatura pela Pepper (checkout deles, Pix ou cartão, cobrança mensal automática) ---------- */
// link do checkout com a conta do CashDay em "src", para o aviso voltar ligado a ela
export function linkCheckout(u, email) {
  const url = new URL(env("PEPPER_CHECKOUT_URL"));
  url.searchParams.set("src", "cashday" + u.id);
  url.searchParams.set("utm_content", "cashday" + u.id);
  if (email) url.searchParams.set("email", email);
  if (u.nome) url.searchParams.set("name", u.nome);
  return url.toString();
}

// acha a conta do CashDay de um aviso de assinatura: src > assinatura já ligada > e-mail > CPF/CNPJ
async function contaDoAviso(client, ev) {
  const tr = ev.tracking || {}, sub = ev.subscription || {}, cu = ev.customer || {};
  const m = String(tr.src || "").match(/^cashday(\d+)$/) || String(tr.utm_content || "").match(/^cashday(\d+)$/);
  const q = (w, v) => client.query("select * from usuarios where " + w + " and not admin limit 1 for update", [v]).then(r => r.rows[0]);
  return (m && await q("id=$1", Number(m[1]))) || (sub.id && await q("pepper_assinatura=$1", String(sub.id))) ||
    (cu.email && await q("lower(email)=lower($1)", String(cu.email))) ||
    (cu.document && String(cu.document).replace(/\D/g, "").length >= 11 && await q("doc=$1", String(cu.document).replace(/\D/g, ""))) || null;
}

export async function avisoAssinatura(db, ev, hoje) {
  const sub = ev.subscription || {}, tx = ev.transaction || null, os = ofertas();
  // aviso de outro produto da conta Pepper: ignora (confere a oferta e o produto)
  const ids = [ev.offer && ev.offer.id, ev.product && ev.product.id].filter(Boolean).map(String);
  if (os.length && ids.length && !ids.some(i => os.includes(i))) return "outra oferta";
  // pagamento: confirma na API antes de mexer em qualquer coisa
  let pago = false;
  if (ev.event === "subscription.payment_success" && tx && tx.id) {
    const t = await pepper("GET", "/transactions/" + encodeURIComponent(String(tx.id)));
    pago = String(t.payment_status || t.status || "") === "paid";
    if (!pago) return "pagamento não confirmado na Pepper";
  }
  const client = await db.connect();
  try {
    await client.query("begin");
    const u = await contaDoAviso(client, ev);
    if (!u) {
      // ninguém com esse src/e-mail: fica para o administrador ligar à conta certa
      if (pago) await client.query(`insert into pagamentos (id, usuario, valor, vencimento, status, link, atualizado) values ($1,0,$2,$3,'PEPPER_SEM_CONTA',$4,now())
        on conflict (id) do nothing`, ["pepper:" + tx.id, Number(tx.amount) || 0, hoje, String((ev.customer || {}).email || (ev.customer || {}).name || "?").slice(0, 120) + (sub.id ? " | " + sub.id : "")]);
      await client.query("commit");
      console.warn("pepper: aviso " + ev.event + " sem conta:", (ev.customer || {}).email);
      return "sem conta";
    }
    let r = "ok";
    if (sub.id && ev.event !== "subscription.canceled") await client.query("update usuarios set pepper_assinatura=$2, cobrar=true where id=$1", [u.id, String(sub.id)]);
    if (ev.event === "subscription.canceled") await client.query("update usuarios set pepper_assinatura=null where id=$1 and (pepper_assinatura=$2 or $2 is null)", [u.id, sub.id || null]);
    if (pago) {
      const ins = await client.query(`insert into pagamentos (id, usuario, valor, vencimento, status, contado, atualizado) values ($1,$2,$3,$4,'PEPPER_ASSINATURA',true,now())
        on conflict (id) do nothing returning id`, ["pepper:" + tx.id, u.id, Number(tx.amount) || 0, hoje]);
      if (ins.rowCount) { // primeira vez que vê essa cobrança
        const ate = somaMes(maior(u.liberado_ate, hoje));
        await client.query("update usuarios set liberado_ate=$2, pagou_em=now(), aviso_pago_em=null where id=$1", [u.id, ate]);
        r = "liberado até " + ate;
        console.log("pepper: " + u.login + " pagou a assinatura, " + r);
      } else r = "já contado";
    }
    await client.query("commit");
    return r;
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
}

// administrador liga um pagamento "sem conta" a uma conta
export async function ligarPagamento(db, pagId, uid, hoje) {
  const client = await db.connect();
  try {
    await client.query("begin");
    const pg = (await client.query("select * from pagamentos where id=$1 and status='PEPPER_SEM_CONTA' for update", [pagId])).rows[0];
    const u = (await client.query("select * from usuarios where id=$1 for update", [uid])).rows[0];
    if (!pg || !u) { await client.query("rollback"); return null; }
    const ate = somaMes(maior(u.liberado_ate, hoje)), sub = String(pg.link || "").split(" | ")[1] || null;
    await client.query("update usuarios set liberado_ate=$2, pagou_em=now(), cobrar=true, pepper_assinatura=coalesce($3, pepper_assinatura) where id=$1", [uid, ate, sub]);
    await client.query("update pagamentos set usuario=$2, status='PEPPER_ASSINATURA', contado=true, atualizado=now() where id=$1", [pagId, uid]);
    await client.query("commit");
    return ate;
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
}
