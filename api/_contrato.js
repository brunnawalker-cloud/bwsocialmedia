// Peças comuns dos contratos: campos do modelo, CPF, código de verificação e o e-mail do link.
import { createHash, randomBytes } from 'node:crypto';

export const SITE = (process.env.SITE_URL || 'https://www.brunnawalker.com.br').replace(/\/$/, '');
export const MARCA = 'Brunna Walker';
export const STATUS = { enviado: 'Enviado', visto: 'Aberto', revisao: 'Pediu alteração', assinado: 'Assinado', cancelado: 'Cancelado' };
export const LIMITE = { nome: 120, titulo: 140, texto: 60000, campo: 400, revisao: 3000, imagem: 700000 };

// campos do modelo: {{Nome do campo}} (cada nome diferente vira um campo do formulário).
// {{Reels=4}} é um campo de número com o padrão 4. Os números somados viram {{Total de entregas}}.
// (js/contratos.js repete esta lógica para a prévia do painel; o servidor é quem vale)
const CAMPO = /\{\{\s*([^{}=]{1,60}?)\s*(?:=\s*([^{}]{0,40}?)\s*)?\}\}/g;
export const CALCULADOS = ['Total de entregas', 'Entregas no exemplo'];
export const camposDe = texto => [...new Set([...String(texto).matchAll(CAMPO)].map(m => m[1]))].filter(c => !CALCULADOS.includes(c));
export const padroes = texto => { const p = {}; for (const m of String(texto).matchAll(CAMPO)) if (m[2] && !(m[1] in p)) p[m[1]] = m[2]; return p; };
export const ehQuantidade = padrao => /^\d{1,2}$/.test(padrao ?? '');
function calcula(texto, campos) {
  const nums = Object.entries(padroes(texto)).filter(([, p]) => ehQuantidade(p)).map(([c]) => campos[c]);
  if (!nums.length || nums.some(n => !/^\d{1,2}$/.test(String(n ?? '').trim()))) return campos;
  const total = nums.reduce((s, n) => s + Number(n), 0);
  return { ...campos, 'Total de entregas': String(total), 'Entregas no exemplo': String(Math.max(1, total - 2)) };
}
export const preenche = (texto, campos, deixa = []) => {
  const v = calcula(texto, campos);
  return String(texto).replace(CAMPO, (todo, nome) => deixa.includes(nome) ? todo : String(v[nome] ?? '').trim() || `[${nome}]`)
    .replace(/\b1 stories\b/g, '1 story').replace(/\b1 reels\b/g, '1 reel').replace(/\b1 posts\b/g, '1 post');
};
// campos que a pessoa preenche: só os que existem no texto
export const soDoTexto = (lista, texto) => { const t = camposDe(texto); return Array.isArray(lista) ? [...new Set(lista.filter(c => t.includes(c)))] : []; };

export const limpa = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '');
export const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const novoCodigo = () => randomBytes(15).toString('base64url');

// CPF com os dois dígitos verificadores
export function cpfOk(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}
export const cpfMascarado = c => (c ? `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**` : null);

// código de verificação: muda se qualquer letra do texto ou da assinatura mudar
export const codigoVerificacao = partes => createHash('sha256').update(partes.join('\n')).digest('hex');

export const evento = (evento, detalhe) => JSON.stringify([{ em: new Date().toISOString(), evento, ...(detalhe ? { detalhe } : {}) }]);

/* ---------- e-mail (Resend) ---------- */
const REMETENTE = process.env.EMAIL_REMETENTE || `${MARCA} <contato@brunnawalker.com.br>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const linkDo = codigo => `${SITE}/contrato?c=${codigo}`;

const TEXTOS = {
  novo: { assunto: t => `Contrato para você analisar: ${t}`, chamada: `Você recebeu um contrato de ${MARCA} para analisar.`, botao: 'Ver e assinar o contrato' },
  versao: { assunto: t => `Nova versão do contrato: ${t}`, chamada: 'Fiz as alterações que você pediu. A nova versão do contrato está pronta.', botao: 'Ver a nova versão' },
  assinado: { assunto: t => `Contrato assinado: ${t}`, chamada: 'Contrato assinado! Guarde este e-mail: pelo link você abre e baixa a sua via quando quiser.', botao: 'Abrir minha via' },
};

export function montaEmailContrato({ tipo, nome, titulo, codigo }) {
  const t = TEXTOS[tipo], primeiro = String(nome).trim().split(/\s+/)[0], link = linkDo(codigo);
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#3B0E17">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#3B0E17"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#F5EFDC;border-radius:18px">
<tr><td style="padding:28px 28px 8px;font:700 11px/1 'Futura','Century Gothic',Arial,sans-serif;letter-spacing:3px;color:#9B5A5E;text-transform:uppercase">${MARCA} · Contrato</td></tr>
<tr><td style="padding:8px 28px 0;font:400 30px/1.15 'Bodoni 72','Didot',Georgia,serif;color:#3B0E17">Olá, ${esc(primeiro)}.</td></tr>
<tr><td style="padding:14px 28px 0;font:400 16px/1.55 Arial,sans-serif;color:#4A2A32">${t.chamada}</td></tr>
<tr><td style="padding:18px 28px 0"><div style="border:1px solid #E2D5B8;border-radius:12px;padding:14px 16px;font:700 15px/1.3 Arial,sans-serif;color:#3B0E17">${esc(titulo)}</div></td></tr>
<tr><td style="padding:22px 28px 0"><a href="${link}" style="display:inline-block;background:#3B0E17;color:#F5EFDC;text-decoration:none;font:700 13px/1 'Futura','Century Gothic',Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;padding:16px 22px;border-radius:999px">${t.botao} →</a></td></tr>
<tr><td style="padding:22px 28px 28px;font:400 13px/1.5 Arial,sans-serif;color:#7A5E64">Pelo link você lê tudo com calma, pede uma alteração se precisar e assina pelo celular. Se o botão não abrir, copie: ${link}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Olá, ${primeiro}.\n\n${t.chamada}\n\n${titulo}\n\n${t.botao}: ${link}\n\n${MARCA}`;
  return { html, text, assunto: t.assunto(titulo) };
}

// nunca lança erro: o contrato vale mesmo se o e-mail falhar (o painel mostra o link para mandar por outro canal)
export async function enviaEmailContrato({ para, ...dados }) {
  if (!process.env.RESEND_API_KEY) return { enviado: false, motivo: 'e-mail ainda não configurado' };
  const { html, text, assunto } = montaEmailContrato(dados);
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: REMETENTE, to: [para], subject: assunto, html, text, reply_to: process.env.EMAIL_RESPOSTA || undefined }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) { console.error('[contrato e-mail]', r.status, await r.text().catch(() => '')); return { enviado: false, motivo: `Resend ${r.status}` }; }
    return { enviado: true };
  } catch (e) {
    return { enviado: false, motivo: e.message };
  }
}
