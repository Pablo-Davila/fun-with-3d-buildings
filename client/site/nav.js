// The site's menu, at the top of the how-it-works page, the labs' home and every lab: home on the left, the pages in
// the middle (a lab is reached from the labs' home), the storybook on the right. Load it as a module
// on any page that uses site.css.
const PAGES = [
  { href: '/how-it-works', name: 'How it works' },
  { href: '/related-work', name: 'Related work' },
  { href: '/labs', name: 'Labs', also: '/labs/' },
];

const link = (href, text, current) => `<a href="${href}"${current ? ' aria-current="page"' : ''}>${text}</a>`;
const here = location.pathname;
const nav = document.createElement('nav');
nav.className = 'site-nav';
nav.ariaLabel = 'Site';
nav.innerHTML =
  link('/', '← Home') +
  `<div>${PAGES.map(({ href, name, also }) => link(href, name, here === href || (also && here.startsWith(also)))).join('')}</div>` +
  link('/demo', 'Storybook →');
document.body.prepend(nav);

// The pencil filters site.css draws its lines with, as on the landing page (client/landing/index.html): a wobble in
// three seeds (#pencil, #pencil-1, #pencil-2, between which a line boils), and #graphite, the wobble broken up by the
// paper's grain.
const wobble = seed => `
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed}" result="wobble" />
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="3.5" xChannelSelector="R" yChannelSelector="G" result="drawn" />`;
const AREA = 'x="-5%" y="-5%" width="110%" height="110%"';
document.body.insertAdjacentHTML(
  'afterbegin',
  `<svg class="pencil-defs" aria-hidden="true" focusable="false">
    <filter id="pencil" ${AREA}>${wobble(3)}</filter>
    <filter id="pencil-1" ${AREA}>${wobble(11)}</filter>
    <filter id="pencil-2" ${AREA}>${wobble(27)}</filter>
    <filter id="graphite" ${AREA}>${wobble(5)}
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="8" result="grain" />
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.3 0 0 0 1.35" result="speckle" />
      <feComposite in="drawn" in2="speckle" operator="in" />
    </filter>
  </svg>`,
);
