// Painel da equipe (/equipe). Senha das funcionárias (FUNCIONARIAS_SENHA) ou a do painel da Brunna (EQUIPE_SENHA).
// A equipe não vê valores nem contratos: só os clientes atuais, o quadro da Brunna e os conteúdos de cada um.
//   GET                                   → { papel, etapas, pessoas, clientes, conteudos, chamados_abertos }
//   POST   ?acao=pessoa { nome }          → cadastra uma funcionária
//   DELETE ?pessoa=1                      → tira da lista (só a Brunna)
//   PATCH  ?pessoa=1 { telefone, formatos } → WhatsApp e formatos que a pessoa faz (só a Brunna)
//   POST   { cliente_id, titulo, ... }    → novo conteúdo (cliente_id null = quadro da Brunna)
//   POST   ?acao=importar { cliente_id, itens, por, origem } → conteúdos do cronograma (PDF, print ou digitado); pula os repetidos
//   PATCH  ?id=1 { campos, por }          → muda o conteúdo; mudar o status entra no histórico
//   DELETE ?id=1                          → exclui o conteúdo
//   POST   ?acao=link&cliente=1           → cria o link de aprovação do cliente (só a Brunna)
//   POST   ?acao=pendencias { itens:[{ texto, cliente_id, responsavel, prazo, feito }], origem, por }
//                                         → pendências (checklist); repetida aberta não duplica, e "feito" marca a que já existe
//   PATCH  ?pendencia=1 { feito, texto, prazo, responsavel, cliente_id, por } → muda/ticka a pendência
//   DELETE ?pendencia=1                   → tira a pendência
//   PATCH  ?cliente=1 { drive_url }       → link do Drive do cliente (só a Brunna)
//   POST   ?acao=drive { url }            → link do Drive da agência (só a Brunna)
//   POST   ?acao=pontos { pessoa_id, mes, pontos, nota } → nota do mês de cada pessoa (só a Brunna)
import { randomBytes } from 'node:crypto';
import { papelEquipe } from './_senha.js';
import { db } from './_db.js';

export const ETAPAS = { pendente: 'Pendente', producao: 'Em produção', aprovacao: 'Em aprovação', ajuste: 'Ajuste', aprovado: 'Aprovado', programado: 'Programado' };
const TEXTO = { titulo: 200, hora: 10, formato: 40, modelo: 60, intencao: 80, roteiro: 8000, legenda: 4000, gravacao: 3000, responsavel: 60, ajuste: 1500 };
const TIPOS_LINK = ['drive', 'arte', 'referencia', 'outro'];
const FORMATOS = ['video', 'carrossel', 'estatico', 'stories'];

const limpa = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max) : '') || null;
const data = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T12:00:00Z')) ? v : null);
const link = v => { const s = limpa(v, 600); return s && /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : null; };
const quem = v => limpa(v, 60) || 'Alguém da equipe';
const evento = (por, texto) => JSON.stringify([{ em: new Date().toISOString(), por, texto }]);
const links = v => (Array.isArray(v) ? v : []).slice(0, 20)
  .map(l => ({ tipo: TIPOS_LINK.includes(l?.tipo) ? l.tipo : 'outro', url: link(l?.url), nome: limpa(l?.nome, 80) }))
  .filter(l => l.url);

// só os campos conhecidos, já limpos
function campos(b) {
  const c = {};
  for (const [k, max] of Object.entries(TEXTO)) if (k in b) c[k] = limpa(b[k], max);
  if ('data' in b) c.data = data(b.data);
  if ('video_url' in b) c.video_url = link(b.video_url);
  if ('links' in b) c.links = JSON.stringify(links(b.links));
  return c;
}

// Regras de quem muda o status. A Brunna pode tudo; no quadro da Brunna (sem cliente) a equipe também pode tudo.
// Nos quadros dos clientes, mandar para o cliente e aprovar é com a Brunna (ou com o cliente pelo link).
function bloqueio(papel, atual, nova, comCliente) {
  if (papel === 'dona' || atual.cliente_id === null) return null;
  if (atual.etapa === 'aprovacao' && atual.com_cliente) return 'Esse conteúdo está com o cliente. Só a Brunna mexe agora.';
  if (comCliente) return 'Mandar para o cliente é com a Brunna.';
  if (nova === 'aprovado') return 'Aprovar é com a Brunna ou com o cliente pelo link.';
  if (nova === 'programado' && atual.etapa !== 'aprovado') return 'Só dá para programar depois de aprovado.';
  if (['aprovado', 'programado'].includes(atual.etapa) && nova !== 'programado') return 'Depois de aprovado, só a Brunna volta o conteúdo.';
  return null;
}

