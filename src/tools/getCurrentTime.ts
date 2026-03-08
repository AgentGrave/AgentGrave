import type { ChatCompletionTool } from "openai/resources/chat/completions";

export const getCurrentTimeTool: ChatCompletionTool = {
    type: "function",
    function: {
        name: "get_current_time",
        description: "Gets the current local time.",
        parameters: {
            type: "object",
            properties: {},
        },
    },
};

export async function getCurrentTime() {
    const now = new Date();
    return now.toISOString();
}
