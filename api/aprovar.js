// Aprovação do cliente (/aprovar?c=...). Público, sem senha: o código longo do link é a chave.
//   GET  ?c=codigo                                  → nome do cliente e o que ele aprova:
//        fase 'roteiro': os posts do mês (e dos 2 seguintes) ainda em Pendente/Produção, para aprovar o roteiro
//        fase 'final':   os conteúdos "Em aprovação" mandados para ele; e os aprovados recentes
//        + calendario: tudo que vai ao ar (do mês passado até daqui a 2 meses), só data, hora, formato e título
//   POST ?c=codigo { id, acao: 'aprovar' | 'ajuste', nota } → Aprovado, ou Ajuste com o pedido dele (volta para a equipe)
//        no roteiro, aprovar só marca "roteiro aprovado" (o card segue para a produção); ajuste manda para Ajuste
//        o cliente pode mudar a resposta enquanto a equipe não mexeu: aprovado → ajuste, ajuste (dele) → aprovado, ou trocar o texto do ajuste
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
      SELECT id, to_char(data, 'YYYY-MM-DD') AS data, hora, formato, modelo, intencao, titulo, legenda, roteiro, gravacao, video_url,
             (SELECT coalesce(jsonb_agg(l), '[]') FROM jsonb_array_elements(links) l WHERE l->>'tipo' IN ('arte', 'drive')) AS links,
             etapa, CASE WHEN etapa IN ('pendente', 'producao') OR (etapa = 'ajuste' AND etapa_antes IN ('pendente', 'producao')) THEN 'roteiro' ELSE 'final' END AS fase,
             roteiro_ok IS NOT NULL AS roteiro_ok, CASE WHEN etapa = 'ajuste' AND ajuste_por = 'cliente' THEN ajuste END AS ajuste
      FROM conteudos WHERE cliente_id = ${cliente.id}
        AND ((etapa = 'aprovacao' AND com_cliente)
          OR (etapa IN ('pendente', 'producao') AND data >= date_trunc('month', now()) AND data < date_trunc('month', now()) + interval '3 months'
              AND (roteiro_ok IS NULL OR roteiro_ok > now() - interval '45 days'))
          OR (etapa IN ('aprovado', 'programado') AND atualizado_em > now() - interval '45 days')
          OR (etapa = 'ajuste' AND ajuste_por = 'cliente' AND atualizado_em > now() - interval '45 days'))
      ORDER BY data NULLS LAST, hora NULLS LAST, id`;
    // calendário: só o que vai ser postado em cada dia, sem status nem pendências da equipe
    const calendario = await sql`
      SELECT id, to_char(data, 'YYYY-MM-DD') AS data, hora, formato, titulo FROM conteudos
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
      UPDATE conteudos SET etapa = ${etapa}, com_cliente = false, etapa_antes = ${b.acao === 'ajuste' ? 'aprovacao' : null}, ajuste = ${b.acao === 'ajuste' ? nota : null}, ajuste_por = ${b.acao === 'ajuste' ? 'cliente' : null},
             historico = historico || ${hist}::jsonb, atualizado_em = now()
      WHERE id = ${Number(b.id)} AND cliente_id = ${cliente.id} AND etapa = 'aprovacao' AND com_cliente RETURNING id`;
    if (ok) return res.status(200).json({ ok: true, etapa });
    // roteiro do mês (ainda em Pendente/Produção)
    const aprova = b.acao === 'aprovar';
    const histR = JSON.stringify([{ em: new Date().toISOString(), por: cliente.nome, texto: aprova ? 'Cliente aprovou o roteiro' + (nota ? `: ${nota}` : '') : `Cliente pediu ajuste no roteiro: ${nota}` }]);
    const [r] = await sql`
      UPDATE conteudos SET roteiro_ok = CASE WHEN ${aprova}::boolean THEN now() ELSE NULL END,
             etapa = CASE WHEN ${aprova}::boolean THEN etapa ELSE 'ajuste' END,
             ajuste = CASE WHEN ${aprova}::boolean THEN ajuste ELSE ${nota} END,
             ajuste_por = CASE WHEN ${aprova}::boolean THEN ajuste_por ELSE 'cliente' END,
             etapa_antes = CASE WHEN ${aprova}::boolean THEN etapa_antes ELSE etapa END,
             historico = historico || ${histR}::jsonb, atualizado_em = now()
      WHERE id = ${Number(b.id)} AND cliente_id = ${cliente.id} AND etapa IN ('pendente', 'producao') AND roteiro_ok IS NULL RETURNING etapa`;
    if (r) return res.status(200).json({ ok: true, etapa: r.etapa });
    // mudou de ideia (só enquanto a equipe ainda não mexeu no card)
    const histM = JSON.stringify([{ em: new Date().toISOString(), por: cliente.nome, texto: aprova ? 'Cliente mudou a resposta: aprovou' : `Cliente mudou a resposta, pediu ajuste: ${nota}` }]);
    const [m] = aprova
      ? await sql`
        UPDATE conteudos SET etapa = CASE WHEN etapa_antes IN ('pendente', 'producao') THEN etapa_antes ELSE 'aprovado' END,
               roteiro_ok = CASE WHEN etapa_antes IN ('pendente', 'producao') THEN now() ELSE roteiro_ok END,
               ajuste = NULL, ajuste_por = NULL, etapa_antes = NULL, historico = historico || ${histM}::jsonb, atualizado_em = now()
        WHERE id = ${Number(b.id)} AND cliente_id = ${cliente.id} AND etapa = 'ajuste' AND ajuste_por = 'cliente' RETURNING etapa`
      : await sql`
        UPDATE conteudos SET etapa_antes = CASE WHEN etapa = 'ajuste' THEN etapa_antes WHEN etapa = 'aprovado' THEN 'aprovacao' ELSE etapa END,
               etapa = 'ajuste', roteiro_ok = NULL, ajuste = ${nota}, ajuste_por = 'cliente', historico = historico || ${histM}::jsonb, atualizado_em = now()
        WHERE id = ${Number(b.id)} AND cliente_id = ${cliente.id}
          AND ((etapa IN ('pendente', 'producao') AND roteiro_ok IS NOT NULL)
            OR (etapa = 'aprovado' AND atualizado_em > now() - interval '45 days')
            OR (etapa = 'ajuste' AND ajuste_por = 'cliente')) RETURNING etapa`;
    if (!m) return res.status(409).json({ erro: 'Esse conteúdo já foi respondido.' });
    return res.status(200).json({ ok: true, etapa: m.etapa });
  }
  return res.status(405).json({ erro: 'Método não permitido.' });
}
