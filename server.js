// Pobitro Poth - Gemini AI backend
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();

app.use(cors());
app.use(express.json({ limit: "32kb" }));

const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-4-live";

app.get("/", (_req, res) => {
  res.json({
    service: "Pobitro Poth Gemini Backend",
    status: "online",
    health: "/health",
    assistant_api: "POST /api/islamic-assistance",
    live_token_api: "POST /api/live-token"
  });
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "pobitro-poth-ai",
    gemini_api_key_configured: Boolean(API_KEY),
    model: MODEL,
    live_model: LIVE_MODEL
  });
});

app.post("/api/live-token", async (_req, res) => {
  try {
    if (!API_KEY) {
      return res.status(503).json({ error: "Server API key is not configured." });
    }

    const ai = new GoogleGenAI({ apiKey: API_KEY, httpOptions: { apiVersion: "v1alpha" } });
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        liveConnectConstraints: {
          model: LIVE_MODEL,
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } } },
            systemInstruction: "You are the respectful Islamic assistant inside Pobitro Poth. Have a natural, friendly real-time voice conversation. Respond in Assamese when the user speaks Assamese, and otherwise use the user's language. Keep answers clear and concise. Never invent Quran verses, hadith, sources, gradings, fatwas, or religious rulings. If uncertain, say so and recommend checking with a qualified scholar. Do not claim to be a mufti or scholar."
          }
        }
      }
    });

    return res.json({ token: token.name });
  } catch (error) {
    console.error("Gemini Live token error:", error?.message || error);
    return res.status(502).json({
      error: error?.message || "Could not create a Gemini Live session token."
    });
  }
});

app.post("/api/islamic-assistance", async (req, res) => {
  try {
    if (!API_KEY) {
      return res.status(503).json({
        error: "Server API key is not configured."
      });
    }

    const message = String(req.body?.message || "").trim();
    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-6)
      : [];

    if (!message || message.length > 4000) {
      return res.status(400).json({
        error: "Please send a question (maximum 4000 characters)."
      });
    }

    const contents = history
      .filter(item =>
        item &&
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      )
      .map(item => ({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: item.content.slice(0, 4000) }]
      }));

    const last = contents[contents.length - 1];

    if (
      !last ||
      last.role !== "user" ||
      last.parts?.[0]?.text !== message
    ) {
      contents.push({
        role: "user",
        parts: [{ text: message }]
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are AI Islamic Assistance inside the Pobitro Poth app. Reply in the same language as the user's question and support many languages. Be respectful, clear, and answer directly in a concise way unless the user asks for detail. Never invent Quran verses, hadith, sources, gradings, fatwas, or religious rulings. Give references only when confident they are accurate. If uncertain, say so and recommend checking with a qualified scholar. Do not claim to be a mufti or scholar."
            }]
          },
          contents,
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 650
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", data);
      return res.status(502).json({
        error: data?.error?.message || "AI service request failed."
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "AI returned an empty response."
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error("Server error:", error);
    return res.status(500).json({
      error: "Unexpected server error."
    });
  }
});

const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`Pobitro Poth Gemini backend listening on ${port}`);
});
