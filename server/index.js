// Servidor do CashDay no Railway: login, dados no Postgres, backups,
// fotos/documentos e o robô de cobrança pela Evolution API.
//
// Variáveis (Railway > serviço > Variables):
//   DATABASE_URL         ${{Postgres.DATABASE_URL}}
//   ADMIN_USUARIO        usuário do administrador (padrão: admin)
//   APP_SENHA            senha do administrador
//   ADMIN_NOME           nome do administrador na saudação (ex.: Wood)
//   EVOLUTION_URL        endereço da Evolution (opcional, para o envio automático)
//   EVOLUTION_APIKEY     chave global da Evolution (AUTHENTICATION_API_KEY)
//   EVOLUTION_INSTANCIA  (opcional) instância já conectada que o administrador continua usando
//   CONSULTA_LIMITE_DIA  (opcional) quantas consultas de CPF cada conta pode fazer por dia (padrão 50)
//   ANTHROPIC_API_KEY    (opcional) liga o suporte com IA dentro do app; veja server/suporte.js
//   ASAAS_API_KEY        (opcional) liga a assinatura paga pelo Asaas; veja server/pagamento.js
//   PEPPER_TOKEN         (opcional) liga o Pix automático pela Pepper; veja server/pepper.js
//   PIX_CHAVE            (opcional) Pix manual na chave da empresa; veja server/pagamento.js
// Cada conta tem a própria instância na Evolution e conecta o WhatsApp dela pelo QR Code no app.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { message, pending, nowBR, sendWhats } from "../robo/src/index.js";
import { responder, suporteOk, contatoSuporte, LIMITE_SUPORTE } from "./suporte.js";
import { plano, assinar, linkEmAberto, cancelar, webhook, cnpjOk, somaDias, TESTE_DIAS, PLANO_VALOR, modoPagamento, pixDaConta, confirmarPix } from "./pagamento.js";
import { pixAberto, gerarPix, conferir, conferirConta, assinaturaOk, hashesDo, linkCheckout, avisoAssinatura, ligarPagamento } from "./pepper.js";

const PORT = Number(process.env.PORT) || 3000;
const SENHA = process.env.APP_SENHA || "";
const ADMIN = (process.env.ADMIN_USUARIO || "admin").trim().toLowerCase();
const ADMIN_ID = 1; // o administrador é sempre o usuário 1 (dono dos dados que já existiam)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAX_FILE = 8 * 1024 * 1024;
const BACKUP_EVERY_MIN = 60, BACKUPS_KEEP = 200;

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: /sslmode=require|proxy\.rlwy\.net/.test(process.env.DATABASE_URL || "") ? { rejectUnauthorized: false } : undefined
});

async function migrate() {
  await db.query(`
    create table if not exists estado (id int primary key, versao int not null, dados jsonb not null, atualizado timestamptz not null default now());
    create table if not exists backups (id serial primary key, criado timestamptz not null default now(), motivo text, dados jsonb not null);
    create table if not exists arquivos (id text primary key, nome text, tipo text, tamanho int, dados bytea not null, criado timestamptz not null default now());
    create table if not exists enviados (dia text not null, loan_id text not null, em timestamptz not null default now(), primary key (dia, loan_id));
    create table if not exists envio_log (id serial primary key, em timestamptz not null default now(), dia text, loan_id text, nome text, ok boolean, erro text);
    create table if not exists usuarios (id serial primary key, login text unique not null, nome text not null, senha text, admin boolean not null default false,
      ativo boolean not null default true, criado timestamptz not null default now(), ultimo_acesso timestamptz);
    alter table backups add column if not exists usuario int not null default 1;
    alter table arquivos add column if not exists usuario int not null default 1;
    alter table usuarios add column if not exists instancia text;
    alter table enviados add column if not exists usuario int not null default 1;
    alter table envio_log add column if not exists usuario int not null default 1;
    create table if not exists consultas (id serial primary key, em timestamptz not null default now(), dia text not null, usuario int not null, cpf text not null, achou int not null default 0);
    create table if not exists convites (token text primary key, usuario int not null, criado timestamptz not null default now(), usado timestamptz, cliente text);
    alter table convites add column if not exists para text;
    alter table usuarios add column if not exists sessao int not null default 0;
    create table if not exists suporte_uso (usuario int not null, dia text not null, n int not null default 0, primary key (usuario, dia));
    alter table usuarios add column if not exists cobrar boolean not null default false;
    alter table usuarios add column if not exists liberado_ate text;
    alter table usuarios add column if not exists pagou_em timestamptz;
    alter table usuarios add column if not exists fone text;
    alter table usuarios add column if not exists doc text;
    alter table usuarios add column if not exists email text;
    alter table usuarios add column if not exists asaas_cliente text;
    alter table usuarios add column if not exists asaas_assinatura text;
    alter table usuarios add column if not exists aviso_pago_em timestamptz;
    alter table usuarios add column if not exists pepper_assinatura text;
    create table if not exists pagamentos (id text primary key, usuario int not null, valor numeric, vencimento text, status text, link text,
      contado boolean not null default false, atualizado timestamptz not null default now());
    create table if not exists socios (id serial primary key, nome text not null, codigo text unique not null, ativo boolean not null default true,
      visitas int not null default 0, criado timestamptz not null default now());
    alter table usuarios add column if not exists socio int;
  `);
  // o administrador vem das variáveis do Railway (ADMIN_USUARIO e APP_SENHA)
  // nome do administrador para a saudação: variável ADMIN_NOME
  const nomeAdm = (process.env.ADMIN_NOME || "").trim().slice(0, 80);
  await db.query(`insert into usuarios (id, login, nome, admin) values ($1, $2, coalesce(nullif($3,''), 'Administrador'), true)
    on conflict (id) do update set login=$2, admin=true, ativo=true, nome=coalesce(nullif($3,''), usuarios.nome)`, [ADMIN_ID, ADMIN, nomeAdm]);
  await db.query("select setval(pg_get_serial_sequence('usuarios','id'), greatest((select max(id) from usuarios), 1))");
}

/* ---------- login: usuário e senha; token assinado com APP_SENHA ----------
   O token leva o id, um pedaço da senha (trocar a senha derruba os logins antigos),
   o número da sessão ("sair dos outros aparelhos" soma 1) e quando foi feito.
   Vale LOGIN_DIAS e é renovado sozinho (cabeçalho X-Token) enquanto a pessoa usa. */
const LOGIN_DIAS = 30, RENOVA_MS = 24 * 3600e3;
const secret = () => crypto.createHash("sha256").update("cashday:" + SENHA).digest();
const sign = s => crypto.createHmac("sha256", secret()).update(s).digest("base64url");
const marca = u => crypto.createHash("sha256").update(String(u.senha || "")).digest("base64url").slice(0, 8);
const makeToken = u => { const p = "u3." + u.id + "." + marca(u) + "." + (u.sessao || 0) + "." + Date.now(); return p + "." + sign(p); };
async function tokenUser(t) {
  if (!SENHA || !t) return null;
  const i = t.lastIndexOf("."); if (i < 0) return null;
  const a = Buffer.from(sign(t.slice(0, i))), b = Buffer.from(t.slice(i + 1));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const parts = t.slice(0, i).split(".");
  // login do formato antigo (u2, sem prazo): vale só até a primeira vez que é usado, quando vira um u3
  const antigo = parts[0] === "u2", [v, id, mk] = parts, ss = antigo ? "0" : parts[3], ts = antigo ? Date.now() : parts[4];
  if (v !== "u3" && !(antigo && Date.now() < Date.parse("2027-01-31T00:00:00Z"))) return null; // até lá todo mundo já abriu o app
  const feito = Number(ts), idade = Date.now() - feito;
  if (!(idade >= -60e3 && idade < LOGIN_DIAS * 86400e3)) return null;
  const u = (await db.query("select * from usuarios where id=$1", [Number(id)])).rows[0];
  if (!(u && u.ativo && marca(u) === mk && String(u.sessao || 0) === ss)) return null;
  u.renovar = antigo || idade > RENOVA_MS;
  return u;
}

/* ---------- tentativas de login: 5 erros seguidos no mesmo usuário (ou 30 no mesmo
   IP) bloqueiam por 15 minutos. Fica na memória: reiniciar o servidor zera. */
