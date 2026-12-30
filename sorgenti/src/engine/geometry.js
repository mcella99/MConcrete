// MConcrete. Copyright © 2026 Michele Cella. Licenza GNU GPL 3.0 o successiva, senza alcuna garanzia: vedi LICENSE.
// Vale l'avvertenza di AVVERTENZA.md, termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0.
// Geometria delle sezioni: contorni poligonali [mm], y verso l'alto.
// Il contorno esterno e' antiorario, i fori sono orari: gli integrali
// di contorno (Green) sommano quindi col segno giusto.

export function signedArea(p) {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[(i + 1) % n];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
}

export function pointInPolygon(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Orienta i contorni: pieni antiorari, fori orari (per annidamento). */
export function orientContours(contours) {
  const cs = contours.filter((c) => c && c.length >= 3).map((c) => c.map((p) => [+p[0], +p[1]]));
  return cs.map((c, i) => {
    let depth = 0;
    const [px, py] = c[0];
    cs.forEach((o, j) => { if (j !== i && pointInPolygon(px, py, o)) depth++; });
    const a = signedArea(c);
    const wantPositive = depth % 2 === 0;
    return (a > 0) === wantPositive ? c : c.slice().reverse();
  });
}

/** Proprieta' di area rispetto agli assi baricentrici. */
export function polygonProps(contours) {
  let A = 0, Sx = 0, Sy = 0, Ixx = 0, Iyy = 0, Ixy = 0;
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity, per = 0;
  for (const c of contours) {
    for (let i = 0, n = c.length; i < n; i++) {
      const [x1, y1] = c[i], [x2, y2] = c[(i + 1) % n];
      const k = x1 * y2 - x2 * y1;
      A += k / 2;
      Sy += ((x1 + x2) * k) / 6;
      Sx += ((y1 + y2) * k) / 6;
      Ixx += ((y1 * y1 + y1 * y2 + y2 * y2) * k) / 12;
      Iyy += ((x1 * x1 + x1 * x2 + x2 * x2) * k) / 12;
      Ixy += ((x1 * y2 + 2 * x1 * y1 + 2 * x2 * y2 + x2 * y1) * k) / 24;
      if (x1 < xmin) xmin = x1; if (x1 > xmax) xmax = x1;
      if (y1 < ymin) ymin = y1; if (y1 > ymax) ymax = y1;
      per += Math.hypot(x2 - x1, y2 - y1);
    }
  }
  if (!A) return { A: 0, xg: 0, yg: 0, Ixx: 0, Iyy: 0, Ixy: 0, xmin: 0, xmax: 0, ymin: 0, ymax: 0, perimeter: 0 };
  const xg = Sy / A, yg = Sx / A;
  return {
    A, xg, yg,
    Ixx: Ixx - A * yg * yg, Iyy: Iyy - A * xg * xg, Ixy: Ixy - A * xg * yg,
    xmin, xmax, ymin, ymax, perimeter: per,
  };
}

/** Momenti e assi principali di inerzia. */
export function principalAxes(Ixx, Iyy, Ixy) {
  const m = (Ixx + Iyy) / 2, d = (Ixx - Iyy) / 2, r = Math.hypot(d, Ixy);
  return { I1: m + r, I2: m - r, angle: 0.5 * Math.atan2(-2 * Ixy, Ixx - Iyy) };
}

// ---- forme parametriche, centrate sul rettangolo circoscritto ----

export const rectangle = (b, h) => [[[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]]];

/** T con ala superiore: bf x hf, anima bw, altezza totale h. */
export function tee(bf, hf, bw, h, flangeBottom = false) {
  const p = [
    [-bw / 2, -h / 2], [bw / 2, -h / 2], [bw / 2, h / 2 - hf], [bf / 2, h / 2 - hf],
    [bf / 2, h / 2], [-bf / 2, h / 2], [-bf / 2, h / 2 - hf], [-bw / 2, h / 2 - hf],
  ];
  return [flangeBottom ? p.map(([x, y]) => [x, -y]).reverse() : p];
}

/** L (trave di bordo): anima a sinistra o a destra, ala superiore. */
export function ell(bf, hf, bw, h, mirror = false) {
  const x0 = -bf / 2;
  const p = [
    [x0, -h / 2], [x0 + bw, -h / 2], [x0 + bw, h / 2 - hf], [bf / 2, h / 2 - hf],
    [bf / 2, h / 2], [x0, h / 2],
  ];
  return [mirror ? p.map(([x, y]) => [-x, y]).reverse() : p];
}

/** Doppio T / cassone aperto: ali sup. e inf. e anima. */
export function doubleTee(bs, hs, bw, bi, hi, h) {
  return [[
    [-bi / 2, -h / 2], [bi / 2, -h / 2], [bi / 2, -h / 2 + hi], [bw / 2, -h / 2 + hi],
    [bw / 2, h / 2 - hs], [bs / 2, h / 2 - hs], [bs / 2, h / 2], [-bs / 2, h / 2],
    [-bs / 2, h / 2 - hs], [-bw / 2, h / 2 - hs], [-bw / 2, -h / 2 + hi], [-bi / 2, -h / 2 + hi],
  ]];
}

export function hollowRect(b, h, tb, th) {
  return [
    [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]],
    [[-b / 2 + tb, -h / 2 + th], [-b / 2 + tb, h / 2 - th], [b / 2 - tb, h / 2 - th], [b / 2 - tb, -h / 2 + th]],
  ];
}

