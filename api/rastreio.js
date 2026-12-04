// Recebe as métricas anônimas de cada página aberta (js/rastreio.js) e grava/atualiza uma linha por página.
// Nada pessoal: sem IP, sem nome. Tudo é limitado em tamanho para ninguém conseguir encher o banco.
import { db } from './_db.js';

const id = v => (typeof v === 'string' && /^[a-z0-9-]{8,40}$/i.test(v) ? v : null);
const txt = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const num = (v, max) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.round(+v))) : 0);
const UM = ['desktop', 'celular', 'tablet'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({});
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  if (!b || typeof b !== 'object') return res.status(400).json({});
  const pv = id(b.pv), visitante = id(b.visitante), sessao = id(b.sessao);
  const pagina = typeof b.pagina === 'string' && /^\/[a-z0-9\-/]{0,60}$/i.test(b.pagina) ? b.pagina : null;
  if (!pv || !visitante || !sessao || !pagina) return res.status(400).json({});
  if (!process.env.DATABASE_URL) return res.status(204).end();

  // tempo parado em cada seção: só nomes curtos e no máximo 30 seções
  const secoes = {};
  if (b.secoes && typeof b.secoes === 'object') {
    for (const [k, v] of Object.entries(b.secoes).slice(0, 30)) if (/^[a-z0-9-]{1,40}$/.test(k)) secoes[k] = num(v, 36e5);
  }
  // cliques da home para o mapa de calor (posição relativa dentro da seção)
  const cliques = Array.isArray(b.cliques) ? b.cliques.slice(0, 80).filter(c => c && /^[a-z0-9-]{1,40}$/.test(c.s)).map(c => ({
    s: c.s, x: Math.max(0, Math.min(1, +c.x || 0)), y: Math.max(0, Math.min(1, +c.y || 0)),
    a: txt(c.a, 40), v: c.v === 'm' ? 'm' : 'd',
  })) : [];
  const marcos = Array.isArray(b.marcos) ? [...new Set(b.marcos.filter(m => /^[a-z0-9-]{1,30}$/.test(m)))].slice(0, 20) : [];

  const sql = await db();
  await sql`
    INSERT INTO visitas (pv, visitante, sessao, pagina, origem, referencia, dispositivo, so, navegador, largura, altura,
                         duracao_ms, rolagem, secoes, cliques, marcos, converteu)
    VALUES (${pv}, ${visitante}, ${sessao}, ${pagina}, ${txt(b.origem, 120)}, ${txt(b.referencia, 80)},
            ${UM.includes(b.dispositivo) ? b.dispositivo : null}, ${txt(b.so, 20)}, ${txt(b.navegador, 20)},
            ${num(b.largura, 10000)}, ${num(b.altura, 10000)}, ${num(b.duracao, 36e5 * 6)}, ${num(b.rolagem, 100)},
            ${JSON.stringify(secoes)}, ${JSON.stringify(cliques)}, ${JSON.stringify(marcos)}, ${marcos.includes('clicou-whatsapp')})
    ON CONFLICT (pv) DO UPDATE SET
      atualizado_em = now(),
      duracao_ms = GREATEST(visitas.duracao_ms, EXCLUDED.duracao_ms),
      rolagem = GREATEST(visitas.rolagem, EXCLUDED.rolagem),
      secoes = EXCLUDED.secoes,
      cliques = EXCLUDED.cliques,
      marcos = EXCLUDED.marcos,
      converteu = visitas.converteu OR EXCLUDED.converteu
    WHERE visitas.visitante = EXCLUDED.visitante`;
  return res.status(204).end();
}
