// Aba Clientes do /admin: kanban (A abordar → Abordado → Conversando → Proposta enviada → Fechou / Não agora).
// Clicar num cartão abre a ficha completa com contatos, valor, observações e o botão de enviar contrato.
// No computador dá para arrastar os cartões; no celular as colunas viram abas e o status muda dentro da ficha.
(() => {
  const COLUNAS = [
    { id: 'a-contatar', nome: 'A abordar', curto: 'A abordar' },
    { id: 'abordado', nome: 'Abordado', curto: 'Abordado' },
    { id: 'conversando', nome: 'Conversando', curto: 'Conversa' },
    { id: 'proposta', nome: 'Proposta enviada', curto: 'Proposta' },
    { id: 'fechado', nome: 'Fechou', curto: 'Fechou' },
    { id: 'perdido', nome: 'Não agora', curto: 'Não agora' },
  ];
  const FINAIS = ['fechado', 'perdido'];
  const DIAS_PARADO = 7;
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const podeArrastar = matchMedia('(hover: hover) and (pointer: fine)').matches;

  const le = (k, padrao = '') => { try { return localStorage.getItem(k) || padrao; } catch { return padrao; } };
  const grava = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };
  const senha = () => { try { return sessionStorage.getItem('bw-painel') || ''; } catch { return ''; } };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  let empresas = [], carregou = false, buscando = null, abaAtual = '';
  let tab = le('bw-pt-tab', 'abordado');
  let soParadas = false;

  /* ---------- servidor ---------- */
  async function api(metodo, query = '', corpo) {
    const r = await fetch('/api/clientes' + query, {
      method: metodo, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + encodeURIComponent(senha()), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || 'Não deu agora. Tenta de novo.');
    return d;
  }
  async function carrega() {
    if (buscando) return buscando;
    buscando = api('GET').then(d => {
      empresas = d.clientes; carregou = true;
      document.dispatchEvent(new CustomEvent('bw-clientes', { detail: empresas }));
      $('#pt-carregando').hidden = true;
      desenha();
    }).catch(err => {
      $('#pt-carregando').textContent = err.message;
    }).finally(() => { buscando = null; });
    return buscando;
  }

  /* ---------- ajudantes ---------- */
  const diasDesde = iso => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  const haQuanto = iso => { const d = diasDesde(iso); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };
  const parada = e => !FINAIS.includes(e.status) && e.status !== 'a-contatar' && diasDesde(e.atualizado_em) >= DIAS_PARADO;
  const brl = n => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const fone = d => {
    if (!d) return '';
    const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
    return m ? `(${m[1]}) ${m[2]}-${m[3]}` : '+' + d;
  };
  const iniciais = nome => nome.replace(/\(.*?\)/g, '').split(/[\s&:-]+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
  const TONS = ['t1', 't2', 't3', 't4'];
  const tom = nome => TONS[[...nome].reduce((s, c) => s + c.charCodeAt(0), 0) % TONS.length];

  // foto do cliente: imagem escolhida › ícone do site › iniciais
  function pintaLogo(alvo, e) {
    alvo.replaceChildren();
    alvo.className = alvo.className.replace(/\b(t\d|com-foto)\b/g, '').replace(/\s+/g, ' ').trim() + ' ' + tom(e.nome);
    const sigla = el('span', 'pt-sigla', iniciais(e.nome));
    alvo.append(sigla);
    const src = e.logo || (e.site ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(e.site)}&sz=128` : '');
    if (!src) return;
    const img = new Image();
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    // o Google devolve um globo de 16px quando não acha o ícone: aí ficam as iniciais
    img.onload = () => { if (!img.isConnected) return; if (e.logo || img.naturalWidth > 24) alvo.classList.add('com-foto'); else img.remove(); };
    // imagem escolhida que não abre: tenta o ícone do site antes das iniciais
    img.onerror = () => {
      if (img.isConnected && e.site && src === e.logo) { img.remove(); pintaLogo(alvo, { ...e, logo: null }); }
      else img.remove();
    };
    img.src = src;
    alvo.append(img);   // fica invisível até carregar (no DOM para o carregamento preguiçoso funcionar)
  }

  function visiveis() {
    const q = $('#pt-busca').value.trim().toLowerCase();
    return empresas.filter(e => (!soParadas || parada(e))
      && (!q || [e.nome, e.contato, e.email, e.instagram, e.servico, e.proximo_passo].join(' ').toLowerCase().includes(q)));
  }

  /* ---------- desenho ---------- */
  // resumo no topo: receita mensal, quantos ativos e quanto está em negociação
  function desenhaResumo() {
    const fechados = empresas.filter(e => e.status === 'fechado');
    const mrr = fechados.filter(e => e.cobranca !== 'avulso').reduce((a, e) => a + (e.valor || 0), 0);
    const pipe = empresas.filter(e => ['abordado', 'conversando', 'proposta'].includes(e.status)).reduce((a, e) => a + (e.valor || 0), 0);
    const item = (n, txt) => { const s = el('span'); s.append(el('b', '', n), txt); return s; };
    $('#pt-resumo').replaceChildren(item(brl(mrr), 'por mês'), item(String(fechados.length), fechados.length === 1 ? 'cliente ativo' : 'clientes ativos'), item(brl(pipe), 'em negociação'));
  }

  function desenhaAlerta() {
    const escopo = empresas.filter(parada);
    const badge = $('#ilha-clientes');
    badge.hidden = !escopo.length; badge.textContent = escopo.length;
    const bt = $('#pt-alerta');
    bt.hidden = !escopo.length && !soParadas;
    if (bt.hidden) return;
    bt.classList.toggle('ativo', soParadas);
    const n = escopo.length;
    const dono = n === 1 ? 'conversa está' : 'conversas estão';
    bt.replaceChildren(
      el('span', 'pt-alerta-icone', '!'),
      el('span', 'pt-alerta-txt', soParadas ? `Mostrando só as paradas (${n})` : `${n} ${dono} sem novidade há mais de ${DIAS_PARADO} dias`),
      el('b', '', soParadas ? 'Ver todas' : 'Ver'),
    );
  }

  function cartao(e) {
    const c = el('article', 'pt-card');
    c.dataset.id = e.id;
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', `Abrir ficha de ${e.nome}`);
    if (podeArrastar) c.draggable = true;
    if (FINAIS.includes(e.status)) c.classList.add('pt-final');
    if (e.id === aberta) c.classList.add('aberto');
    const topo = el('div', 'pt-card-topo');
    const logo = el('span', 'pt-logo');
    pintaLogo(logo, e);
    const txt = el('div', 'pt-card-txt');
    txt.append(el('b', 'pt-card-nome', e.nome));
    const sub = e.servico || (e.contato && e.contato.split(/[·;(]/)[0].trim()) || (e.instagram && '@' + e.instagram);
    if (sub) txt.append(el('small', 'pt-card-contato', sub));
    topo.append(logo, txt);
    c.append(topo);
    if (e.valor) { const v = el('p', 'pt-card-valor', brl(e.valor)); v.append(el('small', '', e.cobranca === 'avulso' ? 'avulso' : 'por mês')); c.append(v); }
    const passo = e.proximo_passo || e.ultima_nota;
    if (passo) c.append(el('p', 'pt-card-passo', passo));
    const pe = el('div', 'pt-card-pe');
    if (parada(e)) pe.append(el('span', 'pt-parado', `parado há ${diasDesde(e.atualizado_em)} dias`));
    else pe.append(el('span', 'pt-quando', haQuanto(e.atualizado_em)));
    const icones = el('span', 'pt-card-canais');
    if (e.telefone) icones.append(el('i', 'pt-canal pt-canal-whats', 'WhatsApp'));
    if (e.email) icones.append(el('i', 'pt-canal pt-canal-mail', 'E-mail'));
    if (e.notas) icones.append(el('i', 'pt-canal pt-canal-nota', String(e.notas)));
    pe.append(icones);
    c.append(pe);
    return c;
  }

  function desenhaQuadro() {
    const lista = visiveis();
    const porColuna = Object.fromEntries(COLUNAS.map(c => [c.id, []]));
    lista.forEach(e => (porColuna[e.status] || porColuna['a-contatar']).push(e));
    Object.values(porColuna).forEach(l => l.sort((a, b) => a.ordem - b.ordem || a.id - b.id));

    $('#pt-tabs').replaceChildren(...COLUNAS.map(c => {
      const b = el('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = c.id;
      b.setAttribute('aria-selected', tab === c.id);
      b.append(el('span', '', c.curto), el('b', '', porColuna[c.id].length));
      return b;
    }));

    const quadro = $('#pt-quadro');
    quadro.replaceChildren(...COLUNAS.map(c => {
      const col = el('section', `pt-coluna pt-col-${c.id}${tab === c.id ? ' ativa' : ''}`);
      col.dataset.coluna = c.id;
      col.setAttribute('aria-label', c.nome);
      const cab = el('header', 'pt-coluna-cab');
      cab.append(el('h3', '', c.nome), el('span', 'pt-conta', porColuna[c.id].length));
      const corpo = el('div', 'pt-coluna-corpo');
      corpo.append(...porColuna[c.id].map(cartao));
      if (!porColuna[c.id].length) corpo.append(el('p', 'pt-coluna-vazia', soParadas ? 'Nada parado aqui.' : 'Nenhum cliente aqui.'));
      col.append(cab, corpo, botaoNova(c.id));
      return col;
    }));
  }

  function desenha() {
    if (!carregou) return;
    desenhaResumo();
    desenhaAlerta();
    desenhaQuadro();
  }

  /* ---------- novo cliente (no fim de cada coluna) ---------- */
  function botaoNova(status) {
    const caixa = el('div', 'pt-nova');
    const abre = el('button', 'pt-nova-abre', '+ Adicionar cliente');
    abre.type = 'button';
    abre.addEventListener('click', () => {
      const form = el('form', 'pt-nova-form');
      const campo = el('input');
      campo.placeholder = 'Nome do cliente'; campo.maxLength = 120; campo.required = true;
      campo.setAttribute('aria-label', 'Nome do novo cliente');
      const fecha = el('button', 'pt-nova-cancela', 'Cancelar'); fecha.type = 'button';
      const ok = el('button', 'pt-nova-ok', 'Adicionar'); ok.type = 'submit';
      const botoes = el('div', 'pt-nova-botoes'); botoes.append(fecha, ok);
      form.append(campo, botoes);
      caixa.replaceChildren(form);
      campo.focus();
      fecha.addEventListener('click', () => caixa.replaceWith(botaoNova(status)));
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        // já está na lista? abre a ficha dela em vez de criar outra igual
        const chave = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const igual = empresas.find(x => chave(x.nome) === chave(campo.value));
        if (igual) {
          caixa.replaceWith(botaoNova(status));
          tab = igual.status; desenha();
          await abreFicha(igual.id);
          salvo(`${igual.nome} já está no quadro.`, false, 6000);
          return;
        }
        ok.disabled = true;
        try {
          const { cliente } = await api('POST', '', { nome: campo.value, status });
          empresas.push({ ...cliente, notas: 0 });
          desenha();
          await abreFicha(cliente.id);
        } catch (err) { alert(err.message); ok.disabled = false; }
      });
    });
    caixa.append(abre);
    return caixa;
  }

  /* ---------- arrastar (computador) ---------- */
  let arrastando = null;
  const indicador = el('div', 'pt-indicador');
  function vizinho(corpo, y) {
    // cartão logo abaixo do ponteiro: a empresa entra antes dele
    let melhor = null, menor = -Infinity;
    corpo.querySelectorAll('.pt-card:not(.arrastando)').forEach(c => {
      const r = c.getBoundingClientRect();
      const d = y - (r.top + r.height / 2);
      if (d < 0 && d > menor) { menor = d; melhor = c; }
    });
    return melhor;
  }
  if (podeArrastar) {
    const quadro = $('#pt-quadro');
    quadro.addEventListener('dragstart', e => {
      const c = e.target.closest('.pt-card'); if (!c) return;
      arrastando = c;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', c.dataset.id);
      requestAnimationFrame(() => c.classList.add('arrastando'));
    });
    quadro.addEventListener('dragend', () => {
      arrastando?.classList.remove('arrastando');
      arrastando = null;
      indicador.remove();
      $$('.pt-coluna.alvo').forEach(c => c.classList.remove('alvo'));
    });
    quadro.addEventListener('dragover', e => {
      const col = e.target.closest('.pt-coluna'); if (!col || !arrastando) return;
      e.preventDefault();
      $$('.pt-coluna.alvo').forEach(c => c !== col && c.classList.remove('alvo'));
      col.classList.add('alvo');
      const corpo = col.querySelector('.pt-coluna-corpo');
      const antes = vizinho(corpo, e.clientY);
      if (antes) corpo.insertBefore(indicador, antes); else corpo.append(indicador);
    });
    quadro.addEventListener('drop', async e => {
      const col = e.target.closest('.pt-coluna'); if (!col || !arrastando) return;
      e.preventDefault();
      const id = +arrastando.dataset.id;
      const empresa = empresas.find(x => x.id === id);
      const corpo = col.querySelector('.pt-coluna-corpo');
      const irmaos = [...corpo.children].filter(n => n === indicador || (n.classList.contains('pt-card') && +n.dataset.id !== id));
      const pos = irmaos.indexOf(indicador);
      const achar = n => n && n.classList?.contains('pt-card') ? empresas.find(x => x.id === +n.dataset.id) : null;
      const ant = achar(irmaos[pos - 1]), prox = achar(irmaos[pos + 1]);
      const ordem = ant && prox ? (ant.ordem + prox.ordem) / 2 : ant ? ant.ordem + 1 : prox ? prox.ordem - 1 : 1;
      const status = col.dataset.coluna;
      indicador.remove();
      if (!empresa || (empresa.status === status && empresa.ordem === ordem)) return;
      const mudouStatus = empresa.status !== status;
      Object.assign(empresa, { status, ordem }, mudouStatus ? { atualizado_em: new Date().toISOString() } : {});
      desenha();
      try {
        const r = await api('PATCH', `?id=${id}`, mudouStatus ? { status, ordem } : { ordem });
        Object.assign(empresa, r.cliente);
        if (mudouStatus) avisaMudanca();
      } catch (err) { alert(err.message); carrega(); }
    });
  }

  /* ---------- ficha completa ---------- */
  const ficha = $('#pt-ficha');
  let aberta = null;
  const salvo = (txt, erro, ms = 2200) => {
    const p = $('#pt-f-salvo');
    p.textContent = txt; p.title = txt; p.classList.toggle('erro', !!erro);
    clearTimeout(p._t); if (!erro && ms) p._t = setTimeout(() => { p.textContent = ''; p.title = ''; }, ms);
  };

  // o Financeiro e os Resultados usam os mesmos clientes: avisa quando algo muda
  const avisaMudanca = () => document.dispatchEvent(new CustomEvent('bw-clientes', { detail: empresas }));

  function preencheFicha(e) {
    pintaLogo($('#pt-f-logo'), e);
    $('#pt-f-nome').value = e.nome;
    const desde = new Date(e.criado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', year: 'numeric' });
    const meta = [`no quadro desde ${desde}`, `atualizado ${haQuanto(e.atualizado_em)}`];
    $('#pt-f-meta').replaceChildren(meta.join(' · '));
    if (parada(e)) $('#pt-f-meta').append(el('span', 'pt-parado', `parado há ${diasDesde(e.atualizado_em)} dias`));
    $('#pt-f-status').replaceChildren(...COLUNAS.map(c => {
      const b = el('button', `pt-st pt-st-${c.id}`, c.nome);
      b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.status = c.id;
      b.setAttribute('aria-checked', e.status === c.id);
      return b;
    }));
    ficha.querySelectorAll('[data-campo]').forEach(i => {
      if (i.dataset.campo === 'nome') return;
      const k = i.dataset.campo, v = e[k] ?? '';
      if (i.type === 'checkbox') { i.checked = v !== false; return; }
      i.value = k === 'inicio' || k === 'fim' ? String(v).slice(0, 7) : k === 'telefone' ? fone(v) : k === 'valor' ? (v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })) : k === 'instagram' ? (v ? '@' + v : '') : k === 'cobranca' ? (v || 'mensal') : v;
    });
    $('#pt-f-contrato-dados').hidden = e.status !== 'fechado';
    desenhaCanais(e);
    requestAnimationFrame(ajustaAlturas);
    const ig = $('#pt-f-ig');
    ig.hidden = !e.instagram; if (e.instagram) ig.href = `https://instagram.com/${e.instagram}`;
    const whats = $('#pt-f-whats'), mail = $('#pt-f-mail'), gmail = $('#pt-f-gmail');
    whats.hidden = !e.telefone; if (e.telefone) whats.href = `https://wa.me/${e.telefone}`;
    mail.hidden = gmail.hidden = !e.email;
    if (e.email) {
      mail.href = `mailto:${e.email}`;
      gmail.href = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(e.email)}`;
    }
  }

  // canais de contato: aparece só o que está preenchido (ou o que a pessoa acabou de pedir para adicionar).
  // Os outros ficam como "+ E-mail", "+ WhatsApp"... para não encher a ficha de campos vazios.
  const CANAIS = [['telefone', 'WhatsApp'], ['instagram', 'Instagram'], ['email', 'E-mail'], ['site', 'Site']];
  let revelados = new Set();
  function desenhaCanais(e) {
    const faltam = [];
    CANAIS.forEach(([campo, nome]) => {
      const mostra = !!e[campo] || revelados.has(campo);
      ficha.querySelector(`[data-canal="${campo}"]`).hidden = !mostra;
      if (!mostra) faltam.push([campo, nome]);
    });
    const caixa = $('#pt-f-add');
    caixa.hidden = !faltam.length;
    const nenhum = faltam.length === CANAIS.length;
    const botoes = el('div', 'pt-canais-add');
    caixa.replaceChildren(el('span', 'pt-prop-nome', nenhum ? 'Canal' : 'Adicionar'), botoes);
    botoes.append(
      ...faltam.map(([campo, nome]) => {
        const b = el('button', 'pt-canal-add', `+ ${nome}`);
        b.type = 'button';
        b.addEventListener('click', () => {
          revelados.add(campo);
          desenhaCanais(e);
          ficha.querySelector(`[data-canal="${campo}"] input`).focus();
        });
        return b;
      }),
    );
  }

  function desenhaNotas(notas) {
    const ol = $('#pt-f-notas');
    if (!notas.length) { ol.replaceChildren(el('li', 'pt-nota-vazia', 'Nenhuma observação ainda. Anote aqui como está a conversa.')); return; }
    ol.replaceChildren(...notas.map(n => {
      const li = el('li', n.tipo === 'status' ? 'pt-nota pt-nota-sis' : 'pt-nota');
      const cab = el('p', 'pt-nota-cab');
      const data = new Date(n.criado_em);
      const quando = el('time', '', data.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }));
      quando.dateTime = n.criado_em;
      cab.append(el('b', '', n.tipo !== 'status' ? 'Você' : n.texto.startsWith('Contrato') ? 'Contrato' : 'Status'), quando);
      if (n.tipo === 'nota') {
        const apaga = el('button', 'pt-nota-apaga', 'apagar');
        apaga.type = 'button';
        apaga.addEventListener('click', async () => {
          if (!(await confirma('Apagar observação?', 'Ela some do histórico desse cliente.', 'Apagar'))) return;
          try { await api('DELETE', `?nota=${n.id}`); li.remove(); const e = empresas.find(x => x.id === aberta); if (e) e.notas = Math.max(0, (e.notas || 1) - 1); }
          catch (err) { salvo(err.message, true); }
        });
        cab.append(apaga);
      }
      li.append(cab, el('p', 'pt-nota-txt', n.texto));
      return li;
    }));
  }

  // painel lateral: fica aberto ao lado do kanban; clicar em outro cartão troca a empresa
  let voltaFoco = null;
  const painelAberto = () => !ficha.hidden;
  function fechaFicha() {
    if (ficha.hidden) return;
    ficha.hidden = true;
    document.body.classList.remove('pt-com-painel');
    aberta = null;
    desenha();
    if (voltaFoco && document.contains(voltaFoco)) voltaFoco.focus({ preventScroll: true });
  }
  const marcaAberto = () => $$('.pt-card').forEach(c => c.classList.toggle('aberto', +c.dataset.id === aberta));
  // caixas de texto crescem com o conteúdo (sem barra de rolagem dentro do painel)
  const ajustaAlturas = () => ficha.querySelectorAll('textarea').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; });
  ficha.addEventListener('input', ev => { if (ev.target.matches('textarea')) { ev.target.style.height = 'auto'; ev.target.style.height = ev.target.scrollHeight + 2 + 'px'; } });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && painelAberto() && !$('#confirma-excluir').open) { ev.preventDefault(); fechaFicha(); }
  });

  async function abreFicha(id) {
    const e = empresas.find(x => x.id === id); if (!e) return;
    aberta = id;
    revelados = new Set();
    preencheFicha(e);
    $('#pt-f-notas').replaceChildren(el('li', 'pt-nota-vazia', 'Carregando o histórico…'));
    $('#pt-f-salvo').textContent = '';
    if (ficha.hidden) {
      voltaFoco = document.activeElement;
      ficha.hidden = false;
      document.body.classList.add('pt-com-painel');
    }
    ficha.querySelector('.pt-ficha-caixa').scrollTop = 0;
    marcaAberto();
    ajustaAlturas();
    try {
      const d = await api('GET', `?id=${id}`);
      if (aberta !== id) return;
      Object.assign(e, d.cliente);
      preencheFicha(e);
      desenhaNotas(d.notas);
    } catch (err) { $('#pt-f-notas').replaceChildren(el('li', 'pt-nota-vazia', err.message)); }
  }

  async function muda(dados) {
    const e = empresas.find(x => x.id === aberta); if (!e) return;
    salvo('Salvando…');
    try {
      const { cliente } = await api('PATCH', `?id=${e.id}`, dados);
      Object.assign(e, cliente);
      preencheFicha(e);
      salvo('Salvo ✓');
      desenha();
      avisaMudanca();
      if ('status' in dados) {
        const d = await api('GET', `?id=${e.id}`).catch(() => null);
        if (d && aberta === e.id) desenhaNotas(d.notas);
      }
    } catch (err) { salvo(err.message, true); preencheFicha(e); }
  }

  ficha.addEventListener('change', ev => {
    const i = ev.target.closest('[data-campo]'); if (!i) return;
    muda({ [i.dataset.campo]: i.type === 'checkbox' ? i.checked : i.value });
  });
  $('#pt-f-status').addEventListener('click', ev => {
    const b = ev.target.closest('[data-status]'); if (!b) return;
    const e = empresas.find(x => x.id === aberta);
    if (!e || e.status === b.dataset.status) return;
    const fim = Math.max(0, ...empresas.filter(x => x.status === b.dataset.status).map(x => x.ordem)) + 1;
    muda({ status: b.dataset.status, ordem: fim });
    tab = b.dataset.status; grava('bw-pt-tab', tab);
  });
  $('#pt-f-nova').addEventListener('submit', async ev => {
    ev.preventDefault();
    const campo = $('#pt-f-nota'), bt = ev.target.querySelector('button');
    if (!campo.value.trim()) return;
    bt.disabled = true;
    try {
      const { nota } = await api('POST', `?id=${aberta}&acao=nota`, { texto: campo.value });
      campo.value = '';
      const e = empresas.find(x => x.id === aberta);
      if (e) Object.assign(e, { notas: (e.notas || 0) + 1, ultima_nota: nota.texto, ultima_nota_em: nota.criado_em, atualizado_em: nota.criado_em });
      const d = await api('GET', `?id=${aberta}`);
      desenhaNotas(d.notas);
      if (e) preencheFicha(e);
      salvo('Observação salva ✓');
    } catch (err) { salvo(err.message, true); }
    bt.disabled = false;
  });
  $('#pt-f-excluir').addEventListener('click', async () => {
    const e = empresas.find(x => x.id === aberta); if (!e) return;
    if (!(await confirma('Excluir cliente?', `${e.nome} e todas as observações saem do painel para sempre. Os contratos continuam na aba Contratos. Isso não pode ser desfeito.`, 'Excluir'))) return;
    try {
      await api('DELETE', `?id=${e.id}`);
      empresas = empresas.filter(x => x.id !== e.id);
      fechaFicha();
      avisaMudanca();
    } catch (err) { salvo(err.message, true); }
  });
  ficha.addEventListener('click', ev => { if (ev.target.closest('[data-fecha]')) fechaFicha(); });
  // enviar contrato direto da ficha: abre o "Novo contrato" já com nome, e-mail e cliente preenchidos
  $('#pt-f-contrato').addEventListener('click', () => {
    const e = empresas.find(x => x.id === aberta); if (!e) return;
    window.bwNovoContrato?.({ cliente_id: e.id, nome: e.contato?.split(/[·;(,]/)[0].trim() || e.nome, email: e.email || '', empresa: e.nome });
  });
  window.bwClientes = () => (carregou ? Promise.resolve(empresas) : carrega().then(() => empresas));
  window.bwClientesRecarrega = () => carrega().then(() => empresas);

  // a mesma caixa de confirmação do painel (aparece por cima da ficha)
  async function confirma(titulo, texto, botao) {
    const caixa = $('#confirma-excluir');
    $('#confirma-titulo').textContent = titulo;
    $('#confirma-texto').textContent = texto;
    $('#confirma-sim').textContent = botao;
    $('#confirma-sim').classList.add('ad-perigo');
    $('.ad-confirma-icone').hidden = false;
    caixa.returnValue = '';
    caixa.showModal();
    return (await new Promise(ok => caixa.addEventListener('close', () => ok(caixa.returnValue), { once: true }))) === 'sim';
  }

  /* ---------- eventos da aba ---------- */
  $('#pt-quadro').addEventListener('click', ev => {
    const c = ev.target.closest('.pt-card'); if (c) abreFicha(+c.dataset.id);
  });
  $('#pt-quadro').addEventListener('keydown', ev => {
    const c = ev.target.closest('.pt-card');
    if (c && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); abreFicha(+c.dataset.id); }
  });
  $('#pt-tabs').addEventListener('click', ev => {
    const b = ev.target.closest('[data-tab]'); if (!b) return;
    tab = b.dataset.tab; grava('bw-pt-tab', tab);
    desenhaQuadro();
  });
  $('#pt-alerta').addEventListener('click', () => {
    soParadas = !soParadas;
    // no celular, pula para a primeira coluna que tem empresa parada
    if (soParadas) { const p = empresas.find(parada); if (p) tab = p.status; }
    desenha();
  });
  let espera;
  $('#pt-busca').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(desenhaQuadro, 120); });

  // carrega quando o painel abre (para o alerta na ilha) e atualiza ao voltar para a aba
  document.addEventListener('ad-aba', ev => {
    const antes = abaAtual;
    abaAtual = ev.detail;
    if (!senha()) return;
    if (!carregou) carrega();
    else if (abaAtual === 'clientes' && antes !== 'clientes' && !painelAberto()) carrega();
    if (abaAtual !== 'clientes') fechaFicha();
  });
  setInterval(() => { if (carregou && abaAtual === 'clientes' && !document.hidden && !painelAberto() && !arrastando && !$('.pt-nova-form')) carrega(); }, 60000);
  if (reduz) document.documentElement.classList.add('pt-sem-animacao');
})();
