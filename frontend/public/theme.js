// Applies the saved theme before first paint (kept external so CSP can forbid inline scripts).
try {
  var t = localStorage.getItem('h0.theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}
