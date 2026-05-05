#!/usr/bin/env node
/**
 * Vision Bridge — Analyze images via vision-capable LLM
 * Usage: node vision-bridge.js <image-url|file-path> [--prompt "custom prompt"]
 *
 * Providers:
 *   qwen  (default) — 阿里通义千问 VL (bailian.console.aliyun.com)
 *   gemini          — Google Gemini (aistudio.google.com)
 *   openai          — OpenAI-compatible API (GPT-4V, etc.)
 *
 * Set VISION_PROVIDER=qwen|gemini|openai and the corresponding API key.
 */
const fs = require("fs");
const path = require("path");

// ── Config ────────────────────────────────────────────────────────────
const PROVIDER = (process.env.VISION_PROVIDER || "qwen").toLowerCase();
const MODEL = process.env.VISION_MODEL || "";

// Provider presets
const PROVIDERS = {
  qwen: {
    key: process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || "",
    defaultModel: "qwen-vl-max",
    buildUrl: (model) =>
      `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`,
    buildBody: (b64, mime, prompt, model) => ({
      model: model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } },
          ],
        },
      ],
      max_tokens: 4096,
      temperature: 0.2,
    }),
    parseResponse: (json) => {
      const errText = JSON.stringify(json);
      if (json.error?.message) throw new Error(json.error.message);
      return (
        json.choices?.[0]?.message?.content || ""
      );
    },
    keyName: "QWEN_API_KEY 或 DASHSCOPE_API_KEY",
    keyUrl: "https://bailian.console.aliyun.com/",
  },

  gemini: {
    key: process.env.GEMINI_API_KEY || process.env.VISION_API_KEY || "",
    defaultModel: "gemini-2.0-flash",
    buildUrl: (model, key) =>
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    buildBody: (b64, mime, prompt) => ({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mime, data: b64 } },
          ],
        },
      ],
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
    }),
    parseResponse: (json) => {
      if (json.promptFeedback?.blockReason)
        throw new Error(`Blocked: ${json.promptFeedback.blockReason}`);
      return (
        json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("\n") ||
        ""
      );
    },
    keyName: "GEMINI_API_KEY",
    keyUrl: "https://aistudio.google.com/apikey",
  },

  openai: {
    key: process.env.OPENAI_API_KEY || process.env.VISION_API_KEY || "",
    defaultModel: "gpt-4o",
    buildUrl: (model, key) =>
      process.env.OPENAI_BASE_URL
        ? `${process.env.OPENAI_BASE_URL.replace(/\/+$/, "")}/chat/completions`
        : "https://api.openai.com/v1/chat/completions",
    buildBody: (b64, mime, prompt, model) => ({
      model: model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } },
          ],
        },
      ],
      max_tokens: 4096,
      temperature: 0.2,
    }),
    parseResponse: (json) => {
      if (json.error?.message) throw new Error(json.error.message);
      return json.choices?.[0]?.message?.content || "";
    },
    keyName: "OPENAI_API_KEY",
    keyUrl: "https://platform.openai.com/api-keys",
  },
};

const provider = PROVIDERS[PROVIDER];
if (!provider) {
  console.error(
    `[vision-bridge] Unknown provider: ${PROVIDER}. Available: ${Object.keys(PROVIDERS).join(", ")}`
  );
  process.exit(1);
}

const resolvedModel = MODEL || provider.defaultModel;
const API_KEY = provider.key;

const DEFAULT_PROMPT =
  "Analyze this image in detail. Describe: 1) what you see (scene, objects, layout), 2) any visible text (in any language), 3) data, charts, or diagrams, 4) notable details. Return a structured analysis.";

// ── Helpers ───────────────────────────────────────────────────────────
function die(msg) {
  console.error(msg);
  process.exit(1);
}

function isUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

async function download(url, dest) {
  const resp = await fetch(url);
  if (!resp.ok)
    die(`Download failed: HTTP ${resp.status} ${resp.statusText}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf;
}

function detectMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
  };
  return map[ext] || "image/jpeg";
}

// ── Provider-agnostic API call ────────────────────────────────────────
async function analyzeImage(b64, mime, prompt) {
  const url = provider.buildUrl(resolvedModel, API_KEY);
  const body = provider.buildBody(b64, mime, prompt || DEFAULT_PROMPT, resolvedModel);

  const headers = { "Content-Type": "application/json" };
  if (PROVIDER !== "gemini") {
    headers.Authorization = `Bearer ${API_KEY}`;
  }

  const resp = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const err = await resp.text().catch(() => "");
    die(`API error (HTTP ${resp.status}): ${err.slice(0, 500)}`);
  }

  const json = await resp.json();
  return provider.parseResponse(json);
}

// ── Main ──────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const imgArg = args.find((a) => !a.startsWith("--"));
  const promptFlag = args.find((a) => a.startsWith("--prompt="));
  const prompt = promptFlag ? promptFlag.slice("--prompt=".length) : null;

  if (!imgArg) die("Usage: node vision-bridge.js <image-url|file-path> [--prompt=...]");
  if (!API_KEY)
    die(
      `${provider.keyName} not set. Get one at ${provider.keyUrl}\n` +
        (PROVIDER === "qwen"
          ? "国内用户推荐使用 Qwen-VL（阿里通义千问），免费额度充足。"
          : "")
    );

  // Acquire image
  let buf;
  let mime;
  let src;

  if (isUrl(imgArg)) {
    src = imgArg;
    console.error(`[vision-bridge] Downloading: ${imgArg}`);
    const tmp = path.join("/tmp", `vision-bridge-${Date.now()}.img`);
    buf = await download(imgArg, tmp);
    mime = detectMime(tmp);
    fs.unlinkSync(tmp);
  } else {
    src = imgArg;
    if (!fs.existsSync(imgArg)) die(`File not found: ${imgArg}`);
    buf = fs.readFileSync(imgArg);
    mime = detectMime(imgArg);
  }

  console.error(
    `[vision-bridge] ${PROVIDER}/${resolvedModel} analyzing (${(buf.length / 1024).toFixed(0)}KB)...`
  );

  const b64 = buf.toString("base64");
  const analysis = await analyzeImage(b64, mime, prompt);

  // Structured output
  const lines = analysis.split("\n").filter(Boolean);
  const result = {
    provider: PROVIDER,
    model: resolvedModel,
    image: src,
    size_kb: Math.round(buf.length / 1024),
    mime,
    analysis,
    structured: {
      overview: lines.slice(0, 3).join(" "),
      visible_text: lines.filter((l) => /text|字|ocr|read|writing|说|写|文字/i.test(l)).join(" "),
      objects: lines.filter((l) => /object|there is|contains|has |with |shows|depicts|有|包含|显示/i.test(l)).join(" "),
      details: lines.slice(3).join(" "),
    },
  };

  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => die(err.message || String(err)));
