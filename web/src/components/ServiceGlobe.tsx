import React from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Icon } from './DesignSystem';
import type { TabId } from '../types';

export interface GlobeServiceFlag {
  id: TabId;
  keyHint: string;
  title: string;
  city: string;
  coordsLabel: string;
  monogram: string;
  icon: string;
  line: string;
  gives: string; // what you leave with, in a word or two
  flagHex: string;
  trimHex: string;
  lat: number;
  lon: number;
}

export const GLOBE_FLAGS: GlobeServiceFlag[] = [
  {
    id: 'format',
    keyHint: '1',
    title: 'Format',
    city: 'Edinburgh',
    coordsLabel: '55.9°N, 3.2°W',
    monogram: 'F',
    icon: 'book-open',
    line: 'Turn your manuscript into a real EPUB 3 book.',
    gives: 'EPUB',
    flagHex: '#9c332b',
    trimHex: '#ecd2a2',
    lat: 55.9,
    lon: -3.2,
  },
  {
    id: 'blurb',
    keyHint: '2',
    title: 'Blurb',
    city: 'Kyoto',
    coordsLabel: '35.0°N, 135.8°E',
    monogram: 'B',
    icon: 'feather',
    line: 'Find the words to describe your book on the back cover.',
    gives: 'Back cover',
    flagHex: '#c5893b',
    trimHex: '#f6e7c6',
    lat: 35.0,
    lon: 135.8,
  },
  {
    id: 'scout',
    keyHint: '3',
    title: 'Scout',
    city: 'New York',
    coordsLabel: '40.7°N, 74.0°W',
    monogram: 'S',
    icon: 'sparkles',
    line: 'Find what matters this week and leave with a script.',
    gives: 'Script',
    flagHex: '#cf9e42',
    trimHex: '#fff3d6',
    lat: 40.7,
    lon: -74.0,
  },
  {
    id: 'promote',
    keyHint: '4',
    title: 'Promote',
    city: 'Buenos Aires',
    coordsLabel: '34.6°S, 58.4°W',
    monogram: 'P',
    icon: 'film',
    line: 'Turn a script into a finished video: scenes, clips, a voice.',
    gives: 'Video',
    flagHex: '#ba5537',
    trimHex: '#f4dcc0',
    lat: -34.6,
    lon: -58.4,
  },
  {
    id: 'storymap',
    keyHint: '5',
    title: 'Story Map',
    city: 'Cape Town',
    coordsLabel: '33.9°S, 18.4°E',
    monogram: 'M',
    icon: 'search',
    line: 'Pin who’s in your story on a corkboard and trace their threads.',
    gives: 'Corkboard',
    flagHex: '#598267',
    trimHex: '#e6edd9',
    lat: -33.9,
    lon: 18.4,
  },
];

type AtlasThemeId = 'parchment' | 'sage' | 'midnight';

const ATLAS_THEMES: Record<
  AtlasThemeId,
  {
    label: string;
    short: string;
    swatch: string;
    oceanA: string;
    oceanB: string;
    landFill: string;
    landShade: string;
    coastInk: string;
    graticule: string;
    equator: string;
    textInk: string;
    roughness: number;
  }
> = {
  parchment: {
    label: 'Antique Parchment',
    short: 'Parchment',
    swatch: '#dfc89f',
    oceanA: '#e5d3b0',
    oceanB: '#cfb486',
    landFill: '#be9866',
    landShade: '#9f7948',
    coastInk: '#4d351e',
    graticule: 'rgba(84, 58, 32, 0.24)',
    equator: 'rgba(130, 56, 36, 0.5)',
    textInk: 'rgba(72, 49, 27, 0.58)',
    roughness: 0.72,
  },
  sage: {
    label: 'Sage Atlas',
    short: 'Sage',
    swatch: '#aebda5',
    oceanA: '#cbd5c5',
    oceanB: '#b0bfa9',
    landFill: '#98a684',
    landShade: '#7a8a66',
    coastInk: '#2f3a2c',
    graticule: 'rgba(48, 62, 44, 0.24)',
    equator: 'rgba(130, 68, 42, 0.48)',
    textInk: 'rgba(42, 54, 38, 0.58)',
    roughness: 0.74,
  },
  midnight: {
    label: 'Midnight Folio',
    short: 'Midnight',
    swatch: '#2d3b52',
    oceanA: '#222d3f',
    oceanB: '#151c29',
    landFill: '#a8844f',
    landShade: '#816136',
    coastInk: '#e3bf80',
    graticule: 'rgba(218, 182, 118, 0.22)',
    equator: 'rgba(218, 162, 82, 0.52)',
    textInk: 'rgba(229, 206, 164, 0.54)',
    roughness: 0.58,
  },
};

