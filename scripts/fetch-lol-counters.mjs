// OP.GG のカウンターページから、POOL の全チャンピオンの対面勝率を取得して
// lib/lol-pick/counters.json に保存する (ページに同梱する初期データ)。
// ページの「データ更新」ボタンでもブラウザ側で同じ取得ができる。
//
//   node scripts/fetch-lol-counters.mjs [patch] [tier]
//   例: node scripts/fetch-lol-counters.mjs 16.23 emerald_plus
//
// patch を省略すると OP.GG の最新パッチになる。
import { writeFile } from "node:fs/promises";
import { POOL } from "../lib/lol-pick/pool.mjs";
import {
  DEFAULT_TIER,
  REGION,
  fetchCounters,
  fetchEnglishNames,
} from "../lib/lol-pick/opgg.mjs";

const [patch = "", tier = DEFAULT_TIER] = process.argv.slice(2);
const OUT = new URL("../lib/lol-pick/counters.json", import.meta.url);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const en = await fetchEnglishNames();
const champions = {};
const matchups = {};
let detectedPatch = patch;

for (const [role, names] of Object.entries(POOL)) {
  for (const name of names) {
    try {
      const data = await fetchCounters(role, name, { patch, tier });
      detectedPatch ||= data.patch;
      matchups[`${role}:${name}`] = data.matchups;
      for (const [k, ja] of Object.entries(data.names))
        champions[k] = { en: en[k] || k, ja };
      console.log(`${role}:${name} ${Object.keys(data.matchups).length} matchups`);
    } catch (e) {
      console.warn(`skip ${role}:${name} (${e.message})`);
    }
    await sleep(1000);
  }
}

const out = {
  source: "op.gg",
  patch: detectedPatch,
  tier,
  region: REGION,
  fetchedAt: new Date().toISOString(),
  champions: Object.fromEntries(
    Object.entries(champions).sort(([a], [b]) => a.localeCompare(b))
  ),
  matchups,
};
await writeFile(OUT, JSON.stringify(out) + "\n");
console.log(`wrote ${OUT.pathname}`);
