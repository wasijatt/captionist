import { readFile } from "node:fs/promises";
import path from "node:path";
import { getOutputFormatConfig } from "../languages";

export async function loadOutputPrompt(outputId: string, projectRoot = process.cwd()): Promise<string> {
  const config = getOutputFormatConfig(outputId);
  const promptPath = path.join(projectRoot, "prompts", config.promptFile);
  try {
    return await readFile(promptPath, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Prompt file "${config.promptFile}" for output "${outputId}" could not be loaded: ${reason}`);
  }
}