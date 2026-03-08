import { Bot } from "grammy";
import { config } from "./config.js";
import { processUserMessage } from "./agent.js";

// Initialize the grammy bot
export const bot = new Bot(config.TELEGRAM_BOT_TOKEN);

// Global Error Handler
bot.catch((err) => {
    const ctx = err.ctx;
    console.error(`[Grammy] Error while handling update ${ctx.update.update_id}:`);
    console.error(err.error);
});

// Security Middleware: Whitelist Check
bot.use(async (ctx, next) => {
    const userId = ctx.from?.id;
    if (!userId) return; // Ignore updates without user id

    if (!config.TELEGRAM_ALLOWED_USER_IDS.includes(userId)) {
        console.warn(`[Security] Unauthorized access attempt from User ID: ${userId} (@${ctx.from.username})`);
        // Silently ignore unauthorized users to prevent probing or spam replies
        return;
    }

    await next();
});

// Command handlers
bot.command("start", async (ctx) => {
    await ctx.reply("¡Hola! Soy AgentGrave, tu asistente personal de IA. ¿En qué te puedo ayudar hoy?");
});

// Command to clear memory context
bot.command("clear", async (ctx) => {
    const { clearHistory } = await import("./db.js");
    if (ctx.from) {
        clearHistory(ctx.from.id);
        await ctx.reply("🧹 Memoria borrada. ¡Comenzamos una nueva conversación fresca!");
    }
});

// Main message handler
bot.on("message:text", async (ctx) => {
    const userId = ctx.from.id;
    const text = ctx.message.text;

    // Signal to Telegram that the bot is "typing..."
    try {
        await ctx.replyWithChatAction("typing");
    } catch (e) {
        // Ignore minor errors with chat actions
    }

    try {
        // Process text through the Agent loop
        const reply = await processUserMessage(userId, text);

        // Simple length safeguard. Telegram normally restricts messages to 4096 chars.
        // For a basic implementation, we just chunk it roughly or slice.
        // Llama-3 usually gives concise responses if prompted.
        if (reply.length > 4050) {
            await ctx.reply(reply.slice(0, 4050) + "... [Mensaje muy largo, truncado]");
        } else {
            await ctx.reply(reply);
        }

    } catch (error: any) {
        console.error("[Bot] Error processing message:", error);
        await ctx.reply("❌ Ocurrió un error inesperado al procesar tu solicitud.");
    }
});

// Voice and Audio message handler
bot.on(["message:voice", "message:audio"], async (ctx) => {
    const userId = ctx.from.id;
    // Get the file_id depending on whether it's a voice note or an audio file
    const fileId = ctx.message.voice?.file_id || ctx.message.audio?.file_id;

    if (!fileId) {
        await ctx.reply("❌ No pude encontrar el archivo de audio.");
        return;
    }

    try {
        await ctx.replyWithChatAction("typing");

        // 1. Get the file path from Telegram API
        const file = await ctx.api.getFile(fileId);

        // Ensure file_path exists
        if (!file.file_path) {
            throw new Error("Telegram didn't return a valid file_path.");
        }

        // 2. Build the download URL
        const downloadUrl = `https://api.telegram.org/file/bot${config.TELEGRAM_BOT_TOKEN}/${file.file_path}`;

        // 3. Download the file utilizing native fetch
        const response = await fetch(downloadUrl);
        if (!response.ok) {
            throw new Error(`Failed to download audio file: ${response.statusText}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        console.log(`[Bot] Audio descargado de Telegram correctamente. Tamaño final del buffer: ${buffer.length} bytes.`);

        // 4. Transcribe the audio using Groq
        const { transcribeAudio } = await import("./llm.js");

        // Grab the extension if any (voice notes are usually .oga/ogg)
        let ext = file.file_path.split('.').pop() || 'ogg';
        if (ext.toLowerCase() === 'oga') {
            ext = 'ogg'; // Groq API rejects .oga but accepts .ogg
        }

        console.log(`[Bot] Iniciando transcripción de archivo extensión: ${ext} ...`);
        const transcription = await transcribeAudio(buffer, ext);
        console.log(`[Bot] Resultado bruto de transcripción: "${transcription}"`);

        if (!transcription || transcription.trim() === '') {
            await ctx.reply("❌ No pude entender el audio o estaba vacío.");
            return;
        }

        // 5. Optionally notify the user what they said before answering
        await ctx.reply(`_🎧 Transcripción:_ "${transcription}"`, { parse_mode: "Markdown" });

        // 6. Send the transcription to the Agent 
        await ctx.replyWithChatAction("typing");
        const reply = await processUserMessage(userId, transcription);

        if (reply.length > 4050) {
            await ctx.reply(reply.slice(0, 4050) + "... [Mensaje muy largo, truncado]");
        } else {
            await ctx.reply(reply);
        }

        // 7. Enviar la respuesta también por Voice si ElevenLabs está configurado
        const { generateSpeech } = await import("./llm.js");
        await ctx.replyWithChatAction("record_voice"); // Mostrar "Grabando audio..."

        // No sintetizamos textos mayores a 1000 caracteres para evitar consumir todos los créditos rápidamente
        const safeTextLength = reply.length > 1000 ? reply.slice(0, 1000) + "... el mensaje era muy largo para leer completo." : reply;

        const audioBufferResponse = await generateSpeech(safeTextLength);

        if (audioBufferResponse) {
            // Grammy permite enviar buffers directamente usando InputFile (que es la clase que requiere la v1.30.0)
            const { InputFile } = await import("grammy");
            await ctx.replyWithVoice(new InputFile(audioBufferResponse, "response.ogg"));
        }

    } catch (error: any) {
        console.error("[Bot] Error processing audio message:", error);
        await ctx.reply("❌ Ocurrió un error al procesar tu audio.");
    }
});
