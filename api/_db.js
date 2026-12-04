// Conexão com o banco (Neon). Na primeira chamada de cada servidor, cria as tabelas que faltam (db/schema.sql).
import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';

const COMANDOS = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);

let pronto = null;
export async function db() {
  const sql = neon(process.env.DATABASE_URL);
  if (!pronto) pronto = sql.transaction(COMANDOS.map(c => sql.query(c))).catch(e => { pronto = null; throw e; });
  await pronto;
  return sql;
}