// Detailed equirectangular continent outlines [lon, lat]
const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [-168, 66], [-162, 70], [-142, 70], [-126, 69], [-110, 68], [-94, 68],
    [-82, 64], [-78, 53], [-64, 60], [-56, 52], [-60, 45], [-68, 44],
    [-72, 41], [-76, 35], [-81, 30], [-81, 25], [-84, 29], [-90, 29],
    [-97, 26], [-97, 19], [-88, 21], [-83, 10], [-78, 8], [-82, 8],
    [-87, 13], [-94, 15], [-105, 20], [-110, 24], [-114, 31], [-118, 33],
    [-123, 38], [-125, 48], [-132, 54], [-140, 60], [-152, 60], [-162, 56],
    [-166, 61],
  ],
  // Greenland
  [
    [-52, 60], [-42, 61], [-32, 68], [-20, 74], [-22, 81], [-40, 83],
    [-58, 81], [-68, 76], [-56, 69], [-53, 64],
  ],
  // South America
  [
    [-78, 9], [-71, 12], [-62, 10], [-52, 5], [-49, 0], [-36, -5],
    [-35, -10], [-39, -18], [-42, -23], [-48, -26], [-54, -34], [-58, -36],
    [-64, -41], [-66, -48], [-69, -54], [-74, -52], [-74, -42], [-71, -30],
    [-71, -18], [-81, -5], [-80, 2],
  ],
  // Europe + Scandinavia
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [9, 57],
    [5, 61], [12, 66], [20, 70], [31, 70], [40, 66], [42, 58], [38, 47],
    [29, 41], [23, 37], [16, 39], [12, 44], [6, 43], [0, 39], [-5, 36],
  ],
  // Great Britain & Ireland
  [
    [-6, 50], [-4, 54], [-5, 58], [-2, 58], [1, 53], [1, 51], [-2, 50],
  ],
  [
    [-10, 52], [-9, 55], [-6, 55], [-6, 52],
  ],
  // Africa
  [
    [-17, 15], [-16, 21], [-10, 31], [-5, 36], [10, 37], [12, 33], [24, 32],
    [33, 31], [37, 22], [43, 12], [51, 11], [48, 3], [41, -4], [40, -14],
    [35, -24], [28, -33], [19, -35], [15, -28], [12, -16], [9, -2],
    [9, 4], [2, 6], [-8, 5], [-14, 10],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -14], [48, -12], [44, -18],
  ],
  // Asia + Middle East + India + SE Asia
  [
    [28, 41], [36, 37], [36, 31], [40, 21], [45, 13], [56, 22], [50, 29],
    [58, 25], [67, 24], [73, 20], [77, 8], [82, 16], [89, 22], [97, 16],
    [101, 4], [104, 1], [104, 12], [109, 13], [108, 21], [118, 24],
    [122, 31], [120, 38], [126, 35], [129, 39], [135, 44], [141, 53],
    [156, 51], [164, 60], [176, 66], [160, 70], [132, 72], [105, 75],
    [82, 72], [65, 70], [42, 66], [40, 52], [38, 46],
  ],
  // Japan
  [
    [130, 32], [136, 34], [140, 36], [142, 41], [145, 44], [141, 45],
    [138, 38], [134, 35], [130, 34],
  ],
  // Indonesia / Sumatra / Java / Borneo
  [
    [95, 5], [104, -5], [114, -8], [105, -7], [96, 2],
  ],
  [
    [109, 1], [116, 6], [118, 1], [115, -3], [110, -3],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
    [153, -27], [150, -37], [141, -38], [134, -33], [124, -34], [115, -34],
    [113, -27],
  ],
  // New Zealand
  [
    [167, -46], [173, -41], [178, -37], [175, -35], [171, -42], [166, -45],
  ],
  // Antarctica rim
  [
    [-180, -72], [-140, -74], [-90, -72], [-60, -65], [-30, -72],
    [20, -70], [80, -68], [140, -68], [180, -72], [180, -90], [-180, -90],
  ],
];

// Pre-allocated math helpers outside render loop (Zero GC)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3C = new THREE.Vector3();
const _v2Mouse = new THREE.Vector2();
const _yAxis = new THREE.Vector3(0, 1, 0);