const PEND = `id, texto, cliente_id, responsavel, to_char(prazo, 'YYYY-MM-DD') AS prazo, feito, feito_por, feito_em, origem, criado_por, criado_em`;
const SAIDA = `c.id, c.cliente_id, to_char(c.data, 'YYYY-MM-DD') AS data, c.hora, c.formato, c.modelo, c.titulo, c.intencao, c.roteiro, c.legenda,
  c.gravacao, c.etapa, c.com_cliente, c.ordem, c.responsavel, c.video_url, c.links, c.ajuste, c.ajuste_por, c.origem, c.historico, c.atualizado_em,
  c.roteiro_ok IS NOT NULL AS roteiro_ok`;

export default async function handler(req, res) {
  const papel = await papelEquipe(req, res); if (!papel) return;
  const sql = await db();
  const { id, acao, pessoa, cliente, pendencia } = req.query;
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b && typeof b === 'object' ? b : {};

  // cliente do conteúdo: null = quadro da Brunna; senão precisa ser cliente atual
  const alvo = async cid => {
    if (cid === null || cid === undefined || cid === '' || cid === 'brunna') return { ok: true, id: null };
    const ok = (await sql`SELECT 1 FROM clientes WHERE id = ${Number(cid)} AND status = 'fechado'`).length > 0;
    return { ok, id: Number(cid) };
  };

  try {
    if (req.method === 'GET') {
      const [pessoas, clientes, conteudos, chamados, pendencias, pontos, drive] = await Promise.all([
        sql`SELECT id, nome, telefone, formatos FROM equipe_pessoas WHERE ativo ORDER BY nome`,
        sql`SELECT id, nome, instagram, nicho, tipo, logo, telefone, contato, aprovacao_codigo, drive_url FROM clientes WHERE status = 'fechado' AND (fim IS NULL OR fim >= date_trunc('month', now())) ORDER BY nome`,
        sql.query(`SELECT ${SAIDA} FROM conteudos c LEFT JOIN clientes k ON k.id = c.cliente_id
                   WHERE (c.cliente_id IS NULL OR k.status = 'fechado') AND (c.data IS NULL OR c.data >= now() - interval '120 days' OR c.etapa <> 'programado')
                   ORDER BY c.data NULLS LAST, c.hora NULLS LAST, c.id`),
        papel === 'dona' ? sql`SELECT count(*)::int AS n FROM chamados WHERE NOT resolvido` : [{ n: 0 }],
        sql.query(`SELECT ${PEND} FROM pendencias WHERE NOT feito OR feito_em > now() - interval '14 days' ORDER BY feito, prazo NULLS LAST, id`),
        // rendimento e Drive da agência: só a Brunna vê
        papel === 'dona' ? sql`SELECT pessoa_id, mes, pontos::float AS pontos, nota FROM equipe_pontos WHERE mes >= to_char(now() - interval '13 months', 'YYYY-MM')` : [],
        papel === 'dona' ? sql`SELECT dados->>'url' AS url FROM plano WHERE chave = 'drive_agencia'` : [],
      ]);
      // o WhatsApp da equipe só aparece para a Brunna
      if (papel !== 'dona') pessoas.forEach(p => { p.telefone = null; });
      return res.status(200).json({ papel, etapas: ETAPAS, pessoas, clientes, conteudos, pendencias, pontos, drive_agencia: drive[0]?.url || null, chamados_abertos: chamados[0].n });
    }

    if (req.method === 'POST' && acao === 'pessoa') {
      const nome = limpa(b.nome, 60);
      if (!nome || nome.length < 2) return res.status(400).json({ erro: 'Escreva o nome.' });
      const [p] = await sql`INSERT INTO equipe_pessoas (nome) VALUES (${nome}) ON CONFLICT (nome) DO UPDATE SET ativo = true RETURNING id, nome, telefone, formatos`;
      return res.status(200).json({ pessoa: p });
    }
    if (req.method === 'PATCH' && pessoa) {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna muda os dados da equipe.' });
      const tel = String(b.telefone || '').replace(/\D/g, '').slice(0, 15);
      if (tel && tel.length < 10) return res.status(400).json({ erro: 'Confira o WhatsApp: precisa do DDD.' });
      const formatos = (Array.isArray(b.formatos) ? b.formatos : []).filter(f => FORMATOS.includes(f));
      const [p] = await sql`UPDATE equipe_pessoas SET telefone = ${tel || null}, formatos = ${JSON.stringify([...new Set(formatos)])}::jsonb
                            WHERE id = ${Number(pessoa)} RETURNING id, nome, telefone, formatos`;
      if (!p) return res.status(404).json({ erro: 'Pessoa não encontrada.' });
      return res.status(200).json({ pessoa: p });
    }
    if (req.method === 'DELETE' && pessoa) {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna tira alguém da equipe.' });
      await sql`UPDATE equipe_pessoas SET ativo = false WHERE id = ${Number(pessoa)}`;
      return res.status(200).json({ ok: true });
    }

    // Drive: de cada cliente (botão no quadro dele) e da agência (quadro da Brunna e /admin)
    if (req.method === 'PATCH' && cliente) {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna muda o link do Drive.' });
      const url = b.drive_url ? link(b.drive_url) : null;
      if (b.drive_url && !url) return res.status(400).json({ erro: 'Cole o link completo do Drive (começa com https://).' });
      const [c] = await sql`UPDATE clientes SET drive_url = ${url} WHERE id = ${Number(cliente)} RETURNING id, drive_url`;
      if (!c) return res.status(404).json({ erro: 'Cliente não encontrado.' });
      return res.status(200).json({ cliente: c });
    }
    if (req.method === 'POST' && acao === 'drive') {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna muda o link do Drive.' });
      const url = b.url ? link(b.url) : null;
      if (b.url && !url) return res.status(400).json({ erro: 'Cole o link completo do Drive (começa com https://).' });
      await sql`INSERT INTO plano (chave, dados) VALUES ('drive_agencia', ${JSON.stringify({ url })}::jsonb)
                ON CONFLICT (chave) DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = now()`;
      return res.status(200).json({ url });
    }

    // rendimento: nota do mês de cada pessoa (0 a 10, vazio tira a nota)
    if (req.method === 'POST' && acao === 'pontos') {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna dá a nota.' });
      const mes = typeof b.mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : null;
      if (!mes) return res.status(400).json({ erro: 'Mês inválido.' });
      const n = b.pontos === null || b.pontos === undefined || b.pontos === '' ? null : Number(b.pontos);
      if (n !== null && !(n >= 0 && n <= 10)) return res.status(400).json({ erro: 'A nota vai de 0 a 10.' });
      const pid = Number(b.pessoa_id);
      if (!(await sql`SELECT 1 FROM equipe_pessoas WHERE id = ${pid}`).length) return res.status(404).json({ erro: 'Pessoa não encontrada.' });
      const [p] = await sql`INSERT INTO equipe_pontos (pessoa_id, mes, pontos, nota) VALUES (${pid}, ${mes}, ${n === null ? null : Math.round(n * 10) / 10}, ${limpa(b.nota, 1000)})
        ON CONFLICT (pessoa_id, mes) DO UPDATE SET pontos = EXCLUDED.pontos, nota = EXCLUDED.nota, atualizado_em = now()
        RETURNING pessoa_id, mes, pontos::float AS pontos, nota`;
      return res.status(200).json({ ponto: p });
    }

    if (req.method === 'POST' && acao === 'link') {
      if (papel !== 'dona') return res.status(403).json({ erro: 'Só a Brunna cria o link de aprovação.' });
      const codigo = randomBytes(15).toString('base64url');
      const [c] = await sql`UPDATE clientes SET aprovacao_codigo = coalesce(aprovacao_codigo, ${codigo}) WHERE id = ${Number(cliente)} RETURNING aprovacao_codigo`;
      if (!c) return res.status(404).json({ erro: 'Cliente não encontrado.' });
      return res.status(200).json({ codigo: c.aprovacao_codigo });
    }

    // ——— pendências (checklist da aba Pendências) ———
    if (req.method === 'POST' && acao === 'pendencias') {
      const por = quem(b.por), origem = ['manual', 'texto', 'imagem', 'audio'].includes(b.origem) ? b.origem : 'manual';
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 200)
        .map(i => ({ texto: limpa(i?.texto, 500), cliente_id: i?.cliente_id ?? null, responsavel: limpa(i?.responsavel, 60), prazo: data(i?.prazo), feito: i?.feito === true }))
        .filter(i => i.texto);
      if (!itens.length) return res.status(400).json({ erro: 'Escreva a pendência.' });
      const abertas = await sql`SELECT id, lower(texto) AS t, cliente_id FROM pendencias WHERE NOT feito`;
      const chave = (t, c) => `${c ?? 'b'}|${t.toLowerCase()}`;
      const mapa = new Map(abertas.map(a => [chave(a.t, a.cliente_id), a.id]));
      const criadas = []; let feitas = 0, repetidas = 0;
      for (const i of itens) {
        const a = await alvo(i.cliente_id); if (!a.ok) a.id = null;
        const ja = mapa.get(chave(i.texto, a.id));
        if (ja) {
          if (i.feito) { await sql`UPDATE pendencias SET feito = true, feito_por = ${por}, feito_em = now() WHERE id = ${ja} AND NOT feito`; feitas++; }
          else repetidas++;
          continue;
        }
        const [n] = await sql.query(`INSERT INTO pendencias (texto, cliente_id, responsavel, prazo, feito, feito_por, feito_em, origem, criado_por)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${PEND}`,
          [i.texto, a.id, i.responsavel, i.prazo, i.feito, i.feito ? por : null, i.feito ? new Date().toISOString() : null, origem, por]);
        mapa.set(chave(i.texto, a.id), n.id); criadas.push(n);
      }
      return res.status(200).json({ criadas, novas: criadas.length, feitas, repetidas });
    }
    if (req.method === 'PATCH' && pendencia) {
      const c = {}, por = quem(b.por);
      if ('texto' in b) { c.texto = limpa(b.texto, 500); if (!c.texto) return res.status(400).json({ erro: 'A pendência precisa de um texto.' }); }
      if ('prazo' in b) c.prazo = data(b.prazo);
      if ('responsavel' in b) c.responsavel = limpa(b.responsavel, 60);
      if ('cliente_id' in b) { const a = await alvo(b.cliente_id); if (!a.ok) return res.status(400).json({ erro: 'Cliente não encontrado.' }); c.cliente_id = a.id; }
      if ('feito' in b) { c.feito = b.feito === true; c.feito_por = c.feito ? por : null; c.feito_em = c.feito ? new Date().toISOString() : null; }
      const chaves = Object.keys(c);
      if (!chaves.length) return res.status(400).json({ erro: 'Nada para mudar.' });
      const [p] = await sql.query(`UPDATE pendencias SET ${chaves.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING ${PEND}`, [Number(pendencia), ...chaves.map(k => c[k])]);
      if (!p) return res.status(404).json({ erro: 'Pendência não encontrada.' });
      return res.status(200).json({ pendencia: p });
    }
    if (req.method === 'DELETE' && pendencia) {
      await sql`DELETE FROM pendencias WHERE id = ${Number(pendencia)}`;
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'POST' && acao === 'importar') {
      const a = await alvo(b.cliente_id);
      if (!a.ok) return res.status(400).json({ erro: 'Escolha um cliente atual (ou o quadro da Brunna).' });
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 150).map(campos).filter(i => i.titulo);
      if (!itens.length) return res.status(400).json({ erro: 'Nenhum conteúdo para trazer. Confira se os títulos estão preenchidos.' });
      const origem = ['pdf', 'imagem', 'texto', 'audio'].includes(b.origem) ? b.origem : 'pdf';
      const nomeOrigem = { pdf: 'do PDF', imagem: 'do print', texto: 'digitado', audio: 'do áudio' }[origem];
      const por = quem(b.por), lote = new Date().toISOString();
      const existentes = a.id === null
        ? await sql`SELECT to_char(data, 'YYYY-MM-DD') AS data, lower(titulo) AS titulo FROM conteudos WHERE cliente_id IS NULL`
        : await sql`SELECT to_char(data, 'YYYY-MM-DD') AS data, lower(titulo) AS titulo FROM conteudos WHERE cliente_id = ${a.id}`;
      const ja = new Set(existentes.map(e => `${e.data}|${e.titulo}`));
      let novos = 0, semData = 0;
      for (const i of itens) {
        const k = `${i.data ?? null}|${i.titulo.toLowerCase()}`;
        if (ja.has(k)) continue;
        ja.add(k);
        await sql`INSERT INTO conteudos (cliente_id, data, hora, formato, modelo, titulo, intencao, roteiro, legenda, gravacao, links, origem, lote, historico)
                  VALUES (${a.id}, ${i.data ?? null}, ${i.hora ?? null}, ${i.formato ?? null}, ${i.modelo ?? null}, ${i.titulo}, ${i.intencao ?? null},
                          ${i.roteiro ?? null}, ${i.legenda ?? null}, ${i.gravacao ?? null}, ${i.links ?? '[]'}::jsonb, ${origem}, ${lote},
                          ${evento(por, `Veio do cronograma ${nomeOrigem}${i.data ? '' : ' · data a confirmar'}`)}::jsonb)`;
        novos++; if (!i.data) semData++;
      }
      return res.status(200).json({ novos, repetidos: itens.length - novos, sem_data: semData });
    }

    if (req.method === 'POST') {
      const a = await alvo(b.cliente_id);
      if (!a.ok) return res.status(400).json({ erro: 'Escolha um cliente atual (ou o quadro da Brunna).' });
      const c = campos(b);
      if (!c.titulo) return res.status(400).json({ erro: 'Dê um nome para o conteúdo.' });
      const [n] = await sql`INSERT INTO conteudos (cliente_id, data, hora, formato, titulo, historico)
        VALUES (${a.id}, ${c.data ?? null}, ${c.hora ?? null}, ${c.formato ?? null}, ${c.titulo}, ${evento(quem(b.por), 'Criou o conteúdo')}::jsonb) RETURNING id`;
      const [conteudo] = await sql.query(`SELECT ${SAIDA} FROM conteudos c WHERE c.id = $1`, [n.id]);
      return res.status(200).json({ conteudo });
    }

    if (req.method === 'PATCH' && id) {
      const [atual] = await sql`SELECT etapa, com_cliente, cliente_id FROM conteudos WHERE id = ${Number(id)}`;
      if (!atual) return res.status(404).json({ erro: 'Conteúdo não encontrado.' });
      const c = campos(b), por = quem(b.por), eventos = [];
      const nova = b.etapa || atual.etapa;
      const comCliente = nova === 'aprovacao' && b.com_cliente === true && atual.cliente_id !== null;
      const mudou = nova !== atual.etapa || (nova === 'aprovacao' && 'com_cliente' in b && comCliente !== atual.com_cliente);
      if (mudou) {
        if (!ETAPAS[nova]) return res.status(400).json({ erro: 'Status desconhecido.' });
        const erro = bloqueio(papel, atual, nova, comCliente);
        if (erro) return res.status(403).json({ erro });
        c.etapa = nova; c.com_cliente = comCliente;
        if (['aprovacao', 'aprovado', 'programado'].includes(nova) && !('ajuste' in b)) { c.ajuste = null; c.ajuste_por = null; }
        const nome = e => ETAPAS[e] + (e === 'aprovacao' ? (e === nova ? (comCliente ? ' (com o cliente)' : ' (com a Brunna)') : '') : '');
        eventos.push(`${ETAPAS[atual.etapa]} → ${nome(nova)}`);
      } else if (b.etapa && papel !== 'dona' && atual.cliente_id !== null && atual.etapa === 'aprovacao' && atual.com_cliente) {
        return res.status(403).json({ erro: 'Esse conteúdo está com o cliente. Só a Brunna mexe agora.' });
      }
      if (c.ajuste) { c.ajuste_por = por; eventos.push(`Pediu ajuste: ${c.ajuste}`); }
      if ('video_url' in c && c.video_url) eventos.push('Colocou o link do vídeo');
      if ('links' in c) eventos.push('Mudou os links');
      if ('data' in c) eventos.push(c.data ? `Data: ${c.data.split('-').reverse().join('/')}` : 'Data a confirmar');
      if ('ordem' in b && Number.isInteger(b.ordem)) c.ordem = b.ordem;
      const chaves = Object.keys(c);
      if (!chaves.length) return res.status(400).json({ erro: 'Nada para mudar.' });
      const sets = chaves.map((k, i) => `${k} = $${i + 2}${k === 'links' ? '::jsonb' : ''}`).join(', ');
      const hist = eventos.length ? `, historico = historico || $${chaves.length + 2}::jsonb` : '';
      const params = [Number(id), ...chaves.map(k => c[k]), ...(eventos.length ? [JSON.stringify(eventos.map(t => ({ em: new Date().toISOString(), por, texto: t })))] : [])];
      await sql.query(`UPDATE conteudos SET ${sets}${hist}, atualizado_em = now() WHERE id = $1`, params);
      const [conteudo] = await sql.query(`SELECT ${SAIDA} FROM conteudos c WHERE c.id = $1`, [Number(id)]);
      return res.status(200).json({ conteudo });
    }

    if (req.method === 'DELETE' && id) {
      await sql`DELETE FROM conteudos WHERE id = ${Number(id)}`;
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ erro: 'Método não permitido.' });
  } catch (e) {
    console.error('[equipe]', e);
    return res.status(500).json({ erro: 'Não deu agora. Tenta de novo.' });
  }
}
