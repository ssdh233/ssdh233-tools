// GET /api/lol-counters?role=mid&name=Sylas[&patch=16.23][&tier=emerald_plus]
// OP.GG から1チャンピオン分の対面勝率を取ってくる (ブラウザからは CORS で直接取れないため)
import { POOL } from "../../lib/lol-pick/pool.mjs";
import { DEFAULT_TIER, fetchCounters } from "../../lib/lol-pick/opgg.mjs";

export default async function handler(req, res) {
  const { role, name, patch = "", tier = DEFAULT_TIER } = req.query;
  if (!POOL[role]?.includes(name)) {
    res.status(400).json({ error: "unknown champion" });
    return;
  }
  try {
    const data = await fetchCounters(role, name, { patch, tier });
    res.setHeader("Cache-Control", "s-maxage=3600");
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}
