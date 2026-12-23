import { readFileSync } from "node:fs";
import { join } from "node:path";

export type Channel = {
  name: string; niche: string; audience: string; language: string; voice: string;
  territories: string[]; rules: string[]; core_test: string; visual_style: string;
  target_words: number; scenes: number;
};

export function loadChannel(): Channel {
  return JSON.parse(readFileSync(join(process.cwd(), "channel.json"), "utf8"));
}

// Rotate by calendar day so back-to-back videos cover different territories even when there is
// no database to remember past topics. Mon/Wed/Fri runs are 2-3 days apart, so they never repeat.
export function territoryFor(channel: Channel, date = new Date()): string {
  const day = Math.floor(date.getTime() / 864e5);
  return channel.territories[day % channel.territories.length];
}
