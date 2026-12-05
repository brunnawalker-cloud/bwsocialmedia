// Confere a senha do painel (variável EQUIPE_SENHA na Vercel). Comparação em tempo constante.
import { createHash, timingSafeEqual } from 'node:crypto';

const hash = s => createHash('sha256').update(String(s)).digest();
export function senhaConfere(enviada, certa) {
  if (!certa || !enviada) return false;
  return timingSafeEqual(hash(enviada), hash(certa));
}

// Usado no começo de toda rota do painel. Responde 401 (com atraso, para frear chute) ou 503 e devolve false.
export async function liberado(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!process.env.EQUIPE_SENHA) { res.status(503).json({ erro: 'A senha do painel ainda não foi configurada na Vercel (EQUIPE_SENHA).' }); return false; }
  const enviada = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!senhaConfere(enviada, process.env.EQUIPE_SENHA)) {
    await new Promise(r => setTimeout(r, 1000));
    res.status(401).json({ erro: 'Senha incorreta.' });
    return false;
  }
  if (!process.env.DATABASE_URL) { res.status(503).json({ erro: 'Banco de dados não configurado.' }); return false; }
  return true;
}

// Painel da equipe (/equipe): entra com a senha das funcionárias (FUNCIONARIAS_SENHA) ou com a do painel da Brunna.
// Devolve 'dona' (Brunna: aprova e gera link do cliente), 'equipe' ou false (já respondeu o erro).
export async function papelEquipe(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const enviada = (req.headers.authorization || '').replace(/^Bearer /, '');
  const papel = senhaConfere(enviada, process.env.EQUIPE_SENHA) ? 'dona' : senhaConfere(enviada, process.env.FUNCIONARIAS_SENHA) ? 'equipe' : null;
  if (!papel) {
    if (!process.env.FUNCIONARIAS_SENHA && !process.env.EQUIPE_SENHA) { res.status(503).json({ erro: 'A senha da equipe ainda não foi configurada na Vercel (FUNCIONARIAS_SENHA).' }); return false; }
    await new Promise(r => setTimeout(r, 1000));
    res.status(401).json({ erro: 'Senha incorreta.' });
    return false;
  }
  if (!process.env.DATABASE_URL) { res.status(503).json({ erro: 'Banco de dados não configurado.' }); return false; }
  return papel;
}
