import * as THREE from "three";
import { ActionId, CharacterLook, ExprId, PropId } from "./types";
import { TextureLibrary } from "./textures";

export interface PoseInput {
  action: ActionId;
  expr: ExprId;
  prop: PropId | null;
  t: number;
  facing?: 1 | -1;
  talking?: boolean;
  mouthAmp?: number;
  blinkPhase?: number;
  lightTint?: string;
  rain?: boolean;
}

const CW = 512;
const CH = 640;

function darken(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function lighten(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * amt));
  const g = Math.min(255, Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * amt));
  const b = Math.min(255, Math.round((n & 255) + (255 - (n & 255)) * amt));
  return `rgb(${r},${g},${b})`;
}

// Draw a rounded tapered painted limb (upper + lower segment + rounded joint + hand/boot).
function drawLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w0: number,
  w1: number,
  color: string,
  ink = "#231a18"
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Ink outer stroke
  ctx.strokeStyle = ink;
  ctx.lineWidth = w0 + 10;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();

  ctx.lineWidth = w1 + 10;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Inner painted fill
  ctx.strokeStyle = color;
  ctx.lineWidth = w0;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();

  ctx.lineWidth = w1;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Subtle rim highlight
  ctx.strokeStyle = "rgba(255,248,236,0.22)";
  ctx.lineWidth = Math.max(2, w0 * 0.24);
  ctx.beginPath();
  ctx.moveTo(x0 - 2, y0 - 2);
  ctx.lineTo(x1 - 2, y1 - 2);
  ctx.stroke();
  ctx.restore();
}

