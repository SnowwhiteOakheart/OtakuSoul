// Ohne JavaScript bleiben alle Ansichten untereinander und als direkte Bildlinks erreichbar.
const switcher = document.querySelector('.switcher');
const buttons = switcher.querySelectorAll('button');
function selectView(selected) {
  for (const button of buttons) {
    const active = button === selected;
    button.setAttribute('aria-pressed', String(active));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => selectView(button));
}
selectView(buttons[0]);
switcher.hidden = false;
document.querySelector('.release').addEventListener('click', () => selectView(buttons[0]));

const preview = document.getElementById('preview');
const image = preview.querySelector('img');
if (preview.showModal) {
  for (const link of document.querySelectorAll('.shot, [data-preview]')) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      image.src = link.href;
      image.alt = link.querySelector('img')?.alt || link.textContent.trim();
      preview.showModal();
    });
  }
  preview.addEventListener('click', (event) => {
    if (event.target === preview) preview.close();
  });
}
