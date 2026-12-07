// Assinatura do CashDay pelo Asaas: teste grátis, mensalidade e liberação automática.
//
// Como funciona:
//  - Quem cria a conta pela página de vendas ganha TESTE_DIAS de teste (coluna liberado_ate).
//  - "Assinar" cria o cliente e a assinatura mensal no Asaas; a 1ª cobrança vence no fim do teste.
//  - Quando o Asaas confirma um pagamento (webhook), a conta fica liberada até 1 mês depois do vencimento pago.
//  - Passou de liberado_ate + TOLERANCIA_DIAS sem pagar: a conta continua entrando e vendo tudo,
//    mas não salva mudanças e o robô para de cobrar. Nada é apagado.
//  - Contas criadas pelo administrador ficam "isentas" (cobrar=false) até o administrador mudar.
//
// Variáveis (Railway > serviço > Variables):
//   ASAAS_API_KEY        chave da API do Asaas (Integrações > Chaves de API). Sem ela o botão Assinar fica desligado.
//   ASAAS_WEBHOOK_TOKEN  um código que você inventa e coloca igual no webhook do Asaas (protege o endereço)
//   ASAAS_URL            (opcional) https://api.asaas.com/v3 (padrão) ou https://api-sandbox.asaas.com/v3 para testes
//   PLANO_VALOR          (opcional) mensalidade em reais; padrão 97
//   TESTE_DIAS           (opcional) dias de teste grátis; padrão 30
//   TOLERANCIA_DIAS      (opcional) dias depois do vencimento antes de bloquear; padrão 3
//
// Pix manual (sem Asaas): o cliente paga direto na chave Pix da sua empresa, avisa pelo WhatsApp
// e o administrador clica em "Confirmar pagamento" no painel (libera 1 mês).
//   PIX_CHAVE            chave Pix que recebe (CNPJ, CPF, e-mail, +55 celular ou chave aleatória)
//   PIX_NOME             nome de quem recebe, como aparece no Pix (até 25 letras)
//   PIX_CIDADE           cidade de quem recebe (até 15 letras)
//   PIX_WHATSAPP         WhatsApp com DDD que recebe os comprovantes (se vazio, usa SUPORTE_WHATSAPP)
// Se ASAAS_API_KEY estiver configurada, vale o Asaas (automático) e o Pix manual não aparece.
import QRCode from "qrcode";

const env = k => (process.env[k] || "").trim();
const num = (k, d) => { const n = Number(env(k)); return Number.isFinite(n) && n > 0 ? n : d; };
export const PLANO_VALOR = num("PLANO_VALOR", 97);
export const TESTE_DIAS = Math.round(num("TESTE_DIAS", 30));
export const TOLERANCIA_DIAS = Math.round(num("TOLERANCIA_DIAS", 3));
export const asaasOk = () => !!env("ASAAS_API_KEY");
export const pixOk = () => !!env("PIX_CHAVE");
// ordem: Asaas > assinatura Pepper (checkout, Pix ou cartão) > Pix avulso Pepper > Pix manual; veja server/pepper.js
export const modoPagamento = () => (asaasOk() ? "asaas" : env("PEPPER_TOKEN") && env("PEPPER_CHECKOUT_URL") ? "pepper_assinatura"
  : env("PEPPER_TOKEN") && env("PEPPER_OFERTA") ? "pepper" : pixOk() ? "pix" : "");
const BASE = () => (env("ASAAS_URL") || "https://api.asaas.com/v3").replace(/\/+$/, "");