/**
 * Distanza di un punto dal contorno piu' vicino. Con n = [nx, ny] contano solo i lati rivolti da quella parte
 * (entro 60 gradi); se non ce ne sono valgono tutti. I contorni sono orientati: esterni antiorari, fori orari.
 */
export function edgeDistance(x, y, contours, n = null) {
  let best = Infinity, any = Infinity;
  for (const c of contours) for (let i = 0; i < c.length; i++) {
    const [ax, ay] = c[i], [bx, by] = c[(i + 1) % c.length], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    if (!L) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (L * L))), v = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (v < any) any = v;
    if (n && v < best && (dy * n[0] - dx * n[1]) / L > 0.5) best = v;
  }
  return best < Infinity ? best : any;
}

/**
 * Poligono regolare di raggio R con un vertice in alto.
 * equalArea = true aumenta il raggio in modo che l'area sia quella del cerchio:
 * con 180 lati lo scarto dal cerchio vero e' sotto lo 0,003% sui momenti e lo 0,006% sulle tensioni.
 */
export function regularPolygon(R, n, equalArea = false) {
  const r = equalArea ? R * Math.sqrt((2 * Math.PI / n) / Math.sin(2 * Math.PI / n)) : R;
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (2 * Math.PI * i) / n;
    p.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return p;
}

export function circle(D, Di = 0, n = 180) {
  const c = [regularPolygon(D / 2, n, true)];
  if (Di > 0) c.push(regularPolygon(Di / 2, n, true).reverse());
  return c;
}

/** Sovrapposizione di trapezi dall'alto verso il basso: [bSup, bInf, h]. */
export function stackedTrapezoids(rows) {
  const H = rows.reduce((s, r) => s + r[2], 0);
  const right = [];
  let y = H / 2;
  for (const [bs, bi, h] of rows) {
    right.push([bs / 2, y]);
    y -= h;
    right.push([bi / 2, y]);
  }
  const pts = [];
  const push = (p) => {
    const q = pts[pts.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) pts.push(p);
  };
  for (let i = right.length - 1; i >= 0; i--) push(right[i]);
  for (const [x, yy] of right) push([-x, yy]);
  return [pts];
}

/** Contorni della sezione da una descrizione parametrica. */
export function shapeContours(g) {
  switch (g.type) {
    case 'rect': return rectangle(g.b, g.h);
    case 'tee': return tee(g.bf, g.hf, g.bw, g.h, g.flangeBottom);
    case 'ell': return ell(g.bf, g.hf, g.bw, g.h, g.mirror);
    case 'dt': return doubleTee(g.bs, g.hs, g.bw, g.bi, g.hi, g.h);
    case 'box': return hollowRect(g.b, g.h, g.tb, g.th);
    case 'circ': return circle(g.D, g.Di || 0, g.nv);
    case 'regpoly': {
      const c = [regularPolygon(g.R, g.nv || 8)];
      if (g.Ri > 0) c.push(regularPolygon(g.Ri, g.nv || 8).reverse());
      return c;
    }
    case 'trap': return stackedTrapezoids(g.rows);
    case 'poly': return orientContours(g.contours);
    default: throw new Error('Tipo di sezione non riconosciuto: ' + g.type);
  }
}

/** Descrizione breve in cm (k = 10) o in mm (k = 1): "30×50", "T 80/30×50", "Ø40". */
export function shapeLabel(g, k = 10) {
  const c = (v) => String(Math.round(v) / k).replace('.', ',');
  switch (g.type) {
    case 'rect': return `${c(g.b)}×${c(g.h)}`;
    case 'tee': return `T ${c(g.bf)}/${c(g.bw)}×${c(g.h)}`;
    case 'ell': return `L ${c(g.bf)}/${c(g.bw)}×${c(g.h)}`;
    case 'dt': return `I ${c(Math.max(g.bs, g.bi))}/${c(g.bw)}×${c(g.h)}`;
    case 'box': return `cava ${c(g.b)}×${c(g.h)}`;
    case 'circ': return g.Di ? `Ø${c(g.D)}/${c(g.Di)}` : `Ø${c(g.D)}`;
    case 'regpoly': return `poligono R${c(g.R)}`;
    case 'trap': return 'a trapezi';
    default: return 'generica';
  }
}
