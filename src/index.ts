import { bot } from "./bot.js";
import { config } from "./config.js";

async function main() {
    console.log("=========================================");
    console.log("🚀 Iniciando AgentGrave...");
    console.log(`🔒 Modo seguro activo. IDs permitidos: ${config.TELEGRAM_ALLOWED_USER_IDS.join(", ")}`);
    console.log("=========================================");

    // Handle graceful shutdown for common signals
    process.once("SIGINT", () => {
        console.log("Recibido SIGINT. Apagando bot...");
        bot.stop();
    });
    process.once("SIGTERM", () => {
        console.log("Recibido SIGTERM. Apagando bot...");
        bot.stop();
    });

    // Start the bot using Long Polling
    await bot.start({
        onStart: (botInfo) => {
            console.log(`✅ Bot @${botInfo.username} conectado y escuchando mensajes de Telegram.`);
        }
    });
}

// Start the application
main().catch(err => {
    console.error("Fatal error during startup:", err);
    process.exit(1);
});
