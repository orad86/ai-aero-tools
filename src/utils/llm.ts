import { safeFetchBuffer } from "./safe-fetch";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

// Download a remote image and return it as a base64 data URI.
// Uses safeFetch for SSRF protection and size limits.
async function fetchImageAsDataUri(url: string): Promise<string> {
  const { buffer, contentType } = await safeFetchBuffer(url, {
    timeoutMs: 30_000,
    maxResponseBytes: 20 * 1024 * 1024, // 20 MB max for images
    allowPrivateIPs: false,
  });

  const base64 = buffer.toString("base64");

  // Normalize content type for OpenAI compatibility
  let mimeType = contentType.split(";")[0].trim();
  if (mimeType === "image/tiff" || mimeType === "image/tif") {
    mimeType = "image/png";
  }

  return `data:${mimeType};base64,${base64}`;
}

interface CallWeatherModelOptions {
  system: string;
  user: string;
  imageUrl?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export async function callWeatherModel({
  system,
  user,
  imageUrl,
  model = "gpt-4o-mini",
  temperature = 0.3,
  maxTokens = 900,
}: CallWeatherModelOptions): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set in the environment");
  }

  // Build user message content: if imageUrl is provided, download the image,
  // base64-encode it, and send as a data URI for vision analysis.
  // This avoids issues where OpenAI can't fetch certain remote URLs directly.
  let userContent: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;

  if (imageUrl) {
    // A data URI the caller already downloaded is sent as is.
    const dataUri = imageUrl.startsWith("data:image/")
      ? imageUrl
      : await fetchImageAsDataUri(imageUrl);
    userContent = [
      { type: "text", text: user },
      { type: "image_url", image_url: { url: dataUri } },
    ];
  } else {
    userContent = user;
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI API error ${response.status}: ${text}`);
  }

  const json = await response.json();
  const content = json.choices?.[0]?.message?.content;

  if (!content || typeof content !== "string") {
    throw new Error("OpenAI API returned an empty response");
  }

  return content.trim();
}
