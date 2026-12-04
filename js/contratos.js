// Aba Contratos do /admin: escolhe um modelo, preenche como formulário, envia por e-mail e acompanha
// (aberto, pediu alteração, assinado). Os modelos usam {{Nome do campo}} para virar perguntas.
(() => {
  const STATUS = {
    enviado: { nome: 'Enviado', cor: 'cinza' }, visto: { nome: 'Aberto', cor: 'azul' },
    revisao: { nome: 'Pediu alteração', cor: 'laranja' }, assinado: { nome: 'Assinado', cor: 'verde' },
    cancelado: { nome: 'Cancelado', cor: 'apagado' },
  };
  const FILTROS = [['todos', 'Todos'], ['aguardando', 'Aguardando'], ['revisao', 'Alteração'], ['assinado', 'Assinados']];
  const EVENTOS = { enviado: 'Enviado', aberto: 'Aberto pela pessoa', revisao: 'Pediu alteração', 'nova-versao': 'Nova versão enviada', assinado: 'Assinado', cancelado: 'Cancelado', 'email-falhou': 'E-mail não saiu' };
  // mesma lógica de api/_contrato.js: {{Reels=2}} é número com padrão 2; total e exemplo se calculam
  const CAMPO = /\{\{\s*([^{}=]{1,60}?)\s*(?:=\s*([^{}]{0,40}?)\s*)?\}\}/g;
  const CALCULADOS = ['Total de entregas', 'Entregas no exemplo'];
  const camposDe = t => [...new Set([...String(t).matchAll(CAMPO)].map(m => m[1]))].filter(c => !CALCULADOS.includes(c));
  const padroes = t => { const p = {}; for (const m of String(t).matchAll(CAMPO)) if (m[2] && !(m[1] in p)) p[m[1]] = m[2]; return p; };
  const ehQuantidade = p => /^\d{1,2}$/.test(p ?? '');
  const calcula = (t, v) => {
    const nums = Object.entries(padroes(t)).filter(([, p]) => ehQuantidade(p)).map(([c]) => v[c]);
    if (!nums.length || nums.some(n => !/^\d{1,2}$/.test(String(n ?? '').trim()))) return v;
    const total = nums.reduce((s, n) => s + Number(n), 0);
    return { ...v, 'Total de entregas': String(total), 'Entregas no exemplo': String(Math.max(1, total - 2)) };
  };
  const preenche = (t, v, deixa = []) => { const c = calcula(t, v); return String(t).replace(CAMPO, (todo, n) => deixa.includes(n) ? todo : String(c[n] ?? '').trim() || `[${n}]`).replace(/\b1 stories\b/g, '1 story').replace(/\b1 reels\b/g, '1 reel'); };
  const daPessoa = m => (m.campos_pessoa || []).filter(c => camposDe(m.texto).includes(c));
  const EXEMPLO_NOME = 'Gestão de redes sociais';
  const EXEMPLO_PESSOA = ['Nome ou razão social', 'CPF ou CNPJ', 'Endereço completo', 'Representante'];
  const EXEMPLO = `# Contrato de prestação de serviços de social media

CONTRATADA: **Brunna Walker**, CPF/CNPJ [seu documento], com endereço em [seu endereço], Vila Velha (ES), doravante "CONTRATADA".

CONTRATANTE: **{{Nome ou razão social}}**, CPF/CNPJ {{CPF ou CNPJ}}, com endereço em {{Endereço completo}}, representada por {{Representante}}, doravante "CONTRATANTE".

# Cláusula 1 · Objeto
A CONTRATADA presta à CONTRATANTE o serviço de gestão de redes sociais do perfil {{Perfil do Instagram}}, com esta entrega por mês:

| Entrega | Por mês |
| Posts no feed | {{Posts=8}} |
| Reels | {{Reels=4}} |
| Stories | {{Stories=12}} |
| **Total** | **{{Total de entregas}}** |

O serviço inclui:

- planejamento mensal de conteúdo, enviado para aprovação até o dia 25 do mês anterior;
- criação das legendas e da arte de cada post;
- agendamento e publicação nos dias combinados;
- relatório mensal com os principais resultados.

# Cláusula 2 · O que não está incluído
Não fazem parte deste contrato, salvo combinado por escrito: o valor investido em anúncios (pago pela CONTRATANTE direto à plataforma), gravações presenciais fora do combinado, atendimento de mensagens e comentários e criação de identidade visual.

# Cláusula 3 · Compromissos da CONTRATANTE
- Enviar fotos, vídeos, informações e acessos necessários a tempo de cumprir o planejamento.
- Aprovar ou pedir ajustes no planejamento em até 3 (três) dias úteis. Se a aprovação atrasar, as datas de publicação podem ser remarcadas.
- Cada conteúdo inclui até 2 (duas) rodadas de ajustes. Ajustes extras ou troca de pauta já aprovada podem ser cobrados à parte.

# Cláusula 4 · Valor e pagamento
A CONTRATANTE paga à CONTRATADA **{{Valor mensal}} por mês**, até o dia **{{Dia do vencimento}}** de cada mês, por {{Forma de pagamento}}. Em caso de atraso, incidem multa de 2% e juros de 1% ao mês, e as publicações podem ser pausadas até a regularização.

# Cláusula 5 · Vigência e cancelamento
Este contrato vale por {{Vigência}} a partir de {{Data de início}} e se renova automaticamente pelo mesmo período se nenhuma das partes avisar o contrário. Qualquer parte pode cancelar com aviso por escrito de 30 (trinta) dias; o mês em andamento é pago integralmente.

# Cláusula 6 · Uso dos conteúdos e portfólio
Depois de pagos, os conteúdos produzidos podem ser usados pela CONTRATANTE nas redes e canais dela. A CONTRATADA pode mostrar os trabalhos no próprio portfólio, salvo pedido contrário por escrito.

# Cláusula 7 · Sigilo e dados
Senhas, acessos e informações recebidas ficam em sigilo e são usados só para este serviço, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).

# Cláusula 8 · Resultados
A CONTRATADA se compromete com a qualidade e a constância do trabalho. Seguidores, alcance e vendas dependem de fatores fora do controle dela e não são garantidos.

# Cláusula 9 · Foro
Fica eleito o foro da comarca de Vila Velha (ES) para resolver qualquer questão deste contrato.

As partes concordam com este contrato, assinado eletronicamente.`;

  const senha = () => { try { return sessionStorage.getItem('bw-painel') || ''; } catch { return ''; } };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const quando = d => d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '') : '';
  const pill = s => el('span', `ct-pill ct-${STATUS[s]?.cor || 'cinza'}`, STATUS[s]?.nome || s);

  let modelos = [], contratos = [], filtro = 'todos', carregou = false, modeloEscolhido = null, modeloAberto = null, pessoaSel = new Set();

  async function api(metodo, query = '', corpo) {
    const r = await fetch('/api/contratos' + query, {
      method: metodo, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + senha(), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.erro || 'Não deu agora. Tenta de novo.'), { campo: d.campo });
    return d;
  }
  async function carrega() {
    try {
      ({ modelos, contratos } = await api('GET'));
      carregou = true;
      desenha();
    } catch (e) { $('#ct-vazio').replaceChildren(el('p', '', e.message)); }
  }

  /* ---------- lista ---------- */
  const passa = c => filtro === 'todos' || (filtro === 'aguardando' ? ['enviado', 'visto'].includes(c.status) : c.status === filtro);
  function desenha() {
    const conta = { todos: contratos.length, aguardando: contratos.filter(c => ['enviado', 'visto'].includes(c.status)).length,
      revisao: contratos.filter(c => c.status === 'revisao').length, assinado: contratos.filter(c => c.status === 'assinado').length };
    const ilha = $('#ilha-ct'); ilha.textContent = conta.revisao; ilha.hidden = !conta.revisao;
    $('#ct-filtro').replaceChildren(...FILTROS.map(([id, nome]) => {
      const b = el('button', '', `${nome} `); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', id === filtro);
      b.append(el('small', '', conta[id])); b.onclick = () => { filtro = id; desenha(); };
      return b;
    }));
    const lista = contratos.filter(passa);
    $('#ct-lista').replaceChildren(...lista.map(c => {
      const li = el('li'), b = el('button', 'ct-item'); b.type = 'button';
      const info = el('div', 'ct-item-info');
      info.append(el('b', '', c.titulo), el('span', '', `${c.nome} · ${c.email}`));
      if (c.status === 'revisao' && c.pedido_revisao) info.append(el('em', 'ct-item-pedido', `“${c.pedido_revisao}”`));
      const lado = el('div', 'ct-item-lado');
      lado.append(pill(c.status), el('small', '', quando(c.assinado_em || c.visto_em || c.criado_em)));
      b.append(info, lado); b.onclick = () => abreFicha(c.id);
      li.append(b); return li;
    }));
    const vazio = $('#ct-vazio');
    vazio.hidden = lista.length > 0;
    if (!lista.length) {
      const nada = !contratos.length;
      vazio.replaceChildren(el('p', 'ct-vazio-titulo', nada ? 'Nenhum contrato ainda' : 'Nada por aqui'),
        el('p', '', nada ? (modelos.length ? 'Clique em "Novo contrato", escolha o modelo, preencha e envie.' : 'Comece criando um modelo: já deixamos um de gestão de redes sociais pronto para você ajustar.') : 'Nenhum contrato com esse status.'));
      if (nada) { const b = el('button', 'btn btn-laranja btn-sem-seta', modelos.length ? '+ Novo contrato' : 'Criar primeiro modelo'); b.type = 'button'; b.onclick = () => (modelos.length ? abreEnviar() : abreModelos()); vazio.append(b); }
    }
  }

  /* ---------- janelas ---------- */
  const abre = d => { d.showModal(); d.querySelector('.ct-janela-corpo')?.scrollTo(0, 0); };
  document.querySelectorAll('.ct-janela').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-fecha]')) d.close(); });
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-copia]'); if (!b) return;
    const v = document.querySelector(b.dataset.copia).value;
    try { await navigator.clipboard.writeText(v); b.textContent = 'Copiado'; setTimeout(() => (b.textContent = 'Copiar'), 1600); } catch { document.querySelector(b.dataset.copia).select(); }
  });
  const whats = (nome, titulo, link) => `https://wa.me/?text=${encodeURIComponent(`Oi, ${nome.split(' ')[0]}! Segue o contrato (${titulo}) para você ler e assinar pelo celular: ${link}`)}`;

  /* ---------- novo contrato ---------- */
  const fEnviar = $('#ct-enviar-form');
  async function abreEnviar(pre = {}) {
    if (!carregou) await carrega();
    // ainda não tem modelo: cria o primeiro e, ao fechar a janela de modelos, o envio continua de onde parou
    if (!modelos.length) { pendente = pre; return abreModelos(); }
    pendente = null;
    fEnviar.reset(); $('#ct-enviar-erro').textContent = '';
    await listaClientes(pre.cliente_id);
    if (pre.nome) fEnviar.nome.value = pre.nome;
    if (pre.email) fEnviar.email.value = pre.email;
    fEnviar.hidden = false; $('#ct-pronto').hidden = true;
    modeloEscolhido = modelos.length === 1 ? modelos[0] : null;
    desenhaEscolha();
    abre($('#ct-enviar'));
  }
  // clientes do quadro: escolher um preenche nome e e-mail (e o contrato aparece no histórico dele)
  let clientes = [];
  async function listaClientes(sel) {
    clientes = await (window.bwClientes?.() || Promise.resolve([])).catch(() => []);
    const s = $('#ct-cliente');
    const ordem = { proposta: 0, conversando: 1, abordado: 2, fechado: 3, 'a-contatar': 4, perdido: 5 };
    s.replaceChildren(Object.assign(el('option', '', 'Nenhum'), { value: '' }),
      ...clientes.slice().sort((a, b) => (ordem[a.status] ?? 9) - (ordem[b.status] ?? 9) || a.nome.localeCompare(b.nome, 'pt-BR')).map(c => Object.assign(el('option', '', c.nome), { value: c.id })));
    s.value = sel ? String(sel) : '';
  }
  $('#ct-cliente').addEventListener('change', e => {
    const c = clientes.find(x => String(x.id) === e.target.value); if (!c) return;
    if (!fEnviar.nome.value) fEnviar.nome.value = c.contato?.split(/[·;(,]/)[0].trim() || c.nome;
    if (!fEnviar.email.value && c.email) fEnviar.email.value = c.email;
    valorDoCliente();
  });
  // o valor que está na ficha do cliente já entra no campo "Valor mensal" (dá para mudar)
  function valorDoCliente() {
    const c = clientes.find(x => String(x.id) === fEnviar.cliente_id.value);
    const campo = $('#ct-campos [data-campo="Valor mensal"]');
    if (c && campo && !campo.value && c.valor) { campo.value = Number(c.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); previa(); }
  }
  window.bwNovoContrato = pre => { document.querySelector('.ad-ilha a[data-aba="contratos"]')?.click(); abreEnviar(pre); };

  function desenhaEscolha() {
    $('#ct-escolha').replaceChildren(...modelos.map(m => {
      const b = el('button', 'ct-modelo-card'); b.type = 'button'; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', m === modeloEscolhido);
      const p = daPessoa(m).length, n = camposDe(m.texto).length - p;
      b.append(el('b', '', m.nome), el('small', '', `Você preenche ${n} · a pessoa preenche ${p}`));
      b.onclick = () => { modeloEscolhido = m; fEnviar.titulo.value = ''; desenhaEscolha(); };
      return b;
    }));
    const tem = !!modeloEscolhido;
    ['#ct-passo-dados', '#ct-passo-campos', '#ct-passo-previa', '#ct-enviar-pe'].forEach(s => ($(s).hidden = !tem));
    if (!tem) return;
    if (!fEnviar.titulo.value) fEnviar.titulo.value = modeloEscolhido.nome.split(' · ')[0]; // o que vem depois do · é só para a equipe
    const pessoa = daPessoa(modeloEscolhido), campos = camposDe(modeloEscolhido.texto).filter(c => !pessoa.includes(c));
    $('#ct-passo-campos').hidden = !campos.length && !pessoa.length;
    $('#ct-passo-campos .ct-passo-num').lastChild.textContent = campos.length ? ' Preencha o contrato' : ' O que a pessoa preenche';
    const aviso = pessoa.length ? [Object.assign(el('p', 'ct-pessoa-aviso'), { textContent: `A pessoa preenche na hora de assinar: ${pessoa.join(', ')}.` })] : [];
    const pad = padroes(modeloEscolhido.texto);
    $('#ct-campos').replaceChildren(...aviso, ...campos.map(c => {
      const l = el('label', 'campo'), num = ehQuantidade(pad[c]);
      l.append(el('span', '', num ? `${c} (padrão ${pad[c]})` : c));
      const longo = !num && /descri|observa|objeto|endere|escopo/i.test(c);
      const i = el(longo ? 'textarea' : 'input'); i.dataset.campo = c; i.maxLength = 400; i.required = true; if (longo) i.rows = 2;
      if (num) { i.type = 'number'; i.min = 0; i.max = 60; i.step = 1; i.inputMode = 'numeric'; i.value = pad[c]; i.classList.add('ct-numero'); }
      i.addEventListener('input', previa);
      l.append(i); return l;
    }));
    previa();
    valorDoCliente();
  }
  function previa() {
    if (!modeloEscolhido) return;
    const v = {}; $$('#ct-campos [data-campo]').forEach(i => (v[i.dataset.campo] = i.value));
    const h = el('h2', 'ct-papel-titulo', fEnviar.titulo.value || modeloEscolhido.nome.split(' · ')[0]);
    $('#ct-previa').replaceChildren(h, bwDoc(preenche(modeloEscolhido.texto, v, daPessoa(modeloEscolhido))));
  }
  fEnviar.titulo.addEventListener('input', previa);
  fEnviar.addEventListener('submit', async e => {
    e.preventDefault();
    const erro = $('#ct-enviar-erro'); erro.textContent = '';
    $$('[aria-invalid]', fEnviar).forEach(i => i.removeAttribute('aria-invalid'));
    const campos = {}; $$('#ct-campos [data-campo]').forEach(i => (campos[i.dataset.campo] = i.value));
    const botao = $('#ct-enviar-botao'); botao.disabled = true; botao.textContent = 'Enviando…';
    try {
      const corpo = { modelo_id: modeloEscolhido.id, cliente_id: fEnviar.cliente_id.value || null, nome: fEnviar.nome.value, email: fEnviar.email.value, titulo: fEnviar.titulo.value, campos };
      const r = await api('POST', '?acao=enviar', corpo);
      fEnviar.hidden = true; $('#ct-pronto').hidden = false;
      $('#ct-pronto h4').textContent = r.email ? 'Contrato enviado' : 'Contrato criado';
      $('#ct-pronto-texto').textContent = r.email
        ? `Mandamos o link para ${corpo.email}. Assim que a pessoa abrir, pedir alteração ou assinar, aparece aqui.`
        : `O contrato foi criado, mas o e-mail não saiu daqui. Copie o link e mande por WhatsApp ou e-mail.`;
      $('#ct-pronto-link').value = r.link;
      $('#ct-pronto-whats').href = whats(corpo.nome, corpo.titulo, r.link);
      carrega();
      if (corpo.cliente_id) document.dispatchEvent(new CustomEvent('bw-contrato-enviado'));
    } catch (err) {
      erro.textContent = err.message;
      const alvo = err.campo && (fEnviar.elements[err.campo] || $(`#ct-campos [data-campo="${CSS.escape(err.campo)}"]`));
      if (alvo) { alvo.setAttribute('aria-invalid', 'true'); alvo.focus(); }
    } finally { botao.disabled = false; botao.textContent = 'Enviar por e-mail'; }
  });

  /* ---------- modelos ---------- */
  const fEditor = $('#ct-editor');
  function abreModelos(m) {
    desenhaModelos();
    editaModelo(m || modelos[0] || null);
    abre($('#ct-modelos'));
  }
  function desenhaModelos() {
    $('#ct-modelos-lista').replaceChildren(...modelos.map(m => {
      const li = el('li'), b = el('button', 'ct-modelo-item', m.nome); b.type = 'button';
      if (modeloAberto && m.id === modeloAberto.id) b.setAttribute('aria-current', 'true');
      b.onclick = () => editaModelo(m); li.append(b); return li;
    }));
  }
  function editaModelo(m) {
    modeloAberto = m;
    fEditor.nome.value = m ? m.nome : (modelos.length ? '' : EXEMPLO_NOME);
    fEditor.texto.value = m ? m.texto : (modelos.length ? '' : EXEMPLO);
    pessoaSel = new Set(m ? m.campos_pessoa || [] : (modelos.length ? [] : EXEMPLO_PESSOA));
    $('#ct-modelo-excluir').hidden = !m;
    $('#ct-editor-erro').textContent = ''; $('#ct-salvo').textContent = m ? '' : (modelos.length ? '' : 'Modelo de exemplo: troque o [seu documento] e o [seu endereço] e revise com um advogado antes de usar.');
    mostraCampos(); desenhaModelos();
  }
  function mostraCampos() {
    const c = camposDe(fEditor.texto.value);
    const p = $('#ct-editor-campos');
    p.replaceChildren(el('span', 'ct-campos-legenda', c.length ? 'Quem preenche cada campo? Toque para trocar.' : 'Nenhum campo ainda.'), ...c.map(n => {
      const b = el('button', 'ct-quem'); b.type = 'button';
      const pinta = () => { const da = pessoaSel.has(n); b.dataset.quem = da ? 'pessoa' : 'equipe'; b.replaceChildren(el('code', '', n), el('small', '', da ? 'Pessoa' : 'Você')); };
      b.onclick = () => { pessoaSel.has(n) ? pessoaSel.delete(n) : pessoaSel.add(n); pinta(); };
      pinta(); return b;
    }));
  }
  fEditor.texto.addEventListener('input', mostraCampos);
  $('#ct-modelo-novo').onclick = () => { editaModelo(null); fEditor.nome.focus(); };
  fEditor.addEventListener('submit', async e => {
    e.preventDefault();
    $('#ct-editor-erro').textContent = '';
    try {
      const { modelo } = await api('POST', '?acao=modelo', { id: modeloAberto?.id, nome: fEditor.nome.value, texto: fEditor.texto.value, campos_pessoa: [...pessoaSel] });
      const i = modelos.findIndex(m => m.id === modelo.id);
      if (i >= 0) modelos[i] = modelo; else modelos.push(modelo);
      modelos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      modeloAberto = modelo; desenhaModelos(); $('#ct-modelo-excluir').hidden = false;
      $('#ct-salvo').textContent = 'Modelo salvo';
      desenha();
    } catch (err) { $('#ct-editor-erro').textContent = err.message; }
  });
  $('#ct-modelo-excluir').onclick = async () => {
    if (!modeloAberto || !confirm(`Excluir o modelo "${modeloAberto.nome}"? Os contratos já enviados continuam valendo.`)) return;
    await api('DELETE', `?modelo=${modeloAberto.id}`).catch(err => alert(err.message));
    modelos = modelos.filter(m => m.id !== modeloAberto.id);
    editaModelo(modelos[0] || null); desenha();
  };

  /* ---------- ficha ---------- */
  async function abreFicha(id) {
    const corpo = $('#ct-ficha-corpo');
    corpo.replaceChildren(el('p', 'ct-carregando', 'Abrindo…'));
    abre($('#ct-ficha'));
    let c;
    try { ({ contrato: c } = await api('GET', `?id=${id}`)); } catch (e) { return corpo.replaceChildren(el('p', 'ad-erro', e.message)); }
    $('#ct-ficha-titulo').textContent = c.titulo;

    const topo = el('div', 'ct-ficha-topo');
    const quem = el('div'); quem.append(el('b', '', c.nome), el('span', '', c.email));
    topo.append(quem, pill(c.status));
    const blocos = [topo];

    if (c.status === 'revisao') {
      const r = el('div', 'ct-aviso');
      r.append(el('p', 'ct-aviso-titulo', 'A pessoa pediu alteração'), el('p', 'ct-aviso-texto', c.pedido_revisao));
      const b = el('button', 'btn btn-laranja btn-sem-seta', 'Editar e reenviar'); b.type = 'button';
      b.onclick = () => editaTexto(c); r.append(b);
      blocos.push(r);
    }
    if (c.status === 'assinado') {
      const p = el('section', 'ct-prova');
      p.append(el('p', 'ct-sec', 'Prova da assinatura'));
      const fotos = el('div', 'ct-prova-fotos');
      const selfie = el('img'); selfie.src = c.selfie; selfie.alt = `Selfie de ${c.assinante_nome}`;
      const ass = el('img', 'ct-prova-ass'); ass.src = c.assinatura; ass.alt = 'Assinatura desenhada';
      fotos.append(selfie, ass);
      const dl = el('dl');
      [['Assinado por', c.assinante_nome], ['CPF', c.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')], ['Quando', new Date(c.assinado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
        ['IP', c.ip || '—'], ['Aparelho', (c.aparelho || '—').slice(0, 90)], ['Código de verificação', c.hash.slice(0, 32).match(/.{4}/g).join(' ')]]
        .forEach(([k, v]) => dl.append(el('dt', '', k), el('dd', '', v)));
      p.append(fotos, dl);
      if (c.respostas && Object.keys(c.respostas).length) {
        const r = el('dl', 'ct-respostas'); Object.entries(c.respostas).forEach(([k, v]) => r.append(el('dt', '', k), el('dd', '', v)));
        p.append(el('p', 'ct-sec ct-sec-respostas', 'O que a pessoa preencheu'), r);
      }
      blocos.push(p);
    }

    const link = el('div', 'ct-link'); const i = el('input'); i.readOnly = true; i.value = c.link; i.id = 'ct-ficha-link'; i.setAttribute('aria-label', 'Link do contrato');
    const cp = el('button', 'ad-botao', 'Copiar'); cp.type = 'button'; cp.dataset.copia = '#ct-ficha-link';
    const ab = el('a', 'ad-botao', c.status === 'assinado' ? 'Abrir via assinada' : 'Abrir'); ab.href = c.link; ab.target = '_blank'; ab.rel = 'noopener';
    link.append(i, cp, ab);
    blocos.push(link);

    const hist = el('section'); hist.append(el('p', 'ct-sec', 'Histórico'));
    const ol = el('ol', 'ct-historico');
    [...c.historico].reverse().forEach(h => { const li = el('li'); li.append(el('b', '', EVENTOS[h.evento] || h.evento), el('small', '', quando(h.em))); if (h.detalhe) li.append(el('span', '', h.detalhe)); ol.append(li); });
    hist.append(ol); blocos.push(hist);

    const doc = el('details', 'ct-doc'); doc.append(el('summary', '', `Ver o contrato (versão ${c.versao})`));
    const papel = el('article', 'ct-papel'); papel.append(el('h2', 'ct-papel-titulo', c.titulo), bwDoc(c.texto)); doc.append(papel);
    blocos.push(doc);

    const pe = el('div', 'ct-ficha-pe');
    if (!['assinado', 'cancelado'].includes(c.status)) {
      const ed = el('button', 'link', 'Editar texto e reenviar'); ed.type = 'button'; ed.onclick = () => editaTexto(c);
      const ca = el('button', 'link', 'Cancelar contrato'); ca.type = 'button';
      ca.onclick = async () => { if (!confirm('Cancelar este contrato? O link para de funcionar para assinatura.')) return; await api('POST', `?acao=cancelar&id=${c.id}`).catch(e => alert(e.message)); await carrega(); abreFicha(c.id); };
      pe.append(ed, ca);
    }
    const ex = el('button', 'link ct-perigo', 'Excluir'); ex.type = 'button';
    ex.onclick = async () => { if (!confirm(c.status === 'assinado' ? 'Este contrato está ASSINADO. Excluir apaga a prova da assinatura para sempre. Excluir mesmo?' : 'Excluir este contrato?')) return; await api('DELETE', `?id=${c.id}`).catch(e => alert(e.message)); $('#ct-ficha').close(); carrega(); };
    pe.append(ex); blocos.push(pe);
    corpo.replaceChildren(...blocos);
  }

  function editaTexto(c) {
    const corpo = $('#ct-ficha-corpo');
    const f = el('form', 'ct-reenvio'); f.noValidate = true;
    if (c.pedido_revisao) { const a = el('div', 'ct-aviso'); a.append(el('p', 'ct-aviso-titulo', 'O que a pessoa pediu'), el('p', 'ct-aviso-texto', c.pedido_revisao)); f.append(a); }
    const l = el('label', 'campo ct-editor-texto'); l.append(el('span', '', 'Texto do contrato'));
    const t = el('textarea'); t.rows = 18; t.value = c.texto; l.append(t);
    const erro = el('p', 'ad-erro'); erro.setAttribute('role', 'alert');
    const pe = el('div', 'ct-editor-botoes');
    const volta = el('button', 'link', 'Voltar'); volta.type = 'button'; volta.onclick = () => abreFicha(c.id);
    const envia = el('button', 'btn btn-laranja btn-sem-seta', 'Reenviar nova versão'); envia.type = 'submit';
    pe.append(volta, envia);
    f.append(l, el('p', 'ad-nota', 'A pessoa recebe um e-mail com a nova versão e assina por cima dela. A versão antiga deixa de valer.'), erro, pe);
    f.onsubmit = async e => {
      e.preventDefault(); envia.disabled = true;
      try { const r = await api('POST', `?acao=reenviar&id=${c.id}`, { texto: t.value }); if (!r.email) alert('Nova versão salva, mas o e-mail não saiu daqui. Copie o link na ficha e mande para a pessoa.'); await carrega(); abreFicha(c.id); }
      catch (err) { erro.textContent = err.message; envia.disabled = false; }
    };
    corpo.replaceChildren(f); t.focus();
  }

  $('#ct-novo').onclick = () => abreEnviar();
  $('#ct-modelos-abrir').onclick = () => abreModelos();
  let pendente = null;
  $('#ct-modelos').addEventListener('close', () => {
    if ($('#ct-enviar').open) desenhaEscolha();
    else if (pendente && modelos.length) abreEnviar(pendente);
  });
  document.addEventListener('ad-aba', e => { if (e.detail === 'contratos' || !carregou) carrega(); });

  setInterval(() => { if (carregou && !document.hidden && !$('#ct-lista').closest('[hidden]')) carrega(); }, 60000);
})();
