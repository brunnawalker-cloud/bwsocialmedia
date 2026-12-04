// Quadro de clientes do /admin. Só responde com a senha do painel (EQUIPE_SENHA).
//   GET                        → todos os clientes (com a última observação)
//   GET    ?id=1               → um cliente com o histórico completo
//   POST   { nome, status }    → novo cliente
//   PATCH  ?id=1 { campos }    → muda campos; mudar o status entra no histórico
//   POST   ?id=1&acao=nota { texto } → nova observação
//   DELETE ?id=1               → exclui o cliente  ·  DELETE ?nota=5 → exclui uma observação
import { liberado } from './_senha.js';
import { db } from './_db.js';

export { campos };
export const STATUS = { 'a-contatar': 'A abordar', abordado: 'Abordado', conversando: 'Conversando', proposta: 'Proposta enviada', fechado: 'Fechou', perdido: 'Não agora' };
const TEXTO = { nome: 120, contato: 240, servico: 160, nicho: 60, proximo_passo: 400, sobre: 1500 };

const limpa = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F‪-‮]/g, '').trim().slice(0, max) : '') || null;
// telefone vira só dígitos com país e DDD (o link do WhatsApp precisa disso): sem DDD assume 27, sem país assume 55
const soDigitos = v => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length < 8) return null;
  if (d.length <= 9) d = '5527' + d;
  else if (d.length <= 11) d = '55' + d;
  return d.slice(0, 15);
};
const dominio = v => { const s = limpa(v, 200); if (!s) return null; return s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#\s]/)[0].toLowerCase() || null; };
const instagram = v => { const s = limpa(v, 200); if (!s) return null; const m = s.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#\s]/)[0]; return /^[A-Za-z0-9._]{1,30}$/.test(m) ? m.toLowerCase() : null; };
const linkImagem = v => { const s = limpa(v, 500); return s && /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : null; };
const email = v => { const s = limpa(v, 160); return s && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s.toLowerCase() : null; };
// "R$ 1.500,00", "1500", "1.500,5" → 1500.5
const dinheiro = v => {
  if (v === null || v === '' || v === undefined) return null;
  let s = String(v).replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : null;
};

// "2027-03" ou "2027-03-15" → "2027-03-01" (o contrato conta por mês)
const mes = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})/); return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}-01` : null; };

// o que volta para o painel: valor como número e o mês do contrato como "2027-03"
const ym = v => v == null ? null : (v instanceof Date ? v.toISOString() : String(v)).slice(0, 7);
export const saida = c => ({ ...c, valor: c.valor === null ? null : Number(c.valor), inicio: ym(c.inicio), fim: ym(c.fim) });

// transforma o que veio do painel nos campos da tabela; só entram os campos enviados
function campos(b) {
  const c = {};
  for (const k of Object.keys(TEXTO)) if (k in b) c[k] = limpa(b[k], TEXTO[k]);
  if ('site' in b) c.site = dominio(b.site);
  if ('instagram' in b) c.instagram = instagram(b.instagram);
  if ('logo' in b) c.logo = linkImagem(b.logo);
  if ('telefone' in b) c.telefone = soDigitos(b.telefone);
  if ('email' in b) c.email = email(b.email);
  if ('valor' in b) c.valor = dinheiro(b.valor);
  if ('cobranca' in b && ['mensal', 'avulso'].includes(b.cobranca)) c.cobranca = b.cobranca;
  if ('status' in b && STATUS[b.status]) c.status = b.status;
  if ('ordem' in b && Number.isFinite(+b.ordem)) c.ordem = +b.ordem;
  if ('tipo' in b && ['gestao', 'captacao'].includes(b.tipo)) c.tipo = b.tipo;
  if ('dia_pagamento' in b) { const d = parseInt(b.dia_pagamento, 10); c.dia_pagamento = d >= 1 && d <= 31 ? d : null; }
  if ('inicio' in b) c.inicio = mes(b.inicio);
  if ('fim' in b) c.fim = mes(b.fim);
  if ('renova' in b) c.renova = b.renova === true || b.renova === 'true';
  return c;
}

export default async function handler(req, res) {
  if (!(await liberado(req, res))) return;
  const sql = await db();
  const q = new URL(req.url, 'http://x').searchParams;
  const id = Number(q.get('id'));
  const temId = Number.isInteger(id) && id > 0;
  const b = typeof req.body === 'object' && req.body ? req.body : {};

  if (req.method === 'GET') {
    if (temId) {
      const [cliente] = await sql`SELECT * FROM clientes WHERE id = ${id}`;
      if (!cliente) return res.status(404).json({ erro: 'Esse cliente não existe mais.' });
      const notas = await sql`SELECT id, tipo, texto, criado_em FROM cliente_notas WHERE cliente_id = ${id} ORDER BY criado_em DESC, id DESC`;
      return res.status(200).json({ cliente: saida(cliente), notas });
    }
    const clientes = await sql`
      SELECT c.*, n.texto AS ultima_nota, n.criado_em AS ultima_nota_em,
             (SELECT count(*)::int FROM cliente_notas x WHERE x.cliente_id = c.id AND x.tipo = 'nota') AS notas
      FROM clientes c
      LEFT JOIN LATERAL (SELECT texto, criado_em FROM cliente_notas WHERE cliente_id = c.id AND tipo = 'nota' ORDER BY criado_em DESC, id DESC LIMIT 1) n ON true
      ORDER BY c.ordem, c.id`;
    return res.status(200).json({ clientes: clientes.map(saida), status: STATUS });
  }

  if (req.method === 'POST' && temId && q.get('acao') === 'nota') {
    const texto = limpa(b.texto, 2000);
    if (!texto) return res.status(400).json({ erro: 'Escreva alguma coisa na observação.' });
    const [nota] = await sql`
      WITH nova AS (INSERT INTO cliente_notas (cliente_id, texto) VALUES (${id}, ${texto}) RETURNING *),
           toca AS (UPDATE clientes SET atualizado_em = now() WHERE id = ${id})
      SELECT id, tipo, texto, criado_em FROM nova`;
    return res.status(200).json({ nota });
  }

  if (req.method === 'POST') {
    const c = campos(b);
    if (!c.nome) return res.status(400).json({ erro: 'Dê um nome para o cliente.' });
    const status = c.status || 'a-contatar';
    const [{ max }] = await sql`SELECT coalesce(max(ordem), 0) AS max FROM clientes WHERE status = ${status}`;
    const [cliente] = await sql`
      INSERT INTO clientes (nome, status, ordem, fechado_em) VALUES (${c.nome}, ${status}, ${max + 1}, ${status === 'fechado' ? new Date().toISOString() : null}) RETURNING *`;
    return res.status(201).json({ cliente: saida(cliente) });
  }

  if (req.method === 'PATCH' && temId) {
    const c = campos(b);
    if ('nome' in c && !c.nome) return res.status(400).json({ erro: 'O cliente precisa de um nome.' });
    const chaves = Object.keys(c);
    if (!chaves.length) return res.status(400).json({ erro: 'Nada para mudar.' });
    const [antes] = await sql`SELECT status FROM clientes WHERE id = ${id}`;
    if (!antes) return res.status(404).json({ erro: 'Esse cliente não existe mais.' });
    // só mexer na ordem (arrastar dentro da mesma coluna) não conta como atualização
    const conta = chaves.some(k => k !== 'ordem');
    const sets = chaves.map((k, i) => `"${k}" = $${i + 1}`);
    if (conta) sets.push('atualizado_em = now()');
    // fechou: guarda a data (é ela que conta no Financeiro); saiu de fechado: limpa
    if (c.status && c.status !== antes.status) sets.push(c.status === 'fechado' ? 'fechado_em = now()' : 'fechado_em = NULL');
    const valores = chaves.map(k => c[k]);
    const [cliente] = await sql.query(`UPDATE clientes SET ${sets.join(', ')} WHERE id = $${valores.length + 1} RETURNING *`, [...valores, id]);
    if (c.status && c.status !== antes.status) {
      await sql`INSERT INTO cliente_notas (cliente_id, tipo, texto) VALUES (${id}, 'status', ${`${STATUS[antes.status] || antes.status} → ${STATUS[c.status]}`})`;
    }
    return res.status(200).json({ cliente: saida(cliente) });
  }

  if (req.method === 'DELETE') {
    const nota = Number(q.get('nota'));
    if (Number.isInteger(nota) && nota > 0) {
      const [x] = await sql`DELETE FROM cliente_notas WHERE id = ${nota} AND tipo = 'nota' RETURNING id`;
      return x ? res.status(200).json({ ok: true }) : res.status(404).json({ erro: 'Essa observação já não existe.' });
    }
    if (!temId) return res.status(400).json({ erro: 'Cliente inválido.' });
    const [x] = await sql`DELETE FROM clientes WHERE id = ${id} RETURNING id, nome`;
    return x ? res.status(200).json({ ok: true, apagado: x }) : res.status(404).json({ erro: 'Esse cliente já não existe.' });
  }

  return res.status(405).json({ erro: 'Método não permitido.' });
}
