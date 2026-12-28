document.documentElement.dataset.t = localStorage.getItem('theme') || 'light';
try { if (!sessionStorage.getItem('seen')) document.documentElement.dataset.first = ''; } catch { }
