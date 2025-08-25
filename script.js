// Snake & Ladder Animated — improved snake & ladder visuals

const boardSize = 100;
const snakes = {16:6, 48:30, 62:19, 64:60, 79:23, 93:68, 95:75, 97:78};
const ladders = {1:38, 4:14, 9:31, 21:42, 28:84, 36:44, 51:67, 71:91, 80:100};

let positions = {player1: 1, player2: 1};
let turn = 'player1';
let animating = false;

const boardEl = document.getElementById('board');
const boardWrap = document.getElementById('board-wrap');
const overlay = document.getElementById('overlay');
const rollBtn = document.getElementById('rollBtn');
const diceEl = document.getElementById('dice');
const turnEl = document.getElementById('turn');
const statusEl = document.getElementById('status');

const cellEls = new Map();

function createBoard() {
  boardEl.innerHTML = '';
  cellEls.clear();
  for (let i = 100; i >= 1; i--) {
    const cell = document.createElement('div');
    cell.classList.add('cell');

    const idx = 100 - i;
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    if ((r + c) % 2 === 0) cell.classList.add('light');
    else cell.classList.add('dark');

    const label = document.createElement('div');
    label.className = 'label';
    label.textContent = i;
    cell.appendChild(label);

    cell.dataset.cell = i;
    boardEl.appendChild(cell);
    cellEls.set(i, cell);
  }
}

function cellCenter(cellNumber) {
  const cell = cellEls.get(cellNumber);
  if (!cell) return null;
  const rectWrap = boardWrap.getBoundingClientRect();
  const rectCell = cell.getBoundingClientRect();
  const x = rectCell.left - rectWrap.left + rectCell.width / 2;
  const y = rectCell.top - rectWrap.top + rectCell.height / 2;
  return {x, y};
}

// helper vector functions
function normalize(v) {
  const len = Math.hypot(v.x, v.y) || 1;
  return {x: v.x / len, y: v.y / len};
}
function perp(v) { return {x: -v.y, y: v.x}; }
function add(a,b){ return {x: a.x + b.x, y: a.y + b.y}; }
function sub(a,b){ return {x: a.x - b.x, y: a.y - b.y}; }
function mul(v, s){ return {x: v.x * s, y: v.y * s}; }

// Evaluate cubic Bezier point at t
function cubicPoint(p0, p1, p2, p3, t){
  const u = 1 - t;
  const tt = t*t, uu = u*u, uuu = uu * u, ttt = tt * t;
  const p = {x: 0, y: 0};
  p.x = uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x;
  p.y = uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y;
  return p;
}
// derivative for angle/tangent
function cubicTangent(p0,p1,p2,p3,t){
  const u = 1 - t;
  const p = {x: 0, y: 0};
  p.x = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
  p.y = 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
  return p;
}

