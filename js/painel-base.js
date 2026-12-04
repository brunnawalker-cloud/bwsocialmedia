// Ajudantes do painel e da página de contrato.
document.documentElement.classList.add('js');
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
