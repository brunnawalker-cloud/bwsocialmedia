// Formulário de contato do site. Público (sem senha): cada envio vira um cartão em "A abordar" no quadro de Clientes.
// Proteções contra robô: campo escondido (quem preenche é robô), tempo mínimo na página e limite de envios recentes.
import { db } from './_db.js';
import { campos } from './clientes.js';

const OQUE = ['Gestão completa', 'Vídeos avulsos', 'Consultoria', 'Identidade visual', 'Ainda não sei'];
const limpa = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F‪-‮<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// avisa a Brunna por e-mail (se o Resend e o e-mail de resposta estiverem configurados). Nunca trava o envio.
async function avisa(d) {
  const para = process.env.EMAIL_AVISO || process.env.EMAIL_RESPOSTA;
  if (!process.env.RESEND_API_KEY || !para) return;
  const linhas = [['Nome', d.nome], ['Empresa', d.empresa], ['Instagram', d.instagram && '@' + d.instagram], ['WhatsApp', d.whatsapp], ['Nicho', d.nicho], ['Procura', d.oque], ['Mensagem', d.mensagem]].filter(l => l[1]);
  const html = `<div style="font:15px/1.5 Arial,sans-serif;color:#3B0E17"><p style="font:400 24px Georgia,serif">Novo contato pelo site</p>${linhas.map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join('')}<p>Ele já está em "A abordar" no quadro de Clientes do painel.</p></div>`;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_REMETENTE || 'Brunna Walker <contato@brunnawalker.com.br>', to: [para], subject: `Novo contato pelo site: ${d.empresa || d.nome}`, html, text: linhas.map(l => l.join(': ')).join('\n') }),
      signal: AbortSignal.timeout(6000),
    });
  } catch (e) { console.error('[contato e-mail]', e.message); }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ erro: 'Não entendi o envio.' });

  // robô: preencheu o campo escondido ou enviou rápido demais. Responde "ok" para ele não insistir.
  if (b.site_url || (Number(b.t) > 0 && Number(b.t) < 3000)) return res.status(200).json({ ok: true });

  const d = {
    nome: limpa(b.nome, 80), empresa: limpa(b.empresa, 100), instagram: limpa(b.instagram, 60), whatsapp: limpa(b.whatsapp, 30),
    nicho: limpa(b.nicho, 60), oque: OQUE.includes(b.oque) ? b.oque : '', mensagem: limpa(b.mensagem, 800),
  };
  if (d.nome.length < 2) return res.status(400).json({ erro: 'Escreva seu nome.' });
  const c = campos({ telefone: d.whatsapp, instagram: d.instagram });
  if (!c.telefone && !c.instagram) return res.status(400).json({ erro: 'Deixe seu WhatsApp ou seu Instagram para eu te responder.' });
  d.instagram = c.instagram || '';
  if (!process.env.DATABASE_URL) return res.status(503).json({ erro: 'O formulário está fora do ar agora. Me chama no WhatsApp!' });

  const sql = await db();
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM clientes WHERE origem = 'site' AND criado_em > now() - interval '10 minutes'`;
  if (n >= 20) return res.status(429).json({ erro: 'Muitos envios agora. Tenta de novo daqui a pouco ou me chama no WhatsApp.' });

  const sobre = [d.oque && `Procura: ${d.oque}`, d.mensagem].filter(Boolean).join('\n\n') || null;
  const [{ max }] = await sql`SELECT coalesce(max(ordem), 0) AS max FROM clientes WHERE status = 'a-contatar'`;
  const [novo] = await sql`
    INSERT INTO clientes (nome, status, ordem, contato, telefone, instagram, nicho, servico, sobre, origem)
    VALUES (${d.empresa || d.nome}, 'a-contatar', ${Number(max) + 1}, ${d.empresa ? d.nome : null}, ${c.telefone || null}, ${c.instagram || null},
            ${d.nicho || null}, ${d.oque && d.oque !== 'Ainda não sei' ? d.oque : null}, ${sobre}, 'site')
    RETURNING id`;
  await sql`INSERT INTO cliente_notas (cliente_id, tipo, texto) VALUES (${novo.id}, 'status', 'Veio do formulário do site')`;
  await avisa(d);
  return res.status(200).json({ ok: true });
}
