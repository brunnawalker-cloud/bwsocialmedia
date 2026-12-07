// Suporte: botão "Preciso de ajuda" de todas as telas do sistema (/admin, /equipe, /aprovar).
//   POST  { texto, tela, usuario }        → abre um chamado. Com a senha do painel/equipe, com o link do cliente (?c=)
//                                           ou sem login (até 20 por dia, para quem não consegue entrar)
//   GET                                   → lista os chamados (só a Brunna)
//   PATCH ?id=1 { resolvido: true|false } → marca como resolvido (só a Brunna)
// Avisa a Brunna no painel (contador) e por e-mail, se RESEND_API_KEY e EMAIL_AVISO estiverem configurados.
import { papelDoPedido } from './_senha.js';
import { db } from './_db.js';

const limpa = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '') || null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function avisaPorEmail(ch) {
  const para = process.env.EMAIL_AVISO;
  if (!process.env.RESEND_API_KEY || !para) return;
  const linhas = [['Quem', ch.usuario], ['Tela', ch.tela], ['Aparelho', ch.aparelho]].filter(l => l[1]);
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.EMAIL_REMETENTE || 'Brunna Walker <contato@brunnawalker.com.br>', to: [para],
        subject: `Pedido de ajuda: ${ch.usuario || 'alguém'} (${ch.tela || 'sistema'})`,
        html: `<p style="white-space:pre-wrap">${esc(ch.texto)}</p>${linhas.map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join('')}<p>Veja em /equipe#chamados</p>`,
        text: `${ch.texto}\n\n${linhas.map(l => l.join(': ')).join('\n')}`,
      }),
    });
  } catch (e) { console.error('[chamados] e-mail', e); }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!process.env.DATABASE_URL) return res.status(503).json({ erro: 'Banco de dados não configurado.' });
  const papel = papelDoPedido(req);
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b && typeof b === 'object' ? b : {};

  try {
    const sql = await db();
    if (req.method === 'POST') {
      // quem pode abrir: quem está logado no painel/equipe ou o cliente com o link de aprovação
      let usuario = limpa(b.usuario, 80), origem = papel;
      if (!papel) {
        const codigo = String(req.query.c || '');
        const [cli] = /^[A-Za-z0-9_-]{16,40}$/.test(codigo) ? await sql`SELECT nome FROM clientes WHERE aprovacao_codigo = ${codigo}` : [];
        if (cli) { usuario = `Cliente: ${cli.nome}`; origem = 'cliente'; }
        else {
          // sem login (ex.: a senha não entra): aceita, mas no máximo 20 por dia, para não virar spam
          const [{ n }] = await sql`SELECT count(*)::int AS n FROM chamados WHERE papel = 'anonimo' AND criado_em > now() - interval '1 day'`;
          if (n >= 20) return res.status(429).json({ erro: 'Muitos pedidos agora. Chame a Brunna no WhatsApp.' });
          usuario = `${usuario || 'Sem nome'} (sem login)`; origem = 'anonimo';
        }
      }
      const texto = limpa(b.texto, 3000);
      if (!texto || texto.length < 5) return res.status(400).json({ erro: 'Conte um pouco mais sobre o problema.' });
      const ch = { texto, tela: limpa(b.tela, 200), usuario: usuario || (papel === 'dona' ? 'Brunna' : 'Equipe'), papel: origem, aparelho: limpa(req.headers['user-agent'], 300) };
      const [n] = await sql`INSERT INTO chamados (texto, tela, usuario, papel, aparelho) VALUES (${ch.texto}, ${ch.tela}, ${ch.usuario}, ${ch.papel}, ${ch.aparelho}) RETURNING id`;
      await avisaPorEmail(ch);
      return res.status(200).json({ ok: true, id: n.id });
    }

    if (papel !== 'dona') { await new Promise(r => setTimeout(r, 800)); return res.status(401).json({ erro: 'Só a Brunna vê os chamados.' }); }
    if (req.method === 'GET') {
      const chamados = await sql`SELECT id, texto, tela, usuario, papel, aparelho, resolvido, resolvido_em, criado_em FROM chamados
                                 ORDER BY resolvido, criado_em DESC LIMIT 200`;
      return res.status(200).json({ chamados });
    }
    if (req.method === 'PATCH' && req.query.id) {
      const r = b.resolvido === true;
      const [c] = await sql`UPDATE chamados SET resolvido = ${r}, resolvido_em = ${r ? new Date().toISOString() : null} WHERE id = ${Number(req.query.id)} RETURNING id`;
      if (!c) return res.status(404).json({ erro: 'Chamado não encontrado.' });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ erro: 'Método não permitido.' });
  } catch (e) {
    console.error('[chamados]', e);
    return res.status(500).json({ erro: 'Não deu agora. Tenta de novo.' });
  }
}
