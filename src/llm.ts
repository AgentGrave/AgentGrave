import Groq from 'groq-sdk';
import OpenAI from 'openai';
import { config } from './config.js';
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions';

// Main LLM provider
const groqClient = new Groq({ apiKey: config.GROQ_API_KEY });

// Fallback LLM provider (optional)
const openrouterClient = config.OPENROUTER_API_KEY ? new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: config.OPENROUTER_API_KEY,
}) : null;

/**
 * Calls the LLM to get a response. Automatically handles Groq rate limits by falling back to OpenRouter.
 */
export async function getCompletion(
    messages: ChatCompletionMessageParam[],
    tools?: ChatCompletionTool[],
    useFallback = false
): Promise<OpenAI.Chat.Completions.ChatCompletion | Groq.Chat.Completions.ChatCompletion> {

    if (useFallback && openrouterClient) {
        try {
            console.log("Using OpenRouter fallback...");
            const response = await openrouterClient.chat.completions.create({
                model: config.OPENROUTER_MODEL,
                messages,
                tools,
                tool_choice: tools ? 'auto' : 'none',
            });
            return response;
        } catch (e) {
            console.error("OpenRouter fallback failed:", e);
            throw e;
        }
    }

    try {
        const response = await groqClient.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: messages as any,
            // @ts-ignore - Some strict openAI generic types mismatch Groq SDK types
            tools: tools,
            tool_choice: tools ? 'auto' : 'none',
            temperature: 0.1,
        } as any);
        return response;
    } catch (error: any) {
        console.error("Groq API error:", error?.message);
        // 429 is the standard code for rate limiting
        if (error?.status === 429 && openrouterClient) {
            console.warn("Ratellimit reached on Groq. Falling back to OpenRouter.");
            return getCompletion(messages, tools, true);
        }
        throw error;
    }
}

import { toFile } from 'openai';

export async function transcribeAudio(fileBuffer: Buffer, format: string = 'ogg'): Promise<string> {
    try {
        console.log(`[LLM] Recibido audio de Telegram en memoria. Tamaño: ${fileBuffer.length} bytes, Formato detectado: ${format}`);

        // En Node 18+ y el SDK de Groq, la forma más limpia y libre de errores de MIME
        // es crear un objeto File simulado usando el método toFile de la propia librería,
        // pasándole el buffer y un nombre con la extensión correcta aceptada (.ogg)
        const fileObj = await toFile(fileBuffer, `audio.${format}`, { type: `audio/${format}` });

        console.log(`[LLM] Archivo virtual creado: ${fileObj.name} - MIME: ${fileObj.type}. Enviando a Groq Whisper V3...`);

        const transcription = await groqClient.audio.transcriptions.create({
            file: fileObj,
            model: "whisper-large-v3",
            response_format: "text",
            language: "es"
        });

        // Cuando response_format es "text", Groq devuelve literalmente un string, no un objeto { text: "..." }
        const textResult = typeof transcription === 'string' ? transcription : (transcription as any).text || '';

        console.log(`[LLM] Transcripción recibida de Groq con éxito. Longitud del texto: ${textResult.length} caracteres.`);

        return textResult;
    } catch (error: any) {
        console.error("[LLM] ❌ Error transcribing audio with Groq:", error);
        throw error;
    }
}

import { ElevenLabsClient } from "elevenlabs";

// Configuración opcional del cliente de ElevenLabs
const elevenLabsClient = config.ELEVENLABS_API_KEY ? new ElevenLabsClient({ apiKey: config.ELEVENLABS_API_KEY }) : null;

/**
 * Genera un buffer de audio a partir de un texto usando ElevenLabs.
 */
export async function generateSpeech(text: string, voiceId: string = "pNInz6obpgDQGcFmaJgB"): Promise<Buffer | null> {
    if (!elevenLabsClient) {
        console.warn("[LLM] ELEVENLABS_API_KEY no configurada. Omitiendo generación de voz.");
        return null;
    }

    try {
        console.log(`[LLM] Solicitando síntesis de voz a ElevenLabs (Voice ID: ${voiceId}) para texto de ${text.length} caracteres...`);

        // Llamada a la API de Text-to-Speech de ElevenLabs
        const audioStream = await elevenLabsClient.textToSpeech.convert(voiceId, {
            text: text,
            model_id: "eleven_multilingual_v2",
            output_format: "mp3_44100_128", // Formato compatible nativamente por Telegram
        });

        // Convertir el AsyncIterable/Stream retornado a Buffer
        const chunks: Uint8Array[] = [];
        for await (const chunk of audioStream) {
            chunks.push(chunk);
        }

        const audioBuffer = Buffer.concat(chunks);
        console.log(`[LLM] Audio de respuesta generado exitosamente (${audioBuffer.length} bytes).`);

        return audioBuffer;

    } catch (error: any) {
        console.error("[LLM] ❌ Error generando voz con ElevenLabs:", error);
        return null;
    }
}
