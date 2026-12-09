-- Banco do painel (Neon Postgres). Não precisa rodar à mão: api/_db.js cria tudo sozinho na primeira chamada.
-- Pode rodar de novo sem medo: só cria o que ainda não existe.

-- métricas do site, anônimas: uma linha por página aberta (sem nome, e-mail ou IP)
CREATE TABLE IF NOT EXISTS visitas (
  pv text PRIMARY KEY, visitante text NOT NULL, sessao text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
  pagina text NOT NULL, origem text, referencia text, dispositivo text, so text, navegador text,
  largura int, altura int, duracao_ms int NOT NULL DEFAULT 0, rolagem int NOT NULL DEFAULT 0,
  secoes jsonb, cliques jsonb, marcos jsonb, converteu boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS visitas_criado ON visitas (criado_em);
CREATE INDEX IF NOT EXISTS visitas_pagina ON visitas (pagina, criado_em);

-- CLIENTES (quadro do painel). status: a-contatar | abordado | conversando | proposta | fechado | perdido
CREATE TABLE IF NOT EXISTS clientes (
  id serial PRIMARY KEY, nome text NOT NULL, status text NOT NULL DEFAULT 'a-contatar',
  ordem double precision NOT NULL DEFAULT 0, contato text, telefone text, email text, instagram text,
  site text, logo text, servico text, valor numeric(12,2), cobranca text NOT NULL DEFAULT 'mensal',
  proximo_passo text, sobre text, criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(), fechado_em timestamptz
);
CREATE INDEX IF NOT EXISTS clientes_status ON clientes (status, ordem);
-- histórico de cada cliente: observações escritas e mudanças de status (tipo = 'nota' | 'status')
CREATE TABLE IF NOT EXISTS cliente_notas (
  id serial PRIMARY KEY, cliente_id int NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'nota', texto text NOT NULL, criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cliente_notas_cliente ON cliente_notas (cliente_id, criado_em);

-- CONTRATOS: modelos com campos {{Nome do campo}} que o painel vira formulário
CREATE TABLE IF NOT EXISTS contrato_modelos (
  id serial PRIMARY KEY, nome text NOT NULL, texto text NOT NULL, campos_pessoa jsonb NOT NULL DEFAULT '[]',
  criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- status: enviado | visto | revisao | assinado | cancelado. versao sobe a cada reenvio
CREATE TABLE IF NOT EXISTS contratos (
  id serial PRIMARY KEY, codigo text NOT NULL UNIQUE,
  modelo_id int REFERENCES contrato_modelos(id) ON DELETE SET NULL,
  cliente_id int REFERENCES clientes(id) ON DELETE SET NULL,
  titulo text NOT NULL, texto text NOT NULL, campos jsonb NOT NULL DEFAULT '{}', campos_pessoa jsonb NOT NULL DEFAULT '[]',
  respostas jsonb, nome text NOT NULL, email text NOT NULL, status text NOT NULL DEFAULT 'enviado',
  versao int NOT NULL DEFAULT 1, pedido_revisao text, historico jsonb NOT NULL DEFAULT '[]',
  criado_em timestamptz NOT NULL DEFAULT now(), visto_em timestamptz, assinado_em timestamptz,
  assinante_nome text, cpf text, selfie text, assinatura text, hash text, ip text, aparelho text
);
CREATE INDEX IF NOT EXISTS contratos_criado ON contratos (criado_em DESC);

-- PLANO DO ANO (aba Plano 2027 e projeção do Financeiro): dados do contrato de cada cliente
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'gestao';
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS nicho text;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS dia_pagamento int;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS inicio date;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS fim date;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS renova boolean NOT NULL DEFAULT true;
-- metas, calendário, riscos, viagens e números da agência: um documento só, salvo pelo painel
CREATE TABLE IF NOT EXISTS plano (
  chave text PRIMARY KEY, dados jsonb NOT NULL, atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- etapas do briefing: "Contatado" virou "Abordado" (A abordar → Abordado → Conversando → Proposta enviada → Fechou → Não agora)
UPDATE clientes SET status = 'abordado' WHERE status = 'contatado';
-- de onde veio o contato (site, instagram, indicação...)
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS origem text;

-- PAINEL DA EQUIPE (/equipe): quem trabalha, conteúdos de cada cliente e aprovação do cliente
CREATE TABLE IF NOT EXISTS equipe_pessoas (
  id serial PRIMARY KEY, nome text NOT NULL UNIQUE, ativo boolean NOT NULL DEFAULT true, criado_em timestamptz NOT NULL DEFAULT now()
);
-- link fixo que o cliente usa para aprovar os vídeos (/aprovar?c=...)
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS aprovacao_codigo text;
CREATE UNIQUE INDEX IF NOT EXISTS clientes_aprovacao_codigo ON clientes (aprovacao_codigo);
-- etapa: pendente | fazendo | interna (Brunna aprova) | cliente (com o cliente) | aprovado | postado
-- ajuste: o que pediram para mudar (Brunna ou cliente); some quando volta para aprovação
CREATE TABLE IF NOT EXISTS conteudos (
  id serial PRIMARY KEY, cliente_id int NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  data date, hora text, formato text, modelo text, titulo text NOT NULL, intencao text,
  roteiro text, legenda text, gravacao text, etapa text NOT NULL DEFAULT 'pendente', ordem int NOT NULL DEFAULT 0,
  responsavel text, video_url text, ajuste text, origem text NOT NULL DEFAULT 'manual', lote text, zernio_id text,
  historico jsonb NOT NULL DEFAULT '[]', criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conteudos_cliente_data ON conteudos (cliente_id, data);

-- QUADROS NOVOS (dez/2026): status Pendente → Em produção → Em aprovação → Ajuste → Aprovado → Programado
-- cliente_id vazio = conteúdo da própria Brunna (quadro "Brunna")
ALTER TABLE conteudos ALTER COLUMN cliente_id DROP NOT NULL;
-- em aprovação: com_cliente = false está com a Brunna; true está no link do cliente
ALTER TABLE conteudos ADD COLUMN IF NOT EXISTS com_cliente boolean NOT NULL DEFAULT false;
-- quem pediu o ajuste (nome da pessoa ou "cliente")
ALTER TABLE conteudos ADD COLUMN IF NOT EXISTS ajuste_por text;
-- links do conteúdo: [{ tipo: drive | arte | referencia | outro, url, nome }]
ALTER TABLE conteudos ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]';
-- converte os status antigos (nada é apagado)
UPDATE conteudos SET etapa = 'aprovacao', com_cliente = true WHERE etapa = 'cliente';
UPDATE conteudos SET etapa = 'aprovacao', com_cliente = false WHERE etapa = 'interna';
UPDATE conteudos SET etapa = CASE WHEN ajuste IS NOT NULL THEN 'ajuste' ELSE 'producao' END WHERE etapa = 'fazendo';
UPDATE conteudos SET etapa = 'programado' WHERE etapa = 'postado';

-- SUPORTE: botão "Preciso de ajuda" de todas as telas do sistema
CREATE TABLE IF NOT EXISTS chamados (
  id serial PRIMARY KEY, texto text NOT NULL, tela text, usuario text, papel text, aparelho text,
  resolvido boolean NOT NULL DEFAULT false, resolvido_em timestamptz, criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chamados_abertos ON chamados (resolvido, criado_em DESC);

-- PENDÊNCIAS (aba Pendências do /equipe): checklist de tarefas soltas; os conteúdos da semana entram junto na tela
CREATE TABLE IF NOT EXISTS pendencias (
  id serial PRIMARY KEY, texto text NOT NULL, cliente_id int REFERENCES clientes(id) ON DELETE SET NULL,
  responsavel text, prazo date, feito boolean NOT NULL DEFAULT false, feito_por text, feito_em timestamptz,
  origem text NOT NULL DEFAULT 'manual', criado_por text, criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pendencias_abertas ON pendencias (feito, prazo);

-- EQUIPE: WhatsApp (para a cobrança) e formatos que cada pessoa faz (video, carrossel, estatico, stories)
ALTER TABLE equipe_pessoas ADD COLUMN IF NOT EXISTS telefone text;
ALTER TABLE equipe_pessoas ADD COLUMN IF NOT EXISTS formatos jsonb NOT NULL DEFAULT '[]';

-- Drive de cada cliente (botão no quadro dele). O da agência fica em plano (chave 'drive_agencia').
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS drive_url text;
-- RENDIMENTO DA EQUIPE: nota de 0 a 10 que a Brunna dá para cada pessoa no mês (mes = 'AAAA-MM'), com observação
CREATE TABLE IF NOT EXISTS equipe_pontos (
  pessoa_id int NOT NULL REFERENCES equipe_pessoas(id) ON DELETE CASCADE, mes text NOT NULL,
  pontos numeric(3,1), nota text, atualizado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (pessoa_id, mes)
);

-- aprovação do mês: o cliente aprova o roteiro pelo link antes da produção (o card continua na etapa dele)
ALTER TABLE conteudos ADD COLUMN IF NOT EXISTS roteiro_ok timestamptz;
-- o cliente pode mudar a resposta no link: guarda em que etapa o card estava antes do ajuste pedido por ele
ALTER TABLE conteudos ADD COLUMN IF NOT EXISTS etapa_antes text;
-- sem aprovação da Brunna nos quadros dos clientes: o que estava "Em aprovação · com a Brunna" vai para o cliente
UPDATE conteudos SET com_cliente = true WHERE etapa = 'aprovacao' AND cliente_id IS NOT NULL AND NOT com_cliente;
