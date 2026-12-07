// Confere a senha do painel (variável EQUIPE_SENHA na Vercel). Comparação em tempo constante.
import { createHash, timingSafeEqual } from 'node:crypto';

const hash = s => createHash('sha256').update(String(s)).digest();
// tira espaços e quebras de linha das pontas (comuns ao colar a senha na Vercel ou no celular)
const limpa = s => String(s ?? '').normalize('NFC').trim().replace(/^(["'])(.*)\1$/s, '$2').trim(); // também tira aspas coladas junto
export function senhaConfere(enviada, certa) {
  enviada = limpa(enviada); certa = limpa(certa);
  if (!certa || !enviada) return false;
  return timingSafeEqual(hash(enviada), hash(certa));
}
// o navegador manda a senha codificada (assim acento e ç funcionam); senhas antigas sem código continuam valendo
function senhaDoPedido(req) {
  const bruta = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try { return decodeURIComponent(bruta); } catch { return bruta; }
}

// Usado no começo de toda rota do painel. Responde 401 (com atraso, para frear chute) ou 503 e devolve false.
export async function liberado(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!limpa(process.env.EQUIPE_SENHA)) { res.status(503).json({ erro: 'A senha do painel ainda não foi configurada na Vercel (EQUIPE_SENHA).' }); return false; }
  const enviada = senhaDoPedido(req);
  if (!senhaConfere(enviada, process.env.EQUIPE_SENHA)) {
    await new Promise(r => setTimeout(r, 1000));
    res.status(401).json({ erro: 'Senha incorreta.' });
    return false;
  }
  if (!process.env.DATABASE_URL) { res.status(503).json({ erro: 'Banco de dados não configurado.' }); return false; }
  return true;
}

// aceita também o nome no plural (FUNCIONARIAS_SENHAS), como foi criado na Vercel
const senhaDaEquipe = () => process.env.FUNCIONARIAS_SENHA || process.env.FUNCIONARIAS_SENHAS;

// Painel da equipe (/equipe): entra com a senha das funcionárias (FUNCIONARIAS_SENHA) ou com a do painel da Brunna.
// Devolve 'dona' (Brunna: aprova e gera link do cliente), 'equipe' ou false (já respondeu o erro).
export async function papelEquipe(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const enviada = senhaDoPedido(req);
  const papel = senhaConfere(enviada, process.env.EQUIPE_SENHA) ? 'dona' : senhaConfere(enviada, senhaDaEquipe()) ? 'equipe' : null;
  if (!papel) {
    if (!senhaDaEquipe() && !process.env.EQUIPE_SENHA) { res.status(503).json({ erro: 'A senha da equipe ainda não foi configurada na Vercel (FUNCIONARIAS_SENHA).' }); return false; }
    await new Promise(r => setTimeout(r, 1000));
    res.status(401).json({ erro: 'Senha incorreta.' });
    return false;
  }
  if (!process.env.DATABASE_URL) { res.status(503).json({ erro: 'Banco de dados não configurado.' }); return false; }
  return papel;
}

// Mesmo teste do papelEquipe, sem responder nada: devolve 'dona', 'equipe' ou null (usado pelo suporte)
export function papelDoPedido(req) {
  const enviada = senhaDoPedido(req);
  return senhaConfere(enviada, process.env.EQUIPE_SENHA) ? 'dona' : senhaConfere(enviada, senhaDaEquipe()) ? 'equipe' : null;
}
