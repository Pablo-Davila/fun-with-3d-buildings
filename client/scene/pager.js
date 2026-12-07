/*
 * Where the stage is in the story's book, and every move from one place in it to another. The stage
 * is on the start screen (intro.js) or on a page of the book, which shows either blank paper (#veil)
 * or the page's scene. The app asks for a place (startScreen, blank, show); moves run one at a
 * time, and while one runs only the latest request waits (an older one is dropped).
 *
 *   start screen → a page   the camera moves down into the start screen's book; blank paper fades in.
 *   a page → another page   the storybook turns (turn.js) as many leaves as the pages are apart,
 *                           from a still of the picture shown to the next page's (or blank paper).
 *   blank paper → its scene the scene is built behind the paper, which fades once frames run smoothly.
 *
 * Opening another story is opening another book: its first page shown comes in on blank paper.
 */
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// Milliseconds: the longest wait for the start screen's camera to reach the book's pages; the paper
// fading in; the least and most it stays while frames settle; the longest wait for a scene to be
// built behind a still before its page turns in.
const TIMES = { zoom: 4000, paper: 250, least: 350, most: 3000, build: 8000 };

// Resolves once several frames in a row have come quickly (TIMES.least–`most` milliseconds on).
export const framesSettle = (most = TIMES.most) => new Promise(resolve => {
  const start = performance.now();
  let last = start, quick = 0;
  const frame = now => {
    quick = now - last < 50 ? quick + 1 : 0;
    last = now;
    if ((quick >= 6 && now - start > TIMES.least) || now - start > most) resolve();
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});

// `story()`: which story is open (a new value for each), so pages of another one are not turned to.
export function createPager(stage, { story }) {
  const paper = document.querySelector('#veil');
  const cover = document.querySelector('#turn');   // a still of the picture shown, while the next page is built
  let at = { page: null, blank: false, story: null };   // page null: the start screen
  let next = null, running = null, target = null;

  // Blank paper over the stage, fading in or out (or there or gone at once).
  function setPaper(on, instantly = false) {
    if (instantly) paper.style.transition = 'none';
    document.body.classList.toggle('veiled', on);
    if (instantly) { paper.getBoundingClientRect(); paper.style.transition = ''; }
  }
  async function toPaper() {
    const was = document.body.classList.contains('veiled');
    setPaper(true);
    if (!was) await wait(TIMES.paper);
    at.blank = true;
  }

  // A still of the picture on stage for a page of the book (null if the browser won't copy it);
  // `paused`: the stage stays still afterwards, on that picture.
  async function hold(paused = false) {
    const canvas = document.createElement('canvas');
    stage.setPaused(true);
    const held = await stage.snapshot(canvas);
    stage.setPaused(paused);
    return held ? canvas : null;
  }

  // Each request resolves true once the stage is there, false if a later one replaced it first.
  function request(page, draw) {
    next?.done(false);
    target = page;
    let done;
    const arrived = new Promise(resolve => { done = resolve; });
    next = { page, draw, story: story(), done };
    running ??= (async () => {
      while (next) {
        const move = next;
        next = null;
        try { move.done(await go(move)); }
        catch (error) { console.error('Could not change page', error); move.done(false); }
      }
      running = null;
    })();
    return arrived;
  }

  async function go({ page, draw, story: book }) {
    if (page === null) return toStartScreen(draw);
    if (at.page === null && !(await leaveStartScreen(page, book))) return false;
    if (at.story !== book) { await toPaper(); at = { page, blank: true, story: book }; }
    if (page !== at.page) return turn(page, draw);
    if (!draw) { await toPaper(); return true; }
    if (at.blank) return reveal(draw);
    draw();
    return true;
  }

  function toStartScreen(draw) {
    draw?.();
    stage.setIntro(true);
    setPaper(false);
    at = { page: null, blank: false, story: null };
    return true;
  }

  async function leaveStartScreen(page, book) {
    await stage.ready;
    await Promise.race([stage.zoomIntro(), wait(TIMES.zoom)]);
    if (next) return false;   // asked for somewhere else meanwhile
    await toPaper();
    stage.setIntro(false);
    at = { page, blank: true, story: book };
    return true;
  }

  async function reveal(draw) {
    const framed = stage.cutToCast();
    draw();
    await framed;
    await framesSettle();
    if (next) return false;   // the paper stays for the next move
    setPaper(false);
    at.blank = false;
    return true;
  }

  async function turn(page, draw) {
    const back = page < at.page, leaves = Math.abs(page - at.page);
    const shown = at.blank ? null : await hold();
    // Without the book (still being prepared) or a still of the picture, the page comes in on blank paper.
    if (!stage.bookReady || (!at.blank && !shown)) {
      await toPaper();
      at.page = page;
      return draw ? reveal(draw) : true;
    }
    if (shown) cover.replaceChildren(shown);
    let arriving = null;
    if (draw) {
      // The next page's scene is built behind the still (or the paper) until frames run smoothly.
      stage.setHidden(true);
      const framed = stage.cutToCast();
      draw();
      await Promise.race([framed.then(() => framesSettle()), wait(TIMES.build)]);
      stage.setHidden(false);
      arriving = await hold(true);
    }
    await stage.turnBook({ shown, arriving, back, leaves, onShown: () => { cover.replaceChildren(); setPaper(false, true); } });
    // The book gives way to the page it arrived on: the stage (still on that picture) or blank paper.
    setPaper(!draw, true);
    stage.closeBook();
    stage.setPaused(false);
    Object.assign(at, { page, blank: !draw });
    return true;
  }

  return {
    // The page last asked for (null: the start screen).
    get page() { return target; },
    // Resolves once every move asked for is done.
    get settled() { return running ?? Promise.resolve(); },
    startScreen: draw => request(null, draw),
    blank: page => request(page, null),
    // `draw` puts the page's scene on stage; it is called once the stage is ready for it.
    show: (page, draw) => request(page, draw),
  };
}
