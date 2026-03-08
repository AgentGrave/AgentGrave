import { z } from 'zod';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Force load dotenv for local dev
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

const configSchema = z.object({
    TELEGRAM_BOT_TOKEN: z.string().min(1, "Telegram Bot Token is required"),
    // We expect a comma-separated list like "12345678,87654321" and convert it to array of numbers
    TELEGRAM_ALLOWED_USER_IDS: z.string().min(1, "Allowed User IDs required").transform((str) =>
        str.split(',').map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id))
    ),
    GROQ_API_KEY: z.string().min(1, "Groq API Key is required"),
    OPENROUTER_API_KEY: z.string().optional(),
    OPENROUTER_MODEL: z.string().default('openrouter/free'),
    ELEVENLABS_API_KEY: z.string().optional(),
    FIREBASE_PROJECT_ID: z.string().min(1, "Firebase Project ID is required"),
    GOOGLE_APPLICATION_CREDENTIALS: z.string().optional(),
    FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(), // Used in Render
});

export function loadConfig() {
    try {
        const parsed = configSchema.parse(process.env);
        console.log("Configuration loaded successfully");
        return parsed;
    } catch (error) {
        if (error instanceof z.ZodError) {
            console.error("❌ Configuration validation error:", error.errors);
        } else {
            console.error("❌ Unexpected error loading configuration:", error);
        }
        process.exit(1);
    }
}

export const config = loadConfig();