/* ---------- datas no formato AAAA-MM-DD (texto, sem fuso) ---------- */
const d0 = s => new Date(s + "T12:00:00Z");
const iso = d => d.toISOString().slice(0, 10);
export const somaDias = (s, n) => { const d = d0(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export function somaMes(s) {
  const d = d0(s), dia = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return iso(d);
}
export const difDias = (a, b) => Math.round((d0(a) - d0(b)) / 86400e3); // a - b
const maior = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

/* ---------- situação da conta ---------- */
// hoje: data de Brasília (AAAA-MM-DD)
export function plano(u, hoje) {
  const modo = modoPagamento();
  const base = { valor: PLANO_VALOR, pagamento: !!modo, modo, assinatura: modo === "asaas" ? !!u.asaas_assinatura : modo === "pepper_assinatura" ? !!u.pepper_assinatura : false, aviso: u.aviso_pago_em || null };
  if (u.admin || !u.cobrar) return { ...base, situacao: "isento", bloqueado: false };
  const pagou = !!u.pagou_em;
  // conta criada sem convite: ainda não pagou nem tem teste; vê o app, mas precisa assinar para usar
  if (!u.liberado_ate && !pagou) return { ...base, situacao: "novo", ate: null, dias: 0, pagou, bloqueado: true, tolerancia: TOLERANCIA_DIAS };
  const ate = u.liberado_ate || hoje, dias = difDias(ate, hoje);
  let situacao;
  if (dias >= 0) situacao = pagou ? "ativo" : "teste";
  else situacao = -dias <= TOLERANCIA_DIAS ? "atrasado" : "bloqueado";
  return { ...base, situacao, ate, dias, pagou, bloqueado: situacao === "bloqueado", tolerancia: TOLERANCIA_DIAS };
}

/* ---------- API do Asaas ---------- */
async function asaas(method, p, body) {
  const r = await fetch(BASE() + p, {
    method,
    headers: { "Content-Type": "application/json", "User-Agent": "CashDay", access_token: env("ASAAS_API_KEY") },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20e3)
  });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) {
    const msg = (j.errors || []).map(e => e.description).filter(Boolean).join(" ") || "O Asaas respondeu " + r.status;
    console.error("asaas:", method, p, r.status, msg);
    throw Object.assign(new Error(msg), { status: r.status, asaas: true });
  }
  return j;
}

export function cnpjOk(c) {
  if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += c[i] * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}

const ref = u => "cashday:" + u.id;

// cria (ou reaproveita) o cliente e a assinatura no Asaas; devolve o link da cobrança em aberto
export async function assinar(db, u, hoje, dados) {
  if (!asaasOk()) throw Object.assign(new Error("O pagamento ainda não foi ligado no servidor. Fale com o suporte."), { status: 503 });
  let cliente = u.asaas_cliente;
  const doc = dados.doc || u.doc, email = dados.email || u.email || undefined, fone = (u.fone || "").replace(/^55(?=\d{10,11}$)/, "") || undefined;
  if (!cliente) {
    cliente = (await asaas("POST", "/customers", { name: u.nome, cpfCnpj: doc, email, mobilePhone: fone, externalReference: ref(u) })).id;
    await db.query("update usuarios set asaas_cliente=$2 where id=$1", [u.id, cliente]);
  } else if (dados.doc || dados.email) {
    await asaas("PUT", "/customers/" + cliente, { name: u.nome, cpfCnpj: doc, email });
  }
  let sub = u.asaas_assinatura;
  if (sub) {
    const s = await asaas("GET", "/subscriptions/" + sub).catch(e => { if (e.status === 404) return null; throw e; });
    if (!s || s.deleted || s.status === "INACTIVE" || s.status === "EXPIRED") sub = null;
  }
  if (!sub) {
    const p = plano(u, hoje);
    const vence = p.situacao === "teste" || p.situacao === "ativo" ? maior(p.ate, hoje) : hoje; // no teste, a 1ª cobrança vence quando ele acaba
    sub = (await asaas("POST", "/subscriptions", {
      customer: cliente, billingType: "UNDEFINED", value: PLANO_VALOR, nextDueDate: vence, cycle: "MONTHLY",
      description: "CashDay - assinatura mensal", externalReference: ref(u)
    })).id;
    await db.query("update usuarios set asaas_assinatura=$2 where id=$1", [u.id, sub]);
  }
  return { link: await linkEmAberto(sub) };
}

// a cobrança mais antiga ainda não paga dessa assinatura
export async function linkEmAberto(sub) {
  if (!sub || !asaasOk()) return null;
  const r = await asaas("GET", "/subscriptions/" + sub + "/payments?limit=20");
  const abertas = (r.data || []).filter(p => p.status === "PENDING" || p.status === "OVERDUE").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return abertas[0] ? { url: abertas[0].invoiceUrl, vence: abertas[0].dueDate, valor: abertas[0].value } : null;
}

export async function cancelar(db, u) {
  if (u.asaas_assinatura && asaasOk()) await asaas("DELETE", "/subscriptions/" + u.asaas_assinatura).catch(e => { if (e.status !== 404) throw e; });
  await db.query("update usuarios set asaas_assinatura=null where id=$1", [u.id]);
}

