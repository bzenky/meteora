(() => {
  if (!navigator.clipboard) return;
  const status = document.getElementById('copy-status');
  for (const box of document.querySelectorAll('.install, .code-block')) {
    const code = box.querySelector('code');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-button';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', `Copy ${code.textContent}`);
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = 'Copied';
        status.textContent = 'Copied to clipboard';
      } catch {
        button.textContent = 'Failed';
        status.textContent = 'Copy failed';
      }
      setTimeout(() => { button.textContent = 'Copy'; status.textContent = ''; }, 1600);
    });
    box.classList.add('has-copy');
    box.append(button);
  }
})();