/** Exact SphereGeometry local-space mapping for equirectangular (lat, lon) */
function latLonToLocal(latDeg: number, lonDeg: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = ((lonDeg + 180) * Math.PI) / 180;
  const theta = ((90 - latDeg) * Math.PI) / 180;
  out.set(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
  );
  return out;
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? r * 1.18 : r * 0.76;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function buildAtlasTextures(
  themeId: AtlasThemeId,
  maxAnisotropy: number,
): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 2048;
  const h = 1024;
  const pal = ATLAS_THEMES[themeId];

  const lonToX = (lon: number) => ((lon + 180) / 360) * w;
  const latToY = (lat: number) => ((90 - lat) / 180) * h;

  // Color / Albedo Canvas (sRGB)
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const ctx = cCanvas.getContext('2d')!;

  // Warm parchment ocean base gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0, pal.oceanB);
  oceanGrad.addColorStop(0.22, pal.oceanA);
  oceanGrad.addColorStop(0.5, pal.oceanA);
  oceanGrad.addColorStop(0.78, pal.oceanA);
  oceanGrad.addColorStop(1, pal.oceanB);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle aged paper fibers & warm foxing grain
  ctx.save();
  for (let i = 0; i < 4800; i++) {
    const px = ((i * 7919) % w);
    const py = ((i * 6271) % h);
    const r = (i % 3) + 0.6;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(110, 76, 36, 0.045)' : 'rgba(255, 246, 224, 0.04)';
    ctx.fillRect(px, py, r * 2.2, r);
  }
  ctx.restore();

  // Graticule (15° latitude & longitude)
  ctx.strokeStyle = pal.graticule;
  ctx.lineWidth = 1.1;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = lonToX(lon);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = latToY(lat);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Equator & Tropics (dashed cartographic rings)
  ctx.save();
  ctx.strokeStyle = pal.equator;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(0, latToY(0));
  ctx.lineTo(w, latToY(0));
  ctx.stroke();

  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 1.25;
  for (const tropic of [23.5, -23.5]) {
    ctx.beginPath();
    ctx.moveTo(0, latToY(tropic));
    ctx.lineTo(w, latToY(tropic));
    ctx.stroke();
  }
  ctx.restore();

  // Compass roses in open oceans
  drawCompassRose(ctx, lonToX(-35), latToY(24), 38, pal.textInk);
  drawCompassRose(ctx, lonToX(-142), latToY(-18), 42, pal.textInk);
  drawCompassRose(ctx, lonToX(82), latToY(-22), 34, pal.textInk);

  // Relief bump canvas (linear data texture)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 1024;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, 1024, 512);

  // Draw continents on both color and bump canvases
  const drawPoly = (target: CanvasRenderingContext2D, poly: Array<[number, number]>, scaleX: number, scaleY: number) => {
    target.beginPath();
    poly.forEach(([lon, lat], idx) => {
      const x = ((lon + 180) / 360) * scaleX;
      const y = ((90 - lat) / 180) * scaleY;
      if (idx === 0) target.moveTo(x, y);
      else target.lineTo(x, y);
    });
    target.closePath();
  };

  for (const poly of CONTINENT_POLYGONS) {
    // Soft coastal hachure halo
    ctx.save();
    drawPoly(ctx, poly, w, h);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.graticule;
    ctx.lineWidth = 12;
    ctx.stroke();

    // Landmass fill with gentle shading
    const landGrad = ctx.createLinearGradient(0, 0, 0, h);
    landGrad.addColorStop(0, pal.landFill);
    landGrad.addColorStop(0.55, pal.landFill);
    landGrad.addColorStop(1, pal.landShade);
    ctx.fillStyle = landGrad;
    ctx.fill();

    // Crisp antique sepia coastline ink
    ctx.strokeStyle = pal.coastInk;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    // Raised continent relief in bump map
    bCtx.save();
    drawPoly(bCtx, poly, 1024, 512);
    bCtx.fillStyle = '#b8b8b8';
    bCtx.fill();
    bCtx.strokeStyle = '#e0e0e0';
    bCtx.lineWidth = 2;
    bCtx.stroke();
    bCtx.restore();
  }

  // Subtle vintage ocean typography
  ctx.save();
  ctx.fillStyle = pal.textInk;
  ctx.font = 'italic 500 22px "Newsreader", Georgia, serif';
  ctx.textAlign = 'center';
  const oceanLabels: Array<[string, number, number]> = [
    ['ATLANTIC OCEAN', -38, 12],
    ['PACIFIC OCEAN', -138, 6],
    ['INDIAN OCEAN', 76, -14],
    ['SOUTHERN OCEAN', -12, -55],
  ];
  for (const [label, lon, lat] of oceanLabels) {
    ctx.fillText(label, lonToX(lon), latToY(lat));
  }
  ctx.restore();

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = maxAnisotropy;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  // Data texture remains linear (NoColorSpace)
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}

