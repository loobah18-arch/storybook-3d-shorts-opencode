import { StudioEngine } from "./engine";
import { SegmentTiming, TimingsData } from "./types";

declare global {
  interface Window {
    __studio: {
      init: (timings: TimingsData) => void;
      renderFrame: (frameIdx: number) => void;
      renderStill: (seg: SegmentTiming, u: number, t: number, drawCaptions?: boolean) => void;
      framingReport: () => Record<string, unknown>;
      ready: boolean;
    };
  }
}

const canvas = document.getElementById("out") as HTMLCanvasElement;
const engine = new StudioEngine(canvas);

window.__studio = {
  ready: true,
  init(timings: TimingsData) {
    engine.init(timings);
  },
  renderFrame(frameIdx: number) {
    engine.renderFrame(frameIdx);
  },
  renderStill(seg: SegmentTiming, u: number, t: number, drawCaptions = false) {
    engine.renderSegment(seg, u, t, null, drawCaptions);
  },
  framingReport() {
    return engine.framingReport();
  },
};