function drawBoot(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, color: string, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = color;
  ctx.strokeStyle = "#201714";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(8 * scale, 2 * scale, 22 * scale, 12.5 * scale, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Boot sole highlight
  ctx.strokeStyle = darken(color, 1.45);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(8 * scale, 2 * scale, 14 * scale, Math.PI * 1.1, Math.PI * 1.8);
  ctx.stroke();
  ctx.restore();
}

function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, skin: string, scale: number) {
  ctx.save();
  ctx.fillStyle = skin;
  ctx.strokeStyle = "#231a18";
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(x, y, 12.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // tiny thumb bump
  ctx.beginPath();
  ctx.arc(x + 9 * scale, y - 4 * scale, 5.2 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawProp(ctx: CanvasRenderingContext2D, prop: PropId, x: number, y: number, t: number, scale: number, isOpen = true, rain = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ink = "#231a18";

  switch (prop) {
    case "lantern":
    case "spare_lamp": {
      const sway = Math.sin(t * 2.4) * 0.08;
      ctx.rotate(sway);
      // Warm glow halo
      const g = ctx.createRadialGradient(0, 38, 6, 0, 38, 86);
      g.addColorStop(0, "rgba(255,220,120,0.85)");
      g.addColorStop(0.5, "rgba(255,175,70,0.28)");
      g.addColorStop(1, "rgba(255,160,40,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 38, 86, 0, Math.PI * 2);
      ctx.fill();
      // Handle + iron cap + glass body
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 6, 12, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = "#3c3b42";
      ctx.beginPath();
      ctx.moveTo(-22, 18);
      ctx.lineTo(0, 4);
      ctx.lineTo(22, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe89d";
      ctx.fillRect(-16, 18, 32, 38);
      ctx.strokeRect(-16, 18, 32, 38);
      // Candle flame
      ctx.fillStyle = "#ffae3d";
      ctx.beginPath();
      ctx.ellipse(0, 38 + Math.sin(t * 14) * 1.5, 7, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff8dc";
      ctx.beginPath();
      ctx.ellipse(0, 40, 3.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3c3b42";
      ctx.fillRect(-20, 54, 40, 9);
      ctx.strokeRect(-20, 54, 40, 9);
      break;
    }
    case "umbrella": {
      if (isOpen) {
        // Wet cloth has 3x mass: canopy sags heavy and handles droop slowly in rain.
        const wet = rain ? 1 : 0;
        const sag = wet * (7 + Math.sin(t * 1.9) * 1.6);
        ctx.rotate(wet * (0.035 + Math.sin(t * 1.4) * 0.02));
        // Pole
        ctx.strokeStyle = "#4d3524";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.lineTo(0, -148 + sag * 0.4);
        ctx.stroke();
        // Hook handle
        ctx.beginPath();
        ctx.arc(-8, 12, 8, 0, Math.PI);
        ctx.stroke();
        // Arched red canopy (drooping weighted scallops when soaked)
        ctx.fillStyle = "#c93838";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-116, -110 + sag);
        ctx.quadraticCurveTo(0, -220 + sag * 0.5, 116, -110 + sag);
        ctx.quadraticCurveTo(78, -124 + sag * 1.2, 38, -110 + sag * 1.25);
        ctx.quadraticCurveTo(0, -126 + sag * 1.35, -38, -110 + sag * 1.25);
        ctx.quadraticCurveTo(-78, -124 + sag * 1.2, -116, -110 + sag);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Highlight ribs
        ctx.strokeStyle = "rgba(255,215,205,0.45)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, -162 + sag * 0.3);
        ctx.quadraticCurveTo(-48, -145 + sag * 0.6, -76, -116 + sag);
        ctx.stroke();
        if (rain) {
          // Rhythmic rim drips every ~0.8 s: tick, tick.
          ctx.fillStyle = "rgba(222,240,255,0.9)";
          ctx.strokeStyle = "rgba(180,215,245,0.8)";
          ctx.lineWidth = 2;
          for (let d = 0; d < 3; d++) {
            const ph = ((t / 0.8 + d * 0.34) % 1 + 1) % 1;
            const dy = -106 + sag + ph * 120;
            const dx = -86 + d * 84;
            ctx.globalAlpha = Math.max(0, 1 - ph) * 0.9;
            ctx.beginPath();
            ctx.ellipse(dx, dy, 4.2, 7.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
      break;
    }
    case "letter": {
      ctx.rotate(-0.18 + Math.sin(t * 2) * 0.04);
      ctx.fillStyle = "#f7ecd2";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-24, -16, 48, 34, 4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-24, -16);
      ctx.lineTo(0, 4);
      ctx.lineTo(24, -16);
      ctx.stroke();
      // wax seal
      ctx.fillStyle = "#b83232";
      ctx.beginPath();
      ctx.arc(0, 4, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "flower": {
      ctx.rotate(0.2 + Math.sin(t * 2.5) * 0.06);
      ctx.strokeStyle = "#3f7535";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.quadraticCurveTo(-5, -16, 4, -44);
      ctx.stroke();
      ctx.fillStyle = "#599142";
      ctx.beginPath();
      ctx.ellipse(-10, -10, 12, 6, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e85c6b";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.5;
      for (const a of [-0.55, 0, 0.55]) {
        ctx.beginPath();
        ctx.ellipse(4 + Math.sin(a) * 10, -48, 10, 16, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#f7d463";
      ctx.beginPath();
      ctx.arc(4, -46, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "teacup": {
      // Cozy mug
      ctx.fillStyle = "#f5efe6";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(17, -4, 8, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-16, -18, 32, 30, [4, 4, 12, 12]);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#8a5233";
      ctx.beginPath();
      ctx.ellipse(0, -16, 13, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rising steam wisps
      ctx.strokeStyle = "rgba(255,255,255,0.68)";
      ctx.lineWidth = 3.5;
      for (let i = -1; i <= 1; i++) {
        const sy = ((t * 28 + (i + 1) * 12) % 34);
        ctx.beginPath();
        ctx.moveTo(i * 7, -24 - sy * 0.5);
        ctx.quadraticCurveTo(i * 7 + Math.sin(t * 4 + i) * 6, -34 - sy * 0.7, i * 7, -42 - sy);
        ctx.stroke();
      }
      break;
    }
    case "bell": {
      const swing = Math.sin(t * 6) * 0.14;
      ctx.rotate(swing);
      ctx.fillStyle = "#5c3b24";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.fillRect(-4, -22, 8, 20);
      ctx.strokeRect(-4, -22, 8, 20);
      ctx.fillStyle = "#e5b646";
      ctx.beginPath();
      ctx.moveTo(-12, -2);
      ctx.quadraticCurveTo(0, -8, 12, -2);
      ctx.lineTo(22, 24);
      ctx.lineTo(-22, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#b8821d";
      ctx.beginPath();
      ctx.arc(0, 26, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "key": {
      ctx.rotate(0.45);
      ctx.fillStyle = "#e3b349";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-14, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#3a2c1c";
      ctx.beginPath();
      ctx.arc(-14, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e3b349";
      ctx.fillRect(-2, -3.5, 34, 7);
      ctx.strokeRect(-2, -3.5, 34, 7);
      ctx.fillRect(18, 3, 6, 11);
      ctx.fillRect(27, 3, 5, 8);
      break;
    }
    case "book": {
      ctx.rotate(-0.12);
      ctx.fillStyle = "#8a2d36";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-22, -26, 44, 52, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f2e5cb";
      ctx.fillRect(-16, -20, 34, 4);
      ctx.fillStyle = "#e6bf63";
      ctx.fillRect(-8, -10, 20, 4);
      ctx.fillRect(-12, -2, 26, 3);
      break;
    }
    case "paper_boat": {
      ctx.rotate(Math.sin(t * 2.5) * 0.06);
      ctx.fillStyle = "#f7f4ec";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-28, 2);
      ctx.lineTo(28, 2);
      ctx.lineTo(18, 18);
      ctx.lineTo(-18, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(0, -20);
      ctx.lineTo(14, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "gift_box": {
      ctx.fillStyle = "#d9b482";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-22, -16, 44, 38, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#c93b44";
      ctx.fillRect(-5, -16, 10, 38);
      ctx.fillRect(-22, -2, 44, 8);
      // bow loops
      ctx.beginPath();
      ctx.ellipse(-9, -21, 9, 6, -0.4, 0, Math.PI * 2);
      ctx.ellipse(9, -21, 9, 6, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "broom": {
      ctx.rotate(0.42);
      ctx.strokeStyle = "#7a5330";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(0, 44);
      ctx.stroke();
      ctx.fillStyle = "#d9b15f";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, 40);
      ctx.lineTo(12, 40);
      ctx.lineTo(24, 78);
      ctx.lineTo(-24, 78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "basket": {
      ctx.strokeStyle = "#8a5a32";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -6, 20, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = "#c99756";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      ctx.lineTo(24, -4);
      ctx.lineTo(18, 22);
      ctx.lineTo(-18, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "bread": {
      ctx.fillStyle = "#d99244";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 15, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#f2c67e";
      ctx.lineWidth = 3;
      for (const sx of [-10, 0, 10]) {
        ctx.beginPath();
        ctx.moveTo(sx - 4, -8);
        ctx.lineTo(sx + 4, 4);
        ctx.stroke();
      }
      break;
    }
    case "pinecone": {
      ctx.fillStyle = "#8a5a34";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#5b3620";
      ctx.lineWidth = 2.6;
      for (let r = -2; r <= 2; r++) {
        for (let c = -1; c <= 1; c++) {
          ctx.beginPath();
          ctx.arc(c * 8 + (r % 2) * 3, r * 7, 5, Math.PI * 0.1, Math.PI * 0.9);
          ctx.stroke();
        }
      }
      break;
    }
    case "blanket": {
      ctx.fillStyle = "#d98a72";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-28, -12, 56, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#f6e2c8";
      ctx.lineWidth = 4;
      for (const lx of [-16, 0, 16]) {
        ctx.beginPath();
        ctx.moveTo(lx, -10);
        ctx.lineTo(lx, 12);
        ctx.stroke();
      }
      break;
    }
    case "snowball": {
      ctx.fillStyle = "#f2f7fc";
      ctx.strokeStyle = "#6e87a6";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  expr: ExprId,
  blink: boolean,
  talking: boolean,
  look: CharacterLook,
  t: number,
  mouthAmp = 0
) {
  const ink = "#231a18";
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Soft storybook rosy cheeks
  const blushCol = look.blush || (expr === "shy" || expr === "laugh" ? "rgba(235,115,110,0.45)" : "rgba(230,130,115,0.26)");
  ctx.fillStyle = blushCol;
  ctx.beginPath();
  ctx.ellipse(-42, 16, 18, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(42, 16, 18, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  if (look.freckles) {
    ctx.fillStyle = "rgba(138,76,52,0.5)";
    for (const fx of [-42, -33, -47, 33, 42, 47]) {
      ctx.beginPath();
      ctx.arc(fx, 14 + ((fx * 7) % 5), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Eyes
  const ex = 28;
  const ey = -4;
  const closed =
    blink ||
    expr === "smile_closed" ||
    expr === "laugh" ||
    expr === "cry" || expr === "crying_stream" ||
    expr === "relief";

  const dart = Math.sin(t * 0.9) > 0.65 ? 3 : Math.sin(t * 0.9) < -0.65 ? -2.5 : 0;

  for (const s of [-1, 1]) {
    const cx = s * ex;
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    if (closed) {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      if (expr === "cry" || expr === "crying_stream") {
        ctx.moveTo(cx - 11, ey - 5);
        ctx.lineTo(cx + 2 * -s, ey + 2);
        ctx.lineTo(cx + 11, ey + 8);
      } else {
        ctx.arc(cx, ey + 6, 11, Math.PI * 1.12, Math.PI * 1.88);
      }
      ctx.stroke();
    } else if (expr === "shock") {
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, ey, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(cx + dart * 0.5, ey, 5.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const rx = 8.2;
      const ry = expr === "sad" || expr === "nervous" ? 9.5 : 10.5;
      ctx.beginPath();
      ctx.ellipse(cx + dart, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      // Warm painted eye catchlight
      ctx.fillStyle = "#fff9ef";
      ctx.beginPath();
      ctx.arc(cx + dart - 2.6, ey - 3.6, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyebrows driven by emotion
    ctx.strokeStyle = darken(look.hair, 0.72);
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    if (expr === "angry" || expr === "stern") {
      ctx.moveTo(cx - 12 * s, ey - 20);
      ctx.lineTo(cx + 12 * s, ey - 27);
    } else if (expr === "sad" || expr === "cry" || expr === "nervous" || expr === "shy") {
      ctx.moveTo(cx - 11 * s, ey - 29);
      ctx.lineTo(cx + 11 * s, ey - 20);
    } else if (expr === "shock") {
      ctx.arc(cx, ey - 26, 11, Math.PI * 1.15, Math.PI * 1.85);
    } else if (expr === "determined") {
      ctx.moveTo(cx - 12 * s, ey - 18);
      ctx.lineTo(cx + 12 * s, ey - 24);
    } else {
      ctx.arc(cx, ey - 20, 11, Math.PI * 1.2, Math.PI * 1.8);
    }
    ctx.stroke();
  }

  // Painted small button nose
  ctx.fillStyle = darken(look.skin, 0.87);
  ctx.beginPath();
  ctx.ellipse(0, 10, 5.2, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Falling tear drops on cry
  if (expr === "cry" || expr === "crying_stream") {
    const stream = expr === "crying_stream";
    const count = stream ? 7 : 1;
    for (const s of [-1, 1]) {
      for (let d = 0; d < count; d++) {
        const span = stream ? 16 : 36;
        const td = (t * (stream ? 52 : 28) + (s > 0 ? 14 : 0) + d * (span / count)) % span;
        ctx.fillStyle = stream ? "rgba(168,224,255,0.9)" : "rgba(130,205,250,0.88)";
        ctx.beginPath();
        ctx.ellipse(s * ex + s * (stream ? 5 : 4), ey + 12 + td, stream ? 4.2 : 5.5, stream ? 8.5 : 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Optional moustache — ONLY if explicitly male/set (strict guard against female moustache!)
  if (look.moustache && look.gender !== "female") {
    ctx.fillStyle = look.moustache;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 21);
      ctx.quadraticCurveTo(s * 18, 17, s * 28, 28);
      ctx.quadraticCurveTo(s * 12, 30, 0, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Optional glasses
  if (look.glasses) {
    ctx.strokeStyle = "#4d3822";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(-ex, ey, 17, 0, Math.PI * 2);
    ctx.moveTo(-ex + 17, ey);
    ctx.lineTo(ex - 17, ey);
    ctx.moveTo(ex + 17, ey);
    ctx.arc(ex, ey, 17, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Mouth
  const my = 31;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.8;
  const amp = Math.max(0, Math.min(1, mouthAmp || 0));
  const talkOpen = talking ? Math.max(3.4, amp * 15.5 * (0.62 + 0.38 * Math.abs(Math.sin(t * 15.5)))) : 0;
  if (expr === "laugh" || expr === "grin") {
    ctx.fillStyle = "#5c2020";
    ctx.beginPath();
    ctx.arc(0, my - 2, 16, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff8ef";
    ctx.fillRect(-10, my - 1, 20, 4.5);
  } else if (expr === "shock") {
    ctx.fillStyle = "#4d1f21";
    ctx.beginPath();
    ctx.ellipse(0, my + 2, 9, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "sad" || expr === "cry" || expr === "crying_stream" || expr === "angry" || expr === "stern") {
    ctx.beginPath();
    ctx.arc(0, my + 12, 13, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else if (expr === "nervous") {
    ctx.beginPath();
    ctx.moveTo(-14, my + 2);
    ctx.quadraticCurveTo(-7, my - 3, 0, my + 2);
    ctx.quadraticCurveTo(7, my + 7, 14, my + 2);
    ctx.stroke();
  } else if (expr === "smirk") {
    ctx.beginPath();
    ctx.moveTo(-10, my + 2);
    ctx.quadraticCurveTo(4, my + 6, 15, my - 4);
    ctx.stroke();
  } else if (talkOpen > 3.2) {
    ctx.fillStyle = "#6e2c2a";
    ctx.beginPath();
    ctx.ellipse(0, my + 2, 11, talkOpen * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, my - 6, expr === "smile" || expr === "smile_closed" || expr === "relief" ? 15 : 11, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHairBack(ctx: CanvasRenderingContext2D, look: CharacterLook, headR: number) {
  ctx.save();
  ctx.fillStyle = look.hair;
  ctx.strokeStyle = "#231a18";
  ctx.lineWidth = 4.5;
  if (look.hat === "bob" || look.hat === "braids" || look.hat === "bonnet") {
    ctx.beginPath();
    ctx.roundRect(-headR - 8, -28, (headR + 8) * 2, headR + 48, [headR, headR, 26, 26]);
    ctx.fill();
    ctx.stroke();
  }
  if (look.hat === "bun") {
    ctx.beginPath();
    ctx.arc(0, -headR - 14, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawHatAndHairFront(ctx: CanvasRenderingContext2D, look: CharacterLook, headR: number, t: number) {
  ctx.save();
  const ink = "#231a18";
  ctx.fillStyle = look.hair;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.5;

  // Soft storybook swept bangs
  const drawBangs = (extraLift = 0) => {
    ctx.beginPath();
    ctx.arc(0, -10 - extraLift, headR + 4, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(headR * 0.65, -24 - extraLift, headR * 0.25, -38 - extraLift);
    ctx.quadraticCurveTo(-headR * 0.08, -16 - extraLift, -headR * 0.36, -34 - extraLift);
    ctx.quadraticCurveTo(-headR * 0.72, -16 - extraLift, -headR - 4, -8 - extraLift);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Hair glossy highlight arc
    ctx.strokeStyle = lighten(look.hair, 0.35);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -14 - extraLift, headR * 0.74, Math.PI * 1.18, Math.PI * 1.52);
    ctx.stroke();
  };

  drawBangs(look.hat === "hair" || look.hat === "bun" || look.hat === "bob" || look.hat === "braids" ? 0 : 2);

  if (look.hat === "braids") {
    const sway = Math.sin(t * 2.2) * 5;
    ctx.fillStyle = look.hair;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * (headR - 2), 18);
      ctx.quadraticCurveTo(s * (headR + 10) + sway, 58, s * (headR + 2) + sway, 98);
      ctx.lineWidth = 17;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.lineWidth = 10;
      ctx.strokeStyle = look.hair;
      ctx.stroke();
      // ribbon tie
      ctx.fillStyle = look.accent;
      ctx.beginPath();
      ctx.arc(s * (headR + 2) + sway, 94, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const hatCol = look.cap || look.accent || "#3b567a";
  ctx.fillStyle = hatCol;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.5;

  if (look.hat === "cap" || look.hat === "flatcap") {
    ctx.beginPath();
    ctx.arc(0, -24, headR + 4, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // curved brim
    ctx.fillStyle = darken(hatCol, 0.78);
    ctx.beginPath();
    ctx.ellipse(26, -24, 58, 12, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (look.hat === "knit_hat") {
    ctx.beginPath();
    ctx.arc(0, -26, headR + 4, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = lighten(hatCol, 0.25);
    ctx.beginPath();
    ctx.roundRect(-headR - 6, -38, (headR + 6) * 2, 22, 11);
    ctx.fill();
    ctx.stroke();
    // pom-pom
    ctx.beginPath();
    ctx.arc(0, -headR - 30, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (look.hat === "beret") {
    ctx.beginPath();
    ctx.ellipse(-6, -headR + 10, headR * 1.15, 28, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = darken(hatCol, 0.75);
    ctx.beginPath();
    ctx.roundRect(-14, -headR - 20, 12, 10, 4);
    ctx.fill();
  } else if (look.hat === "bonnet") {
    ctx.fillStyle = hatCol;
    ctx.beginPath();
    ctx.arc(0, -16, headR + 18, Math.PI * 0.92, Math.PI * 2.08);
    ctx.lineWidth = 14;
    ctx.strokeStyle = lighten(hatCol, 0.3);
    ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (look.hat === "tophat" && look.gender !== "female") {
    ctx.fillStyle = "#2b2a33";
    ctx.beginPath();
    ctx.ellipse(0, -34, headR + 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-headR * 0.72, -headR - 62, headR * 1.44, 62, [8, 8, 2, 2]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = look.accent;
    ctx.fillRect(-headR * 0.72, -48, headR * 1.44, 12);
  }
  ctx.restore();
}

export function drawCharacter(ctx: CanvasRenderingContext2D, look: CharacterLook, pose: PoseInput) {
  ctx.clearRect(0, 0, CW, CH);
  ctx.save();

  const { expr, prop, t, facing = 1, talking = false, mouthAmp = 0, blinkPhase = 0 } = pose;
  const rain = !!pose.rain;
  const baseAction = pose.action;
  const action: ActionId =
    baseAction === "run_urgent" ? "run" :
    baseAction === "sit_chair_or_bench" ? "sit" :
    baseAction === "sit_wall_slump" ? "sit" :
    baseAction === "handover_prop" ? "handover" :
    baseAction === "cry_kneel_or_hunch" ? "kneel" :
    baseAction === "walk_stairs" ? "walk" :
    baseAction;
  const blink = ((t + blinkPhase) % 3.9) > 3.74;

  // Build proportions (softer storybook roundness, NOT blocky, NOT sticks!)
  const isKid = look.build === "kid";
  const isStout = look.build === "stout";
  const sc = isKid ? 0.79 : look.build === "elder" ? 0.96 : 1.0;
  const torsoW = isStout ? 136 : 108;
  const torsoH = isKid ? 128 : 158;
  const headR = isKid ? 84 : 76;

  // Motion choreography
  let bobY = Math.sin(t * 2.2) * 3.5;
  let tilt = 0;
  let squashX = 1;
  let squashY = 1;
  let hipDrop = 0;
  let motionPhase = 0;
  let shiftX = 0;
  let legL = { kneeX: -28, kneeY: 60, footX: -32, footY: 122, ang: -0.05 };
  let legR = { kneeX: 28, kneeY: 60, footX: 32, footY: 122, ang: 0.05 };
  let armL = { elbX: -torsoW * 0.62, elbY: -torsoH * 0.35, handX: -torsoW * 0.56, handY: 14 };
  let armR = { elbX: torsoW * 0.62, elbY: -torsoH * 0.35, handX: torsoW * 0.58, handY: 14 };

  if (action === "walk") {
    // Front-view stride: weight rocks over the planted boot while the other steps out and lands.
    const ph = t * (baseAction === "walk_stairs" ? 7.6 : 6.4);
    motionPhase = ph;
    const sw = Math.sin(ph);
    const liftL = Math.max(0, sw);
    const liftR = Math.max(0, -sw);
    shiftX = sw * 8;
    bobY = -Math.max(liftL, liftR) * (baseAction === "walk_stairs" ? 15 : 7);
    tilt = sw * 0.035;
    legL = {
      kneeX: -28 - liftL * 14,
      kneeY: 60 - liftL * 16,
      footX: -30 - liftL * 22,
      footY: 122 - bobY - liftL * 34,
      ang: -0.05 - liftL * 0.3,
    };
    legR = {
      kneeX: 28 + liftR * 14,
      kneeY: 60 - liftR * 16,
      footX: 30 + liftR * 22,
      footY: 122 - bobY - liftR * 34,
      ang: 0.05 + liftR * 0.3,
    };
    armL = {
      elbX: -torsoW * 0.66 + sw * 10,
      elbY: -torsoH * 0.34 + sw * 8,
      handX: -torsoW * 0.7 - sw * 4,
      handY: 14 + sw * 36,
    };
    armR = {
      elbX: torsoW * 0.66 - sw * 10,
      elbY: -torsoH * 0.34 - sw * 8,
      handX: torsoW * 0.7 + sw * 4,
      handY: 14 - sw * 36,
    };
  } else if (action === "run") {
    // Front-view run: driving knees kick outward, torso bounces with a forward lean and arms pump to the chest.
    const ph = t * (baseAction === "run_urgent" ? 12.2 : 10.5);
    motionPhase = ph;
    const sw = Math.sin(ph);
    const liftL = Math.max(0, sw);
    const liftR = Math.max(0, -sw);
    const lift = Math.max(liftL, liftR);
    shiftX = sw * 10;
    bobY = -lift * 16 - 2;
    tilt = 0.14 + sw * 0.035;
    squashX = 1.03 - lift * 0.04;
    squashY = 0.97 + lift * 0.05;
    legL = {
      kneeX: -26 - liftL * 18,
      kneeY: 58 - liftL * 32,
      footX: -28 - liftL * 26,
      footY: 122 - bobY - liftL * 56,
      ang: -0.05 - liftL * 0.5,
    };
    legR = {
      kneeX: 26 + liftR * 18,
      kneeY: 58 - liftR * 32,
      footX: 28 + liftR * 26,
      footY: 122 - bobY - liftR * 56,
      ang: 0.05 + liftR * 0.5,
    };
    const armLf = liftR;
    const armRf = liftL;
    armL = {
      elbX: -torsoW * 0.66,
      elbY: -torsoH * 0.36 - armLf * 12,
      handX: -torsoW * 0.56 + armLf * torsoW * 0.36,
      handY: 22 - armLf * torsoH * 0.68,
    };
    armR = {
      elbX: torsoW * 0.66,
      elbY: -torsoH * 0.36 - armRf * 12,
      handX: torsoW * 0.56 - armRf * torsoW * 0.36,
      handY: 22 - armRf * torsoH * 0.68,
    };
  } else if (action === "wave") {
    const w = Math.sin(t * 7.2);
    armR = { elbX: torsoW * 0.68, elbY: -torsoH * 0.72, handX: torsoW * 0.8 + w * 22, handY: -torsoH - 36 + w * 8 };
  } else if (baseAction === "sit_swing") {
    hipDrop = 58;
    bobY = Math.sin(t * 2.4) * 3.5;
    tilt = Math.sin(t * 2.4) * 0.04;
    legL = { kneeX: -38, kneeY: 26, footX: -34, footY: 96, ang: 0.18 };
    legR = { kneeX: 38, kneeY: 26, footX: 34, footY: 96, ang: -0.18 };
    const gripWobble = Math.sin(t * 2.4) * 3;
    armL = { elbX: -torsoW * 0.62, elbY: -torsoH * 0.8, handX: -torsoW * 0.56 + gripWobble, handY: -torsoH * 1.14 };
    armR = { elbX: torsoW * 0.62, elbY: -torsoH * 0.8, handX: torsoW * 0.56 + gripWobble, handY: -torsoH * 1.14 };
  } else if (action === "sit" || baseAction === "cry_sit") {
    hipDrop = 62;
    bobY = baseAction === "cry_sit" ? Math.sin(t * 5.6) * 4.5 : Math.sin(t * 1.8) * 2;
    legL = { kneeX: -36, kneeY: 20, footX: -38, footY: 82, ang: 0.25 };
    legR = { kneeX: 36, kneeY: 20, footX: 38, footY: 82, ang: -0.25 };
    if (baseAction === "cry_sit") {
      tilt = 0.08;
      armL = { elbX: -54, elbY: -44, handX: -20, handY: -4 };
      armR = { elbX: 54, elbY: -44, handX: 20, handY: -4 };
    }
    if (baseAction === "sit_wall_slump") {
      hipDrop = 68;
      tilt = 0.14 + Math.sin(t * 1.4) * 0.015;
      legL = { kneeX: -34, kneeY: 34, footX: -40, footY: 100, ang: 0.15 };
      legR = { kneeX: 34, kneeY: 34, footX: 40, footY: 100, ang: -0.15 };
      armL = { elbX: -torsoW * 0.56, elbY: -torsoH * 0.2, handX: -torsoW * 0.52, handY: 34 };
      armR = { elbX: torsoW * 0.56, elbY: -torsoH * 0.2, handX: torsoW * 0.52, handY: 34 };
    }
  } else if (action === "kneel") {
    hipDrop = 50;
    legL = { kneeX: -30, kneeY: 56, footX: -62, footY: 70, ang: -0.3 };
    legR = { kneeX: 34, kneeY: 26, footX: 36, footY: 82, ang: 0.1 };
    if (baseAction === "cry_kneel_or_hunch") {
      tilt = 0.28 + Math.sin(t * 5.2) * 0.03;
      armL = { elbX: -torsoW * 0.55, elbY: -torsoH * 0.62, handX: -18, handY: -torsoH * 0.86 };
      armR = { elbX: torsoW * 0.55, elbY: -torsoH * 0.62, handX: 18, handY: -torsoH * 0.86 };
    }
  } else if (baseAction === "lie_side_by_side") {
    hipDrop = 6;
    tilt = 1.28;
    shiftX = 74;
    legL = { kneeX: -22, kneeY: 58, footX: -28, footY: 120, ang: -0.08 };
    legR = { kneeX: 20, kneeY: 68, footX: 26, footY: 124, ang: 0.08 };
    armL = { elbX: -torsoW * 0.5, elbY: -torsoH * 0.45, handX: -torsoW * 0.42, handY: -torsoH * 0.2 };
    armR = { elbX: torsoW * 0.55, elbY: -torsoH * 0.3, handX: torsoW * 0.7, handY: -torsoH * 0.22 };
  } else if (baseAction === "hug_embrace") {
    const sway = Math.sin(t * 1.8) * 3;
    tilt = 0.1 + Math.sin(t * 1.8) * 0.018;
    armL = { elbX: -torsoW * 0.45, elbY: -torsoH * 0.48, handX: torsoW * 0.5 + sway, handY: -torsoH * 0.34 };
    armR = { elbX: torsoW * 0.45, elbY: -torsoH * 0.5, handX: -torsoW * 0.48 + sway, handY: -torsoH * 0.3 };
  } else if (baseAction === "hand_hold") {
    const reach = Math.sin(t * 2.1) * 4;
    tilt = 0.03;
    armR = { elbX: torsoW * 0.62, elbY: -torsoH * 0.36, handX: torsoW * 1.18 + reach, handY: -torsoH * 0.28 };
    armL = { elbX: -torsoW * 0.6, elbY: -torsoH * 0.28, handX: -torsoW * 0.58, handY: 18 };
  } else if (baseAction === "lean_comfort_or_kiss") {
    tilt = 0.2 + Math.sin(t * 1.6) * 0.02;
    const pat = Math.sin(t * 2.2) * 5;
    armL = { elbX: torsoW * 0.35, elbY: -torsoH * 0.72, handX: torsoW * 0.82, handY: -torsoH * 0.76 + pat };
    armR = { elbX: torsoW * 0.5, elbY: -torsoH * 0.32, handX: torsoW * 0.64, handY: -torsoH * 0.24 };
  } else if (baseAction === "push_door_open") {
    const push = Math.sin(t * 1.8) * 6;
    tilt = 0.12;
    armR = { elbX: torsoW * 0.64, elbY: -torsoH * 0.68, handX: torsoW * 0.98 + push, handY: -torsoH * 0.66 };
    legR = { kneeX: 34, kneeY: 64, footX: 46, footY: 128, ang: 0.05 };
  } else if (baseAction === "polish_prop") {
    const rub = Math.sin(t * 7.5) * 10;
    const rubY = Math.cos(t * 7.5) * 8;
    tilt = 0.06;
    armR = { elbX: torsoW * 0.56, elbY: -torsoH * 0.42, handX: torsoW * 0.44, handY: -torsoH * 0.36 };
    armL = { elbX: -torsoW * 0.5, elbY: -torsoH * 0.44, handX: -torsoW * 0.04 + rub, handY: -torsoH * 0.38 + rubY };
  } else if (baseAction === "open_prop") {
    const tug = Math.sin(t * 4.2) * 4;
    tilt = 0.04;
    armR = { elbX: torsoW * 0.5, elbY: -torsoH * 0.46, handX: torsoW * 0.26 + tug, handY: -torsoH * 0.4 };
    armL = { elbX: -torsoW * 0.5, elbY: -torsoH * 0.46, handX: -torsoW * 0.26 - tug, handY: -torsoH * 0.4 };
  } else if (action === "handover") {
    const pulse = Math.sin(t * 2.5) * 4;
    tilt = 0.08;
    armR = { elbX: torsoW * 0.68, elbY: -torsoH * 0.56, handX: torsoW * 1.06 + pulse, handY: -torsoH * 0.58 };
  } else if (action === "hold_up") {
    armR = { elbX: torsoW * 0.66, elbY: -torsoH * 0.85, handX: torsoW * 0.78, handY: -torsoH - 54 };
  } else if (action === "shiver") {
    const jit = Math.sin(t * 36) * 3.5;
    bobY = jit * 0.4;
    tilt = 0.02 + jit * 0.008;
    armL = { elbX: -56 + jit, elbY: -torsoH * 0.48, handX: 22 + jit, handY: -torsoH * 0.4 };
    armR = { elbX: 56 + jit, elbY: -torsoH * 0.48, handX: -22 + jit, handY: -torsoH * 0.4 };
  } else if (action === "cheer") {
    const hop = Math.abs(Math.sin(t * 6.5));
    bobY = -hop * 22;
    squashY = 0.94 + hop * 0.11;
    squashX = 1.06 - hop * 0.08;
    armL = { elbX: -torsoW * 0.72, elbY: -torsoH * 0.9, handX: -torsoW * 0.82, handY: -torsoH - 58 };
    armR = { elbX: torsoW * 0.72, elbY: -torsoH * 0.9, handX: torsoW * 0.82, handY: -torsoH - 58 };
  }

  // If holding umbrella, lift right arm nicely so red canopy sits above head (heavier slow sway in rain)!
  if (prop === "umbrella" && action !== "handover") {
    const heavy = rain ? 4 + Math.sin(t * 1.5) * 2.5 : 0;
    armR = { elbX: torsoW * 0.64, elbY: -torsoH * 0.98 + heavy * 0.4, handX: torsoW * 0.6, handY: -torsoH * 1.48 + heavy };
  } else if (prop && (action === "idle" || action === "walk" || action === "run")) {
    armR = { elbX: torsoW * 0.62, elbY: -torsoH * 0.45, handX: torsoW * 0.72, handY: -torsoH * 0.48 };
  }

  // Origin: bottom center of boots sits neatly at y = 594
  const groundY = 590;
  ctx.translate(CW / 2 + shiftX, groundY);
  ctx.scale(facing * sc * squashX, sc * squashY);
  ctx.translate(0, -124 + bobY + hipDrop);
  ctx.rotate(tilt);

  const ink = "#231a18";
  const legColor = look.outfit === "dress" ? darken(look.pants, 1.05) : look.pants;

  // 1) Legs + boots
  drawLimb(ctx, -24, 0, legL.kneeX, legL.kneeY, legL.footX, legL.footY, 24, 20, legColor, ink);
  drawLimb(ctx, 24, 0, legR.kneeX, legR.kneeY, legR.footX, legR.footY, 24, 20, legColor, ink);
  drawBoot(ctx, legL.footX, legL.footY, legL.ang, look.boots, 1.0);
  drawBoot(ctx, legR.footX, legR.footY, legR.ang, look.boots, 1.0);

  // Swing ropes pass through both gripping hands for a grounded seated contact pose.
  if (baseAction === "sit_swing") {
    ctx.strokeStyle = "#3b2c1d";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    for (const rx of [-torsoW * 0.56, torsoW * 0.56]) {
      ctx.beginPath();
      ctx.moveTo(rx, -torsoH * 1.14);
      ctx.lineTo(rx + 6, -torsoH - headR * 2.1);
      ctx.stroke();
    }
  }

  // 2) Flowing coat-tail / scarf tail behind torso (rain: cloth.mass *= 3, hangs heavier and slower)
  if (look.scarfTail) {
    const mass = rain ? 3 : 1;
    const scarfSpeed = (action === "run" ? 10.5 : action === "walk" ? 6.8 : 3.4) / mass;
    const sway = Math.sin(t * scarfSpeed) * ((action === "run" ? 22 : 16) / (1 + (mass - 1) * 0.35)) + (action === "run" ? -34 : 0) + (rain ? -6 : 0);
    ctx.fillStyle = look.scarf || look.accent;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-22, -torsoH + 14);
    ctx.quadraticCurveTo(-torsoW * 0.78 + sway * 0.5, -torsoH * 0.65, -torsoW * 0.92 + sway, -torsoH * 0.14);
    ctx.lineTo(-torsoW * 0.7 + sway, -torsoH * 0.08);
    ctx.quadraticCurveTo(-torsoW * 0.52 + sway * 0.4, -torsoH * 0.52, -6, -torsoH + 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3) Back arm
  drawLimb(ctx, -torsoW * 0.42, -torsoH + 28, armL.elbX, armL.elbY, armL.handX, armL.handY, 23, 18, darken(look.coat, 0.9), ink);
  drawHand(ctx, armL.handX, armL.handY, look.skin, 1.0);

  // 4) Painted rounded storybook torso (coat, sweater, dress, apron, cape, or vest)
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  const gTorso = ctx.createLinearGradient(-torsoW / 2, -torsoH, torsoW / 2, 0);
  gTorso.addColorStop(0, lighten(look.coat, 0.18));
  gTorso.addColorStop(0.6, look.coat);
  gTorso.addColorStop(1, darken(look.coat, 0.76));
  ctx.fillStyle = gTorso;

  if (look.outfit === "dress") {
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.36, -torsoH + 8);
    ctx.quadraticCurveTo(0, -torsoH - 6, torsoW * 0.36, -torsoH + 8);
    ctx.quadraticCurveTo(torsoW * 0.62, -torsoH * 0.38, torsoW * 0.74, 42);
    ctx.quadraticCurveTo(0, 56, -torsoW * 0.74, 42);
    ctx.quadraticCurveTo(-torsoW * 0.62, -torsoH * 0.38, -torsoW * 0.36, -torsoH + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Painted hem trim
    ctx.strokeStyle = look.accent;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.68, 32);
    ctx.quadraticCurveTo(0, 44, torsoW * 0.68, 32);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.roundRect(-torsoW * 0.5, -torsoH, torsoW, torsoH + 22, [42, 42, 28, 28]);
    ctx.fill();
    ctx.stroke();

    if (look.outfit === "apron") {
      ctx.fillStyle = "#f2e8d5";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.roundRect(-torsoW * 0.3, -torsoH * 0.68, torsoW * 0.6, torsoH * 0.78, [8, 8, 18, 18]);
      ctx.fill();
      ctx.stroke();
    } else if (look.outfit === "cape") {
      ctx.fillStyle = darken(look.accent, 0.85);
      ctx.beginPath();
      ctx.moveTo(-torsoW * 0.45, -torsoH + 10);
      ctx.quadraticCurveTo(0, -torsoH - 4, torsoW * 0.45, -torsoH + 10);
      ctx.lineTo(torsoW * 0.68, -torsoH * 0.25);
      ctx.quadraticCurveTo(0, -torsoH * 0.05, -torsoW * 0.68, -torsoH * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Center coat lapel + brass buttons
    ctx.strokeStyle = darken(look.coat, 0.62);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -torsoH + 14);
    ctx.lineTo(0, 12);
    ctx.stroke();

    const btnCol = look.buttons || look.accent;
    ctx.fillStyle = btnCol;
    for (let bi = 0; bi < 3; bi++) {
      ctx.beginPath();
      ctx.arc(10, -torsoH + 46 + bi * 32, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Belt / sash
    ctx.fillStyle = look.accent;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.roundRect(-torsoW * 0.51, -24, torsoW * 1.02, 20, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e8c468";
    ctx.fillRect(-11, -22, 22, 16);
    ctx.strokeRect(-11, -22, 22, 16);
  }

  // Cozy knit scarf / collar wrap at neck
  ctx.fillStyle = look.scarf || look.accent;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.roundRect(-torsoW * 0.4, -torsoH - 12, torsoW * 0.8, 30, 15);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 5) Head + painted hair + hat + face
  ctx.save();
  const headY = -torsoH - headR + 2;
  const headBob = motionPhase ? Math.sin(motionPhase * 2) * 1.5 : Math.sin(t * 2.2 + 0.6) * 2.2;
  ctx.translate(0, headY + headBob);
  if (action === "look_back") ctx.scale(-0.96, 1);

  drawHairBack(ctx, look, headR);

  // Soft ears
  ctx.fillStyle = darken(look.skin, 0.94);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.2;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * (headR - 2), 4, 13, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Rounded painted head with soft directional shading
  const gHead = ctx.createRadialGradient(-headR * 0.28, -headR * 0.3, 10, 0, 0, headR * 1.15);
  gHead.addColorStop(0, lighten(look.skin, 0.22));
  gHead.addColorStop(0.75, look.skin);
  gHead.addColorStop(1, darken(look.skin, 0.84));
  ctx.fillStyle = gHead;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, headR + 4, headR - 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  drawFace(ctx, expr, blink, talking, look, t, mouthAmp);
  drawHatAndHairFront(ctx, look, headR, t);
  ctx.restore();

  // 6) Front arm + hand + attached story prop
  drawLimb(ctx, torsoW * 0.42, -torsoH + 28, armR.elbX, armR.elbY, armR.handX, armR.handY, 24, 19, look.coat, ink);
  drawHand(ctx, armR.handX, armR.handY, look.skin, 1.0);
  if (prop) {
    drawProp(ctx, prop, armR.handX + (facing >= 0 ? 4 : -4), armR.handY, t, prop === "umbrella" ? 0.95 : 1.08, true, rain);
  }

  ctx.restore();
}

export class CharacterRig {
  readonly group: THREE.Group;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly plane: THREE.Mesh;
  readonly shadowBlob: THREE.Mesh;
  readonly caster: THREE.Mesh;
  look: CharacterLook;
  blinkPhase: number;
  private lastKey = "";

  constructor(look: CharacterLook, tex: TextureLibrary, blinkPhase = 0) {
    this.look = look;
    this.blinkPhase = blinkPhase;
    this.group = new THREE.Group();

    this.canvas = document.createElement("canvas");
    this.canvas.width = CW;
    this.canvas.height = CH;
    this.ctx = this.canvas.getContext("2d")!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    // Height ~2.15m in 3D world space, grounded neatly at y=0
    const planeW = 1.9;
    const planeH = 2.38;
    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH), mat);
    this.plane.position.y = planeH * 0.5 - 0.14;
    this.group.add(this.plane);

    // Real soft grounded contact shadow directly under boots
    const sbMat = new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.shadowBlob = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.72), sbMat);
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.025;
    this.group.add(this.shadowBlob);

    // Invisible directional shadow caster capsule so characters cast real shadows on wood/grass/snow!
    const castMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.caster = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 4, 8), castMat);
    this.caster.position.y = 0.88;
    this.caster.castShadow = true;
    this.group.add(this.caster);
  }

  setLook(look: CharacterLook) {
    this.look = look;
    this.lastKey = "";
  }

  update(pose: PoseInput, camera: THREE.Camera) {
    // Billboard horizontally only (characters stay planted upright inside 3D perspective!)
    const dx = camera.position.x - this.group.position.x;
    const dz = camera.position.z - this.group.position.z;
    this.plane.rotation.y = Math.atan2(dx, dz);

    // Quantize to ~30fps key to avoid redundant redraws on paused frames
    const qT = Math.round(pose.t * 30) / 30;
    const ampQ = Math.round((pose.mouthAmp || 0) * 8);
    const key = `${this.look.name}|${pose.action}|${pose.expr}|${pose.prop}|${pose.facing}|${pose.talking}|${ampQ}|${pose.rain ? 1 : 0}|${qT}`;
    if (key !== this.lastKey) {
      drawCharacter(this.ctx, this.look, { ...pose, t: qT, blinkPhase: this.blinkPhase });
      this.texture.needsUpdate = true;
      this.lastKey = key;
    }

    // Gentle tint sync with mood lighting
    if (pose.lightTint) {
      (this.plane.material as THREE.MeshBasicMaterial).color.set(pose.lightTint);
    } else {
      (this.plane.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
    }
  }
}
