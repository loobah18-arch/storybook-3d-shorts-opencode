import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { StudioEngine } from "../../../studio/src/engine";
import type { TimingsData } from "../../../studio/src/types";

export const StoryMovie: React.FC<TimingsData> = (timings) => {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<StudioEngine | null>(null);

  useLayoutEffect(() => {
    if (!canvasRef.current || !timings.segments?.length) return;
    const engine = new StudioEngine(canvasRef.current);
    engine.init(timings);
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
    };
  }, [timings]);

  useLayoutEffect(() => {
    engineRef.current?.renderFrame(frame);
  }, [frame]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#0d1016" }}>
      <canvas ref={canvasRef} width={1080} height={1920} style={{ width: 1080, height: 1920 }} />
    </AbsoluteFill>
  );
};
