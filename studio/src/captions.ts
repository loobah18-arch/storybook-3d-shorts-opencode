import { WordTiming } from "./types";

interface CaptionChunk {
  words: WordTiming[];
  t0: number;
  t1: number;
}

export class CaptionRenderer {
  private chunks: CaptionChunk[] = [];

  setWords(words: WordTiming[]) {
    this.chunks = [];
    // Group into punchy 1-3 word bursts (keeps bottom captions crisp & readable, clear of faces)
    let cur: WordTiming[] = [];
    for (const w of words) {
      const prev = cur[cur.length - 1];
      const breakNow =
        cur.length >= 3 ||
        (prev && (prev.seg !== w.seg || w.t0 - prev.t1 > 0.35 || /[.!?]$/.test(prev.w))) ||
        (cur.length >= 2 && cur.map((x) => x.w).join(" ").length + w.w.length > 16);
      if (breakNow && cur.length) {
        this.chunks.push({ words: cur, t0: cur[0].t0, t1: cur[cur.length - 1].t1 + 0.12 });
        cur = [];
      }
      cur.push(w);
    }
    if (cur.length) {
      this.chunks.push({ words: cur, t0: cur[0].t0, t1: cur[cur.length - 1].t1 + 0.2 });
    }
  }

  draw(ctx: CanvasRenderingContext2D, t: number, width: number, height: number) {
    const ch = this.chunks.find((c) => t >= c.t0 - 0.04 && t <= c.t1);
    if (!ch) return;

    const fontSize = 88;
    ctx.save();
    ctx.font = `900 ${fontSize}px "DejaVu Sans", "Liberation Sans", "Noto Sans", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;

    const labels = ch.words.map((w) => w.w.toUpperCase());
    const spaceW = ctx.measureText(" ").width * 1.1;
    let widths = labels.map((w) => ctx.measureText(w).width);
    // Keep even 3-word bursts inside the 1080 frame
    const maxW = width - 110;
    let totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, ch.words.length - 1);
    ctx.restore();
    let popFont = fontSize;
    if (totalW > maxW) {
      popFont = Math.floor(fontSize * (maxW / totalW));
      totalW = maxW;
      ctx.save();
      ctx.font = `900 ${popFont}px "DejaVu Sans", "Liberation Sans", "Noto Sans", system-ui, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      widths = labels.map((w) => ctx.measureText(w).width);
      totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, ch.words.length - 1);
    } else {
      ctx.save();
    }

    // Punchy entrance pop on each new burst
    const dt = Math.max(0, t - ch.t0);
    const pop = dt < 0.11 ? 0.88 + Math.sin((dt / 0.11) * (Math.PI * 0.68)) * 0.18 : 1.0;

    // Lower-middle caption band, clear of faces and Shorts bottom chrome
    const cy = Math.round(height * 0.775);
    ctx.translate(width / 2, cy);
    ctx.scale(pop, pop);

    let x = -totalW / 2;
    for (let i = 0; i < ch.words.length; i++) {
      const w = ch.words[i];
      const active = t >= w.t0 - 0.02 && t <= w.t1 + 0.06;
      const label = labels[i];

      // Soft dark grounding drop shadow
      ctx.save();
      ctx.translate(0, 8);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(label, x, 0);
      ctx.restore();

      // Thick dark ink outline for instant legibility over bright snow OR night storm
      ctx.lineWidth = 20;
      ctx.strokeStyle = "#141013";
      ctx.strokeText(label, x, 0);

      // Warm golden highlight on the spoken word, crisp cream-white on rest
      ctx.fillStyle = active ? "#ffd447" : "#fffdf5";
      ctx.fillText(label, x, 0);

      x += widths[i] + spaceW;
    }

    ctx.restore();
  }
}
