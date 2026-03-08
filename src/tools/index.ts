import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { getCurrentTime, getCurrentTimeTool } from "./getCurrentTime.js";

// Register all tools for the LLM
export const tools: ChatCompletionTool[] = [getCurrentTimeTool];

// Dispatcher logic
export async function executeTool(name: string, args: any): Promise<string> {
    switch (name) {
        case "get_current_time":
            return await getCurrentTime();
        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
