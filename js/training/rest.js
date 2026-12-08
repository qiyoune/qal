// Minuteur de repos entre les séries : une barre flottante au-dessus des onglets
import { toast } from '../ui.js';

const KEY = 'qal:rest';
export const restDefault = () => { try { return +localStorage.getItem(KEY) || 90; } catch { return 90; } };
const saveDefault = (s) => { try { localStorage.setItem(KEY, String(s)); } catch {} };

let end = 0, total = 0, tick = null;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function bar() {
  let el = document.getElementById('rest');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rest';
    el.innerHTML = `<div class="rest-fill"></div><button data-r="-15" aria-label="15 secondes de moins">−15</button><span class="rest-time"></span><button data-r="15" aria-label="15 secondes de plus">+15</button><button data-r="skip" class="rest-skip">passer</button>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === 'skip') return stopRest();
      const d = +b.dataset.r;
      end += d * 1000; total = Math.max(15, total + d);
      saveDefault(Math.max(15, Math.min(600, Math.round(total))));
      draw();
    });
    document.body.appendChild(el);
  }
  return el;
}
function draw() {
  const el = bar();
  const left = Math.ceil((end - Date.now()) / 1000);
  if (left <= 0) {
    stopRest();
    navigator.vibrate?.([200, 100, 200]);
    toast('repos terminé ✦ série suivante');
    return;
  }
  el.querySelector('.rest-time').textContent = `repos ${mmss(left)}`;
  el.querySelector('.rest-fill').style.width = `${Math.max(0, Math.min(100, (left / total) * 100))}%`;
}
export function startRest(seconds = restDefault()) {
  total = seconds; end = Date.now() + seconds * 1000;
  bar().hidden = false;
  clearInterval(tick); tick = setInterval(draw, 500);
  draw();
}
export function stopRest() {
  clearInterval(tick); tick = null; end = 0;
  const el = document.getElementById('rest');
  if (el) el.hidden = true;
}
