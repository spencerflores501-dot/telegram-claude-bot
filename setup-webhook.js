#!/usr/bin/env node
// Run this once after deploying to register your webhook URL with Telegram:
//   node setup-webhook.js https://your-app.railway.app

import dotenv from "dotenv";
dotenv.config();

const token = process.env.TELEGRAM_TOKEN;
const url = process.argv[2];

if (!token || !url) {
  console.error("Usage: node setup-webhook.js <your-deployed-url>");
  console.error("Example: node setup-webhook.js https://mybot.railway.app");
  process.exit(1);
}

const webhookUrl = `${url}/webhook`;

const res = await fetch(
  `https://api.telegram.org/bot${token}/setWebhook?url=${encodeURIComponent(webhookUrl)}`
);
const data = await res.json();

if (data.ok) {
  console.log(`✅ Webhook set successfully to: ${webhookUrl}`);
} else {
  console.error("❌ Failed to set webhook:", data.description);
}