function makeFlagClothTexture(
  flagHex: string,
  trimHex: string,
  monogram: string,
  title: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Classic swallowtail pennant silhouette
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(w - 10, 14);
  ctx.lineTo(w - 42, h / 2);
  ctx.lineTo(w - 10, h - 14);
  ctx.lineTo(0, h - 6);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, flagHex);
  grad.addColorStop(1, flagHex);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle woven linen grain
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 245, 224, 0.08)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1.5);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fillRect(0, 0, 16, h);
  ctx.restore();

  // Gold embroidered border trim
  ctx.strokeStyle = trimHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Studio monogram & short name
  ctx.fillStyle = trimHex;
  ctx.font = '600 44px "Newsreader", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(monogram, 26, h / 2 - 4);

  ctx.font = '600 22px "Newsreader", Georgia, serif';
  ctx.fillText(title.toUpperCase(), 68, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface BuiltFlagEntry {
  spec: GlobeServiceFlag;
  rootGroup: THREE.Group;
  hitMesh: THREE.Mesh;
  haloMat: THREE.MeshStandardMaterial;
  clothGeo: THREE.PlaneGeometry;
  baseClothZ: Float32Array;
  localNormal: THREE.Vector3;
  disposables: Array<{ dispose: () => void }>;
}

function buildPlantedFlag(
  spec: GlobeServiceFlag,
  globeRadius: number,
  maxAnisotropy: number,
): BuiltFlagEntry {
  const disposables: Array<{ dispose: () => void }> = [];
  const rootGroup = new THREE.Group();

  const surfacePos = latLonToLocal(spec.lat, spec.lon, globeRadius);
  const localNormal = surfacePos.clone().normalize();
  rootGroup.position.copy(surfacePos);
  rootGroup.quaternion.setFromUnitVectors(_yAxis, localNormal);

  // Part 1: Brushed brass map-pin collar seated flush on the continent
  const collarPoints = [
    new THREE.Vector2(0.0, -0.015),
    new THREE.Vector2(0.068, -0.015),
    new THREE.Vector2(0.072, 0.012),
    new THREE.Vector2(0.042, 0.032),
    new THREE.Vector2(0.02, 0.038),
  ];
  const collarGeo = new THREE.LatheGeometry(collarPoints, 24);
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a154,
    metalness: 0.9,
    roughness: 0.22,
    clearcoat: 0.35,
  });
  const collarMesh = new THREE.Mesh(collarGeo, brassMat);
  rootGroup.add(collarMesh);
  disposables.push(collarGeo, brassMat);

  // Part 2: Glowing brass locator ring (polygonOffset prevents any surface Z-fighting)
  const haloGeo = new THREE.TorusGeometry(0.092, 0.009, 12, 32);
  haloGeo.rotateX(Math.PI / 2);
  const haloMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.flagHex),
    emissive: new THREE.Color(spec.flagHex),
    emissiveIntensity: 0.45,
    metalness: 0.55,
    roughness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.y = 0.008;
  rootGroup.add(haloMesh);
  disposables.push(haloGeo, haloMat);

  // Part 3: Slender turned brass flagpole mast
  const poleHeight = 0.44;
  const poleGeo = new THREE.CylinderGeometry(0.013, 0.017, poleHeight, 14);
  const poleMesh = new THREE.Mesh(poleGeo, brassMat);
  poleMesh.position.y = poleHeight / 2 + 0.015;
  rootGroup.add(poleMesh);
  disposables.push(poleGeo);

  // Part 4: Brass spherical finial cap at top of mast
  const finialGeo = new THREE.SphereGeometry(0.028, 16, 16);
  const finialMesh = new THREE.Mesh(finialGeo, brassMat);
  finialMesh.position.y = poleHeight + 0.022;
  rootGroup.add(finialMesh);
  disposables.push(finialGeo);

  // Part 5: Waving double-sided swallowtail cloth pennant
  const clothW = 0.36;
  const clothH = 0.19;
  const clothGeo = new THREE.PlaneGeometry(clothW, clothH, 12, 4);
  // Shift pivot so left edge touches the mast cleanly
  clothGeo.translate(clothW / 2 + 0.01, 0, 0);
  const posAttr = clothGeo.attributes.position as THREE.BufferAttribute;
  const baseClothZ = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    baseClothZ[i] = posAttr.getZ(i);
  }

  const clothTex = makeFlagClothTexture(
    spec.flagHex,
    spec.trimHex,
    spec.monogram,
    spec.title,
    maxAnisotropy,
  );
  const clothMat = new THREE.MeshStandardMaterial({
    map: clothTex,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
    alphaTest: 0.35,
  });
  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.position.y = poleHeight - clothH / 2 + 0.005;
  rootGroup.add(clothMesh);
  disposables.push(clothGeo, clothTex, clothMat);

  // Invisible Layer-1 collision hitbox for crisp hover/click
  const hitGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.56, 12);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.28;
  hitMesh.userData.serviceId = spec.id;
  hitMesh.layers.set(1);
  rootGroup.add(hitMesh);
  disposables.push(hitGeo, hitMat);

  return {
    spec,
    rootGroup,
    hitMesh,
    haloMat,
    clothGeo,
    baseClothZ,
    localNormal,
    disposables,
  };
}

