// Página pública do contrato (/contrato?c=CODIGO): quem recebeu lê, pede alteração ou assina.
//   GET  ?c=...                                   → o contrato (marca como aberto na primeira vez)
//   POST ?c=... { acao: 'revisao', mensagem }     → pede alteração
//   POST ?c=... { acao: 'assinar', versao, nome, cpf, selfie, assinatura, aceite, respostas } → assina
import { db } from './_db.js';
import { LIMITE, limpa, preenche, soDoTexto, cpfOk, cpfMascarado, codigoVerificacao, evento, enviaEmailContrato } from './_contrato.js';

const IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const codigo = new URL(req.url, 'http://x').searchParams.get('c') || '';
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(codigo)) return res.status(400).json({ erro: 'Link incompleto. Abra de novo pelo link que você recebeu.' });
  if (!process.env.DATABASE_URL) return res.status(503).json({ erro: 'Indisponível agora. Tente de novo em instantes.' });
  const sql = await db();
  const [c] = await sql`SELECT * FROM contratos WHERE codigo = ${codigo}`;
  if (!c) return res.status(404).json({ erro: 'Não encontrei esse contrato. Confira o link que você recebeu.' });

  if (req.method === 'GET') {
    if (c.status === 'enviado') {
      await sql`UPDATE contratos SET status = 'visto', visto_em = now(), historico = historico || ${evento('aberto')}::jsonb WHERE id = ${c.id} AND status = 'enviado'`;
      c.status = 'visto';
    }
    const assinado = c.status === 'assinado';
    return res.status(200).json({
      titulo: c.titulo, nome: c.nome, email: c.email, texto: c.texto, status: c.status, versao: c.versao,
      campos_pessoa: assinado ? [] : soDoTexto(c.campos_pessoa, c.texto),
      pedido_revisao: c.pedido_revisao,
      ...(assinado ? { assinado_em: c.assinado_em, assinante_nome: c.assinante_nome, cpf: cpfMascarado(c.cpf), selfie: c.selfie, assinatura: c.assinatura, hash: c.hash } : {}),
    });
  }
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  if (c.status === 'assinado') return res.status(409).json({ erro: 'Esse contrato já está assinado.' });
  if (c.status === 'cancelado') return res.status(409).json({ erro: 'Esse contrato foi cancelado.' });

  if (b.acao === 'revisao') {
    const msg = limpa(b.mensagem, LIMITE.revisao);
    if (msg.length < 5) return res.status(400).json({ erro: 'Conte o que você quer mudar.', campo: 'mensagem' });
    await sql`UPDATE contratos SET status = 'revisao', pedido_revisao = ${msg}, historico = historico || ${evento('revisao', msg)}::jsonb WHERE id = ${c.id}`;
    return res.status(200).json({ ok: true });
  }

  if (b.acao === 'assinar') {
    if (Number(b.versao) !== c.versao) return res.status(409).json({ erro: 'O contrato foi atualizado enquanto você lia. Recarregue a página para ver a versão nova.' });
    const nome = limpa(b.nome, LIMITE.nome), cpf = String(b.cpf || '').replace(/\D/g, '');
    if (nome.length < 5 || !nome.includes(' ')) return res.status(400).json({ erro: 'Escreva seu nome completo.', campo: 'nome' });
    if (!cpfOk(cpf)) return res.status(400).json({ erro: 'Esse CPF não parece certo.', campo: 'cpf' });
    if (!IMAGEM.test(b.selfie || '') || b.selfie.length > LIMITE.imagem) return res.status(400).json({ erro: 'Tire a selfie de novo.', campo: 'selfie' });
    if (!IMAGEM.test(b.assinatura || '') || b.assinatura.length > LIMITE.imagem) return res.status(400).json({ erro: 'Faça sua assinatura de novo.', campo: 'assinatura' });
    if (b.aceite !== true) return res.status(400).json({ erro: 'Para assinar, confirme que leu e concorda.', campo: 'aceite' });
    const pessoa = soDoTexto(c.campos_pessoa, c.texto), respostas = {};
    for (const campo of pessoa) {
      const v = limpa(b.respostas?.[campo], LIMITE.campo);
      if (!v) return res.status(400).json({ erro: `Preencha "${campo}".`, campo });
      respostas[campo] = v;
    }
    const texto = preenche(c.texto, respostas);
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
    const aparelho = limpa(req.headers['user-agent'], 300) || null;
    const em = new Date().toISOString();
    const hash = codigoVerificacao([texto, c.versao, nome, cpf, em, ip, b.selfie, b.assinatura]);
    const [ok] = await sql`
      UPDATE contratos SET status = 'assinado', texto = ${texto}, respostas = ${JSON.stringify(respostas)}, assinado_em = ${em}, assinante_nome = ${nome}, cpf = ${cpf}, selfie = ${b.selfie},
             assinatura = ${b.assinatura}, hash = ${hash}, ip = ${ip}, aparelho = ${aparelho}, pedido_revisao = NULL,
             historico = historico || ${evento('assinado', `${nome} · CPF ${cpfMascarado(cpf)}`)}::jsonb
      WHERE id = ${c.id} AND status NOT IN ('assinado', 'cancelado') AND versao = ${c.versao} RETURNING id`;
    if (!ok) return res.status(409).json({ erro: 'Não deu para assinar agora. Recarregue a página.' });
    if (c.cliente_id) await sql`INSERT INTO cliente_notas (cliente_id, tipo, texto) SELECT ${c.cliente_id}, 'status', ${`Contrato assinado: ${c.titulo}`} WHERE EXISTS (SELECT 1 FROM clientes WHERE id = ${c.cliente_id})`;
    await enviaEmailContrato({ para: c.email, tipo: 'assinado', nome, titulo: c.titulo, codigo });
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ erro: 'Ação inválida.' });
}