const TRAVA_MIN = 15, MAX_USUARIO = 5, MAX_IP = 30;
const falhas = new Map(); // chave -> { n, ult, ate }
const ipDe = req => String(req.headers["x-real-ip"] || "").trim() || null; // o Railway põe o IP de quem acessa aqui
function travado(chaves) {
  let ms = 0;
  for (const k of chaves) { const f = falhas.get(k); if (f && f.ate > Date.now()) ms = Math.max(ms, f.ate - Date.now()); }
  return ms;
}
function falhou(chaves) {
  const agora = Date.now();
  for (const k of chaves) {
    let f = falhas.get(k);
    if (!f || agora - f.ult > TRAVA_MIN * 60e3) f = { n: 0, ult: agora, ate: 0 };
    f.n++; f.ult = agora;
    if (f.n >= (k.startsWith("ip:") ? MAX_IP : MAX_USUARIO)) { f.ate = agora + TRAVA_MIN * 60e3; f.n = 0; }
    falhas.set(k, f);
  }
}
setInterval(() => { const t = Date.now() - TRAVA_MIN * 60e3; for (const [k, f] of falhas) if (f.ult < t && f.ate < Date.now()) falhas.delete(k); }, 10 * 60e3).unref();

/* ---------- regras de senha ---------- */
const COMUNS = new Set(("12345678 123456789 1234567890 87654321 11111111 00000000 12341234 11223344 12121212 " +
  "senha123 senha1234 senha12345 mudar123 teste123 abc12345 abcd1234 a1234567 qwerty123 password1 q1w2e3r4 1q2w3e4r " +
  "cashday1 cashday123 brasil123 brasil2024 brasil2025 brasil2026 flamengo1 corinthians1 palmeiras1 dinheiro1 deus1234 jesus123 " +
  "amor1234 iloveyou1 admin123 admin1234 qwer1234 asdf1234 zxcv1234").split(" "));
function senhaFraca(senha, login, nome) {
  const s = String(senha || ""), l = s.toLowerCase();
  if (s.length < 8) return "A senha precisa ter pelo menos 8 caracteres";
  if (s.length > 100) return "A senha pode ter no máximo 100 caracteres";
  if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) return "A senha precisa ter letras e números";
  if (COMUNS.has(l) || /^(.)\1+$/.test(s)) return "Essa senha é muito comum. Escolha outra";
  for (const x of [login, ...String(nome || "").toLowerCase().split(/\s+/)]) if (x && x.length >= 3 && l.includes(String(x).toLowerCase())) return "A senha não pode ter o nome ou o usuário da pessoa";
  return null;
}
const igual = (x, y) => {
  const a = crypto.createHash("sha256").update(String(x || "")).digest(), b = crypto.createHash("sha256").update(String(y || "")).digest();
  return crypto.timingSafeEqual(a, b);
};
const hashSenha = s => { const salt = crypto.randomBytes(16).toString("base64url"); return salt + ":" + crypto.scryptSync(String(s), salt, 32).toString("base64url"); };
const confere = (s, h) => { if (!h) return false; const [salt, k] = h.split(":"); return igual(crypto.scryptSync(String(s || ""), salt, 32).toString("base64url"), k); };
async function login(usuario, senha) {
  usuario = String(usuario || "").trim().toLowerCase();
  if (!usuario || usuario === ADMIN) return SENHA && igual(senha, SENHA) ? (await db.query("select * from usuarios where id=$1", [ADMIN_ID])).rows[0] : null;
  const u = (await db.query("select * from usuarios where login=$1", [usuario])).rows[0];
  return u && u.ativo && !u.admin && confere(senha, u.senha) ? u : null;
}
const publico = u => ({ id: u.id, login: u.login, nome: u.nome, admin: u.admin });

/* ---------- estado ---------- */
/* ---------- cadastro pelo link: o cliente preenche sozinho ---------- */
const CONVITE_DIAS = 7;
const BLANK = () => ({ clients: [], loans: [], payments: [], settings: { pct: 40, lateType: "fixo", lateValue: 50, freq: "mensal", n: 1, chargeTime: "09:00" } });
function cpfOk(c) {
  c = String(c || "").replace(/\D/g, "");
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
async function conviteValido(token, q = db) {
  const r = await q.query(`select c.*, u.nome as de, u.ativo from convites c join usuarios u on u.id=c.usuario
    where c.token=$1 and c.criado > now() - interval '${CONVITE_DIAS} days'`, [token]);
  const c = r.rows[0];
  return c && c.ativo && !c.usado ? c : null;
}
// o que ainda falta no cadastro de um cliente (o link de "atualizar cadastro" pede só isso)
const temFoto = c => (c.files || []).some(f => /^Foto do cliente/.test(f.name || ""));
function faltando(c) {
  const f = [];
  if (!temFoto(c)) f.push("foto");
  if (String(c.name || "").trim().split(/\s+/).length < 2) f.push("nome");
  if (!cpfOk(c.cpf)) f.push("cpf");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.birth || "")) f.push("nasc");
  if (String(c.phone || "").replace(/\D/g, "").length < 10) f.push("whats");
  if (!String(c.address || "").trim()) f.push("end");
  return f;
}
const TODOS = ["foto", "nome", "cpf", "nasc", "whats", "end"];
async function infoConvite(cv) {
  if (!cv.para) return { atualizar: false, falta: TODOS };
  const e = await getEstado(cv.usuario);
  const c = ((e.dados && e.dados.clients) || []).find(x => x.id === cv.para);
  return c ? { atualizar: true, nome: c.name, falta: faltando(c) } : null;
}
async function cadastrarPeloLink(token, b) {
  const t = v => String(v || "").trim();
  const d = {
    nome: t(b.nome).replace(/\s+/g, " ").slice(0, 120), cpf: t(b.cpf).replace(/\D/g, ""), nascimento: t(b.nascimento), whatsapp: t(b.whatsapp).replace(/\D/g, ""),
    cep: t(b.cep).replace(/\D/g, ""), endereco: t(b.endereco).slice(0, 160), numero: t(b.numero).slice(0, 20), complemento: t(b.complemento).slice(0, 60),
    bairro: t(b.bairro).slice(0, 80), cidade: t(b.cidade).slice(0, 80), uf: t(b.uf).toUpperCase().slice(0, 2)
  };
  const nasc = /^\d{4}-\d{2}-\d{2}$/.test(d.nascimento) ? new Date(d.nascimento + "T12:00:00Z") : null;
  const foto = Buffer.from(String(b.foto || ""), "base64");
  const jpg = foto[0] === 0xff && foto[1] === 0xd8, png = foto[0] === 0x89 && foto[1] === 0x50;
  const checa = {
    foto: () => (foto.length < 3000 || !(jpg || png)) && "Tire a foto para continuar",
    nome: () => d.nome.split(" ").length < 2 && "Coloque o nome completo",
    cpf: () => !cpfOk(d.cpf) && "CPF inválido",
    nasc: () => (!nasc || isNaN(nasc) || nasc.getUTCFullYear() < 1900 || nasc > new Date()) && "Data de nascimento inválida",
    whats: () => (d.whatsapp.length < 10 || d.whatsapp.length > 13) && "WhatsApp inválido",
    end: () => d.cep.length !== 8 ? "CEP inválido" : (!d.endereco || !d.numero || !d.bairro || !d.cidade || d.uf.length !== 2) && "Preencha o endereço completo"
  };
  if (!b.aceite) return "É preciso aceitar o uso dos dados";
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("select token from convites where token=$1 for update", [token]);
    const cv = await conviteValido(token, client);
    if (!cv) { await client.query("rollback"); return "Este link já foi usado ou expirou. Peça um novo."; }
    const uid = cv.usuario, { date } = nowBR();
    const cur = (await client.query("select versao, dados from estado where id=$1 for update", [uid])).rows[0];
    const dados = cur ? cur.dados : BLANK();
    dados.clients = dados.clients || [];
    // link de atualizar: completa só o que falta no cliente que já existe
    const alvo = cv.para ? dados.clients.find(c => c.id === cv.para) : null;
    if (cv.para && !alvo) { await client.query("rollback"); return "Este cadastro não existe mais. Peça um novo link."; }
    const pede = alvo ? faltando(alvo) : TODOS;
    for (const k of TODOS) { const e = pede.includes(k) && checa[k](); if (e) { await client.query("rollback"); return e; } }
    const files = [];
    if (pede.includes("foto")) {
      const fid = crypto.randomUUID(), nome = "Foto do cliente." + (jpg ? "jpg" : "png"), mime = jpg ? "image/jpeg" : "image/png";
      await client.query("insert into arquivos (id, nome, tipo, tamanho, dados, usuario) values ($1,$2,$3,$4,$5,$6)", [fid, nome, mime, foto.length, foto, uid]);
      files.push({ id: fid, name: nome, mime, at: date });
    }
    const address = `${d.endereco}, ${d.numero}${d.complemento ? " - " + d.complemento : ""}, ${d.bairro}, ${d.cidade}/${d.uf}, CEP ${d.cep.slice(0, 5)}-${d.cep.slice(5)}`;
    let id;
    if (alvo) {
      id = alvo.id;
      if (pede.includes("nome")) alvo.name = d.nome;
      if (pede.includes("cpf")) alvo.cpf = d.cpf;
      if (pede.includes("nasc")) alvo.birth = d.nascimento;
      if (pede.includes("whats")) alvo.phone = d.whatsapp;
      if (pede.includes("end")) { alvo.address = address; alvo.cep = d.cep; }
      alvo.files = (alvo.files || []).concat(files);
      alvo.linkEm = new Date().toISOString(); // o app usa para não sobrescrever com a cópia antiga
    } else {
      id = Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
      dados.clients.push({ id, name: d.nome, phone: d.whatsapp, cpf: d.cpf, address, birth: d.nascimento, cep: d.cep, notes: "", createdAt: date, viaLink: true, files });
    }
    const nv = (cur ? cur.versao : 0) + 1;
    await client.query("insert into estado (id, versao, dados, atualizado) values ($3,$1,$2,now()) on conflict (id) do update set versao=$1, dados=$2, atualizado=now()", [nv, dados, uid]);
    await client.query("update convites set usado=now(), cliente=$2 where token=$1", [token, id]);
    await client.query("commit");
    backup(uid, dados, alvo ? "cadastro atualizado pelo link" : "cadastro pelo link", true).catch(() => {});
    return null;
  } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
}

