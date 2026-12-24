#!/usr/bin/env node
/**
 * Lantern Story Studio — Puppeteer + SwiftShader + FFmpeg Renderer
 * Supports:
 *   1) Full shard video render:
 *      node render.mjs --dist ../../studio/dist --timings work/timings.json --shard 0 --shards 20 --out shards/part_00.mp4
 *   2) Fast 16-shot 4-world visual proof:
 *      node render.mjs --dist ../../studio/dist --preview-dir preview_out
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function startServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const clean = (req.url || "/").split("?")[0];
      const filePath = path.join(rootDir, clean === "/" ? "index.html" : clean);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function buildPreviewShowcase() {
  const cast = {
    hero: {
      name: "Owen", gender: "male", build: "adult", outfit: "coat", hat: "flatcap",
      skin: "#ecc8aa", hair: "#4a2e1e", coat: "#2c4c7e", accent: "#d49b3c", pants: "#2a2f3d", boots: "#221814",
      cap: "#1f375e", scarf: "#c94238", scarfTail: true, buttons: "#e8c86a",
    },
    partner: {
      name: "Mara", gender: "female", build: "adult", outfit: "dress", hat: "braids",
      skin: "#f4d2b4", hair: "#6b3d24", coat: "#9c4640", accent: "#f0dfc0", pants: "#3d342c", boots: "#36251c",
      scarf: "#e8b85c", scarfTail: true, freckles: true,
    },
    third: {
      name: "Toby", gender: "male", build: "kid", outfit: "sweater", hat: "knit_hat",
      skin: "#f4d2b4", hair: "#8c562c", coat: "#3e6259", accent: "#e8b85c", pants: "#2d3533", boots: "#221814",
      cap: "#c94238", scarf: "#e8b85c",
    },
  };
  const base = {
    idx: 0, act: 1, who: "duo", actor: "hero", hero_action: "idle", partner_action: "idle",
    hero_prop: null, partner_prop: null, third_prop: null, third_action: "idle",
    hero_expr: "soft_smile", partner_expr: "smile", third_expr: "grin",
    mood: "warm", rain: false, thunder: false, sfx: null, start: 0, spoken_end: 5, end: 6, a: 0, b: 180,
  };
  const shots = [
    { name: "01_bridge_morning", world: "bridge_town", light: "morning", weather: "clear", scene: "bridge_wide", hero_prop: "lantern", partner_prop: "flower", text: "Morning bridge" },
    { name: "02_bridge_duo_rain", world: "bridge_town", light: "storm", weather: "rain", rain: true, scene: "duo_bridge", hero_prop: "umbrella", partner_prop: "book", hero_expr: "determined", partner_expr: "relief", text: "Red umbrella storm" },
    { name: "03_bridge_run", world: "bridge_town", light: "storm", weather: "rain", rain: true, scene: "bridge_run", hero_action: "run", hero_prop: "lantern", hero_expr: "shock", text: "Running in rain" },
    { name: "04_bridge_swing", world: "bridge_town", light: "golden", weather: "petals", scene: "swing_park", hero_expr: "laugh", partner_expr: "laugh", text: "Park swing petals" },
    { name: "05_bridge_alone", world: "bridge_town", light: "dusk", weather: "fog", scene: "partner_alone", partner_prop: "letter", partner_expr: "cry", text: "Mara alone" },
    { name: "06_bridge_balcony", world: "bridge_town", light: "dusk", weather: "clear", scene: "tower_balcony", actor: "hero", hero_prop: "key", hero_expr: "soft_smile", text: "Tower balcony" },
    { name: "07_bridge_river", world: "bridge_town", light: "golden", weather: "clear", scene: "river_view", hero_prop: "paper_boat", partner_prop: "paper_boat", text: "River paper boats" },
    { name: "08_bridge_sunrise", world: "bridge_town", light: "sunrise", weather: "clear", scene: "sunrise_wide", hero_prop: "lantern", partner_prop: "gift_box", text: "Sunrise finale" },
    { name: "09_forest_wide", world: "forest_trail", light: "morning", weather: "leaves", scene: "forest_wide", hero_prop: "basket", partner_prop: "flower", text: "Forest autumn leaves" },
    { name: "10_forest_walk", world: "forest_trail", light: "golden", weather: "clear", scene: "forest_walk", hero_action: "walk", partner_action: "walk", hero_prop: "book", text: "Forest walk cycle" },
    { name: "11_forest_pond", world: "forest_trail", light: "day", weather: "petals", scene: "forest_pond", hero_prop: "paper_boat", partner_prop: "teacup", text: "Forest pond" },
    { name: "12_forest_log", world: "forest_trail", light: "golden", weather: "leaves", scene: "forest_log", hero_expr: "smile", partner_expr: "soft_smile", hero_prop: "bread", text: "Sitting on mossy log" },
    { name: "13_room_wide", world: "cozy_room", light: "dusk", weather: "rain", rain: true, scene: "room_wide", hero_prop: "teacup", partner_prop: "letter", text: "Cozy cottage room" },
    { name: "14_room_hearth", world: "cozy_room", light: "storm", weather: "snow", scene: "hearth_side", hero_action: "shiver", partner_action: "wave", hero_prop: "teacup", text: "Fireplace hearth" },
    { name: "15_harbor_snow", world: "harbor_street", light: "snowy", weather: "snow", scene: "harbor_wide", hero_prop: "lantern", partner_prop: "bread", text: "Snowy harbor lane" },
    { name: "16_harbor_pier", world: "harbor_street", light: "golden", weather: "clear", scene: "pier_boat", hero_action: "handover", hero_prop: "gift_box", partner_expr: "shock", text: "Pier boat & lighthouse" },
  ];
  const words = [];
  shots.forEach((s, i) => {
    const toks = s.text.split(/\s+/).filter(Boolean);
    const span = 0.62 / Math.max(1, toks.length);
    toks.forEach((w, k) => words.push({ w, t0: i + 0.08 + k * span, t1: i + 0.08 + (k + 1) * span + 0.02, seg: i }));
  });
  return {
    timings: {
      id: "preview_showcase", title: "Lantern Story Studio", kicker: "4 WORLDS PROOF",
      premise: "Showcase of all 4 textured worlds, storybook characters, plants, shadows & props.",
      cast, fps: 30, duration: 16, total_frames: 480,
      segments: shots.map((s, i) => ({ ...base, ...s, id: `p${i + 1}`, idx: i, start: i, end: i + 1 })),
      words,
    },
    shots: shots.map((s, i) => ({ ...base, ...s, id: `p${i + 1}`, idx: i })),
  };
}

async function run() {
  const distDir = path.resolve(arg("dist", "../../studio/dist"));
  const previewDir = arg("preview-dir", "");
  const timingsPath = arg("timings", "");
  const shard = parseInt(arg("shard", "0"), 10);
  const shards = parseInt(arg("shards", "20"), 10);
  const outMp4 = arg("out", "");
  const qaOut = arg("qa-out", "");

  const { server, url } = await startServer(distDir);
  const browser = await puppeteer.launch({
    headless: "new",
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--disable-gpu-sandbox",
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    page.on("console", (m) => {
      if (m.type() === "error") console.error("[BROWSER ERROR]", m.text());
    });
    page.on("pageerror", (e) => console.error("[PAGE ERROR]", e.stack || e.message));

    await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__studio && window.__studio.ready), { timeout: 30000 });

    if (previewDir) {
      fs.mkdirSync(previewDir, { recursive: true });
      const { timings, shots } = buildPreviewShowcase();
      await page.evaluate((t) => window.__studio.init(t), timings);
      const framing = await page.evaluate(() => window.__studio.framingReport());
      fs.writeFileSync(path.join(previewDir, "framing_qa.json"), JSON.stringify(framing, null, 2));
      console.log(`PREVIEW FRAMING QA: ${(framing.violations || []).length} violations / ${framing.shots_checked} samples, occluders hidden=${framing.occluders_hidden}`);
      for (let i = 0; i < shots.length; i++) {
        const s = shots[i];
        const t0 = Date.now();
        const seg = { ...s, start: i, end: i + 1 };
        const dataUrl = await page.evaluate((seg2, idx) => {
          window.__studio.renderStill(seg2, 0.45, seg2.start + 0.45, true);
          return document.getElementById("out").toDataURL("image/jpeg", 0.92);
        }, seg, i);
        const buf = Buffer.from(dataUrl.split(",")[1], "base64");
        fs.writeFileSync(path.join(previewDir, `${s.name}.jpg`), buf);
        console.log(`[Preview ${i + 1}/16] ${s.name}.jpg (${Date.now() - t0}ms)`);
      }
      // Build 4x4 contact sheet via ffmpeg (explicitly removing any old sheet first)
      const sheetPath = path.join(previewDir, "contact_sheet.jpg");
      if (fs.existsSync(sheetPath)) fs.unlinkSync(sheetPath);
      const pattern = path.join(previewDir, "[0-9][0-9]_*.jpg");
      await new Promise((resolve, reject) => {
        const ff = spawn("ffmpeg", [
          "-y", "-v", "error", "-pattern_type", "glob", "-i", pattern,
          "-vf", "scale=270:480,tile=4x4:padding=4:margin=4",
          "-frames:v", "1", sheetPath,
        ]);
        ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg sheet exited ${code}`))));
      });
      console.log(`PREVIEW DONE -> ${sheetPath}`);
      return;
    }

    if (!timingsPath || !outMp4) {
      throw new Error("Provide either --preview-dir or (--timings and --out)");
    }
    const timings = JSON.parse(fs.readFileSync(timingsPath, "utf-8"));
    const fps = timings.fps || 30;
    const total = timings.total_frames;
    const chunk = Math.ceil(total / shards);
    const start = shard * chunk;
    const end = Math.min(total - 1, start + chunk - 1);
    if (start >= total) {
      console.log(`Shard ${shard}/${shards} empty (total=${total})`);
      return;
    }

    fs.mkdirSync(path.dirname(path.resolve(outMp4)), { recursive: true });
    await page.evaluate((t) => window.__studio.init(t), timings);
    if (qaOut && shard === 0) {
      const report = await page.evaluate(() => window.__studio.framingReport());
      fs.mkdirSync(path.dirname(path.resolve(qaOut)), { recursive: true });
      fs.writeFileSync(qaOut, JSON.stringify(report, null, 2));
      console.log(`FRAMING QA -> ${qaOut} (${(report.violations || []).length} violations / ${report.shots_checked} samples)`);
    }

    const ff = spawn("ffmpeg", [
      "-y", "-v", "error",
      "-f", "image2pipe", "-vcodec", "mjpeg", "-r", String(fps), "-i", "-",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
      "-r", String(fps), outMp4,
    ], { stdio: ["pipe", "inherit", "inherit"] });

    const tStart = Date.now();
    for (let f = start; f <= end; f++) {
      const b64 = await page.evaluate((idx) => {
        window.__studio.renderFrame(idx);
        return document.getElementById("out").toDataURL("image/jpeg", 0.94).split(",")[1];
      }, f);
      const buf = Buffer.from(b64, "base64");
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once("drain", r));
      }
      if ((f - start) % 45 === 0) {
        console.log(`[Shard ${shard}] frame ${f}/${end} (${((Date.now() - tStart) / 1000).toFixed(1)}s)`);
      }
    }
    ff.stdin.end();
    await new Promise((resolve, reject) => {
      ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    });
    console.log(`SHARD ${shard} DONE: ${end - start + 1} frames -> ${outMp4} (${((Date.now() - tStart) / 1000).toFixed(1)}s)`);
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