// new drawConnections: ladders with rails/rungs, snakes as curves with scales + head
function drawConnections() {
  while (overlay.firstChild) overlay.removeChild(overlay.firstChild);

  // draw ladder: two rails and rungs
  function drawLadder(fromN, toN) {
    const p1 = cellCenter(fromN);
    const p2 = cellCenter(toN);
    if (!p1 || !p2) return;
    const dir = sub(p2, p1);
    const u = normalize(dir);
    const pr = perp(u); // perpendicular
    const railOffset = 14; // distance from center to each rail
    const rail1Start = add(p1, mul(pr, railOffset));
    const rail1End = add(p2, mul(pr, railOffset));
    const rail2Start = add(p1, mul(pr, -railOffset));
    const rail2End = add(p2, mul(pr, -railOffset));

    // rails
    const ns = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const railAttrs = (el) => {
      el.setAttribute('stroke', '#8d6e34'); el.setAttribute('stroke-width', 6); el.setAttribute('stroke-linecap','round');
    };
    const r1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    r1.setAttribute('x1', rail1Start.x); r1.setAttribute('y1', rail1Start.y);
    r1.setAttribute('x2', rail1End.x); r1.setAttribute('y2', rail1End.y);
    railAttrs(r1);
    ns.appendChild(r1);

    const r2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    r2.setAttribute('x1', rail2Start.x); r2.setAttribute('y1', rail2Start.y);
    r2.setAttribute('x2', rail2End.x); r2.setAttribute('y2', rail2End.y);
    railAttrs(r2);
    ns.appendChild(r2);

    // rungs
    const dist = Math.hypot(dir.x, dir.y);
    const rungCount = Math.max(3, Math.floor(dist / 40));
    for (let i = 1; i < rungCount; i++) {
      const t = i / rungCount;
      const a = add(rail1Start, mul(sub(rail1End, rail1Start), t));
      const b = add(rail2Start, mul(sub(rail2End, rail2Start), t));
      const rung = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      rung.setAttribute('x1', a.x); rung.setAttribute('y1', a.y);
      rung.setAttribute('x2', b.x); rung.setAttribute('y2', b.y);
      rung.setAttribute('stroke', '#caa26a'); rung.setAttribute('stroke-width', 4);
      ns.appendChild(rung);
    }

    overlay.appendChild(ns);
  }

  // draw snake: cubic bezier, scales, head
  function drawSnake(fromN, toN) {
    const p0 = cellCenter(fromN);
    const p3 = cellCenter(toN);
    if (!p0 || !p3) return;
    const dir = sub(p3, p0);
    const u = normalize(dir);
    const p = perp(u);
    // control points to create S-shape (tweak multipliers for variety)
    const cp1 = add(p0, add(mul(u, Math.hypot(dir.x,dir.y)*0.25), mul(p, Math.hypot(dir.x,dir.y)*0.18)));
    const cp2 = add(p0, add(mul(u, Math.hypot(dir.x,dir.y)*0.75), mul(p, -Math.hypot(dir.x,dir.y)*0.18)));

    const path = document.createElementNS('http://www.w3.org/2000/svg','path');
    const d = `M ${p0.x} ${p0.y} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${p3.x} ${p3.y}`;
    path.setAttribute('d', d);
    path.setAttribute('fill','none');
    path.setAttribute('stroke','#a11212');
    path.setAttribute('stroke-width','8');
    path.setAttribute('stroke-linecap','round');
    overlay.appendChild(path);

    // add scales (small circles) along path
    const scalesGroup = document.createElementNS('http://www.w3.org/2000/svg','g');
    const nScales = Math.max(6, Math.floor(Math.hypot(dir.x, dir.y) / 25));
    for (let i = 0; i <= nScales; i++) {
      const t = i / nScales;
      const pt = cubicPoint(p0, cp1, cp2, p3, t);
      const circle = document.createElementNS('http://www.w3.org/2000/svg','circle');
      circle.setAttribute('cx', pt.x);
      circle.setAttribute('cy', pt.y);
      circle.setAttribute('r', 3 + (i%2)); // alternate size
      circle.setAttribute('fill', '#ffb4b4');
      scalesGroup.appendChild(circle);
    }
    overlay.appendChild(scalesGroup);

    // draw head near p0 (start) pointing toward tail (p3)
    // compute tangent near t=0.08 for direction
    const tang = cubicTangent(p0, cp1, cp2, p3, 0.08);
    const angle = Math.atan2(tang.y, tang.x);
    const headSize = 14;
    const hx = p0.x + Math.cos(angle) * 6;
    const hy = p0.y + Math.sin(angle) * 6;
    const left = `${hx + Math.cos(angle + Math.PI*0.5) * (headSize/2)},${hy + Math.sin(angle + Math.PI*0.5) * (headSize/2)}`;
    const right = `${hx + Math.cos(angle - Math.PI*0.5) * (headSize/2)},${hy + Math.sin(angle - Math.PI*0.5) * (headSize/2)}`;
    const tip = `${hx + Math.cos(angle) * (headSize), hy + Math.sin(angle) * (headSize)}`; // not used as string concat issue below

    // polygon points: tip, left, right
    const tipX = hx + Math.cos(angle) * (headSize);
    const tipY = hy + Math.sin(angle) * (headSize);
    const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
    poly.setAttribute('points', `${tipX},${tipY} ${left} ${right}`);
    poly.setAttribute('fill','#8b0000');
    overlay.appendChild(poly);

    // small eyes on head
    const eyeOffset = 6;
    const eye1 = document.createElementNS('http://www.w3.org/2000/svg','circle');
    eye1.setAttribute('cx', hx + Math.cos(angle + 0.3) * eyeOffset);
    eye1.setAttribute('cy', hy + Math.sin(angle + 0.3) * eyeOffset);
    eye1.setAttribute('r', 1.6);
    eye1.setAttribute('fill', '#fff');
    overlay.appendChild(eye1);
    const eye2 = document.createElementNS('http://www.w3.org/2000/svg','circle');
    eye2.setAttribute('cx', hx + Math.cos(angle - 0.3) * eyeOffset);
    eye2.setAttribute('cy', hy + Math.sin(angle - 0.3) * eyeOffset);
    eye2.setAttribute('r', 1.6);
    eye2.setAttribute('fill', '#fff');
    overlay.appendChild(eye2);
  }

  // draw ladders first (so they sit below snakes visually)
  for (const start in ladders) drawLadder(Number(start), Number(ladders[start]));
  // then snakes
  for (const start in snakes) drawSnake(Number(start), Number(snakes[start]));
}

