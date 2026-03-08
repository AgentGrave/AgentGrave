import { getCompletion } from "./llm.js";
import { tools, executeTool } from "./tools/index.js";
import { addMessage, getHistory } from "./db.js";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";

const SYSTEM_PROMPT: ChatCompletionMessageParam = {
    role: "system",
    content: "Eres AgentGrave, un asistente personal de IA seguro y privado. Te comunicas a través de Telegram y tienes acceso a herramientas locales para ayudar al usuario. Eres proactivo, directo y de gran ayuda."
};

const MAX_ITERATIONS = 5;

/**
 * Handles the user input, queries the LLM, executes tools iteratively, and returns the final answer.
 */
export async function processUserMessage(userId: number, text: string): Promise<string> {
    // 1. Persist the user's message
    await addMessage(userId, { role: "user", content: text });

    // 2. Load context history
    // Max messages to retrieve from DB to prevent context overflowing.
    const history = await getHistory(userId, 20);

    // Create current interaction messages stack
    const messages: ChatCompletionMessageParam[] = [
        SYSTEM_PROMPT,
        ...history
    ];

    let iterations = 0;

    while (iterations < MAX_ITERATIONS) {
        iterations++;
        console.log(`[AgentGrave] Iteration ${iterations}/${MAX_ITERATIONS}...`);

        // Call the LLM
        const response = await getCompletion(messages, tools);
        const message = response.choices[0].message;

        // Save history
        await addMessage(userId, message as ChatCompletionMessageParam);
        messages.push(message as ChatCompletionMessageParam);

        // If the LLM requested a tool execution
        if (message.tool_calls && message.tool_calls.length > 0) {
            for (const toolCall of message.tool_calls) {
                const functionName = toolCall.function?.name as string;
                console.log(`[AgentGrave] Executing tool: ${functionName}`);
                let toolResult = "";

                try {
                    const functionArgs = toolCall.function?.arguments;
                    const args = functionArgs ? JSON.parse(functionArgs) : {};
                    toolResult = await executeTool(functionName, args);
                    console.log(`[AgentGrave] Tool result: ${toolResult}`);
                } catch (error: any) {
                    console.error(`[AgentGrave] Error executing tool ${functionName}:`, error);
                    toolResult = `Error executing tool: ${error.message}`;
                }

                const toolMessage: any = {
                    role: "tool",
                    tool_call_id: toolCall.id as string,
                    content: String(toolResult),
                };

                await addMessage(userId, toolMessage);
                messages.push(toolMessage);
            }

            // Continue the loop, letting the LLM see the tool results and form a final answer
            continue;
        }

        // No tool calls -> standard text response
        return message.content || "Error: El LLM no generó contenido textual.";
    }

    return "⚠️ Límite de procesamiento alcanzado (bucle infinito). Abortando secuencia de pensamiento.";
}
