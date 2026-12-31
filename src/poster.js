// Gera os cartazes originais do PoorFlix.
// Cada filme recebe uma composição gráfica determinística (paleta + template),
// sem depender de imagens externas e sem usar pôsteres protegidos por direitos.

import { esc } from './ui.js';

export const PALETTES = {
  sunset: { bg: '#1D1028', ink: '#FBEFE0', a: '#FF6B4A', b: '#F5B942' },
  dusk: { bg: '#0C1424', ink: '#F2EBE1', a: '#8A9BFF', b: '#E85D75' },
  verde: { bg: '#07211D', ink: '#F4EFE0', a: '#54D6B4', b: '#F0B84B' },
  blood: { bg: '#220B12', ink: '#FBEDE1', a: '#F0544F', b: '#F5B942' },
  violet: { bg: '#180E32', ink: '#F5EBFF', a: '#B58CFF', b: '#FF7E9D' },
  gold: { bg: '#1C1508', ink: '#FFF2D4', a: '#F5B942', b: '#E36A3D' },
  noir: { bg: '#11161A', ink: '#F4EFE6', a: '#E6DEC9', b: '#F0544F' },
  mint: { bg: '#0A1F25', ink: '#EEFBF6', a: '#58D9C1', b: '#FFB454' },
  steel: { bg: '#0C1A26', ink: '#EFF3F5', a: '#82B8E8', b: '#F2C14E' },
  rose: { bg: '#250E1B', ink: '#FFF0EA', a: '#FF8FA3', b: '#FFC857' },
  ember: { bg: '#211008', ink: '#FBEDE0', a: '#FF7A3D', b: '#FFC857' },
  sky: { bg: '#0B1630', ink: '#F1F4FF', a: '#6CA9FF', b: '#FFD166' },
};

const PALETTE_NAMES = Object.keys(PALETTES);
const TITLE_POSITION = ['bottom', 'bottom', 'center', 'top', 'bottom', 'bottom', 'bottom', 'bottom', 'bottom', 'top'];