// create tokens and add to board-wrap
let token1El = document.createElement('div');
token1El.id = 'p1'; token1El.className = 'token'; token1El.textContent = 'You';
let token2El = document.createElement('div');
token2El.id = 'p2'; token2El.className = 'token'; token2El.textContent = 'Bot';
boardWrap.appendChild(token1El);
boardWrap.appendChild(token2El);

function placeTokens() {
  const c1 = cellCenter(positions.player1);
  const c2 = cellCenter(positions.player2);
  if (c1) {
    token1El.style.left = `${c1.x}px`;
    token1El.style.top = `${c1.y}px`;
  }
  if (c2) {
    token2El.style.left = `${c2.x}px`;
    token2El.style.top = `${c2.y}px`;
  }
}

function waitForTransition(el, timeout = 300) {
  return new Promise(resolve => {
    let called = false;
    const onEnd = () => { if (!called) { called = true; el.removeEventListener('transitionend', onEnd); resolve(); } };
    el.addEventListener('transitionend', onEnd);
    setTimeout(() => { if (!called) { called = true; el.removeEventListener('transitionend', onEnd); resolve(); } }, timeout + 50);
  });
}

function computeNewPos(pos, roll) {
  let p = pos + roll;
  if (p > boardSize) p = boardSize - (p - boardSize);
  return p;
}

async function animateMove(player, from, to) {
  animating = true;
  const token = player === 'player1' ? token1El : token2El;
  if (to === from) { animating = false; return; }

  const dir = (to > from) ? 1 : -1;
  const steps = [];
  for (let n = from + dir; dir === 1 ? n <= to : n >= to; n += dir) steps.push(n);

  for (const step of steps) {
    positions[player] = step;
    placeTokens();
    await waitForTransition(token, 260);
  }
  animating = false;
}

function rollDice() { return Math.floor(Math.random() * 6) + 1; }

async function performMove(player, roll) {
  const cur = positions[player];
  const next = computeNewPos(cur, roll);

  await animateMove(player, cur, next);

  // ladder or snake
  if (ladders[next]) {
    const dest = ladders[next];
    await animateMove(player, next, dest);
    positions[player] = dest;
  } else if (snakes[next]) {
    const dest = snakes[next];
    await animateMove(player, next, dest);
    positions[player] = dest;
  } else {
    positions[player] = next;
  }
  placeTokens();
}

rollBtn.addEventListener('click', async () => {
  if (animating) return;
  if (turn !== 'player1') return;
  rollBtn.disabled = true;
  const roll = rollDice();
  diceEl.textContent = `Dice: ${roll}`;
  await performMove('player1', roll);
  checkWin();
  if (!isGameOver()) {
    turn = 'player2';
    turnEl.textContent = 'Turn: Bot';
    setTimeout(async () => {
      const roll2 = rollDice();
      diceEl.textContent = `Dice: ${roll2}`;
      await performMove('player2', roll2);
      checkWin();
      if (!isGameOver()) {
        turn = 'player1';
        turnEl.textContent = 'Turn: You';
        rollBtn.disabled = false;
      }
    }, 600);
  }
});

function checkWin() {
  if (positions.player1 === boardSize) {
    statusEl.style.display = 'block';
    statusEl.textContent = 'You win!';
    rollBtn.disabled = true;
  } else if (positions.player2 === boardSize) {
    statusEl.style.display = 'block';
    statusEl.textContent = 'Bot wins!';
    rollBtn.disabled = true;
  }
}

function isGameOver() {
  return positions.player1 === boardSize || positions.player2 === boardSize;
}

function init() {
  createBoard();
  requestAnimationFrame(() => {
    drawConnections();
    positions.player1 = 1;
    positions.player2 = 1;
    placeTokens();
    rollBtn.disabled = false;
    statusEl.style.display = 'none';
  });
  window.addEventListener('resize', () => {
    drawConnections();
    placeTokens();
  });
}

init();
