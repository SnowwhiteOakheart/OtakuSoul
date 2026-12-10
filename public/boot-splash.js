// Runs before the page is drawn: the transparent desktop pet window (`index.html?pet=true`) must
// not show the loading screen from `index.html`. A file and not an inline script, because the
// production CSP admits inline scripts only by hash.
if (new URLSearchParams(location.search).get('pet') === 'true') {
  document.documentElement.classList.add('pet-window');
}
