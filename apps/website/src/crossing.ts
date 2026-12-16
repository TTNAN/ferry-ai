// A scalable two-port diagram. Curves and the boat share the same 760 × 548 chart.
import { PLATFORMS } from '../../extension/lib/platforms';

export function crossing(lang: 'zh'|'en') {
  const zh = lang === 'zh';
  const picker = (label:string, id:string, end:string) => `<label class="port-select">
    <img width="28" height="28" src="/platforms/${id}.png" alt="">
    <span>${label}<select data-end="${end}">${PLATFORMS.map(p => `<option value="${p.id}" ${id===p.id?'selected':''}>${p.name[lang]}</option>`).join('')}</select></span></label>`;
  return `<section class="crossing" id="top" aria-labelledby="hero-h">
    <div class="wrap spread">
      <div class="intro">
        <p class="folio"><i></i>${zh?'开源浏览器扩展':'Open-source browser extension'}</p>
        <h1 id="hero-h">${zh?'换个 AI，<br><em>接着聊。</em>':'Switch AI.<br><em>Keep talking.</em>'}</h1>
        <p class="dek">${zh?'带着对话和附件换个 AI，省去重复解释。迁移前可选内容，发送前可核对回执。':'Bring your chat and files to another AI without repeating yourself. See what made it across before you press send.'}</p>
        <a class="btn acc lg" href="#download">${zh?'免费下载 Ferry':'Get Ferry for free'} <span aria-hidden="true">↓</span></a>
        <a class="manual" href="${zh?'/zh':''}/install/">${zh?'安装指南':'Install guide'} ↗</a>
        <p class="browsers">Chrome &nbsp; / &nbsp; Edge &nbsp; / &nbsp; Firefox</p>
      </div>
      <div class="plate">
        <svg viewBox="0 0 760 548" class="coast" aria-hidden="true">
          <defs>
            <pattern id="marks" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M25 28h6M28 25v6" stroke="currentColor" opacity=".25"/></pattern>
            <pattern id="cuts" width="5" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><path d="M1 0v6" stroke="#fff8e9" stroke-width="1.2"/></pattern>
            <path id="gull" d="M0 0q14 -3 22 8Q26 -3 41 -6Q27 0 23 13Q13 3 0 0"/>
            <path id="ridge" d="M485 336l34 -18 16 -3 15 -12 21 -1 13 -22 29 -6 17 -13 17 5 15 -7 18 6 24 -21 23 3 33 -17V337Z"/>
          </defs>
          <path fill="var(--sky)" d="M0 0H760V548H0Z"/>
          <path fill="url(#marks)" d="M0 0H760V360H0Z"/>
          <circle cx="436" cy="216" r="138" fill="#ff6336"/>
          <g stroke="var(--sky)" opacity=".52">
            ${Array.from({length:18},(_,i)=>`<path d="M290 ${240+i*5.2}H578" stroke-width="${(i+2)/10}"/>`).join('')}
          </g>
          <g fill="var(--ink)">
            <use href="#gull" transform="translate(137 163) rotate(-9)"/>
            <use href="#gull" transform="translate(205 125) scale(.69) rotate(14)"/>
            <use href="#gull" transform="translate(194 181) scale(.44)"/>
            <path opacity=".24" d="M0 296l56 -17 48 8 45 -16 35 11 18 -5 65 24 67 8 42 28H0Z"/>
            <path opacity=".65" d="M0 259l25 2 40 26 48 2 24 12 32 9 49 11 40 15H0Z"/>
            <use href="#ridge"/><use href="#ridge" fill="url(#cuts)" opacity=".48"/>
          </g>
          <g transform="translate(637 260)" stroke="var(--ink)" stroke-width="2.5">
            <path d="M-18 4L-10 -83H10L19 4Z" fill="#fffae9"/><path d="M-13 -52H13L15 -32H-15Z" fill="#ff6336" stroke="none"/>
            <path d="M1 -80H10L18 4H6Z" fill="var(--ink)" opacity=".3" stroke="none"/>
            <path d="M-16 -83H16M-14 -84V-91H14V-84M-10 -92v-16H10v16ZM0 -121v-6" fill="#ffd468"/>
            <path fill="var(--ink)" d="M-13 -108L0 -119 13 -108ZM-4 3V-12H3V3Z"/>
          </g>
          <path d="M0 332H760V548H0Z" fill="var(--ocean)"/>
          <g stroke="var(--sky)" fill="none" opacity=".66" class="ripples">
            ${Array.from({length:36},(_,i)=>`<path d="M-55 ${333+i*3.2+i*i*.088}q35 ${-1-i*.09} 70 0${' t70 0'.repeat(12)}" stroke-width="${(i%4)*.32+.65}" stroke-dasharray="${20+(i*31)%115} ${2+i%11} ${6+i%22} ${12+i%9}" stroke-dashoffset="${i*13}"/>`).join('')}
          </g>
          <g stroke="#feae70" opacity=".9">${Array.from({length:21},(_,i)=>`<path d="M${355+(i*29)%53} ${334+i*4.7}h${138-(i*19)%57-i*3}" stroke-width="2"/>`).join('')}</g>
          <g class="clipper">
            <g stroke="#102650" stroke-linejoin="round">
              <path d="M340 103v253M215 331l125 -215 111 211" stroke-width="2" fill="none"/>
              <path d="M340 105l-50 -5 10 8 -14 7 54 1Z" fill="#ff6538"/>
              <path d="M333 122Q231 224 218 317L333 330Z" fill="#fffce8" stroke-width="2"/>
              <path d="M332 132Q271 227 262 321L220 316Q237 221 332 132" fill="url(#cuts)" stroke="none"/>
              <path d="M332 125Q295 244 316 327L332 329Z" fill="#87bce3" stroke="none"/>
              <path d="M347 147L348 330L446 313Q395 232 347 147" fill="#fffcf1" stroke-width="2"/>
              <path d="M351 166Q370 250 351 326L384 321Z" fill="#accce4" stroke="none"/>
              <path d="M211 325l125 11M348 332l110 -18M282 351v-12h43l9 13" stroke-width="4" fill="#fffce9"/>
              <path d="M210 345Q330 360 471 333L440 367Q318 384 233 367Z" fill="#102650" stroke-width="2"/>
              <path d="M213 349Q328 365 465 339" stroke="#fffbe9" stroke-width="5" fill="none"/>
              <path d="M238 369Q333 379 441 365" stroke="#ff6734" stroke-width="4" fill="none"/>
            </g>
            <path d="M115 368q38 -9 78 0t84 -2q73 17 156 -5l47 -5 -52 16 -94 7 -138 -9Z" fill="#fffced"/>
          </g>
          <path d="M92 473Q318 380 671 470" stroke="#fff" stroke-width="2" stroke-dasharray="5 7" fill="none"/>
          <g fill="#ff6234" stroke="white" stroke-width="3"><circle cx="92" cy="473" r="8"/><circle cx="671" cy="470" r="8"/></g>
          <g fill="white" font-family="monospace" font-size="17" text-anchor="middle"><text x="92" y="510" data-origin>ChatGPT</text><text x="671" y="510" data-destination>Claude</text></g>
        </svg>
        <div class="ticket">
         ${picker(zh?'从':'From','chatgpt','from')}
         <button class="reverse" aria-label="${zh?'交换平台':'Swap platforms'}">⇄</button>
         ${picker(zh?'到':'To','claude','to')}
         <a href="#demo" class="btn acc" data-trial>${zh?'试一次迁移':'Try a transfer'} ↗</a>
        </div>
      </div>
    </div>
  </section>`;
}
