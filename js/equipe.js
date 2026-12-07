// Painel da equipe (/equipe): quadro por etapa, calendário, cronogramas em PDF e links de aprovação.
(() => {
  const CHAVE = 'bw-equipe', NOME = 'bw-eq-nome';
  const CORES = ['#A65A63', '#5B6FB5', '#2E7D4F', '#D99A3D', '#7A4FA0', '#2F8A94', '#C0603A', '#8C6A3F', '#B4487A', '#4F7A3A'];
  const ORDEM = ['pendente', 'fazendo', 'interna', 'cliente', 'aprovado', 'postado'];
  const DA_EQUIPE = ['pendente', 'fazendo', 'interna', 'postado'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ler = (k, area = sessionStorage) => { try { return area.getItem(k) || ''; } catch { return ''; } };
  const gravar = (k, v, area = sessionStorage) => { try { v ? area.setItem(k, v) : area.removeItem(k); } catch {} };
  const iniciais = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dataCurta = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : 'sem data');

  let senha = ler(CHAVE) || ler('bw-painel');
  let D = null;            // { papel, etapas, pessoas, clientes, conteudos }
  let eu = '';
  let filtro = '';
  let mes = (() => { const d = new Date(); return { a: d.getFullYear(), m: d.getMonth() }; })();
  let aberto = null;       // id do conteúdo aberto na ficha
  let lidos = [];          // itens lidos do PDF

  const dona = () => D && D.papel === 'dona';
  const cliente = id => D.clientes.find(c => c.id === id) || { nome: 'Cliente', id };
  const corDe = id => CORES[Math.max(0, D.clientes.findIndex(c => c.id === id)) % CORES.length];
  const visiveis = () => D.conteudos.filter(c => !filtro || c.cliente_id === +filtro);

  function aviso(texto, erro) {
    const a = $('#aviso'); a.textContent = texto; a.classList.toggle('erro', !!erro); a.classList.add('mostra');
    clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('mostra'), 2800);
  }

  async function api(caminho, opcoes = {}) {
    const r = await fetch('/api/equipe' + caminho, {
      ...opcoes, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + encodeURIComponent(senha), ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { sair(); throw new Error(j.erro || 'Senha errada.'); }
    if (!r.ok) throw new Error(j.erro || 'Não deu agora. Tenta de novo.');
    return j;
  }

  // ——— entrada ———
  function mostra(qual) { ['entrar', 'quem', 'painel'].forEach(id => { $('#' + id).hidden = id !== qual; }); }
  function sair() { gravar(CHAVE, ''); senha = ''; D = null; mostra('entrar'); $('#senha').value = ''; }

  async function carrega(primeira) {
    try {
      D = await api('');
      D.conteudos.forEach(c => { c.historico = c.historico || []; });
      if (primeira) {
        if (dona()) { eu = 'Brunna'; $('#ir-admin').hidden = false; }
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
  const ABAS = ['quadro', 'calendario', 'cronogramas', 'clientes'];
  function mostraAba(aba) {
    if (!ABAS.includes(aba)) aba = 'quadro';
    $$('.ad-bloco[data-aba]').forEach(s => { s.hidden = s.dataset.aba !== aba; });
    $$('.ad-ilha a[data-aba]').forEach(a => { if (a.dataset.aba === aba) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('.eq-barra').hidden = aba === 'cronogramas' || aba === 'clientes';
  }
  $('.ad-ilha').addEventListener('click', ev => {
    const a = ev.target.closest('a'); if (!a || !a.dataset.aba) return;
    ev.preventDefault(); history.replaceState(null, '', '#' + a.dataset.aba); mostraAba(a.dataset.aba); scrollTo({ top: 0 });
  });

  // ——— desenho geral ———
  function desenha() {
    if (!D) return;
    desenhaFiltro(); desenhaQuadro(); desenhaCalendario(); desenhaCronoClientes(); desenhaClientes();
    if (aberto && $('#ficha').open) preencheFicha();
  }

  function desenhaFiltro() {
    const chip = (id, nome, cor) => `<button type="button" class="eq-chip" data-f="${id}" aria-pressed="${String(filtro) === String(id)}">${cor ? `<i style="--cor:${cor}"></i>` : ''}${esc(nome)}</button>`;
    $('#filtro').innerHTML = chip('', 'Todos') + D.clientes.map(c => chip(c.id, c.nome, corDe(c.id))).join('');
  }
  $('#filtro').addEventListener('click', ev => { const b = ev.target.closest('[data-f]'); if (!b) return; filtro = b.dataset.f; desenhaFiltro(); desenhaQuadro(); desenhaCalendario(); });

  // ——— quadro ———
  function cartao(c) {
    const k = cliente(c.cliente_id);
    return `<li><button type="button" class="eq-card" draggable="true" data-id="${c.id}">
      <span class="eq-card-topo"><span class="eq-card-cli"><i style="--cor:${corDe(c.cliente_id)}"></i>${esc(k.nome)}</span><span class="eq-card-data">${dataCurta(c.data)}${c.hora ? ' · ' + esc(c.hora) : ''}</span></span>
      <b>${esc(c.titulo)}</b>
      <span class="eq-card-pe">${c.formato ? `<span class="eq-selo">${esc(c.formato)}</span>` : ''}${c.video_url ? '<span class="eq-selo eq-selo-video">vídeo</span>' : ''}${c.ajuste ? '<span class="eq-selo eq-selo-ajuste">ajuste</span>' : ''}${c.responsavel ? `<span class="eq-ini" title="${esc(c.responsavel)}">${esc(iniciais(c.responsavel))}</span>` : ''}</span>
    </button></li>`;
  }
  function desenhaQuadro() {
    const lista = visiveis();
    $('#quadro').innerHTML = ORDEM.map(e => {
      let itens = lista.filter(c => c.etapa === e);
      if (e === 'postado') itens = itens.slice(-30);
      return `<section class="eq-col e-${e}" data-etapa="${e}" aria-label="${esc(D.etapas[e])}">
        <h3 class="eq-col-cab"><i></i>${esc(D.etapas[e])}<small>${itens.length}</small></h3>
        <ul>${itens.map(cartao).join('') || '<li class="eq-vazio">Nada aqui</li>'}</ul></section>`;
    }).join('');
  }
  const quadro = $('#quadro');
  quadro.addEventListener('click', ev => { const b = ev.target.closest('.eq-card'); if (b) abreFicha(+b.dataset.id); });
  quadro.addEventListener('dragstart', ev => { const b = ev.target.closest('.eq-card'); if (!b) return; ev.dataTransfer.setData('text/plain', b.dataset.id); ev.dataTransfer.effectAllowed = 'move'; b.classList.add('arrastando'); });
  quadro.addEventListener('dragend', ev => { ev.target.closest?.('.eq-card')?.classList.remove('arrastando'); $$('.eq-col.alvo').forEach(c => c.classList.remove('alvo')); });
  quadro.addEventListener('dragover', ev => { const col = ev.target.closest('.eq-col'); if (!col) return; ev.preventDefault(); $$('.eq-col.alvo').forEach(c => c !== col && c.classList.remove('alvo')); col.classList.add('alvo'); });
  quadro.addEventListener('drop', ev => {
    const col = ev.target.closest('.eq-col'); if (!col) return; ev.preventDefault(); col.classList.remove('alvo');
    const id = +ev.dataTransfer.getData('text/plain'); if (id) mudaEtapa(id, col.dataset.etapa);
  });

  // regras: a equipe não manda para o cliente nem aprova; postado só depois de aprovado
  function podeIr(c, etapa) {
    if (dona() || etapa === c.etapa) return true;
    if (!DA_EQUIPE.includes(etapa)) return false;
    if (['cliente', 'aprovado'].includes(c.etapa) && etapa !== 'postado') return false;
    if (etapa === 'postado' && c.etapa !== 'aprovado') return false;
    return true;
  }

  async function mudaEtapa(id, etapa, extra = {}) {
    const c = D.conteudos.find(x => x.id === id); if (!c || (c.etapa === etapa && !extra.ajuste)) return;
    if (!podeIr(c, etapa)) return aviso(etapa === 'postado' ? 'Só dá para marcar como postado depois de aprovado.' : 'Mandar para o cliente e aprovar é com a Brunna.', true);
    await salva(id, { etapa, ...extra });
    aviso(`Foi para "${D.etapas[etapa]}"`);
  }

  async function salva(id, campos) {
    try {
      const { conteudo } = await api('?id=' + id, { method: 'PATCH', body: { ...campos, por: eu } });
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
    const k = cliente(c.cliente_id);
    $('#f-resp').innerHTML = '<option value="">Ninguém ainda</option>' + [...new Set([...D.pessoas.map(p => p.nome), 'Brunna', c.responsavel].filter(Boolean))].map(n => `<option>${esc(n)}</option>`).join('');
    for (const n of CAMPOS) { const el = form.elements[n]; if (el && document.activeElement !== el) el.value = c[n] || ''; }
    const abrir = $('#f-abrir'); abrir.hidden = !c.video_url; if (c.video_url) abrir.href = c.video_url;
    $('#f-cliente').innerHTML = `<span class="eq-chip" aria-pressed="false"><i style="--cor:${corDe(c.cliente_id)}"></i>${esc(k.nome)}</span>${k.instagram ? `<span>@${esc(String(k.instagram).replace(/^@/, ''))}</span>` : ''}${c.origem === 'pdf' ? '<span>· veio do PDF</span>' : ''}`;
    $('#f-etapas').innerHTML = ORDEM.map(e => `<button type="button" class="e-${e}" data-etapa="${e}" aria-pressed="${c.etapa === e}" ${podeIr(c, e) ? '' : 'disabled'}><i></i>${esc(D.etapas[e])}</button>`).join('');
    const aj = $('#f-ajuste'); aj.hidden = !c.ajuste; aj.innerHTML = c.ajuste ? `<b>Ajuste pedido</b>${esc(c.ajuste)}` : '';
    // atalhos de cada etapa
    const acoes = [];
    if (dona() && c.etapa === 'interna') acoes.push('<p>Está esperando a sua aprovação.</p>', btn('cliente', 'Aprovar e mandar pro cliente'), btn('aprovado', 'Aprovar direto', true), btn('ajuste', 'Pedir ajuste', true));
    else if (dona() && c.etapa === 'cliente') acoes.push('<p>Está com o cliente no link de aprovação.</p>', btn('aprovado', 'Cliente aprovou por fora'), btn('ajuste', 'Cliente pediu ajuste', true));
    else if (['pendente', 'fazendo'].includes(c.etapa)) acoes.push(btn('fazendo', 'Estou fazendo', c.etapa === 'fazendo'), btn('interna', 'Pronto, mandar para a Brunna'));
    else if (c.etapa === 'aprovado') acoes.push('<p>Aprovado. Depois de postar, marque aqui.</p>', btn('postado', 'Marcar como postado'));
    $('#f-acoes').innerHTML = acoes.join(''); $('#f-acoes').hidden = !acoes.length;
    $('#f-hist').innerHTML = [...c.historico].reverse().slice(0, 30).map(h => `<li><b>${esc(h.por)}</b> · ${esc(h.texto)} <small>${new Date(h.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></li>`).join('') || '<li>Sem movimento ainda.</li>';
  }
  const btn = (acao, texto, claro) => `<button type="button" class="${claro ? 'ad-botao' : 'btn btn-laranja btn-sem-seta'}" data-acao="${acao}">${esc(texto)}</button>`;
  function ajustaTitulo() { const t = $('#f-titulo'); t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  $('#f-titulo').addEventListener('input', ajustaTitulo);

  $('#f-etapas').addEventListener('click', ev => { const b = ev.target.closest('[data-etapa]'); if (b && !b.disabled) mudaEtapa(aberto, b.dataset.etapa); });
  $('#f-acoes').addEventListener('click', ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'ajuste') { $('#a-texto').value = ''; $('#a-erro').textContent = ''; $('#ajuste').showModal(); return; }
    mudaEtapa(aberto, b.dataset.acao);
  });
  $('#ajuste-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const t = $('#a-texto').value.trim(); if (t.length < 3) { $('#a-erro').textContent = 'Escreva o que precisa mudar.'; return; }
    try { await salva(aberto, { etapa: 'fazendo', ajuste: t }); $('#ajuste').close(); aviso('Voltou para a equipe com o ajuste'); } catch (e) { $('#a-erro').textContent = e.message; }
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
  function abreNovo(data) {
    if (!D.clientes.length) return aviso('Nenhum cliente atual cadastrado.', true);
    const f = $('#novo-form'); f.reset(); $('#n-erro').textContent = '';
    $('#n-cliente').innerHTML = D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    if (filtro) $('#n-cliente').value = filtro;
    if (data) f.elements.data.value = data;
    $('#novo').showModal(); f.elements.titulo.focus();
  }
  $('#novo-btn').addEventListener('click', () => abreNovo());
  $('#novo-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, b = Object.fromEntries(new FormData(f));
    if (!b.titulo.trim()) { $('#n-erro').textContent = 'Dê um nome para o conteúdo.'; return; }
    try {
      const { conteudo } = await api('', { method: 'POST', body: { ...b, cliente_id: +b.cliente_id, por: eu } });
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
      const d = new Date(a, m, i - ini + 1);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const itens = porDia[iso] || [], fora = d.getMonth() !== m;
      h += `<div class="eq-dia${fora ? ' fora' : ''}${iso === hoje ? ' hoje' : ''}${itens.length ? '' : ' vazio'}">
        <span class="eq-dia-num"><span>${d.getDate()}<span class="ad-so-cel"> ${d.toLocaleDateString('pt-BR', { weekday: 'short' })}</span></span><button type="button" data-novo="${iso}" aria-label="Novo conteúdo em ${dataCurta(iso)}">+</button></span>
        ${itens.map(c => `<button type="button" class="eq-ev e-${c.etapa}${c.ajuste ? ' ajuste' : ''}" data-id="${c.id}" title="${esc(cliente(c.cliente_id).nome + ' · ' + c.titulo + ' · ' + D.etapas[c.etapa])}"><i style="--cor:${corDe(c.cliente_id)}"></i><span>${c.hora ? esc(c.hora) + ' ' : ''}${esc(c.titulo)}</span></button>`).join('')}
      </div>`;
    }
    $('#cal').innerHTML = h;
    $('#legenda').innerHTML = ORDEM.map(e => `<span class="e-${e}"><i></i>${esc(D.etapas[e])}</span>`).join('');
    const sem = visiveis().filter(c => !c.data && c.etapa !== 'postado');
    $('#semdata').innerHTML = sem.length ? `<p class="ad-rotulo">Sem data (${sem.length})</p><div class="eq-legenda">${sem.map(c => `<button type="button" class="eq-ev e-${c.etapa}" data-id="${c.id}" style="width:auto"><i style="--cor:${corDe(c.cliente_id)}"></i><span>${esc(c.titulo)}</span></button>`).join('')}</div>` : '';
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
  const camposCliente = c => ({ id: c.id, data: c.data, hora: c.hora, formato: c.formato, titulo: c.titulo, legenda: c.legenda, roteiro: c.roteiro, video_url: c.video_url });
  function dadosPrevia() {
    const k = cliente(previaCli), meus = D.conteudos.filter(c => c.cliente_id === previaCli);
    let pend = meus.filter(c => c.etapa === 'cliente'), exemplo = false;
    if (!pend.length) {
      const ini = `${mes.a}-${String(mes.m + 1).padStart(2, '0')}`;
      pend = meus.filter(c => c.etapa !== 'aprovado' && c.etapa !== 'postado' && c.data && c.data.startsWith(ini)).slice(0, 6);
      if (!pend.length) pend = meus.filter(c => c.etapa !== 'aprovado' && c.etapa !== 'postado').slice(0, 6);
      exemplo = pend.length > 0;
    }
    pend.sort((a, b) => String(a.data || '9').localeCompare(String(b.data || '9')));
    const ok = meus.filter(c => c.etapa === 'aprovado' || c.etapa === 'postado').slice(-8);
    return { k, exemplo, n: pend.length, dados: { cliente: k.nome, itens: [...pend.map(c => ({ ...camposCliente(c), etapa: 'cliente' })), ...ok.map(c => ({ ...camposCliente(c), etapa: c.etapa }))] } };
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
    previaCli = +filtro || (D.clientes.find(c => D.conteudos.some(x => x.cliente_id === c.id && x.etapa === 'cliente')) || D.clientes[0]).id;
    desenhaPrevia(); $('#previa').showModal();
  });
  $('#p-cliente').addEventListener('change', ev => { previaCli = +ev.target.value; desenhaPrevia(); });
  $('#p-acoes').addEventListener('click', async ev => {
    const cp = ev.target.closest('[data-copia-link]'), cr = ev.target.closest('[data-cria-link]');
    if (cp) { const c = cliente(+cp.dataset.copiaLink); try { await navigator.clipboard.writeText(linkDe(c)); aviso('Link copiado'); } catch { prompt('Copie o link:', linkDe(c)); } }
    if (cr) {
      try { const { codigo } = await api(`?acao=link&cliente=${cr.dataset.criaLink}`, { method: 'POST', body: {} }); cliente(+cr.dataset.criaLink).aprovacao_codigo = codigo; desenhaClientes(); desenhaPrevia(); aviso('Link criado'); }
      catch (e) { aviso(e.message, true); }
    }
  });

  // ——— cronogramas (PDF) ———
  function desenhaCronoClientes() {
    const s = $('#crono-cliente'), atual = s.value;
    s.innerHTML = '<option value="">Escolha o cliente</option>' + D.clientes.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    s.value = atual;
  }
  $('#crono-pdf').addEventListener('change', async ev => {
    const arq = ev.target.files[0]; if (!arq) return;
    const st = $('#crono-status'); st.textContent = 'Lendo o PDF…'; $('#crono-previa').hidden = true;
    try {
      const texto = await window.bwTextoDoPdf(arq);
      lidos = window.bwLeCronograma(texto);
      if (!lidos.length) { st.textContent = 'Não achei datas e títulos nesse PDF. Ele é o cronograma do mês?'; return; }
      st.textContent = `Achei ${lidos.length} conteúdos. Confira e desmarque o que não for entrar.`;
      $('#crono-linhas').innerHTML = lidos.map((i, n) => `<tr><td><input type="checkbox" data-n="${n}" checked aria-label="Trazer ${esc(i.titulo)}"></td><td>${dataCurta(i.data)}${i.hora ? '<br><small>' + esc(i.hora) + '</small>' : ''}</td><td>${esc(i.formato || '')}</td><td>${esc(i.titulo)}</td><td>${i.roteiro ? 'sim' : '—'}</td></tr>`).join('');
      $('#crono-todos').checked = true; $('#crono-erro').textContent = ''; $('#crono-previa').hidden = false;
    } catch (e) { console.error(e); st.textContent = 'Não consegui ler esse PDF. Tenta de novo ou exporte o PDF outra vez.'; }
  });
  $('#crono-todos').addEventListener('change', ev => $$('#crono-linhas input').forEach(i => { i.checked = ev.target.checked; }));
  $('#crono-cancela').addEventListener('click', () => { $('#crono-form').reset(); $('#crono-previa').hidden = true; $('#crono-status').textContent = ''; lidos = []; });
  $('#crono-importa').addEventListener('click', async () => {
    const cid = +$('#crono-cliente').value;
    if (!cid) { $('#crono-erro').textContent = 'Escolha de qual cliente é o cronograma.'; $('#crono-cliente').focus(); return; }
    const itens = $$('#crono-linhas input:checked').map(i => lidos[+i.dataset.n]);
    if (!itens.length) { $('#crono-erro').textContent = 'Marque pelo menos um conteúdo.'; return; }
    const b = $('#crono-importa'); b.disabled = true;
    try {
      const r = await api('?acao=importar', { method: 'POST', body: { cliente_id: cid, itens, por: eu } });
      aviso(`${r.novos} conteúdo${r.novos === 1 ? '' : 's'} no calendário${r.repetidos ? ` · ${r.repetidos} já estava${r.repetidos === 1 ? '' : 'm'} lá` : ''}`);
      $('#crono-cancela').click();
      const pri = itens.map(i => i.data).filter(Boolean).sort()[0];
      if (pri) mes = { a: +pri.slice(0, 4), m: +pri.slice(5, 7) - 1 };
      filtro = String(cid);
      await carrega(false);
      history.replaceState(null, '', '#calendario'); mostraAba('calendario');
    } catch (e) { $('#crono-erro').textContent = e.message; }
    finally { b.disabled = false; }
  });

  // ——— clientes: link de aprovação e equipe ———
  const linkDe = c => `${location.origin}/aprovar?c=${c.aprovacao_codigo}`;
  function desenhaClientes() {
    $('#links').innerHTML = D.clientes.map(c => {
      const n = D.conteudos.filter(x => x.cliente_id === c.id && x.etapa === 'cliente').length;
      const tel = String(c.telefone || '').replace(/\D/g, '');
      const msg = `Oi${c.contato ? ', ' + c.contato.split(' ')[0] : ''}! Os conteúdos novos estão prontos para você aprovar: ${c.aprovacao_codigo ? linkDe(c) : ''}`;
      const acoes = c.aprovacao_codigo
        ? `<button type="button" class="ad-botao" data-copia-link="${c.id}">Copiar link</button>${tel ? `<a class="ad-botao" target="_blank" rel="noopener" href="https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ''}`
        : (dona() ? `<button type="button" class="ad-botao" data-cria-link="${c.id}">Criar link</button>` : '<small>A Brunna cria o link</small>');
      return `<li><i class="eq-ini" style="background:${corDe(c.id)}">${esc(iniciais(c.nome))}</i><b>${esc(c.nome)}<br><small>${n ? `${n} esperando aprovação` : 'nada esperando'}</small></b>${acoes}</li>`;
    }).join('') || '<li>Nenhum cliente atual. Os clientes com status "fechado" no painel aparecem aqui.</li>';
    $('#time').innerHTML = D.pessoas.map(p => `<li><span class="eq-ini">${esc(iniciais(p.nome))}</span>${esc(p.nome)}${dona() ? `<button type="button" data-tira="${p.id}" aria-label="Tirar ${esc(p.nome)} da equipe">×</button>` : ''}</li>`).join('') || '<li>Ninguém ainda.</li>';
  }
  $('#links').addEventListener('click', async ev => {
    const cp = ev.target.closest('[data-copia-link]'), cr = ev.target.closest('[data-cria-link]');
    if (cp) { const c = cliente(+cp.dataset.copiaLink); try { await navigator.clipboard.writeText(linkDe(c)); aviso('Link copiado'); } catch { prompt('Copie o link:', linkDe(c)); } }
    if (cr) {
      try { const { codigo } = await api(`?acao=link&cliente=${cr.dataset.criaLink}`, { method: 'POST', body: {} }); cliente(+cr.dataset.criaLink).aprovacao_codigo = codigo; desenhaClientes(); aviso('Link criado'); }
      catch (e) { aviso(e.message, true); }
    }
  });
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

  // atualiza sozinho a cada 2 minutos, sem atrapalhar quem está com a ficha aberta
  setInterval(() => { if (D && !document.hidden && !$('dialog[open]')) carrega(false); }, 120000);

  if (senha) carrega(true); else mostra('entrar');
})();
