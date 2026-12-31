"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, ExtrudeGeometry, MathUtils, Shape, SRGBColorSpace, type Group } from "three";

export interface Card3DProps {
  name: string;
  surname: string;
  number: number | null;
  team: string;
  position: string;
  colour: string;
  trim: string;
  stats: [string, string][];
}

const W = 2.5;
const H = 3.5;
const PX = 256;

function rounded(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
}

function light(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = W * PX;
  c.height = H * PX;
  return [c, c.getContext("2d")!];
}

const DISPLAY = '"Jost Variable", sans-serif';
const BODY = '"Figtree Variable", sans-serif';

function fit(g: CanvasRenderingContext2D, text: string, max: number, size: number, weight: number, font: string) {
  let s = size;
  do g.font = `${weight} ${s--}px ${font}`;
  while (g.measureText(text).width > max && s > 14);
}

function drawFront(p: Card3DProps): HTMLCanvasElement {
  const [c, g] = canvas();
  const { width: w, height: h } = c;
  const ink = light(p.colour) ? "#101312" : "#ffffff";
  g.fillStyle = p.colour;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = ink;
  g.globalAlpha = 0.16;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(w / 2, 0);
  g.lineTo(w / 2, h * 0.66);
  g.moveTo(w / 2 + 130, h * 0.33);
  g.arc(w / 2, h * 0.33, 130, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  g.textAlign = "center";
  g.fillStyle = ink;
  fit(g, p.surname.toUpperCase(), w * 0.8, 54, 600, DISPLAY);
  g.fillText(p.surname.toUpperCase(), w / 2, 112);
  if (p.number !== null) {
    g.font = `700 380px ${DISPLAY}`;
    g.fillStyle = Math.abs(Number(light(p.trim)) - Number(light(p.colour))) === 1 ? p.trim : ink;
    g.fillText(String(p.number), w / 2, 470);
  }
  g.fillStyle = "#101312";
  g.fillRect(0, h * 0.645, w, h * 0.355);
  g.fillStyle = p.trim;
  g.fillRect(0, h * 0.645, w, 10);
  g.textAlign = "left";
  g.fillStyle = "#f1f4ef";
  fit(g, p.name, w - 72, 46, 600, DISPLAY);
  g.fillText(p.name, 36, h * 0.645 + 74);
  g.fillStyle = "#c3ccc6";
  fit(g, `${p.position}, ${p.team}`, w - 72, 26, 500, BODY);
  g.fillText(`${p.position}, ${p.team}`, 36, h * 0.645 + 114);
  p.stats.forEach(([label, value], i) => {
    const x = 36 + i * ((w - 72) / 3);
    g.fillStyle = "#c8f031";
    g.font = `600 60px ${DISPLAY}`;
    g.fillText(value, x, h * 0.645 + 208);
    g.fillStyle = "#98a59e";
    g.font = `500 23px ${BODY}`;
    g.fillText(label, x, h * 0.645 + 244);
  });
  return c;
}

function drawBack(p: Card3DProps): HTMLCanvasElement {
  const [c, g] = canvas();
  const { width: w, height: h } = c;
  g.fillStyle = "#0e2419";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#2f9e5c";
  g.lineWidth = 5;
  g.strokeRect(36, 36, w - 72, h - 72);
  g.beginPath();
  g.moveTo(36, h / 2);
  g.lineTo(w - 36, h / 2);
  g.moveTo(w / 2 + 120, h / 2);
  g.arc(w / 2, h / 2, 120, 0, Math.PI * 2);
  g.stroke();
  for (const y of [36, h - 36 - 130]) g.strokeRect(w / 2 - 170, y, 340, 130);
  g.strokeStyle = "#c8f031";
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(w / 2, h / 2);
  g.lineTo(w / 2 + 150, h / 2 - 150);
  g.stroke();
  g.fillStyle = "#c8f031";
  g.beginPath();
  g.arc(w / 2 + 168, h / 2 - 168, 30, 0, Math.PI * 2);
  g.fill();
  g.textAlign = "center";
  g.fillStyle = "#f1f4ef";
  g.font = `600 44px ${DISPLAY}`;
  g.fillText("Footlander", w / 2, h * 0.72);
  g.fillStyle = "#c3ccc6";
  g.font = `500 24px ${BODY}`;
  g.fillText(p.team, w / 2, h * 0.72 + 40);
  return c;
}

function Card(props: Card3DProps & { onReady: () => void }) {
  const group = useRef<Group>(null);
  const spin = useRef({ base: 0, dragging: false, moved: 0, lastX: 0 });
  const { gl, invalidate } = useThree();
  const { onReady } = props;

  const body = useMemo(() => new ExtrudeGeometry(rounded(W, H, 0.16), { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 12 }), []);
  const key = JSON.stringify([props.name, props.surname, props.number, props.team, props.position, props.colour, props.trim, props.stats]);
  const [front, back] = useMemo(() => {
    return [drawFront(props), drawBack(props)].map((c) => {
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      return t;
    }) as [CanvasTexture, CanvasTexture];
    // `key` holds every prop that changes the drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, gl]);

  // React Three Fiber disposes what it creates from JSX. These two are ours to free.
  useEffect(() => () => body.dispose(), [body]);
  useEffect(() => () => [front, back].forEach((t) => t.dispose()), [front, back]);
  useEffect(() => {
    let alive = true;
    // Redraw once the web fonts are in, then swap out the flat fallback.
    void document.fonts.ready.then(() => {
      if (!alive) return;
      for (const [t, draw] of [[front, drawFront], [back, drawBack]] as const) {
        (t.image as HTMLCanvasElement).getContext("2d")!.drawImage(draw(props), 0, 0);
        t.needsUpdate = true;
      }
      invalidate();
      onReady();
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front, back, invalidate, onReady]);

  useFrame(({ pointer, clock }, delta) => {
    const g = group.current;
    if (!g) return;
    const idle = Math.sin(clock.elapsedTime * 0.7) * 0.07;
    g.rotation.y = MathUtils.damp(g.rotation.y, spin.current.base + (spin.current.dragging ? 0 : pointer.x * 0.38 + idle), 6, delta);
    g.rotation.x = MathUtils.damp(g.rotation.x, spin.current.dragging ? 0 : -pointer.y * 0.26, 6, delta);
  });

  return (
    <group
      ref={group}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        spin.current = { ...spin.current, dragging: true, moved: 0, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!spin.current.dragging) return;
        const dx = e.clientX - spin.current.lastX;
        spin.current.lastX = e.clientX;
        spin.current.moved += Math.abs(dx);
        spin.current.base += dx * 0.012;
      }}
      onPointerUp={() => {
        const half = Math.PI;
        // A tap turns the card over. A drag settles on whichever side is nearer.
        spin.current.base = spin.current.moved < 6 ? Math.round(spin.current.base / half) * half + half : Math.round(spin.current.base / half) * half;
        spin.current.dragging = false;
      }}
    >
      <mesh geometry={body} position-z={-0.025}>
        <meshStandardMaterial color="#d7ded9" metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position-z={0.046}>
        <shapeGeometry args={[useMemo(() => rounded(W - 0.05, H - 0.05, 0.14), [])]} onUpdate={(geo) => remapUv(geo)} />
        <meshPhysicalMaterial map={front} roughness={0.42} clearcoat={0.7} clearcoatRoughness={0.22} />
      </mesh>
      <mesh position-z={-0.046} rotation-y={Math.PI}>
        <shapeGeometry args={[useMemo(() => rounded(W - 0.05, H - 0.05, 0.14), [])]} onUpdate={(geo) => remapUv(geo)} />
        <meshPhysicalMaterial map={back} roughness={0.5} clearcoat={0.5} />
      </mesh>
    </group>
  );
}

/** ShapeGeometry's UVs are raw coordinates. Scale them to 0–1 so the texture covers the card. */
function remapUv(geometry: { attributes: Record<string, unknown> }) {
  const g = geometry as unknown as { attributes: { position: { count: number; getX(i: number): number; getY(i: number): number }; uv: { setXY(i: number, x: number, y: number): void; needsUpdate: boolean } } };
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / W + 0.5, position.getY(i) / H + 0.5);
  uv.needsUpdate = true;
}

export default function Card3D({ active, onReady, ...card }: Card3DProps & { active: boolean; onReady: () => void }) {
  return (
    <Canvas flat aria-label={`3D card for ${card.name}. Drag to turn it, tap to flip it.`} role="img" dpr={[1, 1.75]} frameloop={active ? "always" : "never"} camera={{ position: [0, 0, 6.3], fov: 36 }} gl={{ antialias: true, powerPreference: "low-power" }} className="cursor-grab active:cursor-grabbing">
      <ambientLight intensity={2.1} />
      <directionalLight position={[2.5, 4, 5]} intensity={1.1} />
      <pointLight position={[-4, 2, 3]} intensity={7} color="#c8f031" />
      <pointLight position={[4, -3, 3]} intensity={6} color="#2f9e5c" />
      <Card {...card} onReady={onReady} />
    </Canvas>
  );
}
