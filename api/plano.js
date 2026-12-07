// Plano do ano no /admin (metas, calendário, riscos, viagens, números da agência). Só responde com a senha do painel.
//   GET                          → { plano } (null se ainda não tem nada salvo)
//   PUT  { plano }               → salva o plano inteiro
//   GET  ?acao=drive / PUT ?acao=drive { url } → link do Drive da agência (botão no topo do /admin)
//   POST ?acao=importar { plano, clientes: [...] } → traz o arquivo do Painel 2027: salva o plano
//        e cria no quadro de Clientes quem ainda não está lá (compara pelo nome)
import { liberado } from './_senha.js';
import { db } from './_db.js';
import { campos } from './clientes.js';

const CHAVE = 'principal';
const LIMITE = 3_000_000; // o plano guarda uma foto: até ~3 MB

// tira do plano o que mora no quadro de Clientes e confere o tamanho
function limpaPlano(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const { base, leads, novos, ...resto } = p;
  const texto = JSON.stringify(resto);
  return texto.length > LIMITE ? null : texto;
}

const salva = (sql, texto) => sql`INSERT INTO plano (chave, dados) VALUES (${CHAVE}, ${texto}::jsonb)
  ON CONFLICT (chave) DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = now()`;

export default async function handler(req, res) {
  if (!(await liberado(req, res))) return;
  const sql = await db();
  const q = new URL(req.url, 'http://x').searchParams;
  const b = typeof req.body === 'object' && req.body ? req.body : {};

  if (q.get('acao') === 'drive') {
    if (req.method === 'PUT') {
      const url = typeof b.url === 'string' ? b.url.trim().slice(0, 600) : '';
      if (url && !/^https:\/\/[^\s"'<>]+$/i.test(url)) return res.status(400).json({ erro: 'Cole o link completo do Drive (começa com https://).' });
      await sql`INSERT INTO plano (chave, dados) VALUES ('drive_agencia', ${JSON.stringify({ url: url || null })}::jsonb)
                ON CONFLICT (chave) DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = now()`;
      return res.status(200).json({ url: url || null });
    }
    const [d] = await sql`SELECT dados->>'url' AS url FROM plano WHERE chave = 'drive_agencia'`;
    return res.status(200).json({ url: d?.url || null });
  }

  if (req.method === 'GET') {
    const [linha] = await sql`SELECT dados, atualizado_em FROM plano WHERE chave = ${CHAVE}`;
    return res.status(200).json({ plano: linha ? linha.dados : null, atualizado_em: linha?.atualizado_em || null });
  }

  if (req.method === 'PUT') {
    const texto = limpaPlano(b.plano);
    if (!texto) return res.status(400).json({ erro: 'Não consegui salvar o plano (a foto pode estar grande demais).' });
    await salva(sql, texto);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST' && q.get('acao') === 'importar') {
    const texto = limpaPlano(b.plano);
    if (!texto) return res.status(400).json({ erro: 'Esse arquivo não parece o Painel 2027.' });
    const lista = Array.isArray(b.clientes) ? b.clientes.slice(0, 300) : [];
    const existentes = new Set((await sql`SELECT lower(nome) AS n FROM clientes`).map(r => r.n));
    let criados = 0;
    for (const item of lista) {
      const c = campos(item || {});
      if (!c.nome || existentes.has(c.nome.toLowerCase())) continue;
      existentes.add(c.nome.toLowerCase());
      c.status = c.status || 'a-contatar';
      const [{ max }] = await sql`SELECT coalesce(max(ordem), 0) AS max FROM clientes WHERE status = ${c.status}`;
      c.ordem = Number(max) + 1;
      if (c.status === 'fechado') c.fechado_em = new Date().toISOString();
      const chaves = Object.keys(c);
      const [novo] = await sql.query(
        `INSERT INTO clientes (${chaves.map(k => `"${k}"`).join(', ')}) VALUES (${chaves.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        chaves.map(k => c[k]));
      await sql`INSERT INTO cliente_notas (cliente_id, tipo, texto) VALUES (${novo.id}, 'status', 'Veio do Painel 2027')`;
      criados++;
    }
    await salva(sql, texto);
    return res.status(200).json({ ok: true, criados, pulados: lista.length - criados });
  }

  return res.status(405).json({ erro: 'Método não permitido.' });
}