/* ---------- aviso do Asaas (webhook) ---------- */
const PAGO = new Set(["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]);
export async function webhook(db, ev, hoje) {
  const pg = ev && ev.payment;
  if (!pg || !pg.id) return "ignorado";
  const client = await db.connect();
  try {
    await client.query("begin");
    const m = String(pg.externalReference || "").match(/^cashday:(\d+)$/);
    const u = (await client.query(
      "select * from usuarios where ($1::text is not null and asaas_assinatura=$1) or ($2::int is not null and id=$2) or ($3::text is not null and asaas_cliente=$3) order by (asaas_assinatura=$1) desc nulls last limit 1 for update",
      [pg.subscription || null, m ? Number(m[1]) : null, pg.customer || null])).rows[0];
    if (!u) { await client.query("rollback"); console.warn("asaas: pagamento sem conta:", pg.id); return "sem conta"; }
    const antes = (await client.query("select contado from pagamentos where id=$1", [pg.id])).rows[0];
    await client.query(`insert into pagamentos (id, usuario, valor, vencimento, status, link, atualizado) values ($1,$2,$3,$4,$5,$6,now())
      on conflict (id) do update set status=$5, valor=$3, vencimento=$4, link=$6, atualizado=now()`,
      [pg.id, u.id, Number(pg.value) || 0, pg.dueDate || null, String(ev.event || pg.status || "").slice(0, 40), pg.invoiceUrl || null]);
    let r = "ok";
    if (PAGO.has(ev.event) && !(antes && antes.contado)) {
      const ate = maior(u.liberado_ate || hoje, somaMes(pg.dueDate || hoje));
      await client.query("update usuarios set liberado_ate=$2, pagou_em=now(), cobrar=true where id=$1", [u.id, ate]);
      await client.query("update pagamentos set contado=true where id=$1", [pg.id]);
      r = "liberado até " + ate;
      console.log("asaas: " + u.login + " pagou " + pg.value + ", " + r);
    } else if (/REFUND|CHARGEBACK/.test(ev.event || "")) console.warn("asaas: " + u.login + " " + ev.event + " (" + pg.id + "): confira no painel");
    await client.query("commit");
    return r;
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
}

/* ---------- Pix manual: código "copia e cola" (BR Code estático) e QR code ---------- */
const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .,-]/g, "").trim();
const campo = (id, v) => id + String(v.length).padStart(2, "0") + v;
function crc16(t) {
  let c = 0xffff;
  for (let i = 0; i < t.length; i++) {
    c ^= t.charCodeAt(i) << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, "0");
}
export function chavePix(k) {
  k = String(k || "").trim();
  if (/@/.test(k)) return k.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase(); // chave aleatória
  if (/^\+/.test(k)) return "+" + k.replace(/\D/g, "");                                                 // celular: +5511...
  return k.replace(/\D/g, "");                                                                            // CPF ou CNPJ
}
export function codigoPix(valor, txid) {
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", chavePix(env("PIX_CHAVE")));
  const corpo = campo("00", "01") + campo("26", conta) + campo("52", "0000") + campo("53", "986") +
    campo("54", Number(valor).toFixed(2)) + campo("58", "BR") +
    campo("59", (semAcento(env("PIX_NOME")) || "CASHDAY").slice(0, 25)) +
    campo("60", (semAcento(env("PIX_CIDADE")) || "SAO PAULO").slice(0, 15)) +
    campo("62", campo("05", String(txid).replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***")) + "6304";
  return corpo + crc16(corpo);
}
export async function pixDaConta(u) {
  const copia = codigoPix(PLANO_VALOR, "CASHDAY" + u.id);
  const svg = await QRCode.toString(copia, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return { copia, svg, valor: PLANO_VALOR, nome: semAcento(env("PIX_NOME")), whatsapp: (env("PIX_WHATSAPP") || env("SUPORTE_WHATSAPP")).replace(/\D/g, "").replace(/^(?=\d{10,11}$)/, "55") }; // wa.me precisa do 55
}
// o administrador confirmou um Pix: libera 1 mês a partir do fim do prazo atual (ou de hoje, se já venceu)
export async function confirmarPix(db, id, hoje) {
  const u = (await db.query("select liberado_ate from usuarios where id=$1", [id])).rows[0];
  if (!u) return null;
  const ate = somaMes(maior(u.liberado_ate, hoje));
  await db.query("update usuarios set liberado_ate=$2, pagou_em=now(), cobrar=true, aviso_pago_em=null where id=$1", [id, ate]);
  await db.query("insert into pagamentos (id, usuario, valor, vencimento, status, contado) values ($1,$2,$3,$4,'PIX_MANUAL',true)",
    ["pix-" + Date.now().toString(36) + "-" + id, id, PLANO_VALOR, hoje]);
  return ate;
}
