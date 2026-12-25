import * as THREE from 'three';
const BLACK = 0x161616;

// Loft a rounded (superellipse) cross-section along +Y. sections: [y, width, depth]
function loft(sections, exp = 2, seg = 64, cap = true) {
  const pos = [], idx = [];
  const ring = ([y, w, d]) => {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(Math.sign(c) * Math.abs(c) ** (2 / exp) * w / 2, y, Math.sign(s) * Math.abs(s) ** (2 / exp) * d / 2);
    }
  };
  sections.forEach(ring);
  for (let r = 0; r < sections.length - 1; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + (i + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, c, b, b, c, d);
  }
  if (cap) for (const [sec, up] of [[sections[0], false], [sections.at(-1), true]]) {
    const start = pos.length / 3;
    ring(sec);
    pos.push(0, sec[0], 0);
    const mid = start + seg;
    for (let i = 0; i < seg; i++) {
      const a = start + i, b = start + (i + 1) % seg;
      up ? idx.push(a, mid, b) : idx.push(a, b, mid);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// A straight barrel with small bevels at both ends
const barrel = (y0, y1, w, d, b = 5) => [
  [y0, w - 2 * b, d - 2 * b], [y0 + b * .3, w - b * .6, d - b * .6], [y0 + b, w, d],
  [y1 - b, w, d], [y1 - b * .3, w - b * .6, d - b * .6], [y1, w - 2 * b, d - 2 * b]];

const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .38, clearcoat: .6, clearcoatRoughness: .25, ...o });

function chisel(w, depth, h, color) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, w * .42); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelSize: 2, bevelThickness: 2, bevelSegments: 3 });
  g.translate(0, -w * .2, -depth / 2);
  return new THREE.Mesh(g, mat(color, { roughness: .85, clearcoat: 0 }));
}
function label(text, len, h, color, weight = 700) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / len);
  const x = c.getContext('2d');
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  let px = c.height * .8;
  do { x.font = `${weight} ${px}px Manrope, sans-serif`; px *= .95; } while (x.measureText(text).width > 980);
  x.fillText(text, 512, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
  m.rotation.z = Math.PI / 2;
  m.userData.flat = true;
  return m;
}

// Every pen: tip at the origin, body along +Y, printed face toward +Z.
export const PENS = {
  // A: flat, chunky highlighter
  chunky(red, text) {
    const g = new THREE.Group(), add = (geo, m) => { const k = new THREE.Mesh(geo, m); g.add(k); return k; };
    g.add(chisel(34, 14, 60, red));
    add(loft([[30, 44, 24], [34, 48, 28], [72, 78, 40], [80, 82, 42]], 3.4), mat(BLACK));
    add(loft(barrel(80, 104, 104, 48, 4), 4), mat(BLACK));
    add(loft(barrel(104, 400, 118, 56, 8), 4.4, 96), mat(red, { roughness: .5, clearcoat: .22, clearcoatRoughness: .3, envMapIntensity: .3 }));
    add(loft(barrel(400, 412, 106, 48, 3), 4), mat(0x8d8d8d, { metalness: .9, roughness: .3 }));
    add(loft(barrel(412, 462, 118, 56, 9), 4.4, 96), mat(BLACK));
    const l = label(text, 230, 56, '#ffffff', 800); l.position.set(0, 252, 28.6); g.add(l);
    return { group: g, length: 462, width: 118, half: 28 };
  },
  // B: slim round marker with a tick scale
  round(red, text) {
    const g = new THREE.Group(), add = (geo, m) => { const k = new THREE.Mesh(geo, m); g.add(k); return k; };
    add(loft([[0, 5, 5], [2, 10, 10], [7, 15, 15], [34, 17, 17]]), mat(red, { roughness: .8, clearcoat: 0 }));
    add(loft([[24, 24, 24], [27, 28, 28], [74, 50, 50], [80, 52, 52]]), mat(0xd9d9d9, { metalness: .9, roughness: .25 }));
    add(loft(barrel(80, 392, 60, 60, 4)), mat(BLACK, { roughness: .42 }));
    add(loft(barrel(96, 110, 62.5, 62.5, 1.5)), mat(red));
    for (let i = 0; i < 9; i++) add(loft(barrel(124 + i * 9, 125.6 + i * 9, 61, 61, .3)), mat(0xe8e8e8));
    add(loft(barrel(392, 440, 60, 60, 9)), mat(red, { roughness: .5, clearcoat: .22, clearcoatRoughness: .3, envMapIntensity: .3 }));
    const l = label(text, 130, 30, '#ffffff', 600); l.position.set(0, 292, 30.8); g.add(l);
    return { group: g, length: 440, width: 60, half: 30 };
  },
  // C: clear barrel, you can see the ink run down
  clear(red) {
    const g = new THREE.Group(), add = (geo, m) => { const k = new THREE.Mesh(geo, m); g.add(k); return k; };
    g.add(chisel(34, 16, 64, red));
    add(loft([[34, 40, 30], [38, 44, 34], [92, 74, 74], [104, 80, 80]]), mat(BLACK));
    const ink = add(loft(barrel(0, 270, 68, 68, 5)), mat(red, { roughness: .55, clearcoat: 0, envMapIntensity: .3 }));
    ink.position.y = 112;
    const shell = add(loft(barrel(104, 432, 86, 86, 5), 2, 96), mat(0xdfe3e6, { transparent: true, opacity: .2, roughness: .06, clearcoat: 1, clearcoatRoughness: .04, depthWrite: false }));
    shell.renderOrder = 2;
    add(loft(barrel(104, 116, 89, 89, 3)), mat(red));
    add(loft(barrel(424, 520, 90, 90, 10)), mat(BLACK));
    add(loft(barrel(438, 446, 92, 92, 1.5)), mat(red));
    return { group: g, length: 520, width: 90, half: 45, setInk: v => { ink.scale.y = Math.max(.04, v); } };
  },
};
