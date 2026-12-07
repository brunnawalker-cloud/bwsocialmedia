// Painel da equipe (/equipe): quadro geral, um por cliente e o da Brunna; abas de filtro; pendências da semana (checklist);
// calendário; cronogramas (PDF, print ou digitado) e organizador de mensagens (texto, print e áudio); links de aprovação; chamados de suporte (só a Brunna).
(() => {
  const CHAVE = 'bw-equipe', NOME = 'bw-eq-nome';
  const CORES = ['#A65A63', '#5B6FB5', '#2E7D4F', '#D99A3D', '#7A4FA0', '#2F8A94', '#C0603A', '#8C6A3F', '#B4487A', '#4F7A3A'];
  const COR_BRUNNA = '#3D0E18';
  const ORDEM = ['pendente', 'producao', 'aprovacao', 'ajuste', 'aprovado', 'programado'];
  const BRUNNA = 'b';      // filtro do quadro da Brunna (conteúdos sem cliente)
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const TIPOS_LINK = { drive: 'Drive', arte: 'Arte', referencia: 'Referência', outro: 'Link' };
  const VISTAS = { todos: 'Quadro', ajustes: 'Ajustes', aprovados: 'Aprovados', programado: 'Programado' }; // as pendências da semana têm aba própria

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ler = (k, area = sessionStorage) => { try { return area.getItem(k) || ''; } catch { return ''; } };
  const gravar = (k, v, area = sessionStorage) => { try { v ? area.setItem(k, v) : area.removeItem(k); } catch {} };
  const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hojeISO = () => iso(new Date());
  const dataCurta = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : 'data a confirmar');
  const semana = () => { const h = new Date(); h.setHours(12); const ini = new Date(h); ini.setDate(h.getDate() - (h.getDay() + 6) % 7); const fim = new Date(ini); fim.setDate(ini.getDate() + 6); return { ini: iso(ini), fim: iso(fim) }; };

  let senha = ler(CHAVE) || ler('bw-painel');
  let D = null;            // { papel, etapas, pessoas, clientes, conteudos, pendencias, chamados_abertos }
  let eu = '';
  let filtro = '';         // '' = geral, 'b' = Brunna, ou o id do cliente
  let vista = 'todos';
  let aba = 'quadro';
  let mes = (() => { const d = new Date(); return { a: d.getFullYear(), m: d.getMonth() }; })();
  let aberto = null;       // id do conteúdo aberto na ficha
  let ajustePara = null;   // { id, extra } esperando o texto do ajuste
  let lidos = [];          // itens lidos do cronograma (prévia editável)
  let origemCrono = 'pdf';

  const dona = () => D && D.papel === 'dona';
  const cliente = id => (id === null ? { id: null, nome: 'Brunna' } : D.clientes.find(c => c.id === id) || { nome: 'Cliente', id });
  const corDe = id => (id === null ? COR_BRUNNA : CORES[Math.max(0, D.clientes.findIndex(c => c.id === id)) % CORES.length]);
  const doQuadro = c => !filtro || (filtro === BRUNNA ? c.cliente_id === null : c.cliente_id === +filtro);
  const visiveis = () => D.conteudos.filter(doQuadro);
  const nomeEtapa = c => D.etapas[c.etapa] + (c.etapa === 'aprovacao' && c.cliente_id !== null ? (c.com_cliente ? ' · com o cliente' : ' · com a Brunna') : '');

  function aviso(texto, erro) {
    const a = $('#aviso'); a.textContent = texto; a.classList.toggle('erro', !!erro); a.classList.add('mostra');
    clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('mostra'), 3200);
  }

  async function api(caminho, opcoes = {}, base = '/api/equipe') {
    const r = await fetch(base + caminho, {
      ...opcoes, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + encodeURIComponent(senha), ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && base === '/api/equipe') { sair(); throw new Error(j.erro || 'Senha errada.'); }
    if (!r.ok) throw new Error(j.erro || `Não deu agora (erro ${r.status}). Tenta de novo.`);
    return j;
  }

  // o botão "Preciso de ajuda" (js/ajuda.js) usa isto para saber quem e onde
  window.bwAjuda = { senha: () => senha, quem: () => (dona() ? 'Brunna' : eu || 'Equipe (sem nome)'), tela: () => `Equipe · ${({ quadro: 'Quadro', pendencias: 'Pendências (equipe)', calendario: 'Calendário', cronogramas: 'Cronogramas', clientes: 'Clientes', chamados: 'Chamados' })[aba] || aba}${D && filtro ? ' · ' + (filtro === BRUNNA ? 'Brunna' : cliente(+filtro).nome) : ''}` };

  // ——— entrada ———
  function mostra(qual) { ['entrar', 'quem', 'painel'].forEach(id => { $('#' + id).hidden = id !== qual; }); }
  function sair() { gravar(CHAVE, ''); senha = ''; D = null; mostra('entrar'); $('#senha').value = ''; }

  async function carrega(primeira) {
    try {
      D = await api('');
      D.conteudos.forEach(c => { c.historico = c.historico || []; c.links = c.links || []; });
      D.pendencias = D.pendencias || [];
      if (primeira) {
        if (dona()) { eu = 'Brunna'; $('#ir-admin').hidden = false; $('#ir-chamados').hidden = false; }
        else { const n = ler(NOME, localStorage); eu = D.pessoas.some(p => p.nome === n) ? n : ''; }
        if (!eu) return escolheNome();
        entra();
      } else desenha();
    } catch (e) {
      if (primeira) { mostra('entrar'); $('#erro').textContent = senha ? e.message : ''; }
      else aviso(e.message, true);
    }
  }

  $('#entrar').addEventListener('submit', async ev => {
    ev.preventDefault();
    senha = $('#senha').value.trim(); if (!senha) return;
    gravar(CHAVE, senha); $('#erro').textContent = '';
    await carrega(true);
  });

  function escolheNome() {
    mostra('quem');
    $('#quem-lista').innerHTML = D.pessoas.map(p => `<button type="button" class="eq-pessoa" data-nome="${esc(p.nome)}"><span class="eq-ini">${esc(iniciais(p.nome))}</span>${esc(p.nome)}</button>`).join('');
  }
  $('#quem-lista').addEventListener('click', ev => { const b = ev.target.closest('[data-nome]'); if (b) usaNome(b.dataset.nome); });
  $('#quem-add').addEventListener('submit', async ev => {
    ev.preventDefault();
    const nome = $('#quem-nome').value.trim(); if (nome.length < 2) return;
    try { const { pessoa } = await api('?acao=pessoa', { method: 'POST', body: { nome } }); D.pessoas.push(pessoa); usaNome(pessoa.nome); }
    catch (e) { $('#quem-erro').textContent = e.message; }
  });
  function usaNome(nome) { eu = nome; gravar(NOME, nome, localStorage); entra(); }
  $('#eu').addEventListener('click', () => { if (!dona()) escolheNome(); });

  function entra() {
    mostra('painel');
    $('#eu-nome').textContent = eu; $('#eu-ini').textContent = iniciais(eu);
    mostraAba(location.hash.slice(1));
    desenha();
  }
  $('#sair').addEventListener('click', sair);
  $('#atualizar').addEventListener('click', () => carrega(false));

  // ——— abas ———
  const ABAS = ['quadro', 'pendencias', 'calendario', 'cronogramas', 'clientes', 'chamados'];
  function mostraAba(qual) {
    aba = ABAS.includes(qual) && (qual !== 'chamados' || dona()) ? qual : 'quadro';
    $$('.ad-bloco[data-aba]').forEach(s => { s.hidden = s.dataset.aba !== aba; });
    $$('.ad-ilha a[data-aba]').forEach(a => { if (a.dataset.aba === aba) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('.eq-barra').hidden = !['quadro', 'pendencias', 'calendario'].includes(aba);
    if (aba === 'pendencias' || aba === 'cronogramas') poeOrg(aba);
    if (aba === 'chamados') carregaChamados();
  }
  $('.ad-ilha').addEventListener('click', ev => {
    const a = ev.target.closest('a'); if (!a || !a.dataset.aba) return;
    ev.preventDefault(); history.replaceState(null, '', '#' + a.dataset.aba); mostraAba(a.dataset.aba); scrollTo({ top: 0 });
  });

  // ——— desenho geral ———
  function desenha() {
    if (!D) return;
    desenhaFiltro(); desenhaQuadro(); desenhaPendencias(); desenhaCalendario(); desenhaCronoClientes(); desenhaClientes();
    const n = D.chamados_abertos || 0, b = $('#ilha-chamados'); b.hidden = !n; b.textContent = n;
    if (aberto && $('#ficha').open) preencheFicha();
  }

  // quadros: geral, Brunna e um por cliente
  function desenhaFiltro() {
    const chip = (id, nome, cor) => `<button type="button" class="eq-chip" data-f="${id}" aria-pressed="${String(filtro) === String(id)}">${cor ? `<i style="--cor:${cor}"></i>` : ''}${esc(nome)}</button>`;
    $('#filtro').innerHTML = chip('', 'Geral') + chip(BRUNNA, 'Brunna', COR_BRUNNA) + D.clientes.map(c => chip(c.id, c.nome, corDe(c.id))).join('');
  }
  $('#filtro').addEventListener('click', ev => { const b = ev.target.closest('[data-f]'); if (!b) return; filtro = b.dataset.f; desenhaFiltro(); desenhaQuadro(); desenhaPendencias(); desenhaCalendario(); });

  // ——— quadro ———
  function ajusteDoCard(c) {
    if (!c.ajuste) return '';
    const quem = c.ajuste_por === 'cliente' ? 'Pedido do cliente' : c.ajuste_por ? `Pedido de ${c.ajuste_por}` : 'Ajuste pedido';
    return `<span class="eq-card-ajuste${c.ajuste_por === 'cliente' ? ' cliente' : ''}"><b>${esc(quem)}</b>${esc(c.ajuste)}</span>`;
  }
  function cartao(c) {
    const k = cliente(c.cliente_id), atrasado = c.data && c.data < hojeISO() && !['aprovado', 'programado'].includes(c.etapa);
    return `<li><button type="button" class="eq-card${c.etapa === 'ajuste' ? ' tem-ajuste' : ''}" draggable="true" data-id="${c.id}">
      <span class="eq-card-topo"><span class="eq-card-cli"><i style="--cor:${corDe(c.cliente_id)}"></i>${esc(k.nome)}</span><span class="eq-card-data${atrasado ? ' atrasado' : ''}">${dataCurta(c.data)}${c.hora ? ' · ' + esc(c.hora) : ''}</span></span>
      <b>${esc(c.titulo)}</b>
      ${ajusteDoCard(c)}
      <span class="eq-card-pe">${vista !== 'todos' ? `<span class="eq-selo e-${c.etapa}"><i></i>${esc(nomeEtapa(c))}</span>` : c.etapa === 'aprovacao' && c.cliente_id !== null ? `<span class="eq-selo">${c.com_cliente ? 'com o cliente' : 'com a Brunna'}</span>` : ''}${c.formato ? `<span class="eq-selo">${esc(c.formato)}</span>` : ''}${c.video_url ? '<span class="eq-selo eq-selo-video">vídeo</span>' : ''}${c.links.length ? `<span class="eq-selo">${c.links.length} link${c.links.length === 1 ? '' : 's'}</span>` : ''}${atrasado ? '<span class="eq-selo eq-selo-ajuste">atrasado</span>' : ''}${c.roteiro_ok && ['pendente', 'producao'].includes(c.etapa) ? '<span class="eq-selo">roteiro aprovado</span>' : ''}${c.responsavel ? `<span class="eq-ini" title="${esc(c.responsavel)}">${esc(iniciais(c.responsavel))}</span>` : ''}</span>
    </button></li>`;
  }
  const FILTRO_VISTA = {
    todos: () => true,
    semana: c => { const s = semana(); return !['aprovado', 'programado'].includes(c.etapa) && c.data && c.data <= s.fim; },
    ajustes: c => c.etapa === 'ajuste',
    aprovados: c => c.etapa === 'aprovado',
    programado: c => c.etapa === 'programado',
  };
  function desenhaQuadro() {
    const lista = visiveis();
    $('#vistas').innerHTML = Object.entries(VISTAS).map(([k, nome]) => {
      const n = k === 'todos' ? 0 : lista.filter(FILTRO_VISTA[k]).length;
      return `<button type="button" role="tab" data-vista="${k}" aria-selected="${vista === k}">${esc(nome)}${n ? `<small>${n}</small>` : ''}</button>`;
    }).join('');
    const titulo = filtro === BRUNNA ? 'Quadro da Brunna' : filtro ? `Quadro · ${cliente(+filtro).nome}` : 'Quadro geral';
    $('#b-quadro').textContent = titulo;
    desenhaDrive();
    if (vista === 'todos') {
      $('#quadro').className = 'eq-quadro';
      $('#quadro').innerHTML = ORDEM.map(e => {
        let itens = lista.filter(c => c.etapa === e);
        if (e === 'programado') itens = itens.slice(-30);
        return `<section class="eq-col e-${e}" data-etapa="${e}" aria-label="${esc(D.etapas[e])}">
          <h3 class="eq-col-cab"><i></i>${esc(D.etapas[e])}<small>${itens.length}</small></h3>
          <ul>${itens.map(cartao).join('') || '<li class="eq-vazio">Nada aqui</li>'}</ul></section>`;
      }).join('');
    } else {
      let itens = lista.filter(FILTRO_VISTA[vista]);
      if (vista === 'programado') itens = itens.slice(-60);
      const vazio = { ajustes: 'Nenhum ajuste pedido. 🎉', aprovados: 'Nada aprovado esperando programação.', programado: 'Nada programado ainda.' }[vista];
      const nota = '';
      $('#quadro').className = 'eq-lista-vista';
      $('#quadro').innerHTML = nota + (itens.length ? `<ul class="eq-lista">${itens.map(cartao).join('')}</ul>` : `<p class="eq-vazio">${vazio}</p>`);
    }
  }
  $('#vistas').addEventListener('click', ev => { const b = ev.target.closest('[data-vista]'); if (!b) return; vista = b.dataset.vista; desenhaQuadro(); });
  const quadro = $('#quadro');
  quadro.addEventListener('click', ev => { const b = ev.target.closest('.eq-card'); if (b) abreFicha(+b.dataset.id); });
  quadro.addEventListener('dragstart', ev => { const b = ev.target.closest('.eq-card'); if (!b) return; ev.dataTransfer.setData('text/plain', b.dataset.id); ev.dataTransfer.effectAllowed = 'move'; b.classList.add('arrastando'); });
  quadro.addEventListener('dragend', ev => { ev.target.closest?.('.eq-card')?.classList.remove('arrastando'); $$('.eq-col.alvo').forEach(c => c.classList.remove('alvo')); });
  quadro.addEventListener('dragover', ev => { const col = ev.target.closest('.eq-col'); if (!col) return; ev.preventDefault(); $$('.eq-col.alvo').forEach(c => c !== col && c.classList.remove('alvo')); col.classList.add('alvo'); });
  quadro.addEventListener('drop', ev => {
    const col = ev.target.closest('.eq-col'); if (!col) return; ev.preventDefault(); col.classList.remove('alvo');
    const id = +ev.dataTransfer.getData('text/plain'); if (id) mudaEtapa(id, col.dataset.etapa);
  });

  // regras (iguais às do servidor): a Brunna pode tudo; no quadro da Brunna a equipe também pode tudo.
  // Nos clientes: mandar para o cliente e aprovar é com a Brunna; programar só depois de aprovado.
  function motivo(c, etapa, comCliente) {
    if (dona() || c.cliente_id === null || (etapa === c.etapa && !comCliente)) return '';
    if (c.etapa === 'aprovacao' && c.com_cliente) return 'Esse conteúdo está com o cliente. Só a Brunna mexe agora.';
    if (comCliente) return 'Mandar para o cliente é com a Brunna.';
    if (etapa === 'aprovado') return 'Aprovar é com a Brunna ou com o cliente pelo link.';
    if (etapa === 'programado' && c.etapa !== 'aprovado') return 'Só dá para programar depois de aprovado.';
    if (['aprovado', 'programado'].includes(c.etapa) && etapa !== 'programado') return 'Depois de aprovado, só a Brunna volta o conteúdo.';
    return '';
  }

  async function mudaEtapa(id, etapa, extra = {}) {
    const c = D.conteudos.find(x => x.id === id); if (!c) return;
    const comCliente = etapa === 'aprovacao' && extra.com_cliente === true;
    if (c.etapa === etapa && !extra.ajuste && !(etapa === 'aprovacao' && 'com_cliente' in extra && comCliente !== c.com_cliente)) return;
    const m = motivo(c, etapa, comCliente); if (m) return aviso(m, true);
    if (etapa === 'ajuste' && !extra.ajuste) { ajustePara = { id, extra }; $('#a-texto').value = ''; $('#a-erro').textContent = ''; $('#ajuste').showModal(); return; }
    if (etapa === 'programado' && !c.data) { aviso('Coloque a data antes de programar.', true); abreFicha(id); form.elements.data.focus(); return; }
    await salva(id, { etapa, com_cliente: comCliente, ...extra });
    aviso(`Foi para "${D.etapas[etapa]}${comCliente ? ' · com o cliente' : ''}"`);
  }

  async function salva(id, campos) {
    try {
      const { conteudo } = await api('?id=' + id, { method: 'PATCH', body: { ...campos, por: eu } });
      conteudo.links = conteudo.links || [];
      const i = D.conteudos.findIndex(x => x.id === id); if (i >= 0) D.conteudos[i] = conteudo;
      desenha();
      return conteudo;
    } catch (e) { aviso(e.message, true); throw e; }
  }

  // ——— ficha ———
  const ficha = $('#ficha'), form = $('#ficha-form');
  const CAMPOS = ['titulo', 'data', 'hora', 'formato', 'responsavel', 'video_url', 'modelo', 'intencao', 'roteiro', 'legenda', 'gravacao'];
  function abreFicha(id) { aberto = id; $('#f-salvo').textContent = ''; preencheFicha(); if (!ficha.open) ficha.showModal(); ajustaTitulo(); }
  function preencheFicha() {
    const c = D.conteudos.find(x => x.id === aberto); if (!c) { ficha.close(); return; }
    const k = cliente(c.cliente_id), meu = c.cliente_id === null;
    $('#f-resp').innerHTML = '<option value="">Ninguém ainda</option>' + [...new Set([...D.pessoas.map(p => p.nome), 'Brunna', c.responsavel].filter(Boolean))].map(n => `<option>${esc(n)}</option>`).join('');
    for (const n of CAMPOS) { const el = form.elements[n]; if (el && document.activeElement !== el) el.value = c[n] || ''; }
    const abrir = $('#f-abrir'); abrir.hidden = !c.video_url; if (c.video_url) abrir.href = c.video_url;
    $('#f-cliente').innerHTML = `<span class="eq-chip" aria-pressed="false"><i style="--cor:${corDe(c.cliente_id)}"></i>${meu ? 'Quadro da Brunna' : esc(k.nome)}</span>${k.instagram ? `<span>@${esc(String(k.instagram).replace(/^@/, ''))}</span>` : ''}${c.origem !== 'manual' ? `<span>· veio do cronograma (${esc({ pdf: 'PDF', imagem: 'print', texto: 'digitado' }[c.origem] || c.origem)})</span>` : ''}${c.data ? '' : '<span class="eq-selo eq-selo-ajuste">data a confirmar</span>'}`;
    $('#f-etapas').innerHTML = ORDEM.map(e => `<button type="button" class="e-${e}" data-etapa="${e}" aria-pressed="${c.etapa === e}" ${motivo(c, e) ? `disabled title="${esc(motivo(c, e))}"` : ''}><i></i>${esc(D.etapas[e])}</button>`).join('');
    const aj = $('#f-ajuste'); aj.hidden = !c.ajuste; aj.className = 'eq-ajuste' + (c.ajuste_por === 'cliente' ? ' cliente' : '');
    aj.innerHTML = c.ajuste ? `<b>${c.ajuste_por === 'cliente' ? 'Pedido do cliente' : c.ajuste_por ? 'Pedido de ' + esc(c.ajuste_por) : 'Ajuste pedido'}</b>${esc(c.ajuste)}` : '';
    // atalhos de cada status
    const acoes = [], podeAprovar = dona() || meu;
    if (['pendente', 'producao'].includes(c.etapa)) acoes.push(btn('producao', 'Estou fazendo', c.etapa === 'producao'), btn('aprovacao', meu || dona() ? 'Pronto, mandar para aprovação' : 'Pronto, mandar para a Brunna'));
    else if (c.etapa === 'ajuste') {
      acoes.push(btn('aprovacao', meu || dona() ? 'Ajuste feito, mandar para aprovação' : 'Ajuste feito, mandar para a Brunna'));
      if (dona() && !meu) acoes.push(btn('cliente', 'Ajuste feito, mandar direto pro cliente', true));
    } else if (c.etapa === 'aprovacao' && c.com_cliente) {
      acoes.push('<p>Está com o cliente no link de aprovação.</p>');
      if (dona()) acoes.push(btn('aprovado', 'Cliente aprovou por fora'), btn('ajuste', 'Cliente pediu ajuste', true), btn('copia', 'Copiar link do cliente', true));
    } else if (c.etapa === 'aprovacao') {
      if (dona() && !meu) acoes.push('<p>Está esperando a sua aprovação.</p>', btn('cliente', 'Aprovar e mandar pro cliente'), btn('aprovado', 'Aprovar direto', true), btn('ajuste', 'Pedir ajuste', true));
      else if (podeAprovar) acoes.push(btn('aprovado', 'Aprovar'), btn('ajuste', 'Pedir ajuste', true));
      else acoes.push('<p>Esperando a Brunna aprovar.</p>');
    } else if (c.etapa === 'aprovado') acoes.push(`<p>Aprovado. ${c.data ? `Confira data e hora (${dataCurta(c.data)}${c.hora ? ' · ' + esc(c.hora) : ''}) e programe.` : 'Coloque a data e a hora e programe.'}</p>`, btn('programado', 'Marcar como programado'));
    else if (c.etapa === 'programado') { acoes.push(`<p>Programado para ${dataCurta(c.data)}${c.hora ? ' às ' + esc(c.hora) : ''}.</p>`); if (podeAprovar) acoes.push(btn('aprovado', 'Desprogramar', true)); }
    $('#f-acoes').innerHTML = acoes.join(''); $('#f-acoes').hidden = !acoes.length;
    desenhaLinks(c);
    $('#f-hist').innerHTML = [...c.historico].reverse().slice(0, 30).map(h => `<li><b>${esc(h.por)}</b> · ${esc(h.texto)} <small>${new Date(h.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></li>`).join('') || '<li>Sem movimento ainda.</li>';
  }
  const btn = (acao, texto, claro) => `<button type="button" class="${claro ? 'ad-botao' : 'btn btn-laranja btn-sem-seta'}" data-acao="${acao}">${esc(texto)}</button>`;
  function ajustaTitulo() { const t = $('#f-titulo'); t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  $('#f-titulo').addEventListener('input', ajustaTitulo);

  $('#f-etapas').addEventListener('click', ev => { const b = ev.target.closest('[data-etapa]'); if (b && !b.disabled) mudaEtapa(aberto, b.dataset.etapa); });
  $('#f-acoes').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const a = b.dataset.acao, c = D.conteudos.find(x => x.id === aberto);
    if (a === 'cliente') {
      const k = cliente(c.cliente_id);
      await mudaEtapa(aberto, 'aprovacao', { com_cliente: true });
      if (!k.aprovacao_codigo) aviso(`Foi para o cliente. Crie o link de ${k.nome} na aba Clientes para ele ver.`, true);
      return;
    }
    if (a === 'copia') return copiaLink(cliente(c.cliente_id));
    mudaEtapa(aberto, a);
  });
  $('#ajuste-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const t = $('#a-texto').value.trim(); if (t.length < 3) { $('#a-erro').textContent = 'Escreva o que precisa mudar.'; return; }
    const alvo = ajustePara || { id: aberto, extra: {} };
    try { await salva(alvo.id, { etapa: 'ajuste', com_cliente: false, ajuste: t, ...alvo.extra }); $('#ajuste').close(); aviso('Foi para "Ajuste" com o pedido'); } catch (e) { $('#a-erro').textContent = e.message; }
  });
  $('#ajuste').addEventListener('close', () => { ajustePara = null; });

  // links do conteúdo (Drive, arte, referência)
  function desenhaLinks(c) {
    $('#f-links').innerHTML = c.links.map((l, i) => {
      let host = ''; try { host = new URL(l.url).hostname.replace(/^www\./, ''); } catch {}
      return `<li><span class="eq-selo">${esc(TIPOS_LINK[l.tipo] || 'Link')}</span><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.nome || host || l.url)}</a><button type="button" data-tira-link="${i}" aria-label="Tirar este link">×</button></li>`;
    }).join('') || '<li class="eq-vazio-link">Nenhum link ainda.</li>';
  }
  async function poeLink() {
    const c = D.conteudos.find(x => x.id === aberto); if (!c) return;
    const url = $('#f-link-url').value.trim(), nome = $('#f-link-nome').value.trim();
    if (!/^https:\/\/\S+$/i.test(url)) { aviso('O link precisa começar com https://', true); $('#f-link-url').focus(); return; }
    try { await salva(c.id, { links: [...c.links, { tipo: $('#f-link-tipo').value, url, nome }] }); $('#f-link-url').value = ''; $('#f-link-nome').value = ''; aviso('Link salvo'); } catch {}
  }
  $('#f-link-add').addEventListener('click', poeLink);
  $('#f-link-url').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); poeLink(); } });
  $('#f-link-nome').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); poeLink(); } });
  $('#f-links').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-tira-link]'); if (!b) return;
    const c = D.conteudos.find(x => x.id === aberto);
    try { await salva(c.id, { links: c.links.filter((_, i) => i !== +b.dataset.tiraLink) }); } catch {}
  });

  // cada campo salva sozinho ao sair dele
  form.addEventListener('change', async ev => {
    const el = ev.target; if (!CAMPOS.includes(el.name) || !aberto) return;
    const c = D.conteudos.find(x => x.id === aberto); const v = el.value.trim();
    if ((c[el.name] || '') === v) return;
    if (el.name === 'titulo' && !v) { el.value = c.titulo; return; }
    if (el.name === 'video_url' && v && !/^https:\/\//i.test(v)) { aviso('O link precisa começar com https://', true); return; }
    $('#f-salvo').textContent = 'Salvando…';
    try { await salva(aberto, { [el.name]: v }); $('#f-salvo').textContent = 'Salvo'; } catch { $('#f-salvo').textContent = ''; }
  });
  form.addEventListener('submit', ev => ev.preventDefault());
  $('#f-excluir').addEventListener('click', async () => {
    const c = D.conteudos.find(x => x.id === aberto);
    if (!c || !confirm(`Excluir "${c.titulo}"? Não dá para desfazer.`)) return;
    try { await api('?id=' + c.id, { method: 'DELETE' }); D.conteudos = D.conteudos.filter(x => x.id !== c.id); ficha.close(); desenha(); aviso('Excluído'); }
    catch (e) { aviso(e.message, true); }
  });
  ficha.addEventListener('close', () => { if (document.activeElement && ficha.contains(document.activeElement)) document.activeElement.blur(); aberto = null; });
  document.addEventListener('click', ev => { const f = ev.target.closest('[data-fecha]'); if (f) f.closest('dialog').close(); });
  $$('dialog').forEach(d => d.addEventListener('click', ev => { if (ev.target === d) d.close(); }));

  // ——— novo conteúdo ———
  const opcoesQuadro = () => `<option value="${BRUNNA}">Brunna (meu conteúdo)</option>` + D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
  const idDoQuadro = v => (v === BRUNNA ? null : +v);
  function abreNovo(data) {
    const f = $('#novo-form'); f.reset(); $('#n-erro').textContent = '';
    $('#n-cliente').innerHTML = opcoesQuadro();
    $('#n-cliente').value = filtro || (D.clientes[0] ? D.clientes[0].id : BRUNNA);
    if (data) f.elements.data.value = data;
    $('#novo').showModal(); f.elements.titulo.focus();
  }
  $('#novo-btn').addEventListener('click', () => abreNovo());
  $('#novo-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, b = Object.fromEntries(new FormData(f));
    if (!b.titulo.trim()) { $('#n-erro').textContent = 'Dê um nome para o conteúdo.'; return; }
    try {
      const { conteudo } = await api('', { method: 'POST', body: { ...b, cliente_id: idDoQuadro(b.cliente_id), por: eu } });
      conteudo.links = conteudo.links || [];
      D.conteudos.push(conteudo); $('#novo').close(); desenha(); abreFicha(conteudo.id);
    } catch (e) { $('#n-erro').textContent = e.message; }
  });

  // ——— calendário ———
  function desenhaCalendario() {
    const { a, m } = mes;
    $('#mes-nome').textContent = `${MESES[m]} ${a}`;
    const prim = new Date(a, m, 1), ini = (prim.getDay() + 6) % 7; // segunda primeiro
    const dias = new Date(a, m + 1, 0).getDate(), total = Math.ceil((ini + dias) / 7) * 7;
    const porDia = {};
    visiveis().forEach(c => { if (c.data) (porDia[c.data] = porDia[c.data] || []).push(c); });
    const hoje = hojeISO();
    let h = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(n => `<div class="eq-cal-dia-nome">${n}</div>`).join('');
    for (let i = 0; i < total; i++) {
      const d = new Date(a, m, i - ini + 1), dia = iso(d);
      const itens = porDia[dia] || [], fora = d.getMonth() !== m;
      h += `<div class="eq-dia${fora ? ' fora' : ''}${dia === hoje ? ' hoje' : ''}${itens.length ? '' : ' vazio'}">
        <span class="eq-dia-num"><span>${d.getDate()}<span class="ad-so-cel"> ${d.toLocaleDateString('pt-BR', { weekday: 'short' })}</span></span><button type="button" data-novo="${dia}" aria-label="Novo conteúdo em ${dataCurta(dia)}">+</button></span>
        ${itens.map(c => `<button type="button" class="eq-ev e-${c.etapa}" data-id="${c.id}" title="${esc(cliente(c.cliente_id).nome + ' · ' + c.titulo + ' · ' + nomeEtapa(c))}"><i style="--cor:${corDe(c.cliente_id)}"></i><span>${c.hora ? esc(c.hora) + ' ' : ''}${esc(c.titulo)}</span></button>`).join('')}
      </div>`;
    }
    $('#cal').innerHTML = h;
    $('#legenda').innerHTML = ORDEM.map(e => `<span class="e-${e}"><i></i>${esc(D.etapas[e])}</span>`).join('');
    const sem = visiveis().filter(c => !c.data && c.etapa !== 'programado');
    $('#semdata').innerHTML = sem.length ? `<p class="ad-rotulo">Data a confirmar (${sem.length})</p><div class="eq-legenda">${sem.map(c => `<button type="button" class="eq-ev e-${c.etapa}" data-id="${c.id}" style="width:auto"><i style="--cor:${corDe(c.cliente_id)}"></i><span>${esc(c.titulo)}</span></button>`).join('')}</div>` : '';
  }
  $('[data-aba="calendario"]').addEventListener('click', ev => {
    const n = ev.target.closest('[data-novo]'); if (n) return abreNovo(n.dataset.novo);
    const b = ev.target.closest('.eq-ev[data-id]'); if (b) abreFicha(+b.dataset.id);
  });
  const vaiMes = d => { const x = new Date(mes.a, mes.m + d, 1); mes = { a: x.getFullYear(), m: x.getMonth() }; desenhaCalendario(); };
  $('#mes-ant').addEventListener('click', () => vaiMes(-1));
  $('#mes-prox').addEventListener('click', () => vaiMes(1));
  $('#mes-hoje').addEventListener('click', () => { const d = new Date(); mes = { a: d.getFullYear(), m: d.getMonth() }; desenhaCalendario(); });

  // ——— prévia da página que o cliente recebe ———
  let previaCli = 0;
  const camposCliente = c => ({ id: c.id, data: c.data, hora: c.hora, formato: c.formato, modelo: c.modelo, intencao: c.intencao, titulo: c.titulo, legenda: c.legenda, roteiro: c.roteiro, gravacao: c.gravacao, video_url: c.video_url, links: (c.links || []).filter(l => ['arte', 'drive'].includes(l.tipo)) });
  const comOCliente = c => c.etapa === 'aprovacao' && c.com_cliente;
  function dadosPrevia() {
    const k = cliente(previaCli), meus = D.conteudos.filter(c => c.cliente_id === previaCli);
    const h = new Date(), ini0 = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01`, f3 = new Date(h.getFullYear(), h.getMonth() + 3, 1);
    const fim3 = `${f3.getFullYear()}-${String(f3.getMonth() + 1).padStart(2, '0')}-01`;
    const roteiroPend = c => ['pendente', 'producao'].includes(c.etapa) && !c.roteiro_ok && c.data && c.data >= ini0 && c.data < fim3;
    let pend = meus.filter(c => comOCliente(c) || roteiroPend(c)), exemplo = false;
    if (!pend.length) {
      const ini = `${mes.a}-${String(mes.m + 1).padStart(2, '0')}`;
      pend = meus.filter(c => !['aprovado', 'programado'].includes(c.etapa) && c.data && c.data.startsWith(ini)).slice(0, 6);
      if (!pend.length) pend = meus.filter(c => !['aprovado', 'programado'].includes(c.etapa)).slice(0, 6);
      exemplo = pend.length > 0;
    }
    pend.sort((a, b) => String(a.data || '9').localeCompare(String(b.data || '9')));
    const ok = meus.filter(c => ['aprovado', 'programado'].includes(c.etapa)).slice(-8);
    return { k, exemplo, n: pend.length, dados: { cliente: k.nome, itens: [...pend.map(c => ({ ...camposCliente(c), etapa: 'aprovacao', fase: roteiroPend(c) ? 'roteiro' : 'final' })), ...ok.map(c => ({ ...camposCliente(c), etapa: c.etapa }))], calendario: meus.filter(c => c.data).map(c => ({ data: c.data, hora: c.hora, formato: c.formato, titulo: c.titulo })) } };
  }
  window.bwPreviaAprovar = () => dadosPrevia().dados;
  function desenhaPrevia() {
    const { k, exemplo, n } = dadosPrevia();
    $('#p-cliente').value = previaCli;
    $('#p-nota').innerHTML = !n ? `Nada de ${esc(k.nome)} para mostrar ainda. Crie conteúdos no quadro ou suba o cronograma.`
      : exemplo ? `Nenhum conteúdo de ${esc(k.nome)} está com o cliente agora, então a prévia usa ${n === 1 ? 'o conteúdo' : `os ${n} conteúdos`} do mês como exemplo. Pode clicar à vontade: nada é enviado.`
      : `${n} conteúdo${n === 1 ? '' : 's'} esperando ${esc(k.nome)}. Pode clicar à vontade: nada é enviado.`;
    $('#p-acoes').innerHTML = k.aprovacao_codigo
      ? `<button type="button" class="ad-botao" data-copia-link="${k.id}">Copiar link</button><a class="ad-botao" href="${esc(linkDe(k))}" target="_blank" rel="noopener">Abrir o link de verdade</a>`
      : (dona() ? `<button type="button" class="ad-botao" data-cria-link="${k.id}">Criar link</button>` : '<small>A Brunna cria o link na aba Clientes</small>');
    $('#p-tela').src = '/aprovar?previa=1&t=' + Date.now();
  }
  $('#ver-previa').addEventListener('click', () => {
    if (!D.clientes.length) return aviso('Nenhum cliente atual ainda.', true);
    $('#p-cliente').innerHTML = D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    previaCli = (filtro && filtro !== BRUNNA ? +filtro : 0) || (D.clientes.find(c => D.conteudos.some(x => x.cliente_id === c.id && comOCliente(x))) || D.clientes[0]).id;
    desenhaPrevia(); $('#previa').showModal();
  });
  $('#p-cliente').addEventListener('change', ev => { previaCli = +ev.target.value; desenhaPrevia(); });
  $('#p-acoes').addEventListener('click', ev => linkAcoes(ev, desenhaPrevia));

  // ——— cronogramas: PDF, print ou digitado → prévia editável → quadro e calendário ———
  function desenhaCronoClientes() {
    const s = $('#crono-cliente'), atual = s.value;
    s.innerHTML = '<option value="">Escolha de quem é</option>' + opcoesQuadro();
    s.value = atual;
  }
  function falha(msg) { const f = $('#crono-falha'); f.hidden = !msg; f.textContent = msg || ''; if (msg) $('#crono-status').textContent = ''; }
  function status(msg) { $('#crono-status').textContent = msg; }
  $('#crono-modos').addEventListener('click', ev => {
    const b = ev.target.closest('[data-modo]'); if (!b) return;
    origemCrono = b.dataset.modo;
    $$('#crono-modos [data-modo]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    $$('[data-modo-painel]').forEach(p => { p.hidden = p.dataset.modoPainel !== origemCrono; });
    falha('');
  });
  async function leCronograma(fazTexto, origem) {
    falha(''); $('#crono-previa').hidden = true; origemCrono = origem;
    try {
      const texto = await fazTexto();
      if (!texto || !texto.trim()) throw new Error(origem === 'imagem' ? 'Não consegui ler nenhum texto nesse print. Tente um print mais nítido, sem cortar as datas.' : 'Não achei texto nenhum para ler.');
      lidos = window.bwLeQualquer(texto).map(i => ({ ...i, ok: true }));
      if (!lidos.length) throw new Error('Li o arquivo, mas não achei conteúdos nele. Confira se é o cronograma ou digite os itens na aba "Digitar".');
      const sem = lidos.filter(i => !i.data).length;
      status(`Achei ${lidos.length} conteúdo${lidos.length === 1 ? '' : 's'}${sem ? `, ${sem} com data a confirmar` : ''}. Confira, corrija o que precisar e salve.`);
      desenhaLidos();
    } catch (e) {
      console.error(e);
      falha(`Não deu certo: ${e.message || 'erro desconhecido'}`);
    }
  }
  $('#crono-pdf').addEventListener('change', ev => {
    const arq = ev.target.files[0]; if (!arq) return;
    if (!/pdf$/i.test(arq.type) && !/\.pdf$/i.test(arq.name)) { falha(`"${arq.name}" não é um PDF. Para imagem, use a aba "Print".`); ev.target.value = ''; return; }
    if (arq.size > 30e6) { falha('Esse PDF passa de 30 MB. Exporte uma versão menor e tente de novo.'); ev.target.value = ''; return; }
    status('Lendo o PDF…');
    leCronograma(() => window.bwTextoDoPdf(arq, p => status(`PDF escaneado: lendo as páginas… ${Math.round(p * 100)}%`)), 'pdf');
  });
  $('#crono-img').addEventListener('change', ev => {
    const arqs = [...ev.target.files]; if (!arqs.length) return;
    const ruim = arqs.find(a => !/^image\//.test(a.type)); if (ruim) { falha(`"${ruim.name}" não é uma imagem (use PNG ou JPG).`); ev.target.value = ''; return; }
    const grande = arqs.find(a => a.size > 15e6); if (grande) { falha(`"${grande.name}" passa de 15 MB. Mande um print menor.`); ev.target.value = ''; return; }
    status('Lendo o print… (a primeira vez demora um pouco)');
    leCronograma(() => window.bwTextoDaImagem(arqs, p => status(`Lendo o print… ${Math.round(p * 100)}%`)), 'imagem');
  });
  $('#crono-ler').addEventListener('click', () => {
    const t = $('#crono-texto').value; if (t.trim().length < 3) { falha('Escreva pelo menos um conteúdo, um por linha.'); return; }
    leCronograma(async () => t, 'texto');
  });

  // prévia editável: cada célula muda o item; dá para tirar, acrescentar e corrigir a data
  function desenhaLidos() {
    $('#crono-linhas').innerHTML = lidos.map((i, n) => `<tr class="${i.ok ? '' : 'fora'}">
      <td><input type="checkbox" data-n="${n}" data-k="ok" ${i.ok ? 'checked' : ''} aria-label="Trazer este conteúdo"></td>
      <td><input type="date" data-n="${n}" data-k="data" value="${esc(i.data || '')}" aria-label="Data">${i.data ? '' : '<small class="eq-confirmar">a confirmar</small>'}</td>
      <td><input type="time" data-n="${n}" data-k="hora" value="${esc(i.hora || '')}" aria-label="Hora"></td>
      <td><input data-n="${n}" data-k="formato" value="${esc(i.formato || '')}" list="formatos" maxlength="40" aria-label="Formato"></td>
      <td><input data-n="${n}" data-k="titulo" value="${esc(i.titulo || '')}" maxlength="200" aria-label="Título"></td>
      <td><textarea data-n="${n}" data-k="roteiro" rows="1" maxlength="8000" aria-label="Roteiro ou observação">${esc(i.roteiro || '')}</textarea></td>
    </tr>`).join('');
    $('#crono-todos').checked = lidos.every(i => i.ok);
    $('#crono-erro').textContent = ''; $('#crono-previa').hidden = false;
    contaLidos();
  }
  function contaLidos() {
    const n = lidos.filter(i => i.ok && (i.titulo || '').trim()).length, sem = lidos.filter(i => i.ok && !i.data).length;
    $('#crono-importa').textContent = `Criar ${n} no quadro e no calendário`;
    $('#crono-resumo').textContent = sem ? `${sem} sem data: entram como "data a confirmar" (aparecem embaixo do calendário).` : '';
  }
  $('#crono-linhas').addEventListener('input', ev => {
    const el = ev.target.closest('[data-k]'); if (!el) return;
    const i = lidos[+el.dataset.n], k = el.dataset.k;
    i[k] = k === 'ok' ? el.checked : el.value;
    if (k === 'ok') el.closest('tr').classList.toggle('fora', !el.checked);
    if (k === 'data') { const s = el.parentElement.querySelector('.eq-confirmar'); if (el.value && s) s.remove(); else if (!el.value && !s) el.insertAdjacentHTML('afterend', '<small class="eq-confirmar">a confirmar</small>'); }
    contaLidos();
  });
  $('#crono-todos').addEventListener('change', ev => { lidos.forEach(i => { i.ok = ev.target.checked; }); desenhaLidos(); });
  $('#crono-linha').addEventListener('click', () => { lidos.push({ ok: true, data: null, hora: null, formato: '', titulo: '' }); desenhaLidos(); $$('#crono-linhas [data-k="titulo"]').pop().focus(); });
  $('#crono-cancela').addEventListener('click', () => { $('#crono-form').reset(); $('#crono-previa').hidden = true; status(''); falha(''); lidos = []; });
  $('#crono-importa').addEventListener('click', async () => {
    const quem = $('#crono-cliente').value;
    if (!quem) { $('#crono-erro').textContent = 'Escolha de quem é o cronograma (lá em cima).'; $('#crono-cliente').focus(); return; }
    const itens = lidos.filter(i => i.ok && (i.titulo || '').trim()).map(({ ok, ...i }) => ({ ...i, data: i.data || null }));
    if (!itens.length) { $('#crono-erro').textContent = 'Marque pelo menos um conteúdo com título.'; return; }
    const b = $('#crono-importa'); b.disabled = true; $('#crono-erro').textContent = '';
    try {
      const r = await api('?acao=importar', { method: 'POST', body: { cliente_id: idDoQuadro(quem), itens, por: eu, origem: origemCrono } });
      aviso(`${r.novos} conteúdo${r.novos === 1 ? '' : 's'} criado${r.novos === 1 ? '' : 's'}${r.sem_data ? ` · ${r.sem_data} com data a confirmar` : ''}${r.repetidos ? ` · ${r.repetidos} já existia${r.repetidos === 1 ? '' : 'm'}` : ''}`);
      $('#crono-cancela').click(); $('#crono-texto').value = '';
      const pri = itens.map(i => i.data).filter(Boolean).sort()[0];
      if (pri) mes = { a: +pri.slice(0, 4), m: +pri.slice(5, 7) - 1 };
      filtro = quem;
      await carrega(false);
      history.replaceState(null, '', '#calendario'); mostraAba('calendario');
    } catch (e) { $('#crono-erro').textContent = `Não salvou: ${e.message}`; }
    finally { b.disabled = false; }
  });

  // ——— pendências da semana: checklist de tarefas + conteúdos da semana ———
  const GRUPOS = { atrasada: 'Atrasadas', semana: 'Até domingo', sem: 'Sem prazo', depois: 'Mais pra frente' };
  const grupoDe = (p, s, hoje) => (!p.prazo ? 'sem' : p.prazo < hoje ? 'atrasada' : p.prazo <= s.fim ? 'semana' : 'depois');
  const pendDoQuadro = p => !filtro || (filtro === BRUNNA ? p.cliente_id === null : p.cliente_id === +filtro);
  const conteudosDaSemana = () => visiveis().filter(FILTRO_VISTA.semana).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  // o próximo passo de cada conteúdo vira o item do checklist
  function passo(c) {
    const meu = c.cliente_id === null, livre = meu || dona();
    if (c.etapa === 'pendente') return { etapa: 'producao', texto: 'Começar a produção' };
    if (c.etapa === 'producao') return { etapa: 'aprovacao', texto: livre ? 'Pronto, mandar para aprovação' : 'Pronto, mandar para a Brunna' };
    if (c.etapa === 'ajuste') return { etapa: 'aprovacao', texto: livre ? 'Ajuste feito, mandar para aprovação' : 'Ajuste feito, mandar para a Brunna' };
    if (c.etapa === 'aprovacao' && meu) return { etapa: 'aprovado', texto: 'Aprovar' };
    if (c.etapa === 'aprovacao' && c.com_cliente) return dona() ? { etapa: 'aprovado', texto: 'Cliente aprovou' } : { texto: 'Com o cliente: esperando aprovar pelo link' };
    if (c.etapa === 'aprovacao') return dona() ? { etapa: 'aprovacao', cliente: true, texto: 'Aprovar e mandar pro cliente' } : { texto: 'Esperando a Brunna aprovar' };
    return null;
  }
  function chipQuadro(cid) { return cid === null ? '' : `<span class="eq-selo"><i class="eq-bolinha" style="--cor:${corDe(cid)}"></i>${esc(cliente(cid).nome)}</span>`; }
  function itemTarefa(p, hoje) {
    const atrasada = !p.feito && p.prazo && p.prazo < hoje;
    return `<li class="eq-check${p.feito ? ' feito' : ''}">
      <label><input type="checkbox" data-pend="${p.id}" ${p.feito ? 'checked' : ''}><span>${esc(p.texto)}</span></label>
      <span class="eq-check-info">${chipQuadro(p.cliente_id)}${p.prazo ? `<span class="eq-selo${atrasada ? ' eq-selo-ajuste' : ''}">até ${dataCurta(p.prazo)}</span>` : ''}${p.responsavel ? `<span class="eq-ini" title="${esc(p.responsavel)}">${esc(iniciais(p.responsavel))}</span>` : ''}${p.feito && p.feito_por ? `<small>feito por ${esc(p.feito_por)}</small>` : ''}</span>
      <button type="button" class="eq-check-edita" data-edita-pend="${p.id}" aria-label="Editar: ${esc(p.texto)}">Editar</button>
    </li>`;
  }
  function desenhaPendencias() {
    const s = semana(), hoje = hojeISO(), todas = D.pendencias || [];
    const abertas = todas.filter(p => !p.feito), minhas = todas.filter(pendDoQuadro);
    const urgentes = abertas.filter(p => p.prazo && p.prazo <= s.fim).length + D.conteudos.filter(FILTRO_VISTA.semana).filter(c => c.data < hoje).length;
    const b = $('#ilha-pend'); b.hidden = !urgentes; b.textContent = urgentes;
    $('#pend-semana').textContent = `Semana de ${dataCurta(s.ini)} a ${dataCurta(s.fim)}${filtro ? ' · ' + (filtro === BRUNNA ? 'Brunna' : cliente(+filtro).nome) : ''}`;
    const abertasQ = minhas.filter(p => !p.feito), feitas = minhas.filter(p => p.feito);
    let h = Object.entries(GRUPOS).map(([g, nome]) => {
      const itens = abertasQ.filter(p => grupoDe(p, s, hoje) === g); if (!itens.length) return '';
      return `<p class="eq-check-grupo${g === 'atrasada' ? ' atrasada' : ''}">${nome} <small>${itens.length}</small></p><ul class="eq-checklist">${itens.map(p => itemTarefa(p, hoje)).join('')}</ul>`;
    }).join('') || '<p class="eq-vazio">Nenhuma tarefa aberta. 🎉</p>';
    if (feitas.length) h += `<details class="eq-feitas"><summary>Feitas nos últimos 14 dias (${feitas.length})</summary><ul class="eq-checklist">${feitas.map(p => itemTarefa(p, hoje)).join('')}</ul></details>`;
    $('#pend-tarefas').innerHTML = h;
    desenhaEquipePend(); desenhaRend();
    const cs = conteudosDaSemana();
    $('#pend-conteudos').innerHTML = cs.length ? `<ul class="eq-checklist">${cs.map(c => {
      const p = passo(c), atrasado = c.data < hoje;
      return `<li class="eq-check">
        <label><input type="checkbox" data-passo="${c.id}" ${p && p.etapa ? '' : 'disabled'}><span><b>${esc(c.titulo)}</b><small class="eq-check-passo">${esc(p ? p.texto : D.etapas[c.etapa])}</small></span></label>
        <span class="eq-check-info">${chipQuadro(c.cliente_id) || '<span class="eq-selo">Brunna</span>'}<span class="eq-selo${atrasado ? ' eq-selo-ajuste' : ''}">${dataCurta(c.data)}${atrasado ? ' · atrasado' : ''}</span><span class="eq-selo e-${c.etapa}"><i></i>${esc(nomeEtapa(c))}</span>${c.formato ? `<span class="eq-selo">${esc(c.formato)}</span>` : ''}</span>
        <button type="button" class="eq-check-edita" data-abre="${c.id}">Abrir</button>
      </li>`;
    }).join('')}</ul>` : `<p class="eq-vazio">Nenhum conteúdo pendente até ${dataCurta(s.fim)}. 🎉</p>`;
  }
  $('#pend-tarefas').addEventListener('change', async ev => {
    const cx = ev.target.closest('[data-pend]'); if (!cx) return;
    const p = D.pendencias.find(x => x.id === +cx.dataset.pend); if (!p) return;
    const feito = cx.checked; cx.disabled = true;
    try { const r = await api('?pendencia=' + p.id, { method: 'PATCH', body: { feito, por: eu } }); Object.assign(p, r.pendencia); desenhaPendencias(); aviso(feito ? 'Feito ✓' : 'Voltou para as abertas'); }
    catch (e) { cx.checked = !feito; cx.disabled = false; aviso(e.message, true); }
  });
  $('#pend-conteudos').addEventListener('change', async ev => {
    const cx = ev.target.closest('[data-passo]'); if (!cx) return;
    const c = D.conteudos.find(x => x.id === +cx.dataset.passo), p = c && passo(c);
    if (!p || !p.etapa) { cx.checked = false; return; }
    cx.disabled = true;
    try { await mudaEtapa(c.id, p.etapa, p.cliente ? { com_cliente: true } : {}); } catch {}
    desenhaPendencias();
  });
  $('[data-aba="pendencias"]').addEventListener('click', ev => {
    const e = ev.target.closest('[data-edita-pend]'); if (e) return abrePend(+e.dataset.editaPend);
    const a = ev.target.closest('[data-abre]'); if (a) abreFicha(+a.dataset.abre);
  });

  // ——— pendências da equipe: cada conteúdo do cronograma vai para quem faz aquele formato, com prazo até a data do post ———
  const NOME_FORMATO = { video: 'Vídeo', carrossel: 'Carrossel', estatico: 'Estático', stories: 'Stories' };
  const tipoFormato = f => { const s = semAcento(f); if (/reel|video|tiktok|live/.test(s)) return 'video'; if (/carross/.test(s)) return 'carrossel'; if (/stor/.test(s)) return 'stories'; if (/estatic|post|arte|feed/.test(s)) return 'estatico'; return null; };
  const foneWhats = t => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 && d.length <= 11 ? '55' + d : d; };
  function daPessoa(p) {
    const s = semana(), hoje = hojeISO(), lim = (() => { const d = new Date(s.fim + 'T12:00:00'); d.setDate(d.getDate() + 7); return iso(d); })();
    const meus = D.conteudos
      .filter(c => ['pendente', 'producao', 'ajuste'].includes(c.etapa) && c.data && c.data <= lim)
      .filter(c => (c.responsavel ? c.responsavel === p.nome : (p.formatos || []).includes(tipoFormato(c.formato))))
      .sort((a, b) => a.data.localeCompare(b.data));
    const tarefas = (D.pendencias || []).filter(t => !t.feito && t.responsavel === p.nome);
    return {
      atrasados: meus.filter(c => c.data < hoje), semana: meus.filter(c => c.data >= hoje && c.data <= s.fim), proxima: meus.filter(c => c.data > s.fim),
      tarefas, total: meus.length + tarefas.length, s,
    };
  }
  const rotuloConteudo = c => `${c.formato || 'Conteúdo'} · ${cliente(c.cliente_id).nome} · ${c.titulo}`;
  function mensagemCobranca(p, x) {
    const nome = p.nome.split(' ')[0], l = [`Oi, ${nome}! Tudo bem? Passando as suas pendências 💛`];
    const bloco = (titulo, itens, fmt) => { if (itens.length) l.push('', titulo, ...itens.map(fmt)); };
    bloco('⚠️ *Atrasados*', x.atrasados, c => `• ${rotuloConteudo(c)}${c.etapa === 'ajuste' ? ' (ajuste)' : ''}: era até ${dataCurta(c.data)}`);
    bloco(`📅 *Até domingo (${dataCurta(x.s.fim)})*`, x.semana, c => `• ${rotuloConteudo(c)}${c.etapa === 'ajuste' ? ' (ajuste)' : ''}: até ${dataCurta(c.data)}`);
    bloco('🗓️ *Próxima semana*', x.proxima, c => `• ${rotuloConteudo(c)}: até ${dataCurta(c.data)}`);
    bloco('📝 *Outras tarefas*', x.tarefas, t => `• ${t.texto}${t.prazo ? `: até ${dataCurta(t.prazo)}` : ''}`);
    l.push('', x.atrasados.length ? 'Consegue me mandar os atrasados hoje? Me avisa se travou em alguma coisa. Obrigada!' : 'Me avisa se tiver alguma dúvida. Obrigada!');
    return l.join('\n');
  }
  function desenhaEquipePend() {
    const pessoas = D.pessoas || [];
    const algumFormato = pessoas.some(p => (p.formatos || []).length);
    $('#eqp-config').hidden = !dona();
    if (!pessoas.length) { $('#eqp').innerHTML = '<p class="eq-vazio">Ninguém na equipe ainda. Cadastre na aba Clientes.</p>'; return; }
    const item = (c, atrasado) => `<li><button type="button" data-abre="${c.id}"><span><b>${esc(c.formato || 'Conteúdo')}</b> · ${esc(cliente(c.cliente_id).nome)}</span><span>${esc(c.titulo)}</span><small class="${atrasado ? 'atrasado' : ''}">${atrasado ? 'era até' : 'até'} ${dataCurta(c.data)}${c.etapa === 'ajuste' ? ' · ajuste' : c.etapa === 'producao' ? ' · fazendo' : ''}</small></button></li>`;
    $('#eqp').innerHTML = (algumFormato || !dona() ? '' : '<p class="eq-erro-caixa eq-aviso-config">Diga o que cada uma faz em <b>Quem faz o quê</b> para as pendências saírem sozinhas do cronograma.</p>') + pessoas.map(p => {
      const x = daPessoa(p), fs = (p.formatos || []).map(f => NOME_FORMATO[f]).join(' · ');
      const grupo = (nome, itens, atrasado) => (itens.length ? `<p class="eq-check-grupo${atrasado ? ' atrasada' : ''}">${nome} <small>${itens.length}</small></p><ul class="eq-eqp-lista">${itens.map(c => item(c, atrasado)).join('')}</ul>` : '');
      const fone = foneWhats(p.telefone);
      const cobra = !dona() ? '' : !x.total ? '<span class="eq-eqp-ok">Nada para cobrar 🎉</span>'
        : fone ? `<a class="btn btn-laranja btn-sem-seta eq-eqp-whats" target="_blank" rel="noopener" href="https://wa.me/${fone}?text=${encodeURIComponent(mensagemCobranca(p, x))}">Cobrar no WhatsApp</a>`
        : `<button type="button" class="ad-botao" data-config="${p.id}">Cadastrar o WhatsApp</button>`;
      return `<section class="eq-eqp-col">
        <header><span class="eq-ini">${esc(iniciais(p.nome))}</span><b>${esc(p.nome)}</b><small>${fs || 'sem formato definido'}</small>${x.total ? `<em>${x.total}</em>` : ''}</header>
        ${grupo('Atrasados', x.atrasados, true)}${grupo(`Até domingo (${dataCurta(x.s.fim)})`, x.semana)}${grupo('Próxima semana', x.proxima)}
        ${x.tarefas.length ? `<p class="eq-check-grupo">Tarefas <small>${x.tarefas.length}</small></p><ul class="eq-eqp-lista">${x.tarefas.map(t => `<li><button type="button" data-edita-pend="${t.id}"><span>${esc(t.texto)}</span>${t.prazo ? `<small class="${t.prazo < hojeISO() ? 'atrasado' : ''}">até ${dataCurta(t.prazo)}</small>` : ''}</button></li>`).join('')}</ul>` : ''}
        ${x.total ? '' : '<p class="eq-vazio">Nada pendente até a próxima semana.</p>'}
        <footer>${cobra}</footer>
      </section>`;
    }).join('');
  }
  // abrir conteúdo/tarefa já é tratado pelo clique da aba Pendências
  $('#eqp').addEventListener('click', ev => { if (ev.target.closest('[data-config]')) abreQuemFaz(); });

  // ——— Drive: do cliente no quadro dele; da agência no quadro da Brunna (só a Brunna vê) ———
  const PASTA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>';
  function desenhaDrive() {
    const el = $('#q-drive'); let h = '';
    const botao = (url, nome) => `<a class="btn btn-laranja btn-sem-seta" href="${esc(url)}" target="_blank" rel="noopener">${PASTA}${esc(nome)} ↗</a>`;
    if (filtro && filtro !== BRUNNA) {
      const k = cliente(+filtro);
      h = k.drive_url ? botao(k.drive_url, `Drive de ${k.nome}`) + (dona() ? `<button type="button" class="ad-botao" data-drive="${k.id}">Trocar link</button>` : '')
        : dona() ? `<button type="button" class="ad-botao" data-drive="${k.id}">+ Link do Drive de ${esc(k.nome)}</button>`
        : '<small>Sem link do Drive ainda. A Brunna coloca.</small>';
    } else if (filtro === BRUNNA && dona()) {
      h = D.drive_agencia ? botao(D.drive_agencia, 'Drive da agência') + '<button type="button" class="ad-botao" data-drive="agencia">Trocar link</button>'
        : '<button type="button" class="ad-botao" data-drive="agencia">+ Link do Drive da agência</button>';
    }
    el.innerHTML = h; el.hidden = !h;
  }
  async function mudaDrive(qual) {
    const agencia = qual === 'agencia', k = agencia ? null : cliente(+qual);
    const atual = agencia ? D.drive_agencia : k.drive_url;
    const url = prompt(`Cole o link da pasta do Google Drive ${agencia ? 'da agência' : 'de ' + k.nome} (deixe vazio para tirar):`, atual || '');
    if (url === null) return;
    try {
      if (agencia) D.drive_agencia = (await api('?acao=drive', { method: 'POST', body: { url: url.trim() } })).url;
      else k.drive_url = (await api('?cliente=' + k.id, { method: 'PATCH', body: { drive_url: url.trim() } })).cliente.drive_url;
      desenhaDrive(); desenhaClientes(); aviso(url.trim() ? 'Link do Drive salvo' : 'Link do Drive tirado');
    } catch (e) { aviso(e.message, true); }
  }
  $('#q-drive').addEventListener('click', ev => { const b = ev.target.closest('[data-drive]'); if (b) mudaDrive(b.dataset.drive); });

  // ——— rendimento da equipe (só a Brunna): os números saem do quadro; a nota de 0 a 10 é dela ———
  let rendMes = (() => { const d = new Date(); return { a: d.getFullYear(), m: d.getMonth() }; })();
  const chaveMes = x => `${x.a}-${String(x.m + 1).padStart(2, '0')}`;
  const ehDela = (c, p) => (c.responsavel ? c.responsavel === p.nome : (p.formatos || []).includes(tipoFormato(c.formato)));
  const entregueEm = c => { const e = (c.historico || []).find(h => /→ Em aprovação/.test(h.texto || '')); return e ? iso(new Date(e.em)) : null; };
  function rendimento(p, mes) {
    const hoje = hojeISO();
    const meus = D.conteudos.filter(c => c.data && c.data.startsWith(mes) && ehDela(c, p));
    const feitos = meus.filter(c => ['aprovacao', 'aprovado', 'programado'].includes(c.etapa));
    const noPrazo = feitos.filter(c => { const e = entregueEm(c); return !e || e <= c.data; }).length;
    const atrasados = meus.filter(c => !feitos.includes(c) && c.data < hoje).length;
    const ajustes = meus.filter(c => c.etapa === 'ajuste' || (c.historico || []).some(h => /pediu ajuste|→ Ajuste/i.test(h.texto || ''))).length;
    const tarefas = (D.pendencias || []).filter(t => t.responsavel === p.nome && ((t.prazo || '').startsWith(mes) || (t.feito_em && iso(new Date(t.feito_em)).startsWith(mes))));
    return { total: meus.length, feitos: feitos.length, noPrazo, atrasados, ajustes, tarefas: tarefas.length, tarefasFeitas: tarefas.filter(t => t.feito).length };
  }
  function desenhaRend() {
    const card = $('#rend-card'); card.hidden = !dona(); if (!dona()) return;
    const mes = chaveMes(rendMes), d = new Date();
    $('#rend-mes').textContent = new Date(rendMes.a, rendMes.m, 15).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    $('#rend-prox').disabled = mes >= chaveMes({ a: d.getFullYear(), m: d.getMonth() });
    const pessoas = D.pessoas || [];
    if (!pessoas.length) { $('#rend').innerHTML = '<p class="eq-vazio">Ninguém na equipe ainda. Cadastre na aba Clientes.</p>'; return; }
    $('#rend').innerHTML = pessoas.map(p => {
      const r = rendimento(p, mes), pt = (D.pontos || []).find(x => x.pessoa_id === p.id && x.mes === mes) || {};
      const pct = r.feitos ? Math.round(r.noPrazo / r.feitos * 100) : null;
      const n = (rot, v, ruim) => `<div class="${ruim ? 'ruim' : ''}"><b>${v}</b><small>${rot}</small></div>`;
      const semFormato = !(p.formatos || []).length && !r.total;
      return `<form class="eq-rend-col" data-pessoa="${p.id}" novalidate>
        <header><span class="eq-ini">${esc(iniciais(p.nome))}</span><b>${esc(p.nome)}</b></header>
        <div class="eq-rend-nums">${n('entregues', `${r.feitos}<span>/${r.total}</span>`)}${n('no prazo', pct === null ? '–' : pct + '%', pct !== null && pct < 70)}${n('atrasados', r.atrasados, r.atrasados > 0)}${n('com ajuste', r.ajustes)}</div>
        ${r.total ? `<div class="eq-rend-barra" title="Entregues no mês"><i style="width:${Math.round(r.feitos / r.total * 100)}%"></i></div>` : ''}
        ${semFormato ? '<p class="eq-rend-aviso">Marque o que ela faz em <b>Quem faz o quê</b> para os números aparecerem.</p>' : ''}
        ${r.tarefas ? `<p class="eq-rend-tar">Tarefas: ${r.tarefasFeitas} de ${r.tarefas} feitas</p>` : ''}
        <label><span>Nota do mês (0 a 10)</span><input type="text" name="pontos" inputmode="decimal" maxlength="4" autocomplete="off" value="${pt.pontos == null ? '' : String(pt.pontos).replace('.', ',')}" placeholder="–"></label>
        <label><span>Observação</span><textarea name="nota" rows="2" maxlength="1000" placeholder="O que foi bem, o que melhorar">${esc(pt.nota || '')}</textarea></label>
        <button type="submit" class="ad-botao">Salvar nota</button>
      </form>`;
    }).join('');
  }
  $('#rend').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, b = f.querySelector('button[type=submit]'), id = +f.dataset.pessoa, mes = chaveMes(rendMes);
    const v = f.elements.pontos.value.trim().replace(',', '.');
    if (v !== '' && !(Number(v) >= 0 && Number(v) <= 10)) return aviso('A nota vai de 0 a 10.', true);
    b.disabled = true;
    try {
      const { ponto } = await api('?acao=pontos', { method: 'POST', body: { pessoa_id: id, mes, pontos: v === '' ? null : Number(v), nota: f.elements.nota.value } });
      D.pontos = (D.pontos || []).filter(x => !(x.pessoa_id === id && x.mes === mes)).concat(ponto);
      aviso('Nota salva'); document.activeElement?.blur?.();
    } catch (e) { aviso(e.message, true); } finally { b.disabled = false; }
  });
  $('#rend-ant').addEventListener('click', () => { rendMes = rendMes.m ? { a: rendMes.a, m: rendMes.m - 1 } : { a: rendMes.a - 1, m: 11 }; desenhaRend(); });
  $('#rend-prox').addEventListener('click', () => { rendMes = rendMes.m === 11 ? { a: rendMes.a + 1, m: 0 } : { a: rendMes.a, m: rendMes.m + 1 }; desenhaRend(); });

  // quem faz o quê: WhatsApp e formatos de cada pessoa (só a Brunna)
  function abreQuemFaz() {
    $('#qf-erro').textContent = '';
    $('#qf-lista').innerHTML = D.pessoas.map(p => `<fieldset class="eq-qf" data-pessoa="${p.id}">
      <legend><span class="eq-ini">${esc(iniciais(p.nome))}</span>${esc(p.nome)}</legend>
      <label class="campo"><span>WhatsApp com DDD</span><input type="tel" data-k="telefone" value="${esc(p.telefone || '')}" placeholder="27 99999-9999" maxlength="20"></label>
      <div class="eq-qf-formatos" role="group" aria-label="O que ${esc(p.nome)} faz">${Object.entries(NOME_FORMATO).map(([k, n]) => `<label><input type="checkbox" value="${k}" ${(p.formatos || []).includes(k) ? 'checked' : ''}>${k === 'video' ? 'Vídeo / Reels' : k === 'estatico' ? 'Estático / Post' : n}</label>`).join('')}</div>
    </fieldset>`).join('') || '<p class="eq-vazio">Ninguém na equipe ainda.</p>';
    $('#quem-faz').showModal();
  }
  $('#eqp-config').addEventListener('click', abreQuemFaz);
  $('#qf-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const b = ev.submitter || $('#qf-form button[type=submit]'); b.disabled = true; $('#qf-erro').textContent = '';
    try {
      for (const fs of $$('#qf-lista [data-pessoa]')) {
        const p = D.pessoas.find(x => x.id === +fs.dataset.pessoa);
        const corpo = { telefone: fs.querySelector('[data-k="telefone"]').value.trim(), formatos: [...fs.querySelectorAll('.eq-qf-formatos input:checked')].map(i => i.value) };
        if (foneWhats(corpo.telefone) === foneWhats(p.telefone) && JSON.stringify(corpo.formatos.slice().sort()) === JSON.stringify((p.formatos || []).slice().sort())) continue;
        try { const r = await api('?pessoa=' + p.id, { method: 'PATCH', body: corpo }); Object.assign(p, r.pessoa); }
        catch (e) { throw new Error(`${p.nome}: ${e.message}`); }
      }
      $('#quem-faz').close(); desenhaPendencias(); aviso('Equipe salva');
    } catch (e) { $('#qf-erro').textContent = e.message; }
    finally { b.disabled = false; }
  });

  // nova / editar pendência
  let pendAberta = null;
  function abrePend(id) {
    const p = id ? D.pendencias.find(x => x.id === id) : null, f = $('#pend-form');
    pendAberta = p; f.reset(); $('#pd-erro').textContent = '';
    $('#pd-tit').textContent = p ? 'Editar pendência' : 'Nova pendência';
    $('#pd-cliente').innerHTML = `<option value="${BRUNNA}">Brunna / geral</option>` + D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    $('#pd-resp').innerHTML = '<option value="">Ninguém ainda</option>' + [...new Set([...D.pessoas.map(x => x.nome), 'Brunna', p && p.responsavel].filter(Boolean))].map(n => `<option>${esc(n)}</option>`).join('');
    f.elements.texto.value = p ? p.texto : '';
    f.elements.cliente_id.value = p ? (p.cliente_id === null ? BRUNNA : p.cliente_id) : (filtro || BRUNNA);
    f.elements.prazo.value = p ? p.prazo || '' : '';
    f.elements.responsavel.value = p ? p.responsavel || '' : '';
    $('#pd-excluir').hidden = !p;
    $('#pend-dlg').showModal(); f.elements.texto.focus();
  }
  $('#pend-nova').addEventListener('click', () => abrePend());
  $('#pend-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, texto = f.elements.texto.value.trim();
    if (texto.length < 2) { $('#pd-erro').textContent = 'Escreva o que precisa ser feito.'; return; }
    const corpo = { texto, cliente_id: idDoQuadro(f.elements.cliente_id.value), prazo: f.elements.prazo.value || null, responsavel: f.elements.responsavel.value || null, por: eu };
    try {
      if (pendAberta) { const r = await api('?pendencia=' + pendAberta.id, { method: 'PATCH', body: corpo }); Object.assign(pendAberta, r.pendencia); }
      else { const r = await api('?acao=pendencias', { method: 'POST', body: { itens: [corpo], por: eu } }); D.pendencias.push(...r.criadas); if (r.repetidas) aviso('Essa pendência já estava na lista.', true); }
      $('#pend-dlg').close(); desenhaPendencias();
    } catch (e) { $('#pd-erro').textContent = e.message; }
  });
  $('#pd-excluir').addEventListener('click', async () => {
    const p = pendAberta; if (!p || !confirm(`Excluir a pendência "${p.texto}"? Não dá para desfazer. (Para só concluir, use o tique.)`)) return;
    try { await api('?pendencia=' + p.id, { method: 'DELETE' }); D.pendencias = D.pendencias.filter(x => x.id !== p.id); $('#pend-dlg').close(); desenhaPendencias(); aviso('Excluída'); }
    catch (e) { $('#pd-erro').textContent = e.message; }
  });

  // a lista em texto: copiar para o WhatsApp ou baixar. Colada de volta no organizador, os ✅ viram "feito".
  function textoPendencias() {
    const s = semana(), hoje = hojeISO(), minhas = (D.pendencias || []).filter(pendDoQuadro);
    const quadroNome = filtro ? ' · ' + (filtro === BRUNNA ? 'Brunna' : cliente(+filtro).nome) : '';
    const meta = p => [p.cliente_id !== null && !semAcento(p.texto).includes(semAcento(cliente(p.cliente_id).nome)) ? cliente(p.cliente_id).nome : '', p.prazo ? 'até ' + dataCurta(p.prazo) : '', p.responsavel || ''].filter(Boolean).join(' · ');
    const linha = p => `${p.feito ? '✅' : '☐'} ${p.texto}${meta(p) ? ' — ' + meta(p) : ''}`;
    const l = [`*Pendências da semana* (${dataCurta(s.ini)} a ${dataCurta(s.fim)})${quadroNome}`];
    for (const [g, nome] of Object.entries(GRUPOS)) {
      const itens = minhas.filter(p => !p.feito && grupoDe(p, s, hoje) === g);
      if (itens.length) l.push('', `*${nome}*`, ...itens.map(linha));
    }
    const feitas = minhas.filter(p => p.feito && p.feito_em >= s.ini);
    if (feitas.length) l.push('', '*Feitas esta semana*', ...feitas.map(linha));
    const cs = conteudosDaSemana();
    if (cs.length) l.push('', '*Conteúdos da semana*', ...cs.map(c => `☐ ${cliente(c.cliente_id).nome} · ${dataCurta(c.data)}${c.formato ? ' · ' + c.formato : ''} · ${c.titulo} (${D.etapas[c.etapa]})`));
    if (l.length === 1) l.push('', 'Nada pendente. 🎉');
    return l.join('\n');
  }
  $('#pend-copia').addEventListener('click', async () => {
    const t = textoPendencias();
    try { await navigator.clipboard.writeText(t); aviso('Lista copiada. É só colar no WhatsApp.'); } catch { prompt('Copie a lista:', t); }
  });
  $('#pend-baixa').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([textoPendencias()], { type: 'text/plain;charset=utf-8' }));
    a.download = `pendencias-${hojeISO()}.txt`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    aviso('Lista baixada');
  });

  // ——— organizador: texto, print e áudio → conteúdos (quadro e calendário) e pendências (checklist) ———
  let org = [], orgModo = 'cronogramas', orgAbertoPend = false, usouPrint = false, usouAudio = false, ouvindo = null;
  const semAcento = s => String(s || '').normalize('NFC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const GENERICAS = new Set(['clinica', 'studio', 'estudio', 'loja', 'cafe', 'evento', 'casamento', 'restaurante', 'salao', 'academia', 'escritorio', 'consultorio', 'instituto', 'espaco', 'centro', 'grupo', 'doutor', 'doutora', 'casa', 'beleza', 'moda', 'odonto', 'odontologia', 'estetica']);
  const RE_WHATS = /^\s*\[?\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:-\s*)?(?:[^:\n]{1,40}:\s+)?/;
  const RE_FEITO = /^\s*(?:✅|✔️?|☑️?|\[x\]|\(x\))\s*/i;
  const RE_CAIXA = /^\s*(?:☐|⬜|▢|□|🔲|\[ ?\]|\( ?\)|[-–•*▪●>]|\d{1,2}[.)])\s*/;
  const RE_TAREFA = /^(?:mandar|enviar|gravar|editar|responder|cobrar|ligar|fazer|criar|agendar|aprovar|revisar|ajustar|pagar|marcar|organizar|separar|pedir|falar|conferir|atualizar|finalizar|entregar|subir|baixar|comprar|resolver|ver|checar|lembrar|chamar|montar|preparar|definir|escrever|trocar|arrumar|reuni[aã]o|call)\b/i;
  const RE_POSTAR = /^(?:postar|publicar|programar|agendar)\b/i;
  const RE_FORMATO = /\b(?:reels?|carross[eé]l|est[áa]tico|stories|story|v[íi]deo|live|tiktok|post)\b/i;
  const RE_REL = /(?:\s*\b(?:at[ée]|na|no|pra|para|de|dia)\s+)?\b(hoje|depois de amanh[ãa]|amanh[ãa]|domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?(?![a-zà-ú])/i;
  const RE_ETAPA_FIM = /\s*\((?:Pendente|Em produção|Em aprovação|Ajuste|Aprovado|Programado)[^)]*\)\s*$/i;
  const DIAS_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  function dataRelativa(linha) {
    const m = linha.match(RE_REL); if (!m) return null;
    const w = semAcento(m[1]), d = new Date(); d.setHours(12);
    if (w === 'amanha') d.setDate(d.getDate() + 1);
    else if (w.startsWith('depois')) d.setDate(d.getDate() + 2);
    else if (w !== 'hoje') d.setDate(d.getDate() + (DIAS_SEMANA.indexOf(w) - d.getDay() + 7) % 7);
    return { data: iso(d), resto: (linha.slice(0, m.index) + ' ' + linha.slice(m.index + m[0].length)).replace(/\s{2,}/g, ' ').trim() };
  }
  // acha o cliente pelo nome (inteiro ou uma palavra marcante dele) ou pelo @ do Instagram
  function achaCliente(linha) {
    const l = ' ' + semAcento(linha).replace(/[^a-z0-9&@]+/g, ' ') + ' ';
    let melhor = null, nota = 0;
    for (const c of D.clientes) {
      const n = semAcento(c.nome).replace(/[^a-z0-9&]+/g, ' ').trim();
      const insta = semAcento(c.instagram || '').replace(/^@/, '');
      let p = 0;
      if (n && l.includes(` ${n} `)) p = 3;
      else if (insta && (l.includes(` @${insta} `) || l.includes(` ${insta} `))) p = 3;
      else if (n.split(' ').some(w => w.length >= 4 && !GENERICAS.has(w) && l.includes(` ${w} `))) p = 1;
      if (p > nota) { melhor = c; nota = p; }
    }
    return melhor;
  }
  // tira o nome do cliente do começo da linha ("Café Aroma: reels..." → "reels...")
  function tiraCliente(linha, c) {
    const n = semAcento(c.nome), l = semAcento(linha);
    if (l.startsWith(n) && /^[\s:\-–—|·,]/.test(linha.slice(n.length) || ' ')) return linha.slice(n.length).replace(/^[\s:\-–—|·,]+/, '');
    return linha;
  }
  const ehCabecalhoOrg = l => {
    const t = semAcento(l).replace(/\([^)]*\)/g, ' ').replace(/[*_~:\d\/.,-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(pendencias?( da semana)?|tarefas|a fazer|to ?do|feitas?( esta semana| nos ultimos dias)?|ate domingo|atrasadas|sem prazo|mais pra frente)$/.test(t)) return t.startsWith('feita') ? 'feita' : 'pendencia';
    if (/^(conteudos?( da semana)?|cronograma|calendario|posts?|postagens)$/.test(t)) return 'conteudo';
    return null;
  };
  function organiza(texto, modo) {
    const linhas = String(texto || '').replace(/\r/g, '').split('\n');
    const itens = []; let quadroAtual = null, tipoSecao = null;
    for (const bruta of linhas) {
      let l = bruta.normalize('NFC').replace(RE_WHATS, '').replace(/\s+/g, ' ').trim();
      if (!l) continue;
      const sec = ehCabecalhoOrg(l); if (sec) { tipoSecao = sec; continue; }
      // linha só com o nome do cliente: vale para as próximas
      const lh = l.replace(/^[*_\s]+|[*_:\s]+$/g, ''), soCliente = achaCliente(lh);
      if (soCliente && !tiraCliente(lh, soCliente).replace(/[\s:*_\-–—.!]+/g, '')) { quadroAtual = soCliente.id; continue; }
      if (/^(brunna|meu perfil|minha conta|meu insta(gram)?)[\s:*]*$/i.test(l)) { quadroAtual = BRUNNA; continue; }
      let feito = RE_FEITO.test(l) || tipoSecao === 'feita';
      l = l.replace(RE_FEITO, '').replace(RE_CAIXA, '').replace(/^[*_]+|[*_]+$/g, '').trim();
      if (!l) continue;
      // formato da lista exportada: "texto — cliente · até 09/12 · pessoa"
      let meta = '';
      const corte = l.indexOf(' — '); if (corte > 0) { meta = l.slice(corte + 3); l = l.slice(0, corte).trim(); }
      const cli = achaCliente(l) || (meta && achaCliente(meta));
      if (cli) l = tiraCliente(l, cli);
      const quadro = cli ? String(cli.id) : quadroAtual ? String(quadroAtual) : '';
      let x = window.bwDataNaLinha(l, texto), data = x.data;
      if (!data && meta) data = window.bwDataNaLinha(meta, texto).data;
      let rel = null; if (!data) { rel = dataRelativa(x.resto); if (rel) data = rel.data; }
      const resto = rel ? rel.resto : x.resto;
      const temFormato = RE_FORMATO.test(l);
      let tipo = RE_TAREFA.test(resto) && !(RE_POSTAR.test(resto) && temFormato) ? 'pendencia'
        : temFormato ? 'conteudo' : tipoSecao === 'conteudo' ? 'conteudo' : tipoSecao ? 'pendencia' : modo === 'pendencias' ? 'pendencia' : 'conteudo';
      if (feito) tipo = 'pendencia';
      const responsavel = meta ? (D.pessoas.find(p => semAcento(meta).split(/[^a-z]+/).includes(semAcento(p.nome).split(' ')[0])) || {}).nome || null : null;
      const it = tipo === 'conteudo'
        ? { tipo, quadro, data, hora: x.hora, formato: x.formato, texto: ((rel ? window.bwDataNaLinha(rel.resto).titulo : x.titulo) || resto).replace(RE_ETAPA_FIM, '') }
        : { tipo: feito ? 'feita' : 'pendencia', quadro, data, hora: null, formato: null, texto: resto.replace(/^[\s:\-–—|·,]+|[\s:\-–—|·,]+$/g, ''), responsavel };
      if (!it.texto) continue;
      // o que já está no quadro não entra de novo
      const n = semAcento(it.texto);
      it.existe = tipo === 'conteudo' && D.conteudos.some(c => (quadro ? String(c.cliente_id ?? BRUNNA) === quadro : true) && semAcento(c.titulo) === n);
      it.ok = !it.existe;
      itens.push(it);
    }
    return itens;
  }
  function poeOrg(lugar) {
    const slot = $(`[data-org-slot="${lugar}"]`), o = $('#org'); if (!slot) return;
    if (o.parentElement !== slot) slot.appendChild(o);
    orgModo = lugar;
    $('#org-titulo').textContent = lugar === 'pendencias' ? 'Atualizar as pendências: mensagem, print ou áudio' : 'Mandar tudo junto: texto, print e áudio';
    o.hidden = lugar === 'pendencias' && !orgAbertoPend;
    $('#pend-msgs').setAttribute('aria-expanded', String(orgAbertoPend));
  }
  $('#pend-msgs').addEventListener('click', () => { orgAbertoPend = !orgAbertoPend; poeOrg('pendencias'); if (orgAbertoPend) $('#org-texto').focus(); });
  const orgFalha = msg => { const f = $('#org-falha'); f.hidden = !msg; f.textContent = msg || ''; };
  const orgStatus = msg => { $('#org-status').textContent = msg || ''; };
  $('#org-img').addEventListener('change', async ev => {
    const arqs = [...ev.target.files]; ev.target.value = ''; if (!arqs.length) return;
    const ruim = arqs.find(a => !/^image\//.test(a.type)); if (ruim) return orgFalha(`"${ruim.name}" não é uma imagem (use PNG ou JPG).`);
    const grande = arqs.find(a => a.size > 15e6); if (grande) return orgFalha(`"${grande.name}" passa de 15 MB. Mande um print menor.`);
    orgFalha(''); orgStatus('Lendo o print… (a primeira vez demora um pouco)');
    try {
      const t = await window.bwTextoDaImagem(arqs, p => orgStatus(`Lendo o print… ${Math.round(p * 100)}%`));
      if (!t || !t.trim()) throw new Error('Não consegui ler nenhum texto nesse print. Tente um print mais nítido.');
      const ta = $('#org-texto'); ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + t.trim();
      usouPrint = true; orgStatus(`Li ${arqs.length === 1 ? 'o print' : `os ${arqs.length} prints`} e coloquei o texto na caixa. Confira e toque em Organizar.`);
    } catch (e) { orgStatus(''); orgFalha(`Não deu certo: ${e.message || 'erro desconhecido'}`); }
  });
  // áudio: o próprio navegador transcreve enquanto você fala (Chrome, Edge e Safari)
  const Reconhece = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Reconhece) $('#org-dica').textContent = 'Este navegador não transcreve áudio: use o microfone do teclado do celular para ditar na caixa, ou abra no Chrome. Áudio do WhatsApp: segure o áudio, toque em "Transcrever" e cole aqui.';
  $('#org-fala').addEventListener('click', () => {
    if (ouvindo) { ouvindo.stop(); return; }
    if (!Reconhece) return orgFalha('Este navegador não transcreve áudio. No celular, toque no microfone do teclado e dite dentro da caixa de texto.');
    const r = new Reconhece(), ta = $('#org-texto'), base = ta.value.trim() ? ta.value.trim() + '\n' : '';
    r.lang = 'pt-BR'; r.continuous = true; r.interimResults = true;
    r.onresult = ev => {
      let t = ''; for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript + (ev.results[i].isFinal ? '\n' : '');
      ta.value = base + t.replace(/\s*\b(?:nova linha|pr[óo]ximo item|pr[óo]ximo)\b[.,]?\s*/gi, '\n').replace(/\n\s+/g, '\n');
      usouAudio = true;
    };
    r.onerror = ev => orgFalha({ 'not-allowed': 'O navegador não deixou usar o microfone. Toque no cadeado da barra de endereço e permita o microfone.', 'no-speech': 'Não ouvi nada. Toque em Gravar áudio e fale perto do celular.', network: 'A transcrição precisa de internet. Confira a conexão.', 'audio-capture': 'Não achei microfone neste aparelho.' }[ev.error] || `O áudio parou (${ev.error}).`);
    r.onend = () => { ouvindo = null; $('#org-fala').setAttribute('aria-pressed', 'false'); $('#org-fala').textContent = 'Gravar áudio'; orgStatus(ta.value.trim() ? 'Áudio transcrito na caixa. Confira e toque em Organizar.' : ''); };
    try { r.start(); } catch (e) { return orgFalha('Não consegui ligar o microfone: ' + e.message); }
    ouvindo = r; orgFalha('');
    $('#org-fala').setAttribute('aria-pressed', 'true'); $('#org-fala').textContent = 'Parar de gravar';
    orgStatus('Ouvindo… fale um item de cada vez e diga "próximo" entre eles.');
  });
  $('#org-ler').addEventListener('click', () => {
    if (ouvindo) ouvindo.stop();
    const t = $('#org-texto').value; orgFalha('');
    if (t.trim().length < 3) return orgFalha('Escreva, cole, mande um print ou grave um áudio primeiro.');
    org = organiza(t, orgModo);
    if (!org.length) return orgFalha('Não achei nada para organizar. Escreva um item por linha.');
    const nc = org.filter(i => i.tipo === 'conteudo').length, np = org.length - nc, ja = org.filter(i => i.existe).length;
    orgStatus(`Achei ${nc} conteúdo${nc === 1 ? '' : 's'} e ${np} pendência${np === 1 ? '' : 's'}${ja ? ` (${ja} já estava${ja === 1 ? '' : 'm'} no quadro, desmarcado${ja === 1 ? '' : 's'})` : ''}. Confira e salve.`);
    desenhaOrg();
  });
  $('#org-limpa').addEventListener('click', () => { if (ouvindo) ouvindo.stop(); $('#org-texto').value = ''; org = []; $('#org-previa').hidden = true; orgStatus(''); orgFalha(''); usouPrint = usouAudio = false; });
  function desenhaOrg() {
    const opQ = `<option value="">${'Escolha'}</option><option value="${BRUNNA}">Brunna</option>` + D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    $('#org-linhas').innerHTML = org.map((i, n) => `<tr class="${i.ok ? '' : 'fora'}${i.tipo === 'conteudo' && !i.quadro ? ' falta' : ''}">
      <td><input type="checkbox" data-n="${n}" data-k="ok" ${i.ok ? 'checked' : ''} aria-label="Salvar esta linha"></td>
      <td><select data-n="${n}" data-k="tipo" aria-label="Tipo"><option value="conteudo">Conteúdo</option><option value="pendencia">Pendência</option><option value="feita">Pendência feita ✓</option></select>${i.existe ? '<small class="eq-confirmar">já está no quadro</small>' : ''}</td>
      <td><select data-n="${n}" data-k="quadro" aria-label="Quadro">${opQ.replace('>Brunna<', i.tipo === 'conteudo' ? '>Brunna<' : '>Brunna / geral<')}</select></td>
      <td><input type="date" data-n="${n}" data-k="data" value="${esc(i.data || '')}" aria-label="Data">${!i.data && i.tipo === 'conteudo' ? '<small class="eq-confirmar">a confirmar</small>' : ''}</td>
      <td><input type="time" data-n="${n}" data-k="hora" value="${esc(i.hora || '')}" aria-label="Hora" ${i.tipo === 'conteudo' ? '' : 'disabled'}></td>
      <td><input data-n="${n}" data-k="formato" value="${esc(i.formato || '')}" list="formatos" maxlength="40" aria-label="Formato" ${i.tipo === 'conteudo' ? '' : 'disabled'}></td>
      <td><input data-n="${n}" data-k="texto" value="${esc(i.texto || '')}" maxlength="500" aria-label="Texto"></td>
    </tr>`).join('');
    $$('#org-linhas tr').forEach((tr, n) => { tr.querySelector('[data-k="tipo"]').value = org[n].tipo; tr.querySelector('[data-k="quadro"]').value = org[n].quadro || ''; });
    $('#org-todos').checked = org.every(i => i.ok);
    $('#org-erro').textContent = ''; $('#org-previa').hidden = false;
    contaOrg();
  }
  function contaOrg() {
    const ok = org.filter(i => i.ok && (i.texto || '').trim()), nc = ok.filter(i => i.tipo === 'conteudo').length, np = ok.length - nc;
    $('#org-salva').textContent = `Salvar ${[nc ? `${nc} conteúdo${nc === 1 ? '' : 's'}` : '', np ? `${np} pendência${np === 1 ? '' : 's'}` : ''].filter(Boolean).join(' e ') || 'tudo'}`;
    const falta = ok.filter(i => i.tipo === 'conteudo' && !i.quadro).length;
    $('#org-resumo').textContent = falta ? `${falta} conteúdo${falta === 1 ? '' : 's'} sem quadro: escolha de quem é (linhas em amarelo).` : '';
  }
  $('#org-linhas').addEventListener('input', ev => {
    const el = ev.target.closest('[data-k]'); if (!el) return;
    const i = org[+el.dataset.n], k = el.dataset.k;
    i[k] = k === 'ok' ? el.checked : el.value;
    if (k === 'tipo') return desenhaOrg();
    const tr = el.closest('tr');
    tr.classList.toggle('fora', !i.ok); tr.classList.toggle('falta', i.tipo === 'conteudo' && !i.quadro);
    contaOrg();
  });
  $('#org-todos').addEventListener('change', ev => { org.forEach(i => { i.ok = ev.target.checked; }); desenhaOrg(); });
  $('#org-linha').addEventListener('click', () => { org.push({ ok: true, tipo: orgModo === 'pendencias' ? 'pendencia' : 'conteudo', quadro: filtro || '', data: null, hora: null, formato: '', texto: '' }); desenhaOrg(); $$('#org-linhas [data-k="texto"]').pop().focus(); });
  $('#org-salva').addEventListener('click', async () => {
    const ok = org.filter(i => i.ok && (i.texto || '').trim());
    if (!ok.length) { $('#org-erro').textContent = 'Marque pelo menos uma linha com texto.'; return; }
    if (ok.some(i => i.tipo === 'conteudo' && !i.quadro)) { $('#org-erro').textContent = 'Escolha o quadro dos conteúdos marcados em amarelo.'; return; }
    const origem = usouAudio ? 'audio' : usouPrint ? 'imagem' : 'texto';
    const b = $('#org-salva'); b.disabled = true; $('#org-erro').textContent = '';
    const feitos = [];
    try {
      const grupos = {};
      ok.filter(i => i.tipo === 'conteudo').forEach(i => { (grupos[i.quadro] = grupos[i.quadro] || []).push({ titulo: i.texto.trim(), data: i.data || null, hora: i.hora || null, formato: i.formato || null }); });
      let novos = 0, repetidos = 0;
      for (const [q, itens] of Object.entries(grupos)) {
        const r = await api('?acao=importar', { method: 'POST', body: { cliente_id: idDoQuadro(q), itens, por: eu, origem } });
        novos += r.novos; repetidos += r.repetidos; feitos.push(...itens);
        org = org.filter(i => !(i.tipo === 'conteudo' && i.quadro === q && i.ok));
      }
      const ps = ok.filter(i => i.tipo !== 'conteudo').map(i => ({ texto: i.texto.trim(), cliente_id: i.quadro ? idDoQuadro(i.quadro) : null, prazo: i.data || null, responsavel: i.responsavel || null, feito: i.tipo === 'feita' }));
      let rp = { novas: 0, feitas: 0, repetidas: 0 };
      if (ps.length) { rp = await api('?acao=pendencias', { method: 'POST', body: { itens: ps, por: eu, origem } }); org = org.filter(i => i.tipo === 'conteudo' || !i.ok); }
      const partes = [novos && `${novos} conteúdo${novos === 1 ? '' : 's'} no quadro e no calendário`, rp.novas && `${rp.novas} pendência${rp.novas === 1 ? '' : 's'} nova${rp.novas === 1 ? '' : 's'}`, rp.feitas && `${rp.feitas} marcada${rp.feitas === 1 ? '' : 's'} como feita${rp.feitas === 1 ? '' : 's'}`, (repetidos + rp.repetidas) && `${repetidos + rp.repetidas} já existia${repetidos + rp.repetidas === 1 ? '' : 'm'}`].filter(Boolean);
      aviso(partes.join(' · ') || 'Nada novo para salvar');
      $('#org-limpa').click();
      await carrega(false);
    } catch (e) {
      $('#org-erro').textContent = `Não salvou tudo: ${e.message}${feitos.length ? ' (os conteúdos que já foram salvos saíram da lista)' : ''}`;
      if (feitos.length) { await carrega(false); desenhaOrg(); }
    } finally { b.disabled = false; }
  });

  // ——— clientes: link de aprovação e equipe ———
  const linkDe = c => `${location.origin}/aprovar?c=${c.aprovacao_codigo}`;
  async function copiaLink(c) {
    if (!c.aprovacao_codigo) return aviso(`${c.nome} ainda não tem link. Crie na aba Clientes.`, true);
    try { await navigator.clipboard.writeText(linkDe(c)); aviso('Link copiado'); } catch { prompt('Copie o link:', linkDe(c)); }
  }
  async function linkAcoes(ev, depois) {
    const cp = ev.target.closest('[data-copia-link]'), cr = ev.target.closest('[data-cria-link]');
    if (cp) copiaLink(cliente(+cp.dataset.copiaLink));
    if (cr) {
      try { const { codigo } = await api(`?acao=link&cliente=${cr.dataset.criaLink}`, { method: 'POST', body: {} }); cliente(+cr.dataset.criaLink).aprovacao_codigo = codigo; desenhaClientes(); if (depois) depois(); aviso('Link criado'); }
      catch (e) { aviso(e.message, true); }
    }
  }
  function desenhaClientes() {
    $('#links').innerHTML = D.clientes.map(c => {
      const n = D.conteudos.filter(x => x.cliente_id === c.id && comOCliente(x)).length;
      const tel = String(c.telefone || '').replace(/\D/g, '');
      const msg = `Oi${c.contato ? ', ' + c.contato.split(' ')[0] : ''}! Os conteúdos novos estão prontos para você aprovar: ${c.aprovacao_codigo ? linkDe(c) : ''}`;
      const acoes = c.aprovacao_codigo
        ? `<button type="button" class="ad-botao" data-copia-link="${c.id}">Copiar link</button>${tel ? `<a class="ad-botao" target="_blank" rel="noopener" href="https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ''}`
        : (dona() ? `<button type="button" class="ad-botao" data-cria-link="${c.id}">Criar link</button>` : '<small>A Brunna cria o link</small>');
      const drive = c.drive_url ? `<a class="ad-botao" href="${esc(c.drive_url)}" target="_blank" rel="noopener">Drive ↗</a>` : dona() ? `<button type="button" class="ad-botao" data-drive="${c.id}">+ Drive</button>` : '';
      return `<li><i class="eq-ini" style="background:${corDe(c.id)}">${esc(iniciais(c.nome))}</i><b>${esc(c.nome)}<br><small>${n ? `${n} esperando aprovação` : 'nada esperando'}</small></b>${acoes}${drive}</li>`;
    }).join('') || '<li>Nenhum cliente atual. Os clientes com status "fechado" no painel aparecem aqui.</li>';
    $('#time').innerHTML = D.pessoas.map(p => `<li><span class="eq-ini">${esc(iniciais(p.nome))}</span>${esc(p.nome)}${dona() ? `<button type="button" data-tira="${p.id}" aria-label="Tirar ${esc(p.nome)} da equipe">×</button>` : ''}</li>`).join('') || '<li>Ninguém ainda.</li>';
  }
  $('#links').addEventListener('click', ev => { const d = ev.target.closest('[data-drive]'); if (d) return mudaDrive(d.dataset.drive); linkAcoes(ev); });
  $('#time').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-tira]'); if (!b) return;
    const p = D.pessoas.find(x => x.id === +b.dataset.tira); if (!p || !confirm(`Tirar ${p.nome} da equipe?`)) return;
    try { await api('?pessoa=' + p.id, { method: 'DELETE' }); D.pessoas = D.pessoas.filter(x => x.id !== p.id); desenhaClientes(); } catch (e) { aviso(e.message, true); }
  });
  $('#time-add').addEventListener('submit', async ev => {
    ev.preventDefault();
    const nome = $('#time-nome').value.trim(); if (nome.length < 2) return;
    try { const { pessoa } = await api('?acao=pessoa', { method: 'POST', body: { nome } }); if (!D.pessoas.some(p => p.id === pessoa.id)) D.pessoas.push(pessoa); $('#time-nome').value = ''; desenhaClientes(); }
    catch (e) { aviso(e.message, true); }
  });

  // ——— chamados de suporte (só a Brunna) ———
  let chamados = [], verResolvidos = false;
  async function carregaChamados() {
    if (!dona()) return;
    $('#chamados').innerHTML = '<p class="eq-vazio">Carregando…</p>';
    try { ({ chamados } = await api('', {}, '/api/chamados')); desenhaChamados(); }
    catch (e) { $('#chamados').innerHTML = `<p class="eq-erro-caixa">Não consegui carregar os chamados: ${esc(e.message)}</p>`; }
  }
  function desenhaChamados() {
    const abertos = chamados.filter(c => !c.resolvido), lista = verResolvidos ? chamados.filter(c => c.resolvido) : abertos;
    D.chamados_abertos = abertos.length; const b = $('#ilha-chamados'); b.hidden = !abertos.length; b.textContent = abertos.length;
    $('#chamados-filtro').innerHTML = `<button type="button" role="tab" data-ver="0" aria-selected="${!verResolvidos}">Abertos${abertos.length ? `<small>${abertos.length}</small>` : ''}</button><button type="button" role="tab" data-ver="1" aria-selected="${verResolvidos}">Resolvidos</button>`;
    $('#chamados').innerHTML = lista.map(c => `<article class="ad-card eq-chamado${c.resolvido ? ' resolvido' : ''}">
      <div class="eq-chamado-topo"><b>${esc(c.usuario || 'Alguém')}</b><span>${esc(c.tela || '')}</span><small>${new Date(c.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></div>
      <p>${esc(c.texto)}</p>
      ${c.aparelho ? `<small class="eq-chamado-ap">${esc(aparelho(c.aparelho))}</small>` : ''}
      <button type="button" class="${c.resolvido ? 'ad-botao' : 'btn btn-laranja btn-sem-seta'}" data-resolve="${c.id}" data-valor="${!c.resolvido}">${c.resolvido ? 'Reabrir' : 'Marcar como resolvido'}</button>
    </article>`).join('') || `<p class="eq-vazio">${verResolvidos ? 'Nenhum resolvido ainda.' : 'Nenhum pedido de ajuda aberto. 🎉'}</p>`;
  }
  const aparelho = ua => [/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : '', /Instagram/.test(ua) ? 'navegador do Instagram' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : ''].filter(Boolean).join(' · ') || 'aparelho desconhecido';
  $('#chamados-filtro').addEventListener('click', ev => { const b = ev.target.closest('[data-ver]'); if (!b) return; verResolvidos = b.dataset.ver === '1'; desenhaChamados(); });
  $('#chamados').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-resolve]'); if (!b) return;
    const id = +b.dataset.resolve, valor = b.dataset.valor === 'true'; b.disabled = true;
    try { await api('?id=' + id, { method: 'PATCH', body: { resolvido: valor } }, '/api/chamados'); const c = chamados.find(x => x.id === id); c.resolvido = valor; desenhaChamados(); aviso(valor ? 'Marcado como resolvido' : 'Reaberto'); }
    catch (e) { b.disabled = false; aviso(e.message, true); }
  });

  // atualiza sozinho a cada 2 minutos, sem atrapalhar quem está com a ficha aberta
  setInterval(() => { if (D && !document.hidden && !$('dialog[open]') && !document.activeElement?.closest?.('#rend') && aba !== 'cronogramas' && !org.length && !ouvindo && !(aba === 'pendencias' && $('#org-texto').value.trim())) carrega(false); }, 120000);

  if (senha) carrega(true); else mostra('entrar');
})();
