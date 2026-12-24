import { WordTiming } from "./types";

export interface CaptionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CaptionLayout {
  text: string;
  words: WordTiming[];
  x: number;
  y: number;
  fontSize: number;
  rect: CaptionRect;
}

interface CaptionChunk {
  words: WordTiming[];
  t0: number;
  t1: number;
}

export class CaptionRenderer {
  private chunks: CaptionChunk[] = [];
  private static readonly FONT_STACK = '"DejaVu Sans", "Liberation Sans", "Noto Sans", system-ui, sans-serif';
  private static readonly BASE_FONT = 84;
  private static readonly BAND_Y = [0.71, 0.735, 0.76];

  setWords(words: WordTiming[]) {
    this.chunks = [];
    // Deterministic 1-2 word chunks: steady cadence, easy to read on vertical Shorts.
    let cur: WordTiming[] = [];
    for (const w of words) {
      const prev = cur[cur.length - 1];
      const breakNow =
        cur.length >= 2 ||
        (prev && (prev.seg !== w.seg || w.t0 - prev.t1 > 0.32 || /[.!?]$/.test(prev.w))) ||
        (cur.length >= 1 && cur.map((x) => x.w).join(" ").length + w.w.length + 1 > 14);
      if (breakNow && cur.length) {
        this.chunks.push({ words: cur, t0: cur[0].t0, t1: cur[cur.length - 1].t1 + 0.1 });
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) {
      this.chunks.push({ words: cur, t0: cur[0].t0, t1: cur[cur.length - 1].t1 + 0.16 });
    }
  }

  private activeChunk(t: number): CaptionChunk | undefined {
    return this.chunks.find((c) => t >= c.t0 - 0.04 && t <= c.t1);
  }

  private overlap(a: CaptionRect, b: CaptionRect, pad = 26): number {
    const ax0 = a.x - pad, ay0 = a.y - pad, ax1 = a.x + a.w + pad, ay1 = a.y + a.h + pad;
    const bx0 = b.x, by0 = b.y, bx1 = b.x + b.w, by1 = b.y + b.h;
    const ox = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0));
    const oy = Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
    return ox * oy;
  }

  layout(t: number, width: number, height: number, faceRects: CaptionRect[] = []): CaptionLayout | null {
    const ch = this.activeChunk(t);
    if (!ch) return null;
    const labels = ch.words.map((w) => w.w.toUpperCase());
    const measure = (fontSize: number) => {
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d")!;
      ctx.font = `900 ${fontSize}px ${CaptionRenderer.FONT_STACK}`;
      return { widths: labels.map((w) => ctx.measureText(w).width), spaceW: ctx.measureText(" ").width * 1.08 };
    };
    let fontSize = CaptionRenderer.BASE_FONT;
    let { widths, spaceW } = measure(fontSize);
    const maxW = width - 120;
    let totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, labels.length - 1);
    if (totalW > maxW) {
      fontSize = Math.max(62, Math.floor(fontSize * (maxW / totalW)));
      ({ widths, spaceW } = measure(fontSize));
      totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, labels.length - 1);
    }
    const rectW = totalW + 36;
    const rectH = Math.round(fontSize * 1.2);
    let bestY = height * CaptionRenderer.BAND_Y[1];
    let bestScore = Number.POSITIVE_INFINITY;
    for (const f of CaptionRenderer.BAND_Y) {
      const cy = height * f;
      const rect: CaptionRect = { x: width / 2 - rectW / 2, y: cy - rectH / 2, w: rectW, h: rectH };
      const score = faceRects.reduce((sum, fr) => sum + this.overlap(rect, fr), 0);
      if (score < bestScore) {
        bestScore = score;
        bestY = cy;
      }
      if (score === 0) {
        bestY = cy;
        break;
      }
    }
    return {
      text: labels.join(" "),
      words: ch.words,
      x: width / 2,
      y: bestY,
      fontSize,
      rect: { x: width / 2 - rectW / 2, y: bestY - rectH / 2, w: rectW, h: rectH },
    };
  }

  draw(ctx: CanvasRenderingContext2D, t: number, width: number, height: number, faceRects: CaptionRect[] = []) {
    const lay = this.layout(t, width, height, faceRects);
    if (!lay) return;
    const labels = lay.words.map((w) => w.w.toUpperCase());
    ctx.save();
    ctx.font = `900 ${lay.fontSize}px ${CaptionRenderer.FONT_STACK}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    const spaceW = ctx.measureText(" ").width * 1.08;
    const widths = labels.map((w) => ctx.measureText(w).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, labels.length - 1);

    // Subtle soft shadow plate behind the whole line for consistent contrast without boxes.
    const padX = 22;
    const plate = ctx.createLinearGradient(lay.x - totalW / 2 - padX, 0, lay.x + totalW / 2 + padX, 0);
    plate.addColorStop(0, "rgba(8,8,14,0)");
    plate.addColorStop(0.14, "rgba(8,8,14,0.34)");
    plate.addColorStop(0.86, "rgba(8,8,14,0.34)");
    plate.addColorStop(1, "rgba(8,8,14,0)");
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.roundRect(lay.x - totalW / 2 - padX, lay.y - lay.fontSize * 0.62, totalW + padX * 2, lay.fontSize * 1.24, 26);
    ctx.fill();

    ctx.translate(lay.x, lay.y);
    let x = -totalW / 2;
    for (let i = 0; i < lay.words.length; i++) {
      const w = lay.words[i];
      const active = t >= w.t0 - 0.02 && t <= w.t1 + 0.05;
      const label = labels[i];

      // Soft offset drop shadow
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillText(label, x + 2, 7);
      ctx.fillText(label, x - 2, 7);

      // Crisp dark rounded outline
      ctx.lineWidth = 17;
      ctx.strokeStyle = "#141013";
      ctx.strokeText(label, x, 0);

      // Locked palette: cream white with warm golden active word.
      ctx.fillStyle = active ? "#ffd447" : "#fffdf5";
      ctx.fillText(label, x, 0);
      x += widths[i] + spaceW;
    }
    ctx.restore();
  }
}
