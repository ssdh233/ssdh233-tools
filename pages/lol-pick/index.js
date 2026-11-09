import { useEffect, useState } from "react";

// Worlds 2026 Main Event のピック数順 (gol.gg, 2026-11-09 時点)
// mid: 3回以上, jungle: 11回以上
const POOL = {
  mid: [
    "Orianna",
    "Syndra",
    "Viktor",
    "Cassiopeia",
    "Akali",
    "Locke",
    "Taliyah",
    "Galio",
    "Anivia",
    "LeBlanc",
    "Ryze",
    "Annie",
    "Ahri",
    "Sylas",
    "Aurora",
  ],
  jg: [
    "Lee Sin",
    "Jarvan IV",
    "Qiyana",
    "Nocturne",
    "Pantheon",
    "Vi",
    "Wukong",
  ],
};

// アイコン画像 (Riot Data Dragon)
const DDRAGON_VERSION = "16.22.1";
const ICON_ID = {
  "Lee Sin": "LeeSin",
  "Jarvan IV": "JarvanIV",
  LeBlanc: "Leblanc",
  Wukong: "MonkeyKing",
};
const iconUrl = (name) =>
  `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${
    ICON_ID[name] || name
  }.png`;

const PICK_COUNT = { mid: 5, jg: 3 };
const ROLE_LABEL = { mid: "MID", jg: "JUNGLE" };
const STORAGE_KEY = "lol-pick";

const key = (role, name) => `${role}:${name}`;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function LolPick() {
  const [counts, setCounts] = useState({});
  const [picked, setPicked] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      setCounts(saved.counts || {});
      setPicked(saved.picked || null);
    } catch (e) {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ counts, picked }));
    } catch (e) {}
  }, [counts, picked, loaded]);

  const getCount = (role, name) => counts[key(role, name)] || 0;
  const addCount = (role, name, diff) =>
    setCounts((c) => ({
      ...c,
      [key(role, name)]: Math.max(0, (c[key(role, name)] || 0) + diff),
    }));

  const pick = () => {
    const result = {};
    for (const role of Object.keys(PICK_COUNT)) {
      result[role] = shuffle(POOL[role]).slice(
        0,
        PICK_COUNT[role]
      );
    }
    setPicked(result);
  };

  const resetCounts = () => {
    if (confirm("プレイ回数を全部リセットしますか？")) setCounts({});
  };

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: 16 }}>
      <h2>LoL ランダムピック</h2>

      <button onClick={pick} style={{ fontSize: 20, padding: "8px 24px" }}>
        ランダム選出 (MID {PICK_COUNT.mid} / JG {PICK_COUNT.jg})
      </button>

      {picked &&
        Object.keys(PICK_COUNT).map((role) => (
          <div key={role} style={{ marginTop: 16 }}>
            <h3 style={{ marginBottom: 4 }}>{ROLE_LABEL[role]}</h3>
            {[...picked[role]]
              .sort((a, b) => getCount(role, a) - getCount(role, b))
              .map((name) => (
                <Row
                  key={name}
                  name={name}
                  count={getCount(role, name)}
                  onAdd={(d) => addCount(role, name, d)}
                  big
                />
              ))}
          </div>
        ))}

      <hr style={{ margin: "24px 0" }} />

      <h3>チャンピオン一覧</h3>
      {Object.keys(POOL).map((role) => (
        <div key={role} style={{ marginBottom: 16 }}>
          <h4 style={{ marginBottom: 4 }}>
            {ROLE_LABEL[role]} ({POOL[role].length})
          </h4>
          {POOL[role].map((name) => (
            <Row
              key={name}
              name={name}
              count={getCount(role, name)}
              onAdd={(d) => addCount(role, name, d)}
            />
          ))}
        </div>
      ))}

      <button onClick={resetCounts}>プレイ回数リセット</button>
    </div>
  );
}

function Row({ name, count, onAdd, big }) {
  const size = big ? 48 : 32;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 0",
        fontSize: big ? 18 : 14,
        borderBottom: "1px solid #eee",
      }}
    >
      <img
        src={iconUrl(name)}
        alt={name}
        title={name}
        width={size}
        height={size}
        style={{ borderRadius: 4 }}
      />
      <span style={{ flex: 1 }}>{name}</span>
      <button onClick={() => onAdd(-1)} style={{ width: 32, height: 32 }}>
        -
      </button>
      <span style={{ width: 32, textAlign: "center", fontWeight: "bold" }}>
        {count}
      </span>
      <button onClick={() => onAdd(1)} style={{ width: 32, height: 32 }}>
        +
      </button>
    </div>
  );
}
