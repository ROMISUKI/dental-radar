'use strict';
// Run before the stylesheet so a saved dark theme also applies to the first paint.
(() => {
  const root = document.documentElement;
  const key = 'dental-radar.theme';
  const themes = {bamboo:'青竹', night:'墨夜', blue:'蓝图', pear:'梨木'};
  let chosen = matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'bamboo';
  try {
    const value = localStorage.getItem(key);
    if (Object.hasOwn(themes,value)) chosen = value;
  } catch { /* Private windows can still use a theme for this page. */ }
  root.dataset.theme = chosen;

  document.addEventListener('DOMContentLoaded', () => {
    const trigger = document.querySelector('#theme');
    const popup = document.querySelector('#palette');
    const options = document.querySelector('#theme-options');
    const tint = document.querySelector('meta[name="theme-color"]');
    let timer;
    function paint(id) {
      clearTimeout(timer);
      root.dataset.theme = id;
      tint.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    }
    function reflect() {
      paint(chosen);
      trigger.title = '阅读主题 · ' + themes[chosen];
      document.querySelector('#theme-name').textContent = themes[chosen];
      for (const button of options.children) button.setAttribute('aria-pressed',button.value === chosen);
    }
    for (const [id,name] of Object.entries(themes)) {
      const button = document.createElement('button');
      button.value = id;
      button.innerHTML = `<span class="preview" data-theme="${id}" aria-hidden="true"><i></i><b>Aa</b></span><span>${name}</span>`;
      button.onpointerenter = e => {
        if (e.pointerType === 'mouse') timer = setTimeout(() => paint(id),120);
      };
      button.onpointerleave = () => clearTimeout(timer);
      button.onfocus = () => { if (button.matches(':focus-visible')) paint(id); };
      button.onclick = () => {
        chosen = id;
        reflect();
        popup.close();
        try { localStorage.setItem(key,id); }
        catch { notice('浏览器禁止保存，主题仅本次有效'); }
      };
      options.append(button);
    }
    reflect();
    trigger.onclick = () => {
      trigger.setAttribute('aria-expanded','true');
      popup.showModal();
      options.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    options.onpointerleave = () => paint(chosen);
    options.onkeydown = e => {
      const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.key];
      if (!step) return;
      e.preventDefault();
      const buttons = [...options.children];
      buttons[(buttons.indexOf(e.target)+step+buttons.length)%buttons.length].focus();
    };
    popup.querySelector('.icon').onclick = () => popup.close();
    popup.onclick = e => { if (e.target === popup) popup.close(); };
    popup.onclose = () => {
      paint(chosen);
      trigger.setAttribute('aria-expanded','false');
    };
  });
})();
