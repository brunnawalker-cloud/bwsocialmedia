// Página do contrato (/contrato?c=...): a pessoa lê, pede alteração ou assina em 4 passos
// (dados → selfie → assinatura com o dedo → confirmar). Depois de assinado vira a "via" com o certificado.
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const codigo = new URLSearchParams(location.search).get('c') || '';
  const sem = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const dataLonga = d => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  let c = null, passo = 0, selfie = '', assinatura = '', tracou = false, stream = null;

  async function api(corpo) {
    const r = await fetch('/api/assinar?c=' + encodeURIComponent(codigo), corpo
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }
      : { cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.erro || 'Não deu agora. Tenta de novo em instantes.'), { campo: d.campo });
    return d;
  }

  /* ---------- tela principal ---------- */
  async function carrega() {
    try { c = await api(); } catch (e) { return aviso('Contrato não encontrado', e.message); }
    document.title = `${c.titulo} · Brunna Walker`;
    if (c.status === 'cancelado') return aviso('Contrato cancelado', 'A Brunna cancelou este contrato. Se tiver dúvida, responda o e-mail que você recebeu.');
    const cs = $('#cs'), assinado = c.status === 'assinado';
    const cab = el('div', 'cs-cab');
    cab.append(el('p', 'rotulo', assinado ? 'Contrato assinado' : `Para ${c.nome.split(' ')[0]} analisar`), el('h1', '', c.titulo));
    if (!assinado) cab.append(el('p', 'cs-sub', 'Leia com calma até o fim. Se algo não estiver certo, peça alteração. Se estiver tudo certo, assine aqui mesmo pelo celular, leva 1 minuto.'));
    const blocos = [cab];
    if (c.status === 'revisao') {
      const a = el('div', 'cs-aviso');
      a.append(el('b', '', 'Você pediu uma alteração'), el('p', '', `“${c.pedido_revisao}”`), el('small', '', 'A Brunna vai ajustar e mandar a nova versão para o seu e-mail.'));
      blocos.push(a);
    }
    const papel = el('article', 'ct-papel cs-papel');
    papel.append(bwDoc(c.texto));
    if (!papel.querySelector('h3:first-child')) papel.prepend(el('h2', 'ct-papel-titulo', c.titulo));
    blocos.push(papel);
    if (assinado) blocos.push(certificado());
    else {
      const fim = el('p', 'cs-fim'); fim.append(el('span', '', 'Fim do contrato'));
      blocos.push(fim);
    }
    cs.replaceChildren(...blocos);
    $('#cs-barra').hidden = assinado;
  }
  function aviso(titulo, texto) {
    const v = el('div', 'cs-vazio'); v.append(el('h1', '', titulo), el('p', 'cs-sub', texto));
    $('#cs').replaceChildren(v); $('#cs-barra').hidden = true;
  }
  function certificado() {
    const s = el('section', 'cs-cert');
    const topo = el('div', 'cs-cert-topo');
    const quando = el('div'); quando.append(el('b', '', 'Assinado eletronicamente'), el('small', '', dataLonga(c.assinado_em)));
    topo.append(el('span', 'cs-cert-selo', '✓'), quando);
    const corpo = el('div', 'cs-cert-corpo');
    const foto = el('img', 'cs-cert-foto'); foto.src = c.selfie; foto.alt = `Selfie de ${c.assinante_nome}`;
    const ass = el('img', 'cs-cert-ass'); ass.src = c.assinatura; ass.alt = 'Assinatura';
    const quem = el('div', 'cs-cert-quem'); quem.append(ass, el('b', '', c.assinante_nome), el('span', '', `CPF ${c.cpf}`));
    corpo.append(foto, quem);
    const cod = el('p', 'cs-cert-cod'); cod.append(el('span', '', 'Código de verificação'), el('code', '', c.hash.slice(0, 32).match(/.{4}/g).join(' ')));
    const nota = el('p', 'cs-cert-nota', 'Assinatura eletrônica com identificação por selfie, CPF e registro de data, hora e aparelho (Lei 14.063/2020 e MP 2.200-2/2001). Qualquer mudança no texto muda o código acima.');
    const baixa = el('button', 'btn btn-laranja btn-sem-seta cs-baixar', 'Baixar PDF'); baixa.type = 'button'; baixa.onclick = () => print();
    s.append(topo, corpo, cod, nota, baixa);
    return s;
  }

  /* ---------- pedir alteração ---------- */
  const rev = $('#cs-revisao');
  $('#cs-pedir').onclick = () => { $('#cs-rev-erro').textContent = ''; rev.showModal(); setTimeout(() => $('#cs-rev-texto').focus(), 300); };
  rev.addEventListener('click', e => { if (e.target === rev || e.target.closest('[data-fecha]')) rev.close(); });
  $('#cs-rev-form').addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('#cs-rev-enviar'); b.disabled = true;
    try { await api({ acao: 'revisao', mensagem: $('#cs-rev-texto').value }); rev.close(); await carrega(); scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (err) { $('#cs-rev-erro').textContent = err.message; }
    finally { b.disabled = false; }
  });

  /* ---------- assinatura em passos ---------- */
  const PASSOS = ['dados', 'selfie', 'assinatura', 'confirmar'];
  const f = $('#cs-fluxo-form');
  const ehNome = n => sem(n) === 'nome completo' || sem(n) === 'nome', ehCpf = n => sem(n) === 'cpf';
  $('#cs-assinar').onclick = () => {
    f.nome.value ||= c.nome;
    // campos que a pessoa preenche (nome e CPF vêm do passo 1, e-mail já vem preenchido)
    $('#cs-extras').replaceChildren(...(c.campos_pessoa || []).filter(n => !ehNome(n) && !ehCpf(n)).map(n => {
      const l = el('label', 'campo'); l.append(el('span', '', n));
      const i = el('input'); i.dataset.resposta = n; i.maxLength = 400; i.required = true;
      if (/e-?mail/i.test(n)) { i.type = 'email'; i.value ||= c.email || ''; }
      if (/whats|celular|telefone/i.test(n)) { i.type = 'tel'; i.inputMode = 'tel'; }
      if (/nascimento|data/i.test(n)) i.placeholder = 'dd/mm/aaaa';
      if (/pix/i.test(n)) i.placeholder = 'CPF, e-mail, celular ou chave aleatória';
      if (/perfil|@|instagram/i.test(n)) i.placeholder = '@seuperfil';
      if (/cupom/i.test(n)) { i.placeholder = 'Ex.: MARIA10'; i.maxLength = 20; i.autocapitalize = 'characters'; i.addEventListener('input', () => (i.value = i.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))); }
      l.append(i); return l;
    }));
    $('#cs-fluxo').hidden = false; document.body.classList.add('travado');
    vai(0);
  };
  function vai(n) {
    passo = n;
    $$('.cs-passo').forEach((p, i) => (p.hidden = i !== n));
    $('#cs-progresso').style.width = `${((n + 1) / PASSOS.length) * 100}%`;
    $('#cs-passo-conta').textContent = `${n + 1} de ${PASSOS.length}`;
    $('#cs-erro').textContent = '';
    $('#cs-seguir').textContent = n === 3 ? 'Assinar contrato' : 'Continuar';
    $('#cs-seguir').classList.toggle('btn-sem-seta', n === 3);
    $('#cs-seguir').hidden = n === 1 && !selfie;
    if (PASSOS[n] === 'selfie') ligaCamera(); else desligaCamera();
    if (PASSOS[n] === 'assinatura') requestAnimationFrame(preparaQuadro);
    if (PASSOS[n] === 'confirmar') {
      $('#cs-resumo-foto').src = selfie; $('#cs-resumo-ass').src = assinatura;
      $('#cs-resumo-nome').textContent = f.nome.value.trim(); $('#cs-resumo-cpf').textContent = `CPF ${f.cpf.value}`;
    }
    $('.cs-fluxo-corpo').scrollTo(0, 0);
  }
  $('#cs-voltar').onclick = () => { if (passo === 0) { desligaCamera(); $('#cs-fluxo').hidden = true; document.body.classList.remove('travado'); } else vai(passo - 1); };

  // CPF com máscara e conferência dos dígitos
  f.cpf.addEventListener('input', () => {
    const d = f.cpf.value.replace(/\D/g, '').slice(0, 11);
    f.cpf.value = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
    avisaCpf();
  });
  function avisaCpf() {
    const aviso = $('#cs-cpf-aviso'), n = f.cpf.value.replace(/\D/g, '').length;
    const ok = n === 11 && cpfOk(f.cpf.value);
    aviso.textContent = n < 11 ? '' : ok ? '✓ CPF válido' : 'CPF inválido. Confere os números.';
    aviso.className = 'cs-cpf-aviso' + (n < 11 ? '' : ok ? ' ok' : ' ruim');
    if (n === 11 && !ok) f.cpf.setAttribute('aria-invalid', 'true'); else f.cpf.removeAttribute('aria-invalid');
  }
  const cpfOk = v => {
    const d = v.replace(/\D/g, '');
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === +d[9] && dv(10) === +d[10];
  };
  const erro = (msg, campo) => { $('#cs-erro').textContent = msg; if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); campo.addEventListener('input', () => campo.removeAttribute('aria-invalid'), { once: true }); } };

  f.addEventListener('submit', async e => {
    e.preventDefault();
    $('#cs-erro').textContent = '';
    if (passo === 0) {
      const nome = f.nome.value.trim().replace(/\s+/g, ' ');
      if (nome.length < 5 || !nome.includes(' ')) return erro('Escreve seu nome completo.', f.nome);
      if (!cpfOk(f.cpf.value)) return erro('Esse CPF não parece certo. Confere os números.', f.cpf);
      const vazio = $$('#cs-extras [data-resposta]').find(i => !i.value.trim());
      if (vazio) return erro(`Preenche "${vazio.dataset.resposta}".`, vazio);
      return vai(1);
    }
    if (passo === 1) return selfie ? vai(2) : erro('Tira a selfie para continuar.');
    if (passo === 2) {
      if (!tracou) return erro('Faz sua assinatura no quadro.');
      assinatura = exportaAssinatura();
      return vai(3);
    }
    if (!$('#cs-aceite').checked) return erro('Marca que você leu e concorda.', $('#cs-aceite'));
    const respostas = {};
    (c.campos_pessoa || []).forEach(n => { respostas[n] = ehNome(n) ? f.nome.value.trim() : ehCpf(n) ? f.cpf.value : ($(`#cs-extras [data-resposta="${CSS.escape(n)}"]`)?.value || ''); });
    const b = $('#cs-seguir'); b.disabled = true; b.textContent = 'Assinando…';
    try {
      await api({ acao: 'assinar', versao: c.versao, nome: f.nome.value, cpf: f.cpf.value, selfie, assinatura, aceite: true, respostas });
      desligaCamera();
      $('#cs-fluxo').hidden = true; document.body.classList.remove('travado');
      await carrega();
      comemora();
      scrollTo({ top: document.querySelector('.cs-cert')?.offsetTop - 80 || 0, behavior: 'smooth' });
    } catch (err) {
      b.disabled = false; b.textContent = 'Assinar contrato';
      const volta = { nome: 0, cpf: 0, selfie: 1, assinatura: 2 }[err.campo];
      if (volta !== undefined) { vai(volta); erro(err.message); } else erro(err.message);
    }
  });

  /* ---------- selfie ---------- */
  async function ligaCamera() {
    if (selfie) return mostraFoto();
    const video = $('#cs-video'), aviso = $('#cs-camera-aviso');
    aviso.hidden = true; video.hidden = false; $('#cs-foto').hidden = true; $('#cs-disparo').hidden = false; $('#cs-refazer').hidden = true; $('#cs-arquivo').hidden = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      if (selfie || passo !== 1) return desligaCamera(); // a pessoa já tirou a foto por outro caminho ou saiu do passo
      video.srcObject = stream; await video.play().catch(() => {});
    } catch {
      if (selfie || passo !== 1) return;
      // sem permissão ou navegador de app (Instagram): abre a câmera do próprio celular
      video.hidden = true; $('#cs-disparo').hidden = true; $('#cs-arquivo').hidden = false;
      aviso.hidden = false; aviso.textContent = 'Não deu para abrir a câmera aqui. Toque em "Abrir a câmera" para tirar a selfie.';
    }
  }
  function desligaCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
  // recorta um quadrado no centro e reduz para 640 px (fica leve para enviar)
  const recorta = (fonte, w, h, espelha) => {
    const lado = Math.min(w, h), cv = document.createElement('canvas'); cv.width = cv.height = 640;
    const ctx = cv.getContext('2d');
    if (espelha) { ctx.translate(640, 0); ctx.scale(-1, 1); }
    ctx.drawImage(fonte, (w - lado) / 2, (h - lado) / 2, lado, lado, 0, 0, 640, 640);
    return cv.toDataURL('image/jpeg', 0.82);
  };
  $('#cs-disparo').onclick = () => {
    const v = $('#cs-video'); if (!v.videoWidth) return;
    selfie = recorta(v, v.videoWidth, v.videoHeight, true);
    $('#cs-camera').classList.add('flash'); setTimeout(() => $('#cs-camera').classList.remove('flash'), 400);
    desligaCamera(); mostraFoto();
  };
  $('#cs-arquivo-input').onchange = e => {
    const arq = e.target.files[0]; if (!arq) return;
    const img = new Image();
    img.onload = () => { selfie = recorta(img, img.naturalWidth, img.naturalHeight, false); URL.revokeObjectURL(img.src); mostraFoto(); };
    img.src = URL.createObjectURL(arq);
  };
  function mostraFoto() {
    $('#cs-video').hidden = true; $('#cs-camera-aviso').hidden = true;
    const foto = $('#cs-foto'); foto.src = selfie; foto.hidden = false;
    $('#cs-disparo').hidden = true; $('#cs-arquivo').hidden = true; $('#cs-refazer').hidden = false;
    $('#cs-seguir').hidden = false;
  }
  $('#cs-refazer').onclick = () => { selfie = ''; $('#cs-seguir').hidden = true; ligaCamera(); };

  /* ---------- assinatura com o dedo ---------- */
  const cv = $('#cs-canvas'), ctx = cv.getContext('2d');
  let tracos = [], atual = null;
  function preparaQuadro() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 3);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redesenha();
  }
  function redesenha() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#160B0E';
    tracos.forEach(t => { for (let i = 1; i < t.length; i++) { ctx.lineWidth = t[i].w; ctx.beginPath(); ctx.moveTo(t[i - 1].x, t[i - 1].y); ctx.lineTo(t[i].x, t[i].y); ctx.stroke(); } });
  }
  const ponto = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); atual = [{ ...ponto(e), w: 2.8 }]; tracos.push(atual); $('#cs-erro').textContent = ''; });
  cv.addEventListener('pointermove', e => {
    if (!atual) return;
    const p = ponto(e), ant = atual[atual.length - 1];
    const vel = Math.hypot(p.x - ant.x, p.y - ant.y) / Math.max(1, p.t - ant.t);
    p.w = Math.max(2, Math.min(3.6, ant.w * 0.6 + (3.8 - vel * 1.4) * 0.4)); // traço mais fino quando rápido, como caneta
    atual.push(p);
    redesenha();
  });
  // vale como assinatura quando o traço todo passa de ~60 px (um ponto ou risquinho não conta)
  const comprimento = () => tracos.reduce((s, t) => s + t.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - t[i].x, q.y - t[i].y), 0), 0);
  ['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, () => { atual = null; tracou = comprimento() > 60; }));
  $('#cs-limpar').onclick = () => { tracos = []; tracou = false; redesenha(); };
  addEventListener('resize', () => { if (passo === 2 && !$('#cs-fluxo').hidden) preparaQuadro(); });
  // assinatura sai em PNG transparente, recortada no que foi desenhado
  function exportaAssinatura() {
    const xs = tracos.flat().map(p => p.x), ys = tracos.flat().map(p => p.y), m = 12;
    const x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, w = Math.max(...xs) - x0 + m, h = Math.max(...ys) - y0 + m;
    const s = Math.min(2, 600 / w), out = document.createElement('canvas'); out.width = w * s; out.height = h * s;
    const o = out.getContext('2d'); o.scale(s, s); o.translate(-x0, -y0); o.lineCap = o.lineJoin = 'round'; o.strokeStyle = '#160B0E';
    tracos.forEach(t => { for (let i = 1; i < t.length; i++) { o.lineWidth = t[i].w; o.beginPath(); o.moveTo(t[i - 1].x, t[i - 1].y); o.lineTo(t[i].x, t[i].y); o.stroke(); } });
    return out.toDataURL('image/png');
  }

  /* ---------- comemoração ---------- */
  function comemora() {
    const f = el('div', 'cs-festa'); f.setAttribute('aria-hidden', 'true');
    f.append(el('span', 'cs-festa-check', '✓'), el('p', '', 'Contrato assinado'));
    document.body.append(f); setTimeout(() => f.remove(), 2200);
  }

  carrega();
})();
