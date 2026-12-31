"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Card3DProps } from "./card-3d";

const Card3D = dynamic(() => import("./card-3d"), { ssr: false });

function canRender3D(): boolean {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saver) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

/** Loads the 3D card only when it is on screen and the device can draw it. Otherwise keeps the flat one. */
export function CardStage({ card, fallback }: { card: Card3DProps; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [capable, setCapable] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(Boolean(entry?.isIntersecting));
      if (entry?.isIntersecting) setCapable((c) => c || canRender3D());
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="relative mx-auto h-[21rem] w-full max-w-72 sm:h-[25rem] sm:max-w-80">
      <div className={ready ? "invisible" : undefined}>{fallback}</div>
      {capable ? (
        <div className="absolute -inset-x-6 -inset-y-3 touch-pan-y">
          <Card3D {...card} active={visible} onReady={() => setReady(true)} />
        </div>
      ) : null}
    </div>
  );
}
