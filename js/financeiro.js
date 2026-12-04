// Aba Financeiro do /admin: receita mensal, ticket médio, projeção, negociação e a lista de clientes ativos.
// Usa os mesmos clientes do quadro (js/clientes.js): o valor e a cobrança ficam na ficha de cada cliente.
(() => {
  const FUSO = 'America/Sao_Paulo';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const brl = n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const mesDe = d => new Date(d).toLocaleDateString('en-CA', { timeZone: FUSO }).slice(0, 7); // "2026-12"
  const desde = d => d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: FUSO, month: 'short', year: 'numeric' }).replace('.', '') : '—';

  let clientes = [], aberta = false;

  function desenha() {
    const fechados = clientes.filter(c => c.status === 'fechado');
    const mensais = fechados.filter(c => c.cobranca !== 'avulso' && c.valor);
    const mrr = mensais.reduce((a, c) => a + c.valor, 0);
    const negociando = clientes.filter(c => ['abordado', 'conversando', 'proposta'].includes(c.status));
    const pipe = negociando.reduce((a, c) => a + (c.valor || 0), 0);

    $('#fin-mrr').textContent = brl(mrr);
    $('#fin-ticket').textContent = brl(mensais.length ? mrr / mensais.length : 0);
    $('#fin-ticket-nota').textContent = mensais.length ? `média de ${mensais.length} cliente${mensais.length > 1 ? 's' : ''} mensa${mensais.length > 1 ? 'is' : 'l'}` : 'nenhum cliente mensal ainda';
    $('#fin-ano').textContent = brl(mrr * 12);
    $('#fin-pipe').textContent = brl(pipe);
    const semValor = negociando.filter(c => !c.valor).length;
    $('#fin-pipe-nota').textContent = negociando.length
      ? `${negociando.length} em conversa${semValor ? ` · ${semValor} sem valor na ficha` : ''}`
      : 'ninguém em negociação agora';

    // receita de cada um dos últimos 12 meses: mensais contam a partir do mês em que fecharam; avulsos só no mês do fechamento
    const hoje = new Date(), meses = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 15);
      meses.push({ k: mesDe(d), rotulo: d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', ''), v: 0 });
    }
    fechados.forEach(c => {
      if (!c.valor || !c.fechado_em) return;
      const m = mesDe(c.fechado_em);
      meses.forEach(x => { if (c.cobranca === 'avulso' ? x.k === m : x.k >= m) x.v += c.valor; });
    });
    window.bwGrafico?.colunas($('#g-fin-meses'), meses, 'Receita', 'Quando você fechar clientes com valor na ficha, a receita de cada mês aparece aqui.', true);

    const lista = fechados.slice().sort((a, b) => (b.valor || 0) - (a.valor || 0));
    $('#fin-linhas').replaceChildren(...lista.map(c => {
      const tr = el('tr');
      [c.nome, c.servico || '—', c.cobranca === 'avulso' ? 'Avulso' : 'Mensal', c.valor ? brl(c.valor) : 'sem valor', desde(c.fechado_em)].forEach(v => tr.append(el('td', '', v)));
      return tr;
    }));
    $('#fin-vazio').hidden = lista.length > 0;
  }

  // planilha que abre direto no Excel em português (separador ; e acentos certos)
  $('#fin-baixar').addEventListener('click', () => {
    const celula = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const linhas = clientes.filter(c => c.status === 'fechado').map(c => [c.nome, c.servico || '', c.cobranca === 'avulso' ? 'Avulso' : 'Mensal',
      c.valor != null ? Number(c.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '', c.fechado_em ? new Date(c.fechado_em).toLocaleDateString('pt-BR', { timeZone: FUSO }) : '',
      c.contato || '', c.email || '', c.telefone || '']);
    const csv = '﻿' + [['Cliente', 'Serviço', 'Cobrança', 'Valor (R$)', 'Cliente desde', 'Contato', 'E-mail', 'WhatsApp'], ...linhas].map(l => l.map(celula).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `clientes-ativos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  const atualiza = () => window.bwClientes?.().then(l => { clientes = l; if (aberta) requestAnimationFrame(desenha); }).catch(() => {});
  document.addEventListener('ad-aba', e => { aberta = e.detail === 'financeiro'; if (aberta) atualiza(); });
  document.addEventListener('bw-clientes', e => { clientes = e.detail; if (aberta) requestAnimationFrame(desenha); });
  addEventListener('resize', () => { if (aberta) { clearTimeout(atualiza.t); atualiza.t = setTimeout(desenha, 200); } });
})();