function buildLibraryStand(globeRadius: number): {
  standGroup: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const standGroup = new THREE.Group();

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xc99649,
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.3,
  });
  const darkBrassMat = new THREE.MeshStandardMaterial({
    color: 0x6b4e27,
    metalness: 0.78,
    roughness: 0.48,
  });
  const walnutMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c1d13,
    roughness: 0.52,
    metalness: 0.04,
    clearcoat: 0.25,
    clearcoatRoughness: 0.38,
  });
  disposables.push(brassMat, darkBrassMat, walnutMat);

  // Tilted brass meridian half-arc cradling the globe at 23.5°
  const cradleTilt = new THREE.Group();
  cradleTilt.rotation.z = THREE.MathUtils.degToRad(-23.5);
  standGroup.add(cradleTilt);

  const arcRadius = globeRadius + 0.14;
  const arcGeo = new THREE.TorusGeometry(arcRadius, 0.036, 16, 64, Math.PI * 1.12);
  arcGeo.rotateZ(-Math.PI * 0.56);
  const arcMesh = new THREE.Mesh(arcGeo, brassMat);
  cradleTilt.add(arcMesh);
  disposables.push(arcGeo);

  // North & South polar brass spindles + finials
  const spindleGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.2, 16);
  const northSpindle = new THREE.Mesh(spindleGeo, darkBrassMat);
  northSpindle.position.y = globeRadius + 0.07;
  cradleTilt.add(northSpindle);

  const southSpindle = new THREE.Mesh(spindleGeo, darkBrassMat);
  southSpindle.position.y = -(globeRadius + 0.07);
  cradleTilt.add(southSpindle);
  disposables.push(spindleGeo);

  const capGeo = new THREE.SphereGeometry(0.045, 16, 16);
  const northCap = new THREE.Mesh(capGeo, brassMat);
  northCap.position.y = arcRadius + 0.03;
  cradleTilt.add(northCap);
  disposables.push(capGeo);

  // Turned brass neck & walnut library pedestal resting cleanly below
  const neckGeo = new THREE.CylinderGeometry(0.06, 0.11, 0.34, 24);
  const neckMesh = new THREE.Mesh(neckGeo, brassMat);
  neckMesh.position.y = -(arcRadius + 0.14);
  standGroup.add(neckMesh);
  disposables.push(neckGeo);

  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.76, 0.0),
    new THREE.Vector2(0.76, 0.055),
    new THREE.Vector2(0.68, 0.09),
    new THREE.Vector2(0.54, 0.13),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.14, 0.24),
    new THREE.Vector2(0.0, 0.24),
  ];
  const baseGeo = new THREE.LatheGeometry(baseProfile, 48);
  const baseMesh = new THREE.Mesh(baseGeo, walnutMat);
  baseMesh.position.y = -(arcRadius + 0.46);
  standGroup.add(baseMesh);
  disposables.push(baseGeo);

  // Brass inlay trim ring around walnut pedestal
  const baseRingGeo = new THREE.TorusGeometry(0.69, 0.014, 12, 48);
  baseRingGeo.rotateX(Math.PI / 2);
  const baseRing = new THREE.Mesh(baseRingGeo, brassMat);
  baseRing.position.y = -(arcRadius + 0.38);
  standGroup.add(baseRing);
  disposables.push(baseRingGeo);

  return { standGroup, disposables };
}

interface LabelProjection {
  id: TabId;
  x: number;
  y: number;
  visible: boolean;
  depthOpacity: number;
}

