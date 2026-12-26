const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export function geminiModel() {
  return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

function textFromResponse(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

async function callModel({ model, system, contents, maxTokens, json }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error("Gemini API key is not configured");
    error.status = 503;
    error.code = "AI_NOT_CONFIGURED";
    throw error;
  }

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: {
      temperature: json ? 0.1 : 0.4,
      maxOutputTokens: maxTokens,
      ...(json ? { responseMimeType: "application/json" } : {}),
    },
  };

  const response = await fetch(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.error?.message || `Gemini request failed (${response.status})`,
    );
    error.status = response.status;
    error.code = "AI_PROVIDER_ERROR";
    throw error;
  }

  return textFromResponse(data);
}

async function generate({ system, contents, maxTokens = 700, json = false }) {
  const primary = geminiModel();
  try {
    return await callModel({ model: primary, system, contents, maxTokens, json });
  } catch (error) {
    // Fallback model when the configured model is not available to this key.
    const fallback = process.env.GEMINI_FALLBACK_MODEL || "gemini-3-flash-preview";
    if (
      fallback &&
      fallback !== primary &&
      (error.status === 404 || error.status === 400)
    ) {
      return callModel({ model: fallback, system, contents, maxTokens, json });
    }
    throw error;
  }
}

export function generateText({ system, messages, maxTokens = 700 }) {
  const contents = messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
  return generate({ system, contents, maxTokens });
}

export function generateJson({ system, prompt, maxTokens = 400 }) {
  return generate({
    system,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    maxTokens,
    json: true,
  });
}
