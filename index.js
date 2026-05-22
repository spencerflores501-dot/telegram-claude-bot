import express from "express";
import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const TELEGRAM_API = `https://api.telegram.org/bot${TELEGRAM_TOKEN}`;
const GEMINI_API = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

// Conversation history per chat (in-memory)
const conversations = {};

// ── Telegram helpers ──────────────────────────────────────────────────────────

async function sendMessage(chatId, text) {
  await fetch(`${TELEGRAM_API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

async function sendTyping(chatId) {
  await fetch(`${TELEGRAM_API}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  });
}

async function getFileUrl(fileId) {
  const res = await fetch(`${TELEGRAM_API}/getFile?file_id=${fileId}`);
  const data = await res.json();
  return `https://api.telegram.org/file/bot${TELEGRAM_TOKEN}/${data.result.file_path}`;
}

async function downloadImageAsBase64(url) {
  const res = await fetch(url);
  const buffer = await res.buffer();
  return buffer.toString("base64");
}

// ── Gemini API call ───────────────────────────────────────────────────────────

async function askGemini(chatId, newParts) {
  if (!conversations[chatId]) conversations[chatId] = [];

  // Add new user turn
  conversations[chatId].push({ role: "user", parts: newParts });

  // Keep last 20 turns
  if (conversations[chatId].length > 20) {
    conversations[chatId] = conversations[chatId].slice(-20);
  }

  const response = await fetch(GEMINI_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: "You are a helpful assistant inside a Telegram bot. Be concise and friendly. Use plain text only — no markdown." }]
      },
      contents: conversations[chatId],
    }),
  });

  const data = await response.json();

  if (data.error) throw new Error(data.error.message);

  const reply = data.candidates[0].content.parts[0].text;

  // Save assistant reply
  conversations[chatId].push({ role: "model", parts: [{ text: reply }] });

  return reply;
}

// ── Webhook handler ───────────────────────────────────────────────────────────

app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Acknowledge immediately

  const message = req.body.message;
  if (!message) return;

  const chatId = message.chat.id;

  try {
    await sendTyping(chatId);

    let parts;

    // Handle photo
    if (message.photo) {
      const largestPhoto = message.photo[message.photo.length - 1];
      const fileUrl = await getFileUrl(largestPhoto.file_id);
      const base64 = await downloadImageAsBase64(fileUrl);

      parts = [
        { text: message.caption || "What do you see in this image?" },
        { inline_data: { mime_type: "image/jpeg", data: base64 } },
      ];
    }
    // Handle text
    else if (message.text) {
      if (message.text === "/start") {
        await sendMessage(chatId, "👋 Hello! I'm powered by Gemini. Send me a message or a photo!");
        return;
      }
      if (message.text === "/reset") {
        conversations[chatId] = [];
        await sendMessage(chatId, "🔄 Conversation cleared! Starting fresh.");
        return;
      }

      parts = [{ text: message.text }];
    } else {
      await sendMessage(chatId, "Sorry, I can only handle text and images.");
      return;
    }

    const reply = await askGemini(chatId, parts);
    await sendMessage(chatId, reply);

  } catch (err) {
    console.error("Error:", err.message);
    await sendMessage(chatId, "⚠️ Something went wrong. Please try again.");
  }
});

// Health check
app.get("/", (req, res) => res.send("Bot is running ✅"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