// People who ask their device for less motion get the same globe, holding still.
const wantsStill = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** `lit` is the studio being pointed at, here or on the shelf below. */
export function ServiceGlobe({ onNavigate, lit: hoveredId, onLit: setHoveredId }: {
  onNavigate: (tab: TabId) => void;
  lit: TabId | null;
  onLit: React.Dispatch<React.SetStateAction<TabId | null>>;
}) {
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const [atlasTheme, setAtlasTheme] = React.useState<AtlasThemeId>('parchment');
  const [autoSpin, setAutoSpin] = React.useState<boolean>(() => !wantsStill());
  const [webglFallback, setWebglFallback] = React.useState<boolean>(false);
  const [attempt, setAttempt] = React.useState(0); // each one builds the globe afresh
  const no3d = React.useRef(false);
  const [labelPositions, setLabelPositions] = React.useState<Record<string, LabelProjection>>({});

  // Reactive config synced into Three.js loop via ref (zero WebGL re-mount)
  const configRef = React.useRef({
    atlasTheme,
    autoSpin,
    hoveredId,
  });
  configRef.current.atlasTheme = atlasTheme;
  configRef.current.autoSpin = autoSpin;
  configRef.current.hoveredId = hoveredId;

  const onNavigateRef = React.useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  const activeFlag = GLOBE_FLAGS.find((f) => f.id === hoveredId) || null;

  // Keyboard shortcuts: 1-5 to open a studio
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      const match = GLOBE_FLAGS.find((s) => s.keyHint === e.key);
      if (match) {
        onNavigateRef.current(match.id);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Phones take the graphics memory back from apps in the background. The picture
  // stands in, and the globe is built again: twice by itself, then on each return.
  React.useEffect(() => {
    if (!webglFallback || no3d.current) return undefined;
    let timer = 0;
    const retry = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        setWebglFallback(false);
        setAttempt((n) => n + 1);
      }, 800);
    };
    if (attempt < 2) retry();
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [webglFallback, attempt]);

  React.useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const still = wantsStill();

    // Software WebGL detection strictly via GPU renderer string
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) {
        no3d.current = !attempt; // had it before? Then it may come back.
        setWebglFallback(true);
        return;
      }
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 440);

    const isInitialLight =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-theme') === 'light';
    const DARK_STAGE_HEX = 0x15110d;
    const LIGHT_STAGE_HEX = 0xebe4d7;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isInitialLight ? LIGHT_STAGE_HEX : DARK_STAGE_HEX);
    scene.fog = new THREE.FogExp2(isInitialLight ? LIGHT_STAGE_HEX : DARK_STAGE_HEX, 0.038);

    // A narrow box widens the view, so the flags at the sides stay in the picture.
    const fovFor = (aspect: number) =>
      THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(18)) * Math.max(1, 0.95 / aspect)));
    const camera = new THREE.PerspectiveCamera(fovFor(width / height), width / height, 0.1, 40);
    camera.position.set(0.45, 0.85, 6.95);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    } catch {
      setWebglFallback(true);
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Mandatory RoomEnvironment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // 3-point warm/cool lamplit lighting rig
    const hemi = new THREE.HemisphereLight(0xe5ecfa, 0x2d1e12, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe4b8, 2.25);
    keyLight.position.set(3.8, 4.4, 3.9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd99b4c, 1.25);
    rimLight.position.set(-3.5, 2.1, -3.4);
    scene.add(rimLight);

    const GLOBE_RADIUS = 1.32;
    const assemblyRoot = new THREE.Group();
    assemblyRoot.position.y = 0.22;
    scene.add(assemblyRoot);

    // Soft radial contact shadow beneath walnut pedestal
    const shadowTex = makeContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.5, 3.5);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -(GLOBE_RADIUS + 0.59);
    assemblyRoot.add(shadowPlane);

    // Build brass meridian & turned walnut library stand
    const stand = buildLibraryStand(GLOBE_RADIUS);
    assemblyRoot.add(stand.standGroup);

    // Tilted globe axle container (23.5° axial tilt matching meridian arc)
    const tiltPivot = new THREE.Group();
    tiltPivot.rotation.z = THREE.MathUtils.degToRad(-23.5);
    assemblyRoot.add(tiltPivot);

    // Spinning cartographic sphere + planted flags group
    const globeSpinGroup = new THREE.Group();
    // Initial rotation places Atlantic/Europe/Americas invitingly toward viewer
    globeSpinGroup.rotation.y = -0.6;
    tiltPivot.add(globeSpinGroup);

    // Cache all 3 procedural atlas textures lazily
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const atlasCache: Partial<Record<AtlasThemeId, { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>> = {};
    const getAtlas = (id: AtlasThemeId) => {
      if (!atlasCache[id]) {
        atlasCache[id] = buildAtlasTextures(id, maxAniso);
      }
      return atlasCache[id]!;
    };

    const initialAtlas = getAtlas(configRef.current.atlasTheme);
    const globeGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const globeMat = new THREE.MeshPhysicalMaterial({
      map: initialAtlas.colorMap,
      bumpMap: initialAtlas.bumpMap,
      bumpScale: 0.018,
      roughness: ATLAS_THEMES[configRef.current.atlasTheme].roughness,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.42,
    });
    const globeMesh = new THREE.Mesh(globeGeo, globeMat);
    globeSpinGroup.add(globeMesh);

    // Plant the 5 composite service flags across 360°
    const flagDisposables: Array<{ dispose: () => void }> = [];
    const hitMeshes: THREE.Mesh[] = [];
    const flagEntries = GLOBE_FLAGS.map((spec) => {
      const built = buildPlantedFlag(spec, GLOBE_RADIUS, maxAniso);
      globeSpinGroup.add(built.rootGroup);
      hitMeshes.push(built.hitMesh);
      flagDisposables.push(...built.disposables);
      return built;
    });

    // Full 360° OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -0.02, 0);
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.rotateSpeed = 0.72;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.82;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastMoveTs = 0;
    let activeHoverId: TabId | null = null;
    let currentAtlasTheme: AtlasThemeId = configRef.current.atlasTheme;

    function updateMouseNDC(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      _v2Mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _v2Mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function onPointerDown(e: PointerEvent) {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    }

    function onPointerMove(e: PointerEvent) {
      const now = performance.now();
      if (now - lastMoveTs < 28) return;
      lastMoveTs = now;

      updateMouseNDC(e);
      raycaster.setFromCamera(_v2Mouse, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      const nextHover = hits.length > 0 ? (hits[0].object.userData.serviceId as TabId) : null;
      if (nextHover !== activeHoverId) {
        activeHoverId = nextHover;
        setHoveredId(nextHover);
        renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
      }
    }

    function onPointerLeave() {
      if (activeHoverId !== null) {
        activeHoverId = null;
        setHoveredId(null);
      }
      renderer.domElement.style.cursor = 'grab';
    }

    function onPointerUp(e: PointerEvent) {
      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      if (Math.hypot(dx, dy) > 7) return;

      updateMouseNDC(e);
      raycaster.setFromCamera(_v2Mouse, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData.serviceId as TabId;
        if (sid) onNavigateRef.current(sid);
      }
    }

    function onContextLost(e: Event) {
      e.preventDefault();
      setWebglFallback(true);
    }

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerleave', onPointerLeave);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('webglcontextlost', onContextLost);

    let viewportW = width;
    let viewportH = height;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(Math.round(entry.contentRect.width), 280);
        const nh = Math.max(Math.round(entry.contentRect.height), 360);
        if (nw !== viewportW || nh !== viewportH) {
          viewportW = nw;
          viewportH = nh;
          camera.aspect = nw / nh;
          camera.fov = fovFor(nw / nh);
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh);
        }
      }
    });
    ro.observe(container);

    let isLightMode = isInitialLight;
    const themeObserver = new MutationObserver(() => {
      isLightMode = document.documentElement.getAttribute('data-theme') === 'light';
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const targetStageColor = new THREE.Color(isInitialLight ? LIGHT_STAGE_HEX : DARK_STAGE_HEX);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastLabelSync = 0;
    let shown: Record<string, LabelProjection> = {};
    const labelLift: Record<string, number> = {};

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += delta;

      const cfg = configRef.current;

      // Sync 3D stage background & fog smoothly with app light/dark theme
      targetStageColor.setHex(isLightMode ? LIGHT_STAGE_HEX : DARK_STAGE_HEX);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(targetStageColor, Math.min(1, delta * 9));
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }
      shadowMat.opacity = THREE.MathUtils.damp(shadowMat.opacity, isLightMode ? 0.28 : 0.65, 8, delta);

      // Swap atlas texture cleanly when finish changes
      if (cfg.atlasTheme !== currentAtlasTheme) {
        currentAtlasTheme = cfg.atlasTheme;
        const nextAtlas = getAtlas(currentAtlasTheme);
        globeMat.map = nextAtlas.colorMap;
        globeMat.bumpMap = nextAtlas.bumpMap;
        globeMat.roughness = ATLAS_THEMES[currentAtlasTheme].roughness;
        globeMat.needsUpdate = true;
      }

      // Gentle 360° turntable spin when idle and auto-spin enabled
      // It rests on a flag you point at. One picked on the shelf may be round the back: turn to it.
      const asked = cfg.hoveredId ? shown[cfg.hoveredId] : null;
      if (cfg.autoSpin && !(asked && asked.visible && asked.depthOpacity >= 0.2) && !isSoftwareGl) {
        globeSpinGroup.rotation.y += delta * (cfg.hoveredId ? 1.4 : 0.14);
      }

      // Animate waving cloth pennants and hover glow
      for (let i = 0; i < flagEntries.length; i++) {
        const entry = flagEntries[i];
        const isHov = cfg.hoveredId === entry.spec.id;
        const targetScale = isHov ? 1.18 : 1.0;
        const nextScale = THREE.MathUtils.damp(entry.rootGroup.scale.x, targetScale, 10, delta);
        entry.rootGroup.scale.setScalar(nextScale);
        entry.haloMat.emissiveIntensity = THREE.MathUtils.damp(
          entry.haloMat.emissiveIntensity,
          isHov ? 1.55 : 0.42,
          10,
          delta,
        );

        // Subtle wind wave along cloth pennant length
        const posAttr = entry.clothGeo.attributes.position as THREE.BufferAttribute;
        const phase = elapsed * 3.4 + i * 1.3;
        for (let v = 0; v < posAttr.count; v++) {
          const x = posAttr.getX(v);
          const distFromPole = Math.max(0, x - 0.01);
          const flutter = still ? 0 : Math.sin(phase - distFromPole * 15.0) * 0.024 * (distFromPole / 0.36);
          posAttr.setZ(v, entry.baseClothZ[v] + flutter);
        }
        posAttr.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);

      // Project crisp semantic DOM callouts synced to the 5 flag tips (~24fps)
      if (now - lastLabelSync > 42) {
        lastLabelSync = now;
        const nextMap: Record<string, LabelProjection> = {};
        const camDir = _v3A.copy(camera.position).sub(controls.target).normalize();

        for (let i = 0; i < flagEntries.length; i++) {
          const entry = flagEntries[i];
          // Tip of the flagpole in world space
          _v3B.set(0, 0.56, 0);
          entry.rootGroup.localToWorld(_v3B);

          // Check hemisphere visibility relative to globe center
          _v3C.copy(_v3B).sub(controls.target).normalize();
          const facing = _v3C.dot(camDir);

          _v3B.project(camera);
          const x = ((_v3B.x + 1) / 2) * viewportW;
          const y = ((-_v3B.y + 1) / 2) * viewportH;
          // A flag on the underside points down, so its label hangs below it, clear of the cloth.
          entry.rootGroup.getWorldPosition(_v3C).project(camera);
          const under = THREE.MathUtils.clamp((y - ((-_v3C.y + 1) / 2) * viewportH) / 24, 0, 1) * 46;
          const depthOpacity = THREE.MathUtils.clamp((facing + 0.12) / 0.62, 0, 1);

          nextMap[entry.spec.id] = {
            id: entry.spec.id,
            // Keep the whole label inside the box: it hangs above its flag tip.
            x: THREE.MathUtils.clamp(x, 110, Math.max(110, viewportW - 110)),
            y: THREE.MathUtils.clamp(y + under, 64, viewportH - 6),
            visible: facing > -0.14,
            depthOpacity,
          };
        }
        // Labels that would touch step apart, easing there so none of them jumps.
        const placed: LabelProjection[] = [];
        for (const { id } of GLOBE_FLAGS) {
          const label = nextMap[id];
          if (!label?.visible || label.depthOpacity < 0.2) continue;
          const taken = (at: number) => placed.some((p) => Math.abs(p.x - label.x) < 126 && Math.abs(p.y - at) < 34);
          const room = [0, -36, 36, -72, 72].find((d) => label.y + d >= 64 && label.y + d <= viewportH - 6 && !taken(label.y + d)) ?? 0;
          placed.push({ ...label, y: label.y + room });
          labelLift[id] = (labelLift[id] ?? room) + (room - (labelLift[id] ?? room)) * 0.25;
          label.y += labelLift[id];
        }
        shown = nextMap;
        setLabelPositions(nextMap);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      themeObserver.disconnect();
      controls.dispose();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerleave', onPointerLeave);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('webglcontextlost', onContextLost);

      globeGeo.dispose();
      globeMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      Object.values(atlasCache).forEach((entry) => {
        if (entry) {
          entry.colorMap.dispose();
          entry.bumpMap.dispose();
        }
      });
      stand.disposables.forEach((d) => d.dispose());
      flagDisposables.forEach((d) => d.dispose());
      envRT.dispose();
      renderer.dispose();
    };
  }, [attempt]);

  if (webglFallback) {
    return (
      <section className="qs-orb-fallback" data-tour="home-orb" aria-label="Quiet Shelf studios">
        <div className="qs-orb-fallback__media">
          <img
            src="/assets/showcase/qs_showcase_globe.jpg"
            alt="Antique parchment and brass library globe with five studio flags"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="qs-orb-fallback__grid">
          {GLOBE_FLAGS.map((svc) => (
            <button
              key={svc.id}
              type="button"
              className="qs-orb-fallback__item"
              onClick={() => onNavigate(svc.id)}
            >
              <span className="qs-orb-fallback__head">
                <Icon name={svc.icon} size={17} />
                <strong>{svc.title}</strong>
              </span>
              <span className="qs-orb-fallback__city">{svc.city}</span>
              <span className="qs-orb-fallback__line">{svc.line}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      className="qs-orb-stage"
      data-tour="home-orb"
      aria-label="Interactive 360-degree Quiet Shelf antique library globe"
    >
      <div className="qs-orb-view">
      {/* Dedicated isolated WebGL mount node */}
      <div ref={mountRef} className="qs-orb-canvas" />

      {/* Minimal top-left studio hint */}
      <div className="qs-orb-hud-top">
        <span className="qs-orb-hud-hint">
          Drag 360° · Click any flag
        </span>
      </div>

      {/* Hover caption for active service flag */}
      <div className="qs-orb-caption" aria-live="polite">
        {activeFlag ? (
          <>
            <span className="qs-orb-caption__title">
              {activeFlag.title} · {activeFlag.city}
            </span>
            <span className="qs-orb-caption__sep" aria-hidden="true">·</span>
            <span className="qs-orb-caption__line">{activeFlag.line}</span>
          </>
        ) : (
          <span className="qs-orb-caption__idle">
            Five studios pinned across 360°
          </span>
        )}
      </div>

      {/* Semantic projected DOM callout pins synced to the 5 planted flags */}
      <div className="qs-orb-labels" aria-label="Pinned studio flags">
        {GLOBE_FLAGS.map((svc) => {
          const proj = labelPositions[svc.id];
          if (!proj || !proj.visible || proj.depthOpacity < 0.2) return null;
          const isHov = hoveredId === svc.id;
          return (
            <button
              key={svc.id}
              type="button"
              className={`qs-orb-pin${isHov ? ' is-hovered' : ''}`}
              style={{
                transform: `translate3d(${proj.x}px, ${proj.y}px, 0) translate(-50%, -100%)`,
                opacity: isHov ? 1 : proj.depthOpacity,
              }}
              onMouseEnter={() => setHoveredId(svc.id)}
              onMouseLeave={() => setHoveredId((cur) => (cur === svc.id ? null : cur))}
              onFocus={() => setHoveredId(svc.id)}
              onBlur={() => setHoveredId((cur) => (cur === svc.id ? null : cur))}
              onClick={() => onNavigate(svc.id)}
            >
              <span
                className="qs-orb-pin__flagdot"
                style={{ background: svc.flagHex }}
                aria-hidden="true"
              />
              <span className="qs-orb-pin__name">{svc.title}</span>
              {isHov ? <span className="qs-orb-pin__city">{svc.city}</span> : null}
            </button>
          );
        })}
      </div>

      </div>

      {/* Under the globe, never over it. The shelf cards below are the way in. */}
      <div className="qs-orb-dock" role="toolbar" aria-label="Globe appearance">
            <div className="qs-orb-swatches" role="group" aria-label="Atlas finish">
              {(Object.keys(ATLAS_THEMES) as AtlasThemeId[]).map((tid) => (
                <button
                  key={tid}
                  type="button"
                  className={`qs-orb-swatch${atlasTheme === tid ? ' is-active' : ''}`}
                  onClick={() => setAtlasTheme(tid)}
                  title={ATLAS_THEMES[tid].label}
                >
                  <span
                    className="qs-orb-swatch__dot"
                    style={{ background: ATLAS_THEMES[tid].swatch }}
                  />
                  <span>{ATLAS_THEMES[tid].short}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`qs-orb-swatch${autoSpin ? ' is-active' : ''}`}
              onClick={() => setAutoSpin((s) => !s)}
              aria-pressed={autoSpin}
            >
              <Icon name="globe" size={12} />
              <span>{autoSpin ? 'Spin On' : 'Spin Off'}</span>
            </button>
      </div>
    </section>
  );
}