async function getEstado(uid = ADMIN_ID) {
  const r = await db.query("select versao, dados, atualizado from estado where id=$1", [uid]);
  return r.rows[0] || { versao: 0, dados: null, atualizado: null };
}
async function backup(uid, dados, motivo, force) {
  if (!dados) return;
  if (!force) {
    const r = await db.query("select criado from backups where usuario=$1 order by id desc limit 1", [uid]);
    if (r.rows[0] && Date.now() - new Date(r.rows[0].criado) < BACKUP_EVERY_MIN * 60e3) return;
  }
  await db.query("insert into backups (usuario, motivo, dados) values ($1, $2, $3)", [uid, motivo, dados]);
  await db.query("delete from backups where usuario=$1 and id not in (select id from backups where usuario=$1 order by id desc limit $2)", [uid, BACKUPS_KEEP]);
}

/* ---------- WhatsApp de cada conta (Evolution API) ----------
   Cada conta tem a própria instância na Evolution, criada na primeira vez que
   ela toca em "Conectar pelo QR Code". O endereço e a chave global são do Railway. */
const env = k => (process.env[k] || "").trim();
const evoUrl = () => env("EVOLUTION_URL").replace(/\/+$/, "");
const evoOk = () => !!(evoUrl() && env("EVOLUTION_APIKEY"));
async function evo(method, p, body) {
  const r = await fetch(evoUrl() + p, {
    method, headers: { "Content-Type": "application/json", apikey: env("EVOLUTION_APIKEY") },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20e3)
  });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { ok: r.ok, status: r.status, j: j || {}, t };
}
const evoErro = (r, o) => new Error(`A Evolution respondeu ${r.status} ao ${o}: ${String((r.j.response && r.j.response.message) || r.j.message || r.t).slice(0, 200)}`);
// o administrador continua com a instância de EVOLUTION_INSTANCIA, se ela existir
const instanciaDe = u => u.instancia || (u.id === ADMIN_ID ? env("EVOLUTION_INSTANCIA") : "") || "";
const nomeInstancia = u => ("cashday-" + u.login).replace(/[^a-z0-9_-]/gi, "-").slice(0, 60);
async function estadoWhats(inst) {
  if (!inst || !evoOk()) return "sem instância";
  const r = await evo("GET", "/instance/connectionState/" + encodeURIComponent(inst));
  if (r.status === 404) return "sem instância";
  if (!r.ok) throw evoErro(r, "ver a conexão");
  return (r.j.instance && r.j.instance.state) || r.j.state || "close"; // open, connecting ou close
}
async function perfilWhats(inst) {
  try {
    const r = await evo("GET", "/instance/fetchInstances?instanceName=" + encodeURIComponent(inst));
    const i = [].concat(r.j || [])[0] || {}, v1 = i.instance || {}; // v2 traz os campos direto; v1 dentro de "instance"
    return { numero: String(i.ownerJid || v1.owner || "").split("@")[0], nome: i.profileName || v1.profileName || "" };
  } catch { return {}; }
}
async function criarInstancia(u) {
  const instanceName = nomeInstancia(u);
  let r = await evo("POST", "/instance/create", { instanceName, qrcode: true, integration: "WHATSAPP-BAILEYS" });
  if (r.status === 400 && !/in use|já existe/i.test(r.t)) r = await evo("POST", "/instance/create", { instanceName, qrcode: true }); // v1
  if (!r.ok && !/in use|já existe/i.test(r.t)) throw evoErro(r, "criar a instância");
  await db.query("update usuarios set instancia=$2 where id=$1", [u.id, instanceName]);
  u.instancia = instanceName;
  return instanceName;
}
async function whatsStatus(u) {
  const inst = instanciaDe(u);
  const w = { servidor: evoOk(), instancia: inst || null, estado: "sem instância" };
  if (!w.servidor || !inst) return w;
  try { w.estado = await estadoWhats(inst); } catch (e) { w.estado = "erro"; w.erro = e.message; }
  if (w.estado === "open") Object.assign(w, await perfilWhats(inst));
  return w;
}
// pede o QR Code; cria a instância se a conta ainda não tem (ou se ela sumiu da Evolution)
async function conectarWhats(u) {
  if (!evoOk()) throw new Error("Falta configurar EVOLUTION_URL e EVOLUTION_APIKEY no Railway");
  let inst = instanciaDe(u);
  if (!inst || (await estadoWhats(inst)) === "sem instância") inst = await criarInstancia(u);
  const r = await evo("GET", "/instance/connect/" + encodeURIComponent(inst));
  if (!r.ok) throw evoErro(r, "gerar o QR Code");
  const st = (r.j.instance && r.j.instance.state) || r.j.state;
  if (st === "open") return { estado: "open" };
  let qr = r.j.base64 || (r.j.qrcode && r.j.qrcode.base64) || "";
  if (qr && !qr.startsWith("data:")) qr = "data:image/png;base64," + qr;
  return { estado: "connecting", qr, codigo: r.j.pairingCode || null };
}
async function desconectarWhats(u) {
  const inst = instanciaDe(u);
  if (!inst || !evoOk()) return;
  const r = await evo("DELETE", "/instance/logout/" + encodeURIComponent(inst));
  if (!r.ok && r.status !== 404 && !/not connected|não está conectad/i.test(r.t)) throw evoErro(r, "desconectar");
}

/* ---------- robô (mesma regra do robô do Cloudflare) ----------
   Cada conta cobra os próprios clientes pelo WhatsApp que ela conectou. */
const enviar = (inst, phone, text) => sendWhats({ ...process.env, EVOLUTION_INSTANCIA: inst }, phone, text);
// horário e envio automático: cada conta liga, desliga e escolhe o horário em Ajustes.
// As variáveis do Railway só valem para a conta que ainda não escolheu. WHATSAPP_TESTE é o número do administrador.
const sim = v => /^(sim|s|true|1|ligado|on|yes)$/i.test(v);
const horarioEnv = () => { const h = env("HORARIO_COBRANCA"); return /^\d{1,2}:\d{2}$/.test(h) ? h.padStart(5, "0") : ""; };
function config(dados, u) {
  const st = (dados && dados.settings) || {};
  return {
    horario: st.chargeTime || horarioEnv() || "09:00",
    ligado: typeof st.autoSend === "boolean" ? st.autoSend : sim(env("ENVIO_AUTOMATICO")),
    teste: u.id === ADMIN_ID ? env("WHATSAPP_TESTE").replace(/\D/g, "") : ""
  };
}
async function rodadaDe(u) {
  const inst = instanciaDe(u);
  if (!inst || !evoOk()) return "sem WhatsApp";
  const { dados } = await getEstado(u.id);
  const cfg = config(dados, u);
  if (!dados || !cfg.ligado) return "desligado";
  const { date, hm } = nowBR();
  if (hm < cfg.horario) return "antes do horário";
  if (hm >= "21:00") return "muito tarde";
  const sent = Object.fromEntries((await db.query("select loan_id from enviados where dia=$1 and usuario=$2", [date, u.id])).rows.map(r => [r.loan_id, true]));
  const list = pending(dados, sent, date);
  if (!list.length) return "nada pendente";
  // WhatsApp desconectado: espera, em vez de gastar a cobrança do dia com erro
  if ((await estadoWhats(inst)) !== "open") return "WhatsApp desconectado";
  const { l, c } = list[0];
  const ins = await db.query("insert into enviados (dia, loan_id, usuario) values ($1,$2,$3) on conflict do nothing returning loan_id", [date, l.id, u.id]);
  if (!ins.rowCount) return "já enviado";
  try {
    await enviar(inst, c.phone, message(l, c, date, { ...dados.settings, chargeTime: cfg.horario }));
    await db.query("insert into envio_log (dia, loan_id, nome, ok, usuario) values ($1,$2,$3,true,$4)", [date, l.id, c.name, u.id]);
    return "enviado para " + c.name;
  } catch (e) {
    await db.query("insert into envio_log (dia, loan_id, nome, ok, erro, usuario) values ($1,$2,$3,false,$4,$5)", [date, l.id, c.name, String(e.message || e).slice(0, 300), u.id]);
    return "erro: " + e.message;
  }
}
// uma mensagem por conta a cada rodada
async function rodada() {
  if (!evoOk()) return [];
  const { date } = nowBR();
  const us = (await db.query("select * from usuarios where ativo")).rows.filter(u => instanciaDe(u) && !plano(u, date).bloqueado);
  const out = [];
  for (const u of us) out.push([u.login, await rodadaDe(u).catch(e => "erro: " + e.message)]);
  return out;
}
async function roboStatus(u) {
  const { date, hm } = nowBR();
  const { dados } = await getEstado(u.id);
  const cfg = config(dados, u);
  const whats = await whatsStatus(u);
  const sentRows = (await db.query("select loan_id, em from enviados where dia=$1 and usuario=$2", [date, u.id])).rows;
  const sent = Object.fromEntries(sentRows.map(r => [r.loan_id, r.em]));
  const log = (await db.query("select em, dia, nome, ok, erro from envio_log where usuario=$1 order by id desc limit 30", [u.id])).rows
    .map(r => ({ at: new Date(r.em).toISOString(), date: r.dia, name: r.nome, ok: r.ok, error: r.erro }));
  return {
    ok: true, agora: date + " " + hm, zapi: whats.estado === "open", envio: "Evolution", whats,
    ligado: cfg.ligado, horario: cfg.horario, teste: !!cfg.teste,
    pendentes: dados ? pending(dados, sent, date).length : 0, enviadosHoje: sent, log
  };
}