export function hashString(value) {
  let hash = 2166136261;
  const text = String(value || 'poorflix');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function paletteFor(item) {
  const curatedName = item?.palette && PALETTES[item.palette] ? item.palette : null;
  const name = curatedName || PALETTE_NAMES[hashString(`${item?.id || item?.title || 'x'}:palette`) % PALETTE_NAMES.length];
  return { name, ...PALETTES[name] };
}

export function artFor(item) {
  if (typeof item?.art === 'number' && item.art >= 0 && item.art <= 9) return item.art;
  return hashString(`${item?.id || item?.title || 'x'}:art`) % 10;
}

function artSvg(art) {
  const open = '<svg viewBox="0 0 360 540" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">';
  const close = '</svg>';
  let body = '';
  switch (art) {
    case 0:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <circle cx="242" cy="174" r="142" fill="none" stroke="var(--p-b)" stroke-width="2" stroke-dasharray="2 9" opacity=".85"/>
        <circle cx="242" cy="174" r="116" fill="var(--p-a)"/>
        <circle cx="242" cy="174" r="62" fill="var(--p-bg)" opacity=".92"/>
        <circle cx="264" cy="156" r="18" fill="var(--p-ink)" opacity=".88"/>
        <g fill="var(--p-ink)" opacity=".75">
          <circle cx="48" cy="70" r="2.6"/><circle cx="86" cy="110" r="1.8"/><circle cx="62" cy="160" r="2"/>
          <circle cx="122" cy="54" r="1.6"/><circle cx="26" cy="126" r="1.5"/>
        </g>
        <rect y="328" width="360" height="212" fill="var(--p-b)" opacity=".94"/>
        <path d="M0 328h360M0 350h236M0 380h360M0 422h164" fill="none" stroke="var(--p-ink)" stroke-width="2.4" opacity=".5"/>
        <path d="M248 380h112v160H248z" fill="var(--p-bg)" opacity=".22"/>
        <path d="M300 0h60v170z" fill="var(--p-ink)" opacity=".07"/>`;
      break;
    case 1:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <path d="M360 0L0 250v194L360 196z" fill="var(--p-a)" opacity=".92"/>
        <path d="M360 78L0 342v66L360 150z" fill="var(--p-ink)" opacity=".16"/>
        <path d="M360 0h-8v540h8z" fill="var(--p-ink)" opacity=".12"/>
        <circle cx="308" cy="64" r="46" fill="var(--p-bg)"/>
        <circle cx="308" cy="64" r="30" fill="none" stroke="var(--p-b)" stroke-width="11"/>
        <circle cx="308" cy="64" r="10" fill="var(--p-ink)"/>
        <g stroke="var(--p-ink)" stroke-width="1.6" opacity=".28">
          <path d="M0 30l360 0M0 60l250 0M0 92l150 0"/>
        </g>
        <g fill="var(--p-b)">
          <rect x="44" y="352" width="8" height="8" transform="rotate(28 48 356)"/>
          <rect x="68" y="340" width="8" height="8" transform="rotate(28 72 344)"/>
          <rect x="92" y="328" width="8" height="8" transform="rotate(28 96 332)"/>
        </g>`;
      break;
    case 2:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <circle cx="180" cy="176" r="112" fill="var(--p-b)" opacity=".95"/>
        <circle cx="180" cy="176" r="72" fill="var(--p-a)"/>
        <circle cx="180" cy="176" r="36" fill="var(--p-bg)" opacity=".85"/>
        <g>
          <path d="M0 0h84c22 138-8 330 26 540H0z" fill="var(--p-a)"/>
          <path d="M84 0h48c10 150-16 346 16 540H78c-26-186 16-374 6-540z" fill="var(--p-b)" opacity=".94"/>
          <path d="M0 0h360v540H0z" fill="none"/>
        </g>
        <g transform="translate(360 0) scale(-1 1)">
          <path d="M0 0h84c22 138-8 330 26 540H0z" fill="var(--p-a)"/>
          <path d="M84 0h48c10 150-16 346 16 540H78c-26-186 16-374 6-540z" fill="var(--p-b)" opacity=".94"/>
        </g>
        <g fill="none" stroke="var(--p-bg)" stroke-width="3" opacity=".22">
          <path d="M30 0c16 150-6 330 20 540M60 0c14 160-6 320 18 540"/>
          <path d="M330 0c-16 150 6 330-20 540M300 0c-14 160 6 320-18 540"/>
        </g>
        <rect y="440" width="360" height="100" fill="var(--p-bg)" opacity=".72"/>`;
      break;
    case 3:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <circle cx="268" cy="132" r="84" fill="none" stroke="var(--p-a)" stroke-width="18"/>
        <circle cx="268" cy="132" r="38" fill="var(--p-b)"/>
        <path d="M0 540V452h62v-82h62v-82h62v-84h62V124h62V42h50v498z" fill="var(--p-b)"/>
        <g>
          <rect x="0" y="452" width="62" height="88" fill="var(--p-a)"/>
          <rect x="62" y="370" width="62" height="170" fill="var(--p-a)" opacity=".78"/>
          <rect x="124" y="288" width="62" height="252" fill="var(--p-ink)" opacity=".2"/>
          <rect x="186" y="204" width="62" height="336" fill="var(--p-a)" opacity=".6"/>
          <rect x="248" y="124" width="62" height="416" fill="var(--p-ink)" opacity=".14"/>
          <rect x="310" y="42" width="50" height="498" fill="var(--p-a)" opacity=".85"/>
        </g>
        <g fill="var(--p-ink)" opacity=".7">
          <circle cx="330" cy="340" r="2.4"/><circle cx="270" cy="390" r="2.1"/><circle cx="332" cy="430" r="2.1"/>
        </g>`;
      break;
    case 4: {
      const rays = [];
      const colors = ['var(--p-a)', 'var(--p-b)'];
      for (let i = 0; i < 12; i += 1) {
        const x1 = -160 + i * 60;
        const x2 = x1 + 60;
        const x3 = x1 + 30;
        rays.push(`<path d="M180 318L${x3} 0h60z" fill="${colors[i % 2]}" opacity="${i % 2 ? 0.65 : 0.95}"/>`);
        rays.push(`<path d="M180 318L${(x1 + x2) / 2 + 34} 0" stroke="var(--p-bg)" stroke-width="5" opacity=".35"/>`);
      }
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        ${rays.join('')}
        <rect y="318" width="360" height="222" fill="var(--p-bg)"/>
        <circle cx="180" cy="318" r="74" fill="var(--p-ink)"/>
        <path d="M0 318h360" stroke="var(--p-ink)" stroke-width="3" opacity=".65"/>
        <path d="M0 352h102M258 352h102M0 380h136M224 380h136" stroke="var(--p-b)" stroke-width="3" opacity=".55"/>`;
      break;
    }
    case 5:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <rect x="0" y="0" width="18" height="250" fill="var(--p-ink)" opacity=".14"/>
        <g fill="none">
          <circle cx="280" cy="158" r="196" stroke="var(--p-b)" stroke-width="9" opacity=".85"/>
          <circle cx="280" cy="158" r="164" stroke="var(--p-a)" stroke-width="26" stroke-dasharray="220 50" opacity=".96"/>
          <circle cx="280" cy="158" r="122" stroke="var(--p-ink)" stroke-width="2.4" opacity=".55"/>
          <circle cx="280" cy="158" r="90" stroke="var(--p-b)" stroke-width="32" opacity=".9"/>
          <circle cx="280" cy="158" r="44" fill="var(--p-a)"/>
        </g>
        <path d="M20 58h64M20 74h38" stroke="var(--p-ink)" stroke-width="3" opacity=".5"/>
        <circle cx="52" cy="290" r="5" fill="var(--p-a)"/>`;
      break;
    case 6:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <circle cx="184" cy="204" r="116" fill="var(--p-a)"/>
        <circle cx="184" cy="204" r="80" fill="none" stroke="var(--p-b)" stroke-width="2.4" opacity=".85"/>
        <g fill="var(--p-bg)" stroke="var(--p-a)" stroke-width="3">
          <path d="M0 392V330h34v-26h26v54h22V276h30v82h26v-44h28v116z"/>
          <path d="M236 392V300h26v-32h24v54h20v-18h30v58h24v30z"/>
          <path d="M124 330l16-44 16 44z"/>
        </g>
        <g fill="var(--p-b)">
          <rect x="38" y="300" width="5" height="9"/><rect x="122" y="300" width="5" height="9"/><rect x="146" y="322" width="5" height="9"/>
          <rect x="270" y="278" width="5" height="9"/><rect x="296" y="330" width="5" height="9"/>
        </g>
        <rect y="392" width="360" height="148" fill="var(--p-ink)" opacity=".07"/>
        <g stroke="var(--p-b)" stroke-width="2.2" opacity=".55">
          <path d="M0 414h132M228 414h132M0 438h94M258 438h102M0 462h160M210 462h150"/>
        </g>`;
      break;
    case 7:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <g stroke="var(--p-ink)" stroke-width="1.4" opacity=".18">
          <path d="M0 40h360M0 70h360M0 100h360M0 130h360M0 160h360M0 190h360M0 220h360M0 250h360M0 280h360M0 310h360M0 340h360M0 370h360"/>
        </g>
        <path d="M18 252Q180 78 342 252Q180 426 18 252Z" fill="var(--p-a)"/>
        <path d="M18 252Q180 78 342 252" fill="none" stroke="var(--p-ink)" stroke-width="3" opacity=".55"/>
        <circle cx="180" cy="252" r="82" fill="var(--p-b)"/>
        <circle cx="180" cy="252" r="42" fill="var(--p-bg)"/>
        <circle cx="198" cy="238" r="12" fill="var(--p-ink)"/>
        <path d="M0 478h360" stroke="var(--p-b)" stroke-width="6"/>
        <circle cx="52" cy="96" r="5" fill="var(--p-b)"/><circle cx="310" cy="70" r="3.4" fill="var(--p-ink)" opacity=".7"/>`;
      break;
    case 8:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <g stroke="var(--p-ink)" stroke-width="1.4" opacity=".14">
          <path d="M0 120L120 0M0 220L220 0M0 320L320 0M40 540L360 220M170 540L360 350"/>
        </g>
        <path d="M78 418V214a102 102 0 01204 0v204z" fill="var(--p-a)"/>
        <path d="M106 418V216a74 74 0 01148 0v202z" fill="var(--p-bg)"/>
        <circle cx="180" cy="216" r="52" fill="var(--p-b)"/>
        <path d="M106 292h148" stroke="var(--p-ink)" stroke-width="2" opacity=".45"/>
        <g stroke="var(--p-ink)" stroke-width="3" opacity=".5">
          <path d="M130 246l16 16M230 246l-16 16M180 190v26"/>
        </g>
        <rect x="40" y="418" width="280" height="10" rx="5" fill="var(--p-b)"/>
        <rect x="0" y="470" width="360" height="70" fill="var(--p-ink)" opacity=".07"/>
        <g fill="var(--p-ink)" opacity=".7">
          <circle cx="58" cy="82" r="2.4"/><circle cx="310" cy="108" r="1.8"/><circle cx="286" cy="58" r="1.5"/><circle cx="42" cy="150" r="1.6"/>
        </g>`;
      break;
    default:
      body = `
        <rect width="360" height="540" fill="var(--p-bg)"/>
        <circle cx="94" cy="152" r="104" fill="var(--p-ink)" opacity=".12"/>
        <path d="M-20 392L380 174v124L-20 516z" fill="var(--p-b)"/>
        <path d="M-20 328L380 110v92L-20 452z" fill="var(--p-a)"/>
        <path d="M-20 194L380 -24v64L-20 258z" fill="var(--p-ink)" opacity=".92"/>
        <g fill="var(--p-bg)" opacity=".45">
          <circle cx="30" cy="420" r="4"/><circle cx="58" cy="404" r="4"/><circle cx="86" cy="388" r="4"/><circle cx="114" cy="372" r="4"/>
          <circle cx="142" cy="356" r="4"/><circle cx="170" cy="340" r="4"/>
        </g>
        <g fill="var(--p-ink)" opacity=".6">
          <circle cx="322" cy="300" r="2.4"/><circle cx="288" cy="330" r="1.8"/><circle cx="336" cy="352" r="1.6"/>
        </g>`;
  }
  return `${open}${body}${close}`;
}

function titleClass(title) {
  const length = String(title || '').length;
  if (length > 44) return 'is-xlong';
  if (length > 24) return 'is-long';
  return '';
}

export function posterHTML(item, { variant = 'card', className = '' } = {}) {
  const palette = paletteFor(item);
  const art = artFor(item);
  const pos = TITLE_POSITION[art] || 'bottom';
  const title = item?.title || 'PoorFlix';
  const year = item?.year || '';
  const lenClass = titleClass(title);
  return `<div class="poster poster--${variant} poster--art-${art} poster--pos-${pos} ${lenClass ? `poster--${lenClass}` : ''} ${className}" style="--p-bg:${palette.bg};--p-ink:${palette.ink};--p-a:${palette.a};--p-b:${palette.b}" aria-hidden="true">
    <div class="poster__art">${artSvg(art)}</div>
    <div class="poster__shade"></div>
    <div class="poster__title"><span class="poster__title-text">${esc(title)}</span></div>
    <div class="poster__footer">
      <span class="poster__year">${esc(year || '—')}</span>
      <span class="poster__brand">PoorFlix</span>
    </div>
  </div>`;
}

export function posterStyleVars(item) {
  const palette = paletteFor(item);
  return `--p-bg:${palette.bg};--p-ink:${palette.ink};--p-a:${palette.a};--p-b:${palette.b}`;
}
