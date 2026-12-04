// Painel (/admin): números do site, trajeto, mapa de calor e o resumo de clientes e contratos.
// Só responde com a senha certa (EQUIPE_SENHA). ?dias=7 | 30 | 90 | 0 (tudo) filtra as métricas do site.
import { liberado } from './_senha.js';
import { db } from './_db.js';

const FUSO = 'America/Sao_Paulo';

export default async function handler(req, res) {
  if (!(await liberado(req, res))) return;
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });
  const pedido = +new URL(req.url, 'http://x').searchParams.get('dias');
  const dias = [7, 30, 90, 0].includes(pedido) ? pedido : 30;
  const desde = dias ? new Date(Date.now() - dias * 864e5).toISOString() : '2000-01-01T00:00:00Z';
  const sql = await db();

  const [
    [resumo], [sessoes], porDia, porHora, dispositivos, sistemas, navegadores, origens, paginas,
    [home], secoes, cliques, [funil], [agora], [carteira], [contratos], whatsDia,
  ] = await Promise.all([
    sql`SELECT count(*)::int AS pv, count(DISTINCT visitante)::int AS visitantes, count(DISTINCT sessao)::int AS sessoes,
               coalesce(avg(rolagem), 0)::int AS rolagem
        FROM visitas WHERE criado_em >= ${desde}`,
    sql`SELECT coalesce(avg(t), 0)::int AS tempo_medio_ms,
               coalesce(avg(n), 0)::float AS paginas_por_sessao,
               coalesce(avg(CASE WHEN n = 1 AND t < 10000 THEN 1 ELSE 0 END), 0)::float AS rejeicao
        FROM (SELECT sessao, sum(duracao_ms) AS t, count(*) AS n FROM visitas WHERE criado_em >= ${desde} GROUP BY sessao) s`,
    sql`SELECT to_char(criado_em AT TIME ZONE ${FUSO}, 'YYYY-MM-DD') AS dia, count(DISTINCT visitante)::int AS visitantes, count(*)::int AS pv
        FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 1`,
    sql`SELECT extract(hour FROM criado_em AT TIME ZONE ${FUSO})::int AS hora,
               count(DISTINCT sessao) FILTER (WHERE dispositivo = 'desktop')::int AS desktop,
               count(DISTINCT sessao) FILTER (WHERE dispositivo <> 'desktop')::int AS celular
        FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 1`,
    sql`SELECT coalesce(dispositivo, 'outro') AS nome, count(DISTINCT sessao)::int AS n FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 2 DESC`,
    sql`SELECT coalesce(so, 'outro') AS nome, count(DISTINCT sessao)::int AS n FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 2 DESC`,
    sql`SELECT coalesce(navegador, 'outro') AS nome, count(DISTINCT sessao)::int AS n FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT coalesce(origem, referencia, 'Direto') AS nome, count(DISTINCT sessao)::int AS n FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    sql`SELECT pagina AS nome, count(*)::int AS n, coalesce(avg(nullif(duracao_ms, 0)), 0)::int AS ms, coalesce(avg(rolagem), 0)::int AS rolagem
        FROM visitas WHERE criado_em >= ${desde} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
    sql`SELECT count(*)::int AS pv FROM visitas WHERE pagina = '/' AND criado_em >= ${desde}`,
    sql`SELECT e.key AS secao, count(*) FILTER (WHERE e.value::int >= 1000)::int AS viram, coalesce(avg(e.value::int) FILTER (WHERE e.value::int >= 1000), 0)::int AS ms
        FROM visitas, jsonb_each_text(secoes) e WHERE pagina = '/' AND criado_em >= ${desde} GROUP BY 1`,
    sql`SELECT c FROM visitas, jsonb_array_elements(cliques) c WHERE pagina = '/' AND criado_em >= ${desde} ORDER BY criado_em DESC LIMIT 8000`,
    // funil da home: entrou → viu os serviços → chegou no contato → clicou no WhatsApp
    sql`SELECT count(DISTINCT sessao) FILTER (WHERE pagina = '/')::int AS home,
               count(DISTINCT sessao) FILTER (WHERE pagina = '/' AND (coalesce((secoes->>'gestao')::int, 0) >= 1000 OR coalesce((secoes->>'producao')::int, 0) >= 1000))::int AS servicos,
               count(DISTINCT sessao) FILTER (WHERE pagina = '/' AND (coalesce((secoes->>'contato')::int, 0) >= 1000 OR coalesce((secoes->>'avulso')::int, 0) >= 1000))::int AS contato,
               count(DISTINCT sessao) FILTER (WHERE marcos ? 'clicou-whatsapp')::int AS whatsapp,
               count(DISTINCT sessao) FILTER (WHERE marcos ? 'enviou-formulario')::int AS formulario,
               count(DISTINCT sessao) FILTER (WHERE marcos ?| array['clicou-whatsapp', 'enviou-formulario'])::int AS pediu,
               count(DISTINCT sessao) FILTER (WHERE marcos ? 'clicou-instagram')::int AS instagram
        FROM visitas WHERE criado_em >= ${desde}`,
    sql`SELECT count(DISTINCT sessao)::int AS n FROM visitas WHERE atualizado_em > now() - interval '2 minutes'`,
    sql`SELECT coalesce(sum(valor) FILTER (WHERE status = 'fechado' AND cobranca = 'mensal'), 0)::float AS mrr,
               count(*) FILTER (WHERE status = 'fechado')::int AS ativos,
               count(*) FILTER (WHERE status IN ('abordado', 'conversando', 'proposta'))::int AS negociando,
               count(*) FILTER (WHERE status = 'fechado' AND fechado_em >= date_trunc('month', now() AT TIME ZONE ${FUSO}) AT TIME ZONE ${FUSO})::int AS fechados_mes
        FROM clientes`,
    sql`SELECT count(*) FILTER (WHERE status = 'assinado')::int AS assinados,
               count(*) FILTER (WHERE status IN ('enviado', 'visto', 'revisao'))::int AS pendentes
        FROM contratos`,
    sql`SELECT to_char(criado_em AT TIME ZONE ${FUSO}, 'YYYY-MM-DD') AS dia, count(DISTINCT sessao)::int AS n
        FROM visitas WHERE criado_em >= ${desde} AND marcos ? 'clicou-whatsapp' GROUP BY 1 ORDER BY 1`,
  ]);

  return res.status(200).json({
    dias,
    resultados: {
      ...carteira, ...contratos,
      whatsapp: funil.whatsapp, formulario: funil.formulario, pediu: funil.pediu,
      // taxa principal do briefing: de cada 100 que entram, quantos clicam no WhatsApp ou mandam o formulário
      conversao: resumo.visitantes ? funil.pediu / resumo.visitantes : 0,
      agora: agora.n,
    },
    visitas: { ...resumo, ...sessoes, porDia, porHora, whatsDia },
    aparelhos: { dispositivos, sistemas, navegadores },
    origens, paginas,
    trajeto: { homePv: home.pv, secoes, funil },
    cliques: cliques.map(r => r.c),
  });
}