/* ---------- consulta de CPF compartilhada ----------
   Procura o CPF nos clientes de todas as contas e devolve só um resumo:
   quantos credores, empréstimos em aberto/quitados, pagamentos em dia ou com atraso,
   atraso agora e valores em faixas. Nunca diz quem emprestou nem o valor exato.
   Clientes e empréstimos de exemplo ficam de fora. */
const LIMITE_CONSULTA = Math.max(1, Number(process.env.CONSULTA_LIMITE_DIA) || 50);
const cpfHash = cpf => crypto.createHmac("sha256", secret()).update("cpf:" + cpf).digest("base64url").slice(0, 22);
const diasEntre = (a, b) => Math.round((Date.UTC(...a.split("-").map((n, i) => i === 1 ? n - 1 : +n)) - Date.UTC(...b.split("-").map((n, i) => i === 1 ? n - 1 : +n))) / 864e5);
const r2 = v => Math.round(v * 100) / 100;
function faixa(v) {
  if (v <= 0) return "Nada";
  const f = [500, 1000, 2000, 5000, 10000, 20000, 50000];
  const de = [0, ...f].filter(x => x < v).pop(), ate = f.find(x => x >= v);
  const b = n => "R$ " + n.toLocaleString("pt-BR");
  return ate ? (de ? "De " + b(de) + " a " + b(ate) : "Até " + b(ate)) : "Mais de " + b(f[f.length - 1]);
}
const iniciais = n => { const p = String(n || "").replace(/\s*\(exemplo\)/, "").trim().split(/\s+/); return p[0] ? p[0] + p.slice(1).filter(x => x.length > 2).map(x => " " + x[0].toUpperCase() + ".").join("") : ""; };
const penal = d => d <= 0 ? 0 : d <= 7 ? 1 : d <= 30 ? 2 : 3;
export function resumoCPF(contas, cpf, hoje, euId) {
  const r = { credores: 0, naSuaConta: false, emprestimos: 0, abertos: 0, quitados: 0, pagamentos: 0, emDia: 0, comAtraso: 0, maiorAtrasoPago: 0,
    atrasadosAgora: 0, maiorAtrasoAgora: 0, emAberto: 0, totalPego: 0, desde: null, ultimo: null, nome: "", score: 10 };
  const ev = [];
  for (const { id, dados } of contas) {
    const cs = (dados && dados.clients || []).filter(c => !c.sample && String(c.cpf || "").replace(/\D/g, "") === cpf);
    if (!cs.length) continue;
    const ids = new Set(cs.map(c => c.id));
    const ls = (dados.loans || []).filter(l => ids.has(l.clientId) && !l.sample);
    if (id === euId) r.naSuaConta = true;
    if (!r.nome) r.nome = iniciais(cs[0].name);
    if (!ls.length) continue;
    r.credores++;
    for (const l of ls) {
      const principal = Number(l.principal) || 0, n = Math.max(1, Number(l.n) || 1), total = principal * (1 + (Number(l.pct) || 0) / 100);
      r.emprestimos++; r.totalPego += principal;
      const quando = String(l.createdAt || l.firstDue || "").slice(0, 7);
      if (quando) { if (!r.desde || quando < r.desde) r.desde = quando; if (!r.ultimo || quando > r.ultimo) r.ultimo = quando; }
      if (l.status === "aberto") {
        r.abertos++; r.emAberto += total / n * Math.max(0, n - (Number(l.paid) || 0));
        if (l.nextDue && l.nextDue < hoje) { const d = diasEntre(hoje, l.nextDue); r.atrasadosAgora++; r.maiorAtrasoAgora = Math.max(r.maiorAtrasoAgora, d); ev.push(d); }
      } else r.quitados++;
    }
    const lids = new Set(ls.map(l => l.id));
    for (const p of dados.payments || []) {
      if (p.sample || !lids.has(p.loanId)) continue;
      r.pagamentos++;
      const d = Number(p.lateDays) || 0;
      if (d > 0) { r.comAtraso++; r.maiorAtrasoPago = Math.max(r.maiorAtrasoPago, d); ev.push(d); } else r.emDia++;
    }
  }
  r.score = Math.max(0, 10 - ev.reduce((s, d) => s + penal(d), 0));
  r.achou = r.credores > 0;
  r.faixaAberto = faixa(r2(r.emAberto)); r.faixaTotal = faixa(r2(r.totalPego));
  delete r.emAberto; delete r.totalPego;
  return r;
}
async function consultarCPF(eu, cpf) {
  const { date } = nowBR();
  const usadas = (await db.query("select count(*)::int as n from consultas where usuario=$1 and dia=$2", [eu.id, date])).rows[0].n;
  if (usadas >= LIMITE_CONSULTA) return { erro: "Você já fez " + LIMITE_CONSULTA + " consultas hoje. Amanhã libera de novo." };
  // só contas ativas entram; a busca no jsonb acha os candidatos e o resumo confere tudo de novo
  const contas = (await db.query(`select e.id, e.dados from estado e join usuarios u on u.id=e.id
    where u.ativo and exists (select 1 from jsonb_array_elements(coalesce(e.dados->'clients','[]'::jsonb)) c
      where regexp_replace(coalesce(c->>'cpf',''), '\\D', '', 'g') = $1)`, [cpf])).rows;
  const r = resumoCPF(contas, cpf, date, eu.id);
  await db.query("insert into consultas (dia, usuario, cpf, achou) values ($1,$2,$3,$4)", [date, eu.id, cpfHash(cpf), r.credores]);
  return { ok: true, ...r, restantes: LIMITE_CONSULTA - usadas - 1 };
}

/* ---------- http ---------- */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Access-Control-Expose-Headers": "X-Token" };
const send = (res, code, obj, headers) => { res.writeHead(code, { ...CORS, "Content-Type": "application/json; charset=utf-8", ...headers }); res.end(JSON.stringify(obj)); };
/* ---------- conta criada pela própria pessoa (página de vendas) ----------
   Começa no teste grátis. No máximo 3 contas por IP a cada hora. */
