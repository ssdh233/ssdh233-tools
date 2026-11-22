// OP.GG のカウンターページから、POOL の全チャンピオンの対面勝率を取得して
// lib/lol-pick/counters.json に保存する。
//
//   node scripts/fetch-lol-counters.mjs [patch] [tier]
//   例: node scripts/fetch-lol-counters.mjs 16.23 emerald_plus
//
// patch を省略すると OP.GG の最新パッチになる。
import { writeFile } from "node:fs/promises";
import { POOL, championId, OPGG_POSITION } from "../lib/lol-pick/pool.mjs";

const [patch = "", tier = "emerald_plus"] = process.argv.slice(2);
const REGION = "global";
const OUT = new URL("../lib/lol-pick/counters.json", import.meta.url);
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pageUrl = (slug, position) => {
  const q = new URLSearchParams({ region: REGION, type: "ranked", tier });
  if (patch) q.set("patch", patch);
  return `https://op.gg/ja/lol/champions/${slug}/counters/${position}?${q}`;
};

// ページに埋め込まれた RSC ペイロードから対面リスト ("data":[{"play":...}]) を取り出す
function extractMatchups(html) {
  const t = html.replace(/\\"/g, '"');
  const lists = [];
  const re = /"data":\[\{"play"/g;
  let m;
  while ((m = re.exec(t))) {
    const start = m.index + '"data":'.length;
    let depth = 0;
    let end = start;
    for (; end < t.length; end++) {
      if (t[end] === "[") depth++;
      else if (t[end] === "]" && --depth === 0) break;
    }
    try {
      lists.push(JSON.parse(t.slice(start, end + 1)));
    } catch {}
  }
  // 一番長いリストが全対面
  return lists.sort((a, b) => b.length - a.length)[0] || [];
}

// 英語名は Data Dragon から (OP.GG の key = チャンピオン ID の小文字)
async function englishNames() {
  const [version] = await (
    await fetch("https://ddragon.leagueoflegends.com/api/versions.json")
  ).json();
  const { data } = await (
    await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`
    )
  ).json();
  return Object.fromEntries(
    Object.values(data).map((c) => [c.id.toLowerCase(), c.name])
  );
}

const en = await englishNames();
const champions = {};
const matchups = {};
let detectedPatch = patch;

for (const [role, names] of Object.entries(POOL)) {
  for (const name of names) {
    const url = pageUrl(championId(name).toLowerCase(), OPGG_POSITION[role]);
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) {
      console.warn(`skip ${role}:${name} (HTTP ${res.status})`);
      continue;
    }
    const html = await res.text();
    if (!detectedPatch)
      detectedPatch =
        html.match(/meta\/images\/lol\/(\d+\.\d+)\.\d+\/champion/)?.[1] || "";
    const list = extractMatchups(html);
    matchups[`${role}:${name}`] = Object.fromEntries(
      list.map((x) => [x.champion.key, [x.play, x.win]])
    );
    for (const x of list)
      champions[x.champion.key] = {
        en: en[x.champion.key] || x.champion.key,
        ja: x.champion.name,
      };
    console.log(`${role}:${name} ${list.length} matchups`);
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
