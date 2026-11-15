(() => {
  try {
    var v = localStorage.getItem('h0:theme');
    if (v === 'system') v = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    if (v === 'dark' || v === 'light' || v === 'charcoal') document.documentElement.dataset.theme = v;
    var l = localStorage.getItem('h0:lang');
    if (l === 'he') {
      document.documentElement.lang = 'he';
      document.documentElement.dir = 'rtl';
    }
  } catch (e) {}
})();