const BLOQUEIA = /^\/api\/(estado|arquivos|convites|consulta|whats\/(conectar|enviar)|robo\/(rodar|teste))/;
const novas = new Map(); // ip -> [horários]
const conferiu = new Map(); // usuário -> última vez que tocou em "Já paguei" (Pepper)
async function readRaw(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error("Grande demais"), { code: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function criarConta(req, res) {
  const ip = ipDe(req) || "?", agora = Date.now();
  const ts = (novas.get(ip) || []).filter(t => agora - t < 3600e3);
  if (ts.length >= 3) return send(res, 429, { ok: false, erro: "Muitas contas criadas daqui. Tente de novo mais tarde." });
  const b = await readBody(req, 1e4);
  const nome = String(b.nome || "").trim().replace(/\s+/g, " ").slice(0, 80), login = String(b.login || "").trim().toLowerCase();
  let fone = String(b.fone || "").replace(/\D/g, "");
  if (fone.length === 10 || fone.length === 11) fone = "55" + fone;
  if (nome.length < 2) return send(res, 400, { ok: false, erro: "Coloque o seu nome" });
  if (!/^55\d{10,11}$/.test(fone)) return send(res, 400, { ok: false, erro: "Coloque o seu WhatsApp com DDD" });
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) return send(res, 400, { ok: false, erro: "O usuário precisa ter de 3 a 30 letras ou números, sem espaço" });
  if (login === ADMIN) return send(res, 400, { ok: false, erro: "Esse usuário já existe. Escolha outro." });
  const fraca = senhaFraca(b.senha, login, nome);
  if (fraca) return send(res, 400, { ok: false, erro: fraca });
  const cod = String(b.convite || "").trim().toLowerCase();
  const socio = /^[a-z0-9-]{2,30}$/.test(cod) ? (await db.query("select id from socios where codigo=$1 and ativo", [cod])).rows[0] : null;
  if (cod && !socio) return send(res, 400, { ok: false, erro: "Este convite não vale mais. Peça um novo link para quem te convidou." });
  let u;
  try {
    // sem convite, a conta nasce sem prazo: entra, vê o app e assina para começar a usar
    u = (await db.query("insert into usuarios (login, nome, senha, fone, cobrar, liberado_ate, socio, ultimo_acesso) values ($1,$2,$3,$4,true,$5,$6,now()) returning *",
      [login, nome, hashSenha(b.senha), fone, socio ? somaDias(nowBR().date, TESTE_DIAS) : null, socio ? socio.id : null])).rows[0];
  } catch (e) { if (e.code === "23505") return send(res, 400, { ok: false, erro: "Esse usuário já existe. Escolha outro." }); throw e; }
  ts.push(agora); novas.set(ip, ts);
  console.log("conta nova pelo site:", login, socio ? "(convite " + cod + ")" : "");
  return send(res, 200, { ok: true, token: makeToken(u), usuario: publico(u), plano: plano(u, nowBR().date) });
}

async function readBody(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error("Arquivo grande demais"), { code: 413 }); chunks.push(c); }
  const s = Buffer.concat(chunks).toString("utf8");
  return s ? JSON.parse(s) : {};
}
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const PUBLIC = new Set(["/index.html", "/admin.html", "/cadastro.html", "/conheca.html", "/teste.html", "/manifest.webmanifest", "/sw.js", "/icon-180.png", "/icon-192.png", "/icon-512.png"]);

