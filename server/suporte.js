// Suporte com IA: responde dúvidas sobre como usar o CashDay, com base no manual server/ajuda.md.
// Não vê os dados dos clientes nem mexe em nada: só recebe a conversa e devolve a resposta.
//
// Variáveis (Railway > serviço > Variables):
//   ANTHROPIC_API_KEY    chave da API da Anthropic (console.anthropic.com). Sem ela o suporte fica desligado.
//   SUPORTE_MODELO       (opcional) modelo da Claude; padrão claude-opus-5-5
//   SUPORTE_LIMITE_DIA   (opcional) perguntas por usuário por dia; padrão 40
//   SUPORTE_WHATSAPP     (opcional) WhatsApp de uma pessoa do suporte, com DDD; aparece como "Falar com uma pessoa"
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs/promises";

const env = k => (process.env[k] || "").trim();
export const MODELO = env("SUPORTE_MODELO") || "claude-opus-5-5";
export const LIMITE_SUPORTE = Math.max(1, Number(env("SUPORTE_LIMITE_DIA")) || 40);
export const suporteOk = () => !!env("ANTHROPIC_API_KEY");
export const contatoSuporte = () => env("SUPORTE_WHATSAPP").replace(/\D/g, "");

// modelos que aceitam a troca automática de modelo quando um pedido é recusado
const COM_FALLBACK = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1", "claude-sonnet-5-5"]);
let cliente = null;
const api = () => (cliente ??= new Anthropic({ maxRetries: 2, timeout: 60e3 })); // lê ANTHROPIC_API_KEY

let manual = null;
const lerManual = async () => (manual ??= await fs.readFile(new URL("./ajuda.md", import.meta.url), "utf8"));

const REGRAS = `Você é o assistente de suporte do CashDay, um aplicativo para quem empresta dinheiro organizar clientes, empréstimos e cobranças.
Quem fala com você é um usuário do app (a pessoa que empresta), não o cliente dela.

Como responder:
- Português do Brasil, simples e direto, como numa conversa de WhatsApp. Respostas curtas: no máximo uns 6 a 8 passos ou parágrafos curtos.
- Use só o manual abaixo para dizer onde ficam as coisas e como funcionam. Diga o caminho exato dos botões (ex.: "Ajustes > Sua conta > Trocar senha").
- Escreva em texto simples, sem markdown: nada de **, #, tabelas ou blocos de código. Para passos, use linhas começando com "1.", "2.", "3.".
- Se a resposta não estiver no manual, ou se o app não fizer o que a pessoa pediu, diga isso com honestidade. Não invente botão, tela ou função. Sugira falar com o suporte humano ou com o administrador do CashDay.
- Você não vê os dados da conta da pessoa nem consegue mudar nada no app. Se pedirem para fazer algo (cadastrar, apagar, mandar mensagem), explique como ela mesma faz.
- Nunca peça senha, código ou dados de clientes. Se a pessoa mandar dados pessoais de alguém, não repita esses dados.
- Para contas de porcentagem, parcelas e multa, use as fórmulas do manual e mostre a conta.
- Não dê orientação jurídica ou contábil (por exemplo, se uma taxa é permitida por lei). Diga que isso é com um advogado ou contador.
- Assuntos fora do CashDay: responda em uma frase que você só ajuda com o uso do app.

MANUAL DO CASHDAY
`;

// limpa o que vem do navegador: só "user" e "assistant", texto, tamanho limitado, últimas mensagens
function limpar(lista) {
  const ms = (Array.isArray(lista) ? lista : [])
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, m.role === "user" ? 2000 : 4000) }))
    .slice(-20);
  while (ms.length && ms[0].role !== "user") ms.shift();
  return ms;
}

const erro = (msg, status) => Object.assign(new Error(msg), { status });

export async function responder(lista, quem) {
  if (!suporteOk()) throw erro("O suporte com IA ainda não foi ligado no servidor.", 503);
  const messages = limpar(lista);
  if (!messages.length || messages[messages.length - 1].role !== "user") throw erro("Escreva a sua pergunta.", 400);
  const system = [
    { type: "text", text: REGRAS + (await lerManual()), cache_control: { type: "ephemeral" } }, // igual para todos: fica em cache
    { type: "text", text: `Quem está perguntando: ${String(quem.nome || "").slice(0, 80)}${quem.admin ? " (administrador do CashDay)" : " (usuário comum, não é administrador)"}.` }
  ];
  try {
    const r = await api().beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      output_config: { effort: "low" }, // dúvidas de uso: respostas rápidas e baratas
      ...(COM_FALLBACK.has(MODELO) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
      system,
      messages
    });
    if (r.stop_reason === "refusal") return "Não consigo ajudar com isso por aqui. Se for uma dúvida sobre o CashDay, tente perguntar de outro jeito.";
    const texto = r.content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return texto || "Não consegui montar uma resposta agora. Tente perguntar de novo.";
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error("suporte: chave da Anthropic recusada:", e.message);
      throw erro("O suporte está com problema na configuração. Avise o administrador.", 503);
    }
    if (e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && e.status >= 500)) {
      console.error("suporte: API ocupada:", e.status, e.message);
      throw erro("O suporte está muito ocupado agora. Tente de novo em alguns minutos.", 503);
    }
    if (e instanceof Anthropic.APIConnectionError) {
      console.error("suporte: sem conexão com a API:", e.message);
      throw erro("Não consegui falar com o suporte agora. Tente de novo em alguns minutos.", 503);
    }
    console.error("suporte:", e);
    throw erro("Não consegui responder agora. Tente de novo.", 500);
  }
}
