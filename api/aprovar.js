// Aprovação do cliente (/aprovar?c=...). Público, sem senha: o código longo do link é a chave.
//   GET  ?c=codigo                                  → nome do cliente, os conteúdos "Em aprovação" mandados para ele e os aprovados
//        + calendario: tudo que vai ao ar (do mês passado até daqui a 2 meses), só data, hora, formato e título
//   POST ?c=codigo { id, acao: 'aprovar' | 'ajuste', nota } → Aprovado, ou Ajuste com o pedido dele (volta para a equipe)
// O cliente só vê os conteúdos dele: o código é único por cliente.
import { db } from './_db.js';

const limpa = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const codigo = String(req.query.c || '');
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(codigo)) return res.status(404).json({ erro: 'Link inválido.' });
  if (!process.env.DATABASE_URL) return res.status(503).json({ erro: 'Fora do ar agora. Tenta de novo mais tarde.' });
  const sql = await db();
  const [cliente] = await sql`SELECT id, nome FROM clientes WHERE aprovacao_codigo = ${codigo}`;
  if (!cliente) { await new Promise(r => setTimeout(r, 600)); return res.status(404).json({ erro: 'Link inválido ou desativado.' }); }

  if (req.method === 'GET') {
    const itens = await sql`
      SELECT id, to_char(data, 'YYYY-MM-DD') AS data, hora, formato, titulo, legenda, roteiro, video_url,
             (SELECT coalesce(jsonb_agg(l), '[]') FROM jsonb_array_elements(links) l WHERE l->>'tipo' IN ('arte', 'drive')) AS links,
             etapa
      FROM conteudos WHERE cliente_id = ${cliente.id}
        AND ((etapa = 'aprovacao' AND com_cliente) OR (etapa IN ('aprovado', 'programado') AND atualizado_em > now() - interval '45 days'))
      ORDER BY (etapa = 'aprovacao') DESC, data NULLS LAST, id`;
    // calendário: só o que vai ser postado em cada dia, sem status nem pendências da equipe
    const calendario = await sql`
      SELECT to_char(data, 'YYYY-MM-DD') AS data, hora, formato, titulo FROM conteudos
      WHERE cliente_id = ${cliente.id} AND data >= date_trunc('month', now()) - interval '1 month'
        AND data < date_trunc('month', now()) + interval '3 months'
      ORDER BY data, hora NULLS LAST, id`;
    return res.status(200).json({ cliente: cliente.nome, itens, calendario });
  }

  if (req.method === 'POST') {
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
    b = b && typeof b === 'object' ? b : {};
    const nota = limpa(b.nota, 1500);
    if (!['aprovar', 'ajuste'].includes(b.acao)) return res.status(400).json({ erro: 'Escolha aprovar ou pedir ajuste.' });
    if (b.acao === 'ajuste' && nota.length < 3) return res.status(400).json({ erro: 'Escreva o que você quer mudar.' });
    const etapa = b.acao === 'aprovar' ? 'aprovado' : 'ajuste';
    const texto = b.acao === 'aprovar' ? 'Em aprovação (com o cliente) → Aprovado' + (nota ? `: ${nota}` : '') : `Cliente pediu ajuste: ${nota}`;
    const hist = JSON.stringify([{ em: new Date().toISOString(), por: cliente.nome, texto }]);
    const [ok] = await sql`
      UPDATE conteudos SET etapa = ${etapa}, com_cliente = false, ajuste = ${b.acao === 'ajuste' ? nota : null}, ajuste_por = ${b.acao === 'ajuste' ? 'cliente' : null},
             historico = historico || ${hist}::jsonb, atualizado_em = now()
      WHERE id = ${Number(b.id)} AND cliente_id = ${cliente.id} AND etapa = 'aprovacao' AND com_cliente RETURNING id`;
    if (!ok) return res.status(409).json({ erro: 'Esse conteúdo já foi respondido.' });
    return res.status(200).json({ ok: true, etapa });
  }
  return res.status(405).json({ erro: 'Método não permitido.' });
}
