// Métricas anônimas do site, para o painel /admin. Sem cookies e sem nada pessoal:
// um código aleatório no aparelho, o tipo de aparelho, quanto tempo a página ficou aberta, até onde rolou,
// em que seção a pessoa parou e (só na home) onde clicou, para o mapa de calor.
(() => {
  const q = new URLSearchParams(location.search);
  if (q.has('sem-rastreio') || navigator.webdriver || navigator.doNotTrack === '1' || /^\/(admin|painel|contrato)/.test(location.pathname)) return;
  // quem clicou em "Recusar" no aviso de cookies não é medido
  const recusou = () => { try { return localStorage.getItem('bw-cookies') === 'nao'; } catch { return false; } };
  if (recusou()) return;

  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).replace(/[^a-z0-9-]/gi, '').slice(0, 36);
  const guardado = (onde, chave) => {
    try { let v = onde.getItem(chave); if (!v) { v = novoId(); onde.setItem(chave, v); } return v; } catch { return novoId(); }
  };
  const ua = navigator.userAgent;
  const toque = navigator.maxTouchPoints > 1;
  const dispositivo = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) || (/Macintosh/.test(ua) && toque) ? 'tablet'
    : /Mobi|iPhone|iPod|Android/.test(ua) ? 'celular' : 'desktop';
  const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toque) ? 'iOS'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'outro';
  const navegador = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /musical_ly|TikTok|BytedanceWebview/.test(ua) ? 'TikTok'
    : /WhatsApp/.test(ua) ? 'WhatsApp' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'outro';
  let referencia = null;
  try { const r = new URL(document.referrer); if (r.host !== location.host) referencia = r.host.replace(/^www\./, ''); } catch {}

  const dados = {
    pv: novoId(),
    visitante: guardado(localStorage, 'bw-v'),
    sessao: guardado(sessionStorage, 'bw-s'),
    pagina: location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/',
    origem: ['utm_source', 'utm_campaign'].map(k => q.get(k)).filter(Boolean).join(' / ') || null,
    referencia, dispositivo, so, navegador,
    largura: innerWidth, altura: innerHeight,
    duracao: 0, rolagem: 0, secoes: {}, cliques: [], marcos: [],
  };

  // seções que contam tempo: as seções com id (ou data-secao) e o rodapé
  const secoes = () => [...document.querySelectorAll('main section[id], [data-secao], body > footer, main ~ footer')];
  const nomeDe = el => el.dataset.secao || el.id || (el.matches('footer') ? 'rodape' : '');

  // a cada meio segundo com a aba visível: soma tempo e credita a seção que está no meio da tela
  const passo = 500;
  setInterval(() => {
    if (document.hidden) return;
    dados.duracao += passo;
    mediaRolagem();
    const meio = innerHeight * 0.45;
    const atual = secoes().find(el => { const r = el.getBoundingClientRect(); return r.top <= meio && r.bottom > meio; });
    const nome = atual && nomeDe(atual);
    if (nome) dados.secoes[nome] = (dados.secoes[nome] || 0) + passo;
  }, passo);

  const mediaRolagem = () => {
    const total = document.documentElement.scrollHeight;
    if (total > 0) dados.rolagem = Math.max(dados.rolagem, Math.min(100, Math.round(((scrollY + innerHeight) / total) * 100)));
  };
  addEventListener('scroll', mediaRolagem, { passive: true });
  mediaRolagem();

  // marcos: momentos importantes do trajeto (clicar no WhatsApp é a "conversão" do site)
  const marco = nome => { if (!dados.marcos.includes(nome)) { dados.marcos.push(nome); envia(); } };
  window.bwMarco = marco;

  addEventListener('click', e => {
    const alvo = e.target.closest('a,button');
    const href = alvo?.getAttribute('href') || '';
    if (alvo?.matches('.wa, a[href*="wa.me"], a[href*="whatsapp"]')) marco('clicou-whatsapp');
    if (/instagram\.com/i.test(href)) marco('clicou-instagram');
    if (/tiktok\.com/i.test(href)) marco('clicou-tiktok');
    // mapa de calor só na home: posição do clique relativa à seção, para casar com o layout de qualquer tela
    if (dados.pagina !== '/' || dados.cliques.length >= 80) return;
    const sec = e.target.closest('main section[id], [data-secao], body > footer, main ~ footer');
    if (!sec) return;
    const r = sec.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dados.cliques.push({
      s: nomeDe(sec), x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4),
      a: alvo ? (alvo.getAttribute('aria-label') || alvo.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) : null,
      v: innerWidth < 900 ? 'm' : 'd',
    });
  }, true);

  let ultimo = '';
  function envia(saindo) {
    if (recusou()) return;
    if (dados.duracao < 1000) return; // recarregou ou fechou na hora: não conta como visita
    const corpo = JSON.stringify(dados);
    if (corpo === ultimo) return;
    ultimo = corpo;
    try {
      if (saindo && navigator.sendBeacon) navigator.sendBeacon('/api/rastreio', new Blob([corpo], { type: 'application/json' }));
      else fetch('/api/rastreio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(() => {});
    } catch {}
  }
  // manda aos 5 s, aos 20 s e depois a cada 30 s com a aba aberta; e sempre que a pessoa sai ou troca de aba
  setTimeout(envia, 5000);
  setTimeout(envia, 20000);
  setInterval(() => { if (!document.hidden) envia(); }, 30000);
  addEventListener('visibilitychange', () => { if (document.hidden) envia(true); });
  addEventListener('pagehide', () => envia(true));
})();