async function api(req, res, url) {
  const p = url.pathname;
  if (p === "/api/saude") return send(res, 200, { ok: true, banco: !!process.env.DATABASE_URL, senha: !!SENHA, envio: evoOk() });
  // cadastro pelo link: aberto, sem login; o link de uso único é a autorização
  let mc;
  if ((mc = p.match(/^\/api\/convite\/([\w-]{16,64})$/))) {
    if (req.method === "GET") {
      const cv = await conviteValido(mc[1]), info = cv && await infoConvite(cv);
      return send(res, 200, info ? Object.assign({ ok: true, valido: true, de: cv.de }, info) : { ok: true, valido: false });
    }
    if (req.method === "POST") {
      const erro = await cadastrarPeloLink(mc[1], await readBody(req, MAX_FILE * 1.4));
      return send(res, erro ? 400 : 200, erro ? { ok: false, erro } : { ok: true });
    }
  }
  // link de sócio: mostra quem convidou e conta a visita
  if ((mc = p.match(/^\/api\/socio\/([a-z0-9-]{2,30})$/)) && req.method === "GET") {
    const s = (await db.query("update socios set visitas=visitas+1 where codigo=$1 and ativo returning nome", [mc[1]])).rows[0];
    return send(res, 200, s ? { ok: true, valido: true, socio: s.nome.split(" ")[0], dias: TESTE_DIAS } : { ok: true, valido: false });
  }
  // conta nova: pelo link de um sócio ganha o teste grátis; pela página de vendas já começa assinando
  if (p === "/api/criar-conta" && req.method === "POST") return criarConta(req, res);
  // aviso de pagamento do Asaas
  if (p === "/api/asaas" && req.method === "POST") {
    const tk = process.env.ASAAS_WEBHOOK_TOKEN || "";
    const a = Buffer.from(String(req.headers["asaas-access-token"] || "")), b = Buffer.from(tk);
    if (!tk || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(res, 401, { ok: false });
    const ev = await readBody(req, 1e6);
    return send(res, 200, { ok: true, r: await webhook(db, ev, nowBR().date) });
  }
  // aviso da Pepper: o pagamento só vale depois de consultar a transação na API
  if (p === "/api/pepper" && req.method === "POST") {
    const bruto = await readRaw(req, 1e6);
    let ev = {}; try { ev = JSON.parse(bruto.toString("utf8")); } catch {}
    const deAssinatura = /^subscription\./.test(String(ev.event || ""));
    if (!assinaturaOk(bruto, req.headers["x-webhook-signature"], deAssinatura)) return send(res, 401, { ok: false });
    if (deAssinatura) {
      try { return send(res, 200, { ok: true, r: await avisoAssinatura(db, ev, nowBR().date) }); }
      catch (e) { console.error("pepper: aviso de assinatura:", e.message); return send(res, 503, { ok: false }); } // a Pepper tenta de novo
    }
    const out = [];
    for (const h of hashesDo(ev)) out.push(await conferir(db, h, nowBR().date).catch(e => "erro: " + e.message));
    return send(res, 200, { ok: true, r: out });
  }
  if (p === "/api/login" && req.method === "POST") {
    const { usuario, senha } = await readBody(req, 1e4);
    if (!SENHA) return send(res, 500, { ok: false, erro: "Falta configurar APP_SENHA no Railway" });
    const quem = String(usuario || "").trim().toLowerCase() || ADMIN, ip = ipDe(req);
    const chaves = ["u:" + quem.slice(0, 60)].concat(ip ? ["ip:" + ip] : []);
    const espera = travado(chaves);
    if (espera) { const m = Math.ceil(espera / 60e3); return send(res, 429, { ok: false, erro: "Muitas tentativas erradas. Tente de novo em " + m + (m > 1 ? " minutos" : " minuto") + "." }); }
    const u = await login(usuario, senha);
    if (!u) {
      falhou(chaves);
      await new Promise(r => setTimeout(r, 800));
      return send(res, 401, { ok: false, erro: travado(chaves) ? "Usuário ou senha errados. Por segurança, o login ficou travado por " + TRAVA_MIN + " minutos." : "Usuário ou senha errados" });
    }
    falhas.delete(chaves[0]);
    await db.query("update usuarios set ultimo_acesso=now() where id=$1", [u.id]);
    return send(res, 200, { ok: true, token: makeToken(u), usuario: publico(u), plano: plano(u, nowBR().date) });
  }
  const auth = (req.headers.authorization || "").replace(/^Bearer /, "") || url.searchParams.get("t");
  const eu = await tokenUser(auth);
  if (!eu) return send(res, 401, { ok: false, erro: "Entre de novo com seu usuário e senha" });
  const uid = eu.id;
  if (eu.renovar) res.setHeader("X-Token", makeToken(eu)); // quem usa todo dia não precisa entrar de novo
  // teste ou mensalidade vencidos: entra e vê tudo, mas não muda nada até pagar
  const meuPlano = plano(eu, nowBR().date);
  if (meuPlano.bloqueado && req.method !== "GET" && BLOQUEIA.test(p))
    return send(res, 402, { ok: false, erro: meuPlano.pagou ? "Sua mensalidade está em aberto. Pague para voltar a salvar." : "Seu teste grátis acabou. Assine para continuar usando.", plano: meuPlano });

  // sai de todos os outros aparelhos; este continua com um login novo
  if (p === "/api/sair-outros" && req.method === "POST") {
    const ss = (await db.query("update usuarios set sessao=sessao+1 where id=$1 returning sessao", [uid])).rows[0].sessao;
    return send(res, 200, { ok: true, token: makeToken({ ...eu, sessao: ss }) });
  }

  if (p === "/api/eu") {
    db.query("update usuarios set ultimo_acesso=now() where id=$1", [uid]).catch(() => {});
    return send(res, 200, { ok: true, usuario: publico(eu), plano: meuPlano });
  }
  /* ---------- assinatura (Asaas automático ou Pix manual) ---------- */
  // Pix manual: a pessoa avisa que pagou; aparece para o administrador confirmar
  if (p === "/api/assinatura/paguei" && req.method === "POST") {
    if (modoPagamento() === "pepper_assinatura") return send(res, 200, { ok: true, liberado: false, plano: meuPlano });
    if (modoPagamento() === "pepper") { // confere na Pepper na hora
      const ult = conferiu.get(uid) || 0;
      if (Date.now() - ult < 10e3) return send(res, 429, { ok: false, erro: "Espere alguns segundos e tente de novo." });
      conferiu.set(uid, Date.now());
      let liberado = null;
      try { liberado = await conferirConta(db, uid, nowBR().date); } catch (e) { if (!e.pepper) throw e; return send(res, 502, { ok: false, erro: "Não consegui conferir agora. Tente de novo em alguns minutos." }); }
      const fresco = (await db.query("select * from usuarios where id=$1", [uid])).rows[0];
      return send(res, 200, { ok: true, liberado: !!liberado, plano: plano(fresco, nowBR().date) });
    }
    if (modoPagamento() !== "pix") return send(res, 400, { ok: false, erro: "Pagamento por Pix manual não está ligado" });
    await db.query("update usuarios set aviso_pago_em=now() where id=$1", [uid]);
    return send(res, 200, { ok: true });
  }
  if (p === "/api/assinatura") {
    if (req.method === "GET") {
      let cobranca = null;
      try { cobranca = await linkEmAberto(eu.asaas_assinatura); } catch {}
      const modo = modoPagamento(), cobra = !eu.admin && eu.cobrar;
      const pix = !cobra ? null : modo === "pix" ? await pixDaConta(eu) : modo === "pepper" ? await pixAberto(db, uid) : null;
      return send(res, 200, { ok: true, plano: meuPlano, cobranca, pix, doc: eu.doc ? eu.doc.slice(0, 3) + "•••" + eu.doc.slice(-2) : "", email: eu.email || "" });
    }
    if (req.method === "POST") {
      const b = await readBody(req, 1e4);
      const doc = String(b.doc || "").replace(/\D/g, ""), email = String(b.email || "").trim().slice(0, 120);
      if (doc && !(cpfOk(doc) || cnpjOk(doc))) return send(res, 400, { ok: false, erro: "CPF ou CNPJ inválido. Confira os números." });
      if (!doc && !eu.doc && modoPagamento() !== "pepper_assinatura") return send(res, 400, { ok: false, erro: "Coloque o seu CPF ou CNPJ. " + (modoPagamento() === "pepper" ? "A Pepper" : "O Asaas") + " pede para emitir a cobrança." });
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { ok: false, erro: "E-mail inválido" });
      if (doc || email) await db.query("update usuarios set doc=coalesce($2, doc), email=coalesce($3, email) where id=$1", [uid, doc || null, email || null]);
      if (modoPagamento() === "pepper_assinatura") {
        if (!email && !eu.email) return send(res, 400, { ok: false, erro: "Coloque o seu e-mail. Use o mesmo e-mail no pagamento." });
        return send(res, 200, { ok: true, checkout: linkCheckout(eu, email || eu.email) });
      }
      if (modoPagamento() === "pepper") {
        if (!email && !eu.email) return send(res, 400, { ok: false, erro: "Coloque o seu e-mail. A Pepper pede para emitir o Pix." });
        const hook = (process.env.PEPPER_WEBHOOK_URL || "").trim() || "https://" + String(req.headers["x-forwarded-host"] || req.headers.host || "cashday.top").split(",")[0].trim() + "/api/pepper";
        try {
          return send(res, 200, { ok: true, pix: await gerarPix(db, eu, { doc: doc || eu.doc, email: email || eu.email, webhook: hook }) });
        } catch (e) {
          if (e.pepper) return send(res, 502, { ok: false, erro: e.status >= 500 || !e.status ? "A Pepper não respondeu agora. Tente de novo em alguns minutos." : "A Pepper recusou: " + e.message });
          throw e;
        }
      }
      try {
        const r = await assinar(db, { ...eu, doc: doc || eu.doc, email: email || eu.email }, nowBR().date, { doc, email });
        return send(res, 200, { ok: true, cobranca: r.link });
      } catch (e) {
        if (e.asaas) return send(res, 502, { ok: false, erro: e.status >= 500 ? "O Asaas não respondeu agora. Tente de novo em alguns minutos." : "O Asaas recusou: " + e.message });
        if (e.status) return send(res, e.status, { ok: false, erro: e.message });
        throw e;
      }
    }
    if (req.method === "DELETE") {
      if (modoPagamento() === "pepper_assinatura") return send(res, 400, { ok: false, erro: "Para cancelar a assinatura, fale com o suporte do CashDay." });
      await cancelar(db, eu);
      return send(res, 200, { ok: true });
    }
  }
  // a própria conta troca a senha; os outros aparelhos dela precisam entrar de novo
  if (p === "/api/senha" && req.method === "POST") {
    const b = await readBody(req, 1e4);
    if (eu.id === ADMIN_ID) return send(res, 400, { ok: false, erro: "A senha do administrador fica na variável APP_SENHA do Railway" });
    if (!confere(b.atual, eu.senha)) { await new Promise(r => setTimeout(r, 800)); return send(res, 400, { ok: false, erro: "A senha atual está errada" }); }
    const fraca = senhaFraca(b.nova, eu.login, eu.nome);
    if (fraca) return send(res, 400, { ok: false, erro: fraca });
    const senha = hashSenha(b.nova);
    await db.query("update usuarios set senha=$2 where id=$1", [uid, senha]);
    return send(res, 200, { ok: true, token: makeToken({ ...eu, senha }) });
  }

  /* ---------- administração de usuários (só o administrador) ---------- */
  if (p.startsWith("/api/usuarios")) {
    if (!eu.admin) return send(res, 403, { ok: false, erro: "Só o administrador pode fazer isso" });
    if (p === "/api/usuarios" && req.method === "GET") {
      const r = await db.query(`select u.id, u.login, u.nome, u.admin, u.ativo, u.criado, u.ultimo_acesso, u.cobrar, u.liberado_ate, u.pagou_em, u.asaas_assinatura, u.fone, u.aviso_pago_em, u.pepper_assinatura,
        coalesce(jsonb_array_length(e.dados->'clients'),0) as clientes, coalesce(jsonb_array_length(e.dados->'loans'),0) as emprestimos
        from usuarios u left join estado e on e.id=u.id order by u.admin desc, u.nome`);
      const { date } = nowBR();
      return send(res, 200, { ok: true, usuarios: r.rows.map(u => { const pl = plano(u, date); delete u.asaas_assinatura; delete u.pepper_assinatura; delete u.pagou_em; return { ...u, plano: pl }; }) });
    }
    if (p === "/api/usuarios" && req.method === "POST") {
      const b = await readBody(req, 1e4);
      const login = String(b.login || "").trim().toLowerCase(), nome = String(b.nome || "").trim().slice(0, 80);
      if (!nome) return send(res, 400, { ok: false, erro: "Coloque o nome" });
      if (!/^[a-z0-9._-]{3,30}$/.test(login)) return send(res, 400, { ok: false, erro: "O usuário precisa ter de 3 a 30 letras ou números, sem espaço" });
      if (login === ADMIN) return send(res, 400, { ok: false, erro: "Esse usuário é do administrador" });
      const fraca = senhaFraca(b.senha, login, nome);
      if (fraca) return send(res, 400, { ok: false, erro: fraca });
      try {
        const r = await db.query("insert into usuarios (login, nome, senha) values ($1,$2,$3) returning id", [login, nome, hashSenha(b.senha)]);
        return send(res, 200, { ok: true, id: r.rows[0].id });
      } catch (e) { if (e.code === "23505") return send(res, 400, { ok: false, erro: "Já existe alguém com esse usuário" }); throw e; }
    }
    const mu = p.match(/^\/api\/usuarios\/(\d+)$/);
    if (mu && req.method === "PUT") {
      const id = Number(mu[1]), b = await readBody(req, 1e4);
      if (id === ADMIN_ID) return send(res, 400, { ok: false, erro: "A senha do administrador fica na variável APP_SENHA do Railway" });
      const alvo = (await db.query("select login, nome from usuarios where id=$1", [id])).rows[0];
      if (!alvo) return send(res, 404, { ok: false, erro: "Usuário não encontrado" });
      if (b.senha !== undefined) {
        const fraca = senhaFraca(b.senha, alvo.login, alvo.nome);
        if (fraca) return send(res, 400, { ok: false, erro: fraca });
        await db.query("update usuarios set senha=$2 where id=$1", [id, hashSenha(b.senha)]);
      }
      if (b.ativo !== undefined) await db.query("update usuarios set ativo=$2 where id=$1", [id, !!b.ativo]);
      if (b.desconectar) await db.query("update usuarios set sessao=sessao+1 where id=$1", [id]); // sai de todos os aparelhos
      if (b.nome) await db.query("update usuarios set nome=$2 where id=$1", [id, String(b.nome).trim().slice(0, 80)]);
      // passa a cobrar (começa um teste de TESTE_DIAS se ainda não tinha prazo) ou deixa isento
      if (b.cobrar !== undefined) await db.query("update usuarios set cobrar=$2, liberado_ate=case when $2 and liberado_ate is null then $3 else liberado_ate end where id=$1", [id, !!b.cobrar, somaDias(nowBR().date, TESTE_DIAS)]);
      // dias de presente: contam a partir de hoje ou do fim do prazo atual, o que for mais tarde
      if (b.confirmarPix) {
        const ate = await confirmarPix(db, id, nowBR().date);
        return send(res, 200, { ok: true, ate });
      }
      if (b.ligarPagamento) {
        const ate = await ligarPagamento(db, String(b.ligarPagamento), id, nowBR().date);
        return ate ? send(res, 200, { ok: true, ate }) : send(res, 404, { ok: false, erro: "Pagamento não encontrado ou já ligado" });
      }
      if (b.socio !== undefined) {
        const sid = b.socio ? Number(b.socio) : null;
        if (sid && !(await db.query("select 1 from socios where id=$1", [sid])).rows[0]) return send(res, 400, { ok: false, erro: "Sócio não encontrado" });
        await db.query("update usuarios set socio=$2 where id=$1", [id, sid]);
      }
      if (b.ignorarAviso) await db.query("update usuarios set aviso_pago_em=null where id=$1", [id]);
      if (b.dias !== undefined) {
        const n = Math.trunc(Number(b.dias));
        if (!(n >= -365 && n <= 365 && n)) return send(res, 400, { ok: false, erro: "Coloque de 1 a 365 dias" });
        const { date } = nowBR(), cur = (await db.query("select liberado_ate from usuarios where id=$1", [id])).rows[0].liberado_ate;
        await db.query("update usuarios set liberado_ate=$2 where id=$1", [id, somaDias(cur && cur > date ? cur : date, n)]);
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { ok: false, erro: "Caminho desconhecido" });
  }

  /* ---------- painel do administrador: todas as contas, clientes e envios ---------- */
  if (p.startsWith("/api/admin/")) {
    if (!eu.admin) return send(res, 403, { ok: false, erro: "Só o administrador pode fazer isso" });
    if (p === "/api/admin/contas") {
      const { date } = nowBR();
      const us = (await db.query(`select u.id, u.login, u.nome, u.admin, u.ativo, u.criado, u.ultimo_acesso, u.instancia, e.atualizado, u.cobrar, u.liberado_ate, u.pagou_em, u.asaas_assinatura, u.fone, u.aviso_pago_em, u.pepper_assinatura, u.socio,
        e.dados->'clients' as clients, e.dados->'loans' as loans, e.dados->'payments' as payments, e.dados->'settings' as settings
        from usuarios u left join estado e on e.id=u.id order by u.admin desc, u.nome`)).rows;
      const hoje = Object.fromEntries((await db.query("select usuario, count(*)::int as n from enviados where dia=$1 group by usuario", [date])).rows.map(r => [r.usuario, r.n]));
      const log = (await db.query("select usuario, em, dia, nome, ok, erro from envio_log order by id desc limit 300")).rows
        .map(r => ({ usuario: r.usuario, at: new Date(r.em).toISOString(), date: r.dia, name: r.nome, ok: r.ok, error: r.erro }));
      const contas = us.map(u => {
        const cfg = config({ settings: u.settings }, u);
        return {
          id: u.id, login: u.login, nome: u.nome, admin: u.admin, ativo: u.ativo, criado: u.criado, ultimo_acesso: u.ultimo_acesso, atualizado: u.atualizado,
          plano: plano(u, date), fone: u.fone || "", socio: u.socio || null,
          whats: !!instanciaDe(u), envio: { ligado: cfg.ligado, horario: cfg.horario }, enviadosHoje: hoje[u.id] || 0,
          clients: u.clients || [], loans: u.loans || [], payments: u.payments || []
        };
      });
      const semConta = (await db.query("select id, valor, link, atualizado from pagamentos where status='PEPPER_SEM_CONTA' order by atualizado")).rows
        .map(x => ({ id: x.id, valor: Number(x.valor), quem: String(x.link || "").split(" | ")[0], em: x.atualizado }));
      const socios = (await db.query("select id, nome, codigo, ativo, visitas, criado from socios order by id")).rows;
      return send(res, 200, { ok: true, hoje: date, contas, log, semConta, socios, valor: PLANO_VALOR, testeDias: TESTE_DIAS });
    }
    // sócios: cada um tem um link de convite com teste grátis
    if (p === "/api/admin/socios" && req.method === "POST") {
      const b = await readBody(req, 1e4);
      const nome = String(b.nome || "").trim().replace(/\s+/g, " ").slice(0, 60), codigo = String(b.codigo || "").trim().toLowerCase();
      if (nome.length < 2) return send(res, 400, { ok: false, erro: "Coloque o nome do sócio" });
      if (!/^[a-z0-9-]{2,30}$/.test(codigo)) return send(res, 400, { ok: false, erro: "O código do link precisa ter de 2 a 30 letras minúsculas, números ou hífen" });
      try { const r = await db.query("insert into socios (nome, codigo) values ($1,$2) returning id", [nome, codigo]); return send(res, 200, { ok: true, id: r.rows[0].id }); }
      catch (e) { if (e.code === "23505") return send(res, 400, { ok: false, erro: "Já existe um link com esse código" }); throw e; }
    }
    const ms = p.match(/^\/api\/admin\/socios\/(\d+)$/);
    if (ms && req.method === "PUT") {
      const b = await readBody(req, 1e4), id = Number(ms[1]);
      if (b.nome) await db.query("update socios set nome=$2 where id=$1", [id, String(b.nome).trim().replace(/\s+/g, " ").slice(0, 60)]);
      if (b.ativo !== undefined) await db.query("update socios set ativo=$2 where id=$1", [id, !!b.ativo]);
      return send(res, 200, { ok: true });
    }
    // estado do WhatsApp de cada conta (separado: depende da Evolution e pode demorar)
    if (p === "/api/admin/whats") {
      const us = (await db.query("select * from usuarios")).rows;
      const out = {};
      await Promise.all(us.map(async u => { out[u.id] = await whatsStatus(u).catch(e => ({ estado: "erro", erro: e.message })); }));
      return send(res, 200, { ok: true, whats: out });
    }
    return send(res, 404, { ok: false, erro: "Caminho desconhecido" });
  }

  /* ---------- suporte com IA: só a conversa vai para a IA, nunca os dados dos clientes ---------- */
  if (p === "/api/suporte") {
    const { date } = nowBR();
    const usadas = async () => ((await db.query("select n from suporte_uso where usuario=$1 and dia=$2", [uid, date])).rows[0] || { n: 0 }).n;
    if (req.method === "GET") return send(res, 200, { ok: true, ativo: suporteOk(), contato: contatoSuporte(), restantes: Math.max(0, LIMITE_SUPORTE - await usadas()) });
    if (req.method === "POST") {
      const b = await readBody(req, 1e5);
      if (!suporteOk()) return send(res, 503, { ok: false, erro: "O suporte com IA ainda não foi ligado no servidor." });
      const ult = Array.isArray(b.mensagens) && b.mensagens[b.mensagens.length - 1];
      if (!ult || ult.role !== "user" || !String(ult.content || "").trim()) return send(res, 400, { ok: false, erro: "Escreva a sua pergunta." }); // não gasta pergunta
      const n = (await db.query(`insert into suporte_uso (usuario, dia, n) values ($1,$2,1)
        on conflict (usuario, dia) do update set n=suporte_uso.n+1 returning n`, [uid, date])).rows[0].n;
      if (n > LIMITE_SUPORTE) return send(res, 429, { ok: false, erro: "Você já fez " + LIMITE_SUPORTE + " perguntas hoje. Amanhã libera de novo." });
      try {
        const resposta = await responder(b.mensagens, eu);
        return send(res, 200, { ok: true, resposta, restantes: LIMITE_SUPORTE - n });
      } catch (e) {
        await db.query("update suporte_uso set n=greatest(n-1,0) where usuario=$1 and dia=$2", [uid, date]).catch(() => {}); // erro não gasta pergunta
        return send(res, e.status || 500, { ok: false, erro: e.message });
      }
    }
  }

  if (p === "/api/consulta" && req.method === "POST") {
    const cpf = String((await readBody(req, 1e4)).cpf || "").replace(/\D/g, "");
    if (!cpfOk(cpf)) return send(res, 400, { ok: false, erro: "CPF inválido. Confira os números." });
    const r = await consultarCPF(eu, cpf);
    return send(res, r.erro ? 429 : 200, r.erro ? { ok: false, erro: r.erro } : r);
  }
  if (p === "/api/convites" && req.method === "POST") {
    const token = crypto.randomBytes(18).toString("base64url");
    const para = String((await readBody(req, 1e4)).cliente || "").slice(0, 64) || null; // com cliente: link para atualizar o cadastro dele
    await db.query("insert into convites (token, usuario, para) values ($1,$2,$3)", [token, uid, para]);
    return send(res, 200, { ok: true, token, dias: CONVITE_DIAS });
  }

  if (p === "/api/estado" && req.method === "GET") {
    const e = await getEstado(uid);
    return send(res, 200, { ok: true, versao: e.versao, dados: e.dados, atualizado: e.atualizado });
  }
  if (p === "/api/estado" && req.method === "PUT") {
    const { base, dados, forcar } = await readBody(req, 20 * 1024 * 1024);
    if (!dados || !Array.isArray(dados.clients) || !Array.isArray(dados.loans)) return send(res, 400, { ok: false, erro: "Dados inválidos" });
    const client = await db.connect();
    try {
      await client.query("begin");
      const cur = (await client.query("select versao, dados from estado where id=$1 for update", [uid])).rows[0];
      const v = cur ? cur.versao : 0;
      if (!forcar && cur && base !== v) {
        await client.query("rollback");
        await backup(uid, dados, "conflito: cópia do celular", true); // nada se perde
        return send(res, 409, { ok: false, erro: "A nuvem tem uma versão mais nova", versao: v, dados: cur.dados });
      }
      if (cur && forcar) await client.query("insert into backups (usuario, motivo, dados) values ($1,$2,$3)", [uid, "antes de substituir", cur.dados]);
      const nv = v + 1;
      await client.query("insert into estado (id, versao, dados, atualizado) values ($3,$1,$2,now()) on conflict (id) do update set versao=$1, dados=$2, atualizado=now()", [nv, dados, uid]);
      await client.query("commit");
      backup(uid, dados, "automático").catch(() => {});
      return send(res, 200, { ok: true, versao: nv });
    } catch (e) { await client.query("rollback").catch(() => {}); throw e; } finally { client.release(); }
  }
  if (p === "/api/backups" && req.method === "GET") {
    const r = await db.query("select id, criado, motivo, jsonb_array_length(dados->'clients') as clientes from backups where usuario=$1 order by id desc limit 60", [uid]);
    return send(res, 200, { ok: true, backups: r.rows });
  }
  let m;
  if ((m = p.match(/^\/api\/backups\/(\d+)$/)) && req.method === "GET") {
    const r = await db.query("select dados from backups where id=$1 and usuario=$2", [m[1], uid]);
    return r.rows[0] ? send(res, 200, { ok: true, dados: r.rows[0].dados }) : send(res, 404, { ok: false, erro: "Backup não encontrado" });
  }
  if (p === "/api/arquivos" && req.method === "POST") {
    const { nome, tipo, base64 } = await readBody(req, MAX_FILE * 1.4);
    const buf = Buffer.from(String(base64 || ""), "base64");
    if (!buf.length) return send(res, 400, { ok: false, erro: "Arquivo vazio" });
    const id = crypto.randomUUID();
    await db.query("insert into arquivos (id, nome, tipo, tamanho, dados, usuario) values ($1,$2,$3,$4,$5,$6)", [id, String(nome || "arquivo").slice(0, 120), String(tipo || "application/octet-stream").slice(0, 80), buf.length, buf, uid]);
    return send(res, 200, { ok: true, id });
  }
  if ((m = p.match(/^\/api\/arquivos\/([\w-]+)$/))) {
    if (req.method === "DELETE") { await db.query("delete from arquivos where id=$1 and usuario=$2", [m[1], uid]); return send(res, 200, { ok: true }); }
    const r = await db.query("select nome, tipo, dados from arquivos where id=$1 and usuario=$2", [m[1], uid]);
    if (!r.rows[0]) return send(res, 404, { ok: false, erro: "Arquivo não encontrado" });
    res.writeHead(200, { ...CORS, "Content-Type": r.rows[0].tipo, "Cache-Control": "private, max-age=86400", "Content-Disposition": `inline; filename="${encodeURIComponent(r.rows[0].nome)}"` });
    return res.end(r.rows[0].dados);
  }
  /* ---------- WhatsApp e robô: cada conta usa o próprio WhatsApp ---------- */
  if (p === "/api/whats/status") return send(res, 200, { ok: true, ...(await whatsStatus(eu)) });
  if (p === "/api/whats/conectar" && req.method === "POST") return send(res, 200, { ok: true, ...(await conectarWhats(eu)) });
  if (p === "/api/whats/desconectar" && req.method === "POST") { await desconectarWhats(eu); return send(res, 200, { ok: true }); }
  // cobrança manual (botões "Cobrar" e "Cobrar todos"): sai direto pelo WhatsApp da conta, sem abrir o link
  if (p === "/api/whats/enviar" && req.method === "POST") {
    const b = await readBody(req, 1e5);
    const phone = String(b.phone || "").replace(/\D/g, ""), text = String(b.text || "").trim().slice(0, 4000);
    const loanId = String(b.loanId || "").slice(0, 60), nome = String(b.nome || "").slice(0, 80);
    if (phone.length < 10) return send(res, 400, { ok: false, erro: "O cliente precisa ter WhatsApp com DDD" });
    if (!text) return send(res, 400, { ok: false, erro: "Escreva a mensagem" });
    if (!evoOk()) return send(res, 400, { ok: false, erro: "Falta configurar EVOLUTION_URL e EVOLUTION_APIKEY no Railway" });
    const inst = instanciaDe(eu);
    if ((await estadoWhats(inst)) !== "open") return send(res, 400, { ok: false, erro: "Conecte o WhatsApp pelo QR Code em Ajustes" });
    const { date } = nowBR();
    try { await enviar(inst, phone, text); } catch (e) {
      if (loanId) await db.query("insert into envio_log (dia, loan_id, nome, ok, erro, usuario) values ($1,$2,$3,false,$4,$5)", [date, loanId, nome, String(e.message || e).slice(0, 300), uid]);
      return send(res, 502, { ok: false, erro: String(e.message || e) });
    }
    if (loanId) { // o robô não cobra de novo hoje
      await db.query("insert into enviados (dia, loan_id, usuario) values ($1,$2,$3) on conflict do nothing", [date, loanId, uid]);
      await db.query("insert into envio_log (dia, loan_id, nome, ok, usuario) values ($1,$2,$3,true,$4)", [date, loanId, nome, uid]);
    }
    return send(res, 200, { ok: true });
  }
  if (p === "/api/robo/status") return send(res, 200, await roboStatus(eu));
  if (p === "/api/robo/rodar" && req.method === "POST") return send(res, 200, { ok: true, resultado: await rodadaDe(eu) });
  if (p === "/api/robo/teste" && req.method === "POST") {
    const phone = String((await readBody(req, 1e4)).phone || "").replace(/\D/g, "") || config((await getEstado(uid)).dados, eu).teste;
    if (phone.length < 10) return send(res, 400, { ok: false, erro: "Coloque o WhatsApp com DDD para o teste" });
    if (!evoOk()) return send(res, 400, { ok: false, erro: "Falta configurar EVOLUTION_URL e EVOLUTION_APIKEY no Railway" });
    if ((await estadoWhats(instanciaDe(eu))) !== "open") return send(res, 400, { ok: false, erro: "Conecte o WhatsApp pelo QR Code primeiro" });
    await enviar(instanciaDe(eu), phone, "Teste do CashDay: o envio automático está funcionando.");
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { ok: false, erro: "Caminho desconhecido" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    // o próprio app também fica disponível no endereço do Railway
    const f = url.pathname === "/" ? "/index.html" : url.pathname.replace(/\/+$/, "") === "/admin" ? "/admin.html" : url.pathname.replace(/\/+$/, "") === "/conheca" ? "/conheca.html" : /^\/(teste|assinar)\/?$/.test(url.pathname) || /^\/convite\/[a-z0-9-]{2,30}\/?$/i.test(url.pathname) ? "/teste.html" : /^\/c\/[\w-]+$/.test(url.pathname) ? "/cadastro.html" : url.pathname;
    if (!PUBLIC.has(f)) { res.writeHead(404); return res.end("Não encontrado"); }
    let body = await fs.readFile(path.join(ROOT, f));
    // avisa o app que ele está no servidor: endereço e opções vêm das variáveis do Railway
    if (f === "/index.html") body = body.toString("utf8").replace("<script>", "<script>window.CASHDAY_SERVIDOR=true</script><script>");
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.code === 413 ? 413 : 500, { ok: false, erro: String(e.message || e) });
  }
});

if (process.env.DATABASE_URL) {
  await migrate();
  setInterval(() => rodada().then(rs => rs.forEach(([login, r]) => { if (r.startsWith("enviado") || r.startsWith("erro")) console.log("robô (" + login + "):", r); })).catch(e => console.error("robô:", e)), 120e3);
} else console.warn("Sem DATABASE_URL: adicione o Postgres no Railway.");
server.listen(PORT, () => console.log("CashDay no ar na porta " + PORT));
