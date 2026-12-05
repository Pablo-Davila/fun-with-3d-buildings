/*
 * The opening, run before the app's modules have loaded: the text bar alone, in the middle of
 * the screen (scene.css, body.opening), types out its first words while the stage prepares
 * behind it. `openingTyped` resolves once they are typed; app.js then ends the opening. A caret
 * blinks after the words until then.
 */
window.openingTyped = new Promise(typed => {
  const input = document.querySelector('#input'), words = input.dataset.placeholder;
  const KEY = [45, 95];  // milliseconds between letters, least … most
  let shown = 0;
  const tick = () => {
    if (!document.body.classList.contains('opening')) return;
    if (shown < words.length) shown++;
    else typed();
    const caret = shown < words.length || Math.floor(performance.now() / 530) % 2 ? '|' : '';
    input.placeholder = words.slice(0, shown) + caret;
    setTimeout(tick, shown < words.length ? KEY[0] + Math.random() * (KEY[1] - KEY[0]) : 100);
  };
  setTimeout(tick, 350);
});
