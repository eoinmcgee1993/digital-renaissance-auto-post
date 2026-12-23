import OpenAI from "openai";
import type { Channel } from "./channel";

// "gpt-5.6" (the old default) is not a model id; requests with it fail.
const MODEL = () => process.env.OPENAI_MODEL || "gpt-5.5";
const IMAGE_MODEL = () => process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";

let cached: OpenAI | undefined;
function client() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not configured");
  return (cached ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY }));
}

export type Source = { title: string; url: string };
export type Topic = { topic: string; angle: string; why_now: string; sources: Source[] };
export type Scene = { narration: string; image_prompt: string };
export type Script = {
  title: string; description: string; tags: string[]; thumbnail_prompt: string;
  scenes: Scene[]; sources: Source[];
};
export type Review = { pass: boolean; issues: string[] };

// Web-search responses can wrap JSON in prose or code fences; take the outermost object.
function parseJson<T>(text: string): T {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model returned no JSON object");
  return JSON.parse(text.slice(start, end + 1));
}

async function ask<T>(instructions: string, input: string, webSearch: boolean): Promise<T> {
  const r = await client().responses.create({
    model: MODEL(),
    instructions,
    input,
    tools: webSearch ? [{ type: "web_search" }] : undefined,
  });
  return parseJson<T>(r.output_text);
}

const RULES = `Never invent facts, numbers, quotes or sources. Every factual claim must be supported by a source you actually found with web search, and sources must be real URLs you visited. If evidence is thin, say so or drop the claim. No medical, financial or legal advice framed as instruction. Respond with a single JSON object and nothing else.`;

export function pickTopic(channel: Channel, territory: string, recentTitles: string[], performance: string): Promise<Topic> {
  return ask<Topic>(
    `You choose the next video for ${channel.name}, a faceless YouTube channel. ${RULES}`,
    `Channel: ${JSON.stringify(channel)}
Today: ${new Date().toISOString().slice(0, 10)}
Territory for this video: ${territory}. You may cross-pollinate it with one other territory if that sharpens the idea.
Already covered (do not repeat or near-duplicate): ${JSON.stringify(recentTitles)}
How past videos performed: ${performance || "no data yet"}

Search the web for a concrete, current and checkable thing in this territory (a study, a law, a product launch, a court case, a statistic, a documented event from the last few weeks) that exposes something people sense but have not named. Pick ONE topic with a thesis a viewer would want to argue about, and enough solid sources to carry a ${channel.target_words}-word video.
Prefer primary sources, studies and reputable reporting. Do not rely on forum threads for factual claims.
Return {"topic": string, "angle": string, "why_now": string, "sources": [{"title": string, "url": string}]} with 3-8 sources.`,
    true,
  );
}

export function writeScript(channel: Channel, topic: Topic, feedback?: string[]): Promise<Script> {
  return ask<Script>(
    `You write narration scripts for ${channel.name}, a faceless YouTube channel. ${RULES}`,
    `Channel: ${JSON.stringify(channel)}
Topic: ${JSON.stringify(topic)}
${feedback?.length ? `A reviewer rejected the previous draft. Fix every issue: ${JSON.stringify(feedback)}` : ""}

Research the topic with web search, then write a ${channel.target_words}-word voiceover split into exactly ${channel.scenes} scenes, in the channel voice and obeying every rule in "rules".
- Scene 1 is the hook: one or two short sentences that land the thesis hard, like "Everyone followed the process. Nobody decided."
- Then build the argument in two or three turns, each exposing something the viewer assumed. Include one concrete section on what to do about it, specific and not generic advice.
- End on one sharp closing line. You may close with a single pointed question to the viewer.
- Spoken English, short sentences, rhythm, no stage directions, no URLs or markdown read aloud.
- image_prompt: one scene image in the channel's visual_style, symbolic rather than literal, with no text, logos, real people's faces or brand marks.
- title: under 70 characters, specific, a claim and not a topic label, honest to the content.
- description: 2 short paragraphs in the channel voice (no links; sources are appended separately).
- tags: 8-15 lowercase search phrases.
- thumbnail_prompt: one stark symbolic image in the visual_style, with a single focal subject and no text.
Return {"title","description","tags","thumbnail_prompt","scenes":[{"narration","image_prompt"}],"sources":[{"title","url"}]}.`,
    true,
  );
}

export function reviewScript(channel: Channel, script: Script): Promise<Review> {
  return ask<Review>(
    `You are a strict pre-publication reviewer for the YouTube channel ${channel.name}. ${RULES}`,
    `Channel: ${JSON.stringify(channel)}
Script: ${JSON.stringify(script)}

Use web search to spot-check the most important factual claims against the listed sources and other reputable sources. Fail the script if any of these are true: a claim is false or unsupported; a source is not real or does not support what it is cited for; the title or thumbnail idea promises something the script does not deliver; it gives instructions that could cause financial, medical or legal harm; it copies substantial text from a source; it breaks any channel rule (an em or en dash, or the word AI in the title, description or narration); it reads as generic, corporate or self-help content instead of the channel voice; it states speculation as fact; it is under 80% or over 125% of ${channel.target_words} words.
Return {"pass": boolean, "issues": [specific, actionable problems]}.`,
    true,
  );
}

export async function generateImage(prompt: string, style: string): Promise<Buffer> {
  const r = await client().images.generate({
    model: IMAGE_MODEL(),
    prompt: `${prompt}\nStyle: ${style} No text, no logos, no watermarks.`,
    size: "1536x1024",
    quality: "medium",
  });
  const b64 = r.data?.[0]?.b64_json;
  if (!b64) throw new Error("Image generation returned no image");
  return Buffer.from(b64, "base64");
}
