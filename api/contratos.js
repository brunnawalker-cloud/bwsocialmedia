// Aba Contratos do /admin. Só responde com a senha do painel (EQUIPE_SENHA).
//   GET                              → modelos + contratos (sem selfie e assinatura)
//   GET    ?id=1                     → um contrato completo (com a prova da assinatura)
//   POST   ?acao=modelo { id?, nome, texto, campos_pessoa } → cria ou salva um modelo
//   DELETE ?modelo=1                                 → exclui um modelo
//   POST   ?acao=enviar { modelo_id, titulo, nome, email, campos, cliente_id? } → cria o contrato e manda o e-mail
//   POST   ?acao=reenviar&id=1 { texto }            → nova versão depois de pedido de alteração
//   POST   ?acao=cancelar&id=1  ·  DELETE ?id=1
import { liberado } from './_senha.js';
import { db } from './_db.js';
import { LIMITE, camposDe, padroes, ehQuantidade, preenche, soDoTexto, limpa, emailOk, novoCodigo, evento, linkDo, enviaEmailContrato } from './_contrato.js';

export default async function handler(req, res) {
  if (!(await liberado(req, res))) return;
  const sql = await db();
  const q = new URL(req.url, 'http://x').searchParams;
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const id = Number(q.get('id')) || null;
  const acao = q.get('acao');

  if (req.method === 'GET' && id) {
    const [c] = await sql`SELECT * FROM contratos WHERE id = ${id}`;
    return c ? res.status(200).json({ contrato: { ...c, link: linkDo(c.codigo) } }) : res.status(404).json({ erro: 'Contrato não encontrado.' });
  }
  if (req.method === 'GET') {
    const [modelos, contratos] = await Promise.all([
      sql`SELECT id, nome, texto, campos_pessoa, atualizado_em FROM contrato_modelos ORDER BY nome`,
      sql`SELECT id, codigo, modelo_id, cliente_id, titulo, nome, email, status, versao, pedido_revisao, criado_em, visto_em, assinado_em
          FROM contratos ORDER BY criado_em DESC`,
    ]);
    return res.status(200).json({ modelos, contratos: contratos.map(c => ({ ...c, link: linkDo(c.codigo) })) });
  }

  if (req.method === 'POST' && acao === 'modelo') {
    const nome = limpa(b.nome, LIMITE.nome), texto = limpa(b.texto, LIMITE.texto);
    if (nome.length < 2) return res.status(400).json({ erro: 'Dê um nome para o modelo.', campo: 'nome' });
    if (texto.length < 20) return res.status(400).json({ erro: 'Escreva o texto do contrato.', campo: 'texto' });
    const pessoa = JSON.stringify(soDoTexto(b.campos_pessoa, texto));
    const [m] = b.id
      ? await sql`UPDATE contrato_modelos SET nome = ${nome}, texto = ${texto}, campos_pessoa = ${pessoa}, atualizado_em = now() WHERE id = ${Number(b.id)} RETURNING id, nome, texto, campos_pessoa, atualizado_em`
      : await sql`INSERT INTO contrato_modelos (nome, texto, campos_pessoa) VALUES (${nome}, ${texto}, ${pessoa}) RETURNING id, nome, texto, campos_pessoa, atualizado_em`;
    return m ? res.status(200).json({ modelo: m }) : res.status(404).json({ erro: 'Modelo não encontrado.' });
  }
  if (req.method === 'DELETE' && q.get('modelo')) {
    await sql`DELETE FROM contrato_modelos WHERE id = ${Number(q.get('modelo'))}`;
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST' && acao === 'enviar') {
    const [modelo] = await sql`SELECT id, texto, campos_pessoa FROM contrato_modelos WHERE id = ${Number(b.modelo_id) || 0}`;
    if (!modelo) return res.status(400).json({ erro: 'Escolha um modelo.' });
    const nome = limpa(b.nome, LIMITE.nome), email = limpa(b.email, 160).toLowerCase(), titulo = limpa(b.titulo, LIMITE.titulo);
    if (nome.length < 3) return res.status(400).json({ erro: 'Coloque o nome de quem vai assinar.', campo: 'nome' });
    if (!emailOk(email)) return res.status(400).json({ erro: 'Esse e-mail não parece certo.', campo: 'email' });
    if (titulo.length < 2) return res.status(400).json({ erro: 'Dê um título para o contrato.', campo: 'titulo' });
    const campos = {}, pessoa = soDoTexto(modelo.campos_pessoa, modelo.texto), pad = padroes(modelo.texto);
    for (const c of camposDe(modelo.texto).filter(c => !pessoa.includes(c))) {
      const v = limpa(String(b.campos?.[c] ?? ''), LIMITE.campo);
      if (!v) return res.status(400).json({ erro: `Preencha o campo "${c}".`, campo: c });
      if (ehQuantidade(pad[c]) && !(/^\d{1,2}$/.test(v) && Number(v) <= 60)) return res.status(400).json({ erro: `"${c}" precisa ser um número de 0 a 60.`, campo: c });
      campos[c] = v;
    }
    const clienteId = Number(b.cliente_id) || null;
    const codigo = novoCodigo();
    const [c] = await sql`
      INSERT INTO contratos (codigo, modelo_id, cliente_id, titulo, texto, campos, campos_pessoa, nome, email, historico)
      VALUES (${codigo}, ${modelo.id}, ${clienteId}, ${titulo}, ${preenche(modelo.texto, campos, pessoa)}, ${JSON.stringify(campos)}, ${JSON.stringify(pessoa)}, ${nome}, ${email}, ${evento('enviado', `Para ${email}`)})
      RETURNING id`;
    if (clienteId) await sql`INSERT INTO cliente_notas (cliente_id, tipo, texto) SELECT ${clienteId}, 'status', ${`Contrato enviado: ${titulo}`} WHERE EXISTS (SELECT 1 FROM clientes WHERE id = ${clienteId})`;
    const mail = await enviaEmailContrato({ para: email, tipo: 'novo', nome, titulo, codigo });
    if (!mail.enviado) await sql`UPDATE contratos SET historico = historico || ${evento('email-falhou', mail.motivo)}::jsonb WHERE id = ${c.id}`;
    return res.status(201).json({ id: c.id, link: linkDo(codigo), email: mail.enviado });
  }

  if (req.method === 'POST' && acao === 'reenviar' && id) {
    const texto = limpa(b.texto, LIMITE.texto);
    if (texto.length < 20) return res.status(400).json({ erro: 'O texto do contrato ficou vazio.' });
    const [c] = await sql`
      UPDATE contratos SET texto = ${texto}, campos_pessoa = (SELECT coalesce(jsonb_agg(c), '[]') FROM jsonb_array_elements_text(campos_pessoa) c WHERE position('{{' || c || '}}' IN ${texto}) > 0),
             versao = versao + 1, status = 'enviado', pedido_revisao = NULL, visto_em = NULL,
             historico = historico || ${evento('nova-versao')}::jsonb
      WHERE id = ${id} AND status NOT IN ('assinado', 'cancelado') RETURNING id, codigo, nome, email, titulo, versao`;
    if (!c) return res.status(409).json({ erro: 'Esse contrato já foi assinado ou cancelado.' });
    const mail = await enviaEmailContrato({ para: c.email, tipo: 'versao', nome: c.nome, titulo: c.titulo, codigo: c.codigo });
    if (!mail.enviado) await sql`UPDATE contratos SET historico = historico || ${evento('email-falhou', mail.motivo)}::jsonb WHERE id = ${id}`;
    return res.status(200).json({ ok: true, versao: c.versao, link: linkDo(c.codigo), email: mail.enviado });
  }

  if (req.method === 'POST' && acao === 'cancelar' && id) {
    const [c] = await sql`UPDATE contratos SET status = 'cancelado', historico = historico || ${evento('cancelado')}::jsonb
                          WHERE id = ${id} AND status <> 'assinado' RETURNING id`;
    return c ? res.status(200).json({ ok: true }) : res.status(409).json({ erro: 'Contrato assinado não pode ser cancelado.' });
  }
  if (req.method === 'DELETE' && id) {
    await sql`DELETE FROM contratos WHERE id = ${id}`;
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ erro: 'Ação inválida.' });
}
