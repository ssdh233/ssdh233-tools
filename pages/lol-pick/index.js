import { useEffect, useState } from "react";

// Worlds 2026 Main Event のピック数順 (gol.gg, 2026-11-09 時点)
// mid: 3回以上, jungle: 11回以上
const POOL = {
  mid: [
    "Orianna",
    "Viktor",
    "Cassiopeia",
    "Akali",
    "Locke",
    "Taliyah",
    "Galio",
    "LeBlanc",
    "Yone",
    "Twisted Fate",
  ],
  jg: [
    "Lee Sin",
    "Jarvan IV",
    "Qiyana",
    "Pantheon",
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
  "Twisted Fate": "TwistedFate",
};
const championId = (name) => ICON_ID[name] || name;
const iconUrl = (name) =>
  `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${championId(
    name
  )}.png`;

// OP.GG のビルドページ
const OPGG_POSITION = { mid: "mid", jg: "jungle" };
const opggUrl = (role, name) =>
  `https://op.gg/lol/champions/${championId(name).toLowerCase()}/build/${
    OPGG_POSITION[role]
  }`;

const PICK_COUNT = { mid: 5, jg: 3 };
const ROLE_LABEL = { mid: "MID", jg: "JUNGLE" };
const STORAGE_KEY = "lol-pick";

const key = (role, name) => `${role}:${name}`;
const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const newProject = (name, records = {}, picked = null) => ({
  id: genId(),
  name,
  records,
  picked,
});

export default function LolPick() {
  // projects: [{ id, name, records, picked }]
  // records: { "mid:Orianna": { w: 3, l: 1 }, ... }
  const [projects, setProjects] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  // memos: { "mid:Orianna": [{ id, text, resolved }] } (プロジェクト共通)
  const [memos, setMemos] = useState({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let list = [];
    let id = null;
    let savedMemos = {};
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      if (saved.memos && typeof saved.memos === "object") savedMemos = saved.memos;
      if (Array.isArray(saved.projects)) {
        list = saved.projects;
        id = saved.currentId;
      } else if (saved.records) {
        // プロジェクト導入前のデータを最初のプロジェクトに移す
        list = [newProject("プロジェクト1", saved.records, saved.picked)];
      }
    } catch (e) {}
    setMemos(savedMemos);
    if (!list.length) list = [newProject("プロジェクト1")];
    if (!list.some((p) => p.id === id)) id = list[0].id;
    setProjects(list);
    setCurrentId(id);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ projects, currentId, memos })
      );
    } catch (e) {}
  }, [projects, currentId, memos, loaded]);

  const project = projects.find((p) => p.id === currentId);
  const records = project?.records || {};
  const picked = project?.picked || null;

  const updateProject = (patch) =>
    setProjects((list) =>
      list.map((p) =>
        p.id === currentId
          ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) }
          : p
      )
    );
  const setRecords = (fn) =>
    updateProject((p) => ({ records: fn(p.records || {}) }));
  const setPicked = (picked) => updateProject({ picked });

  const addProject = () => {
    const name = prompt("新しいプロジェクト名", `プロジェクト${projects.length + 1}`);
    if (!name?.trim()) return;
    const p = newProject(name.trim());
    setProjects((list) => [...list, p]);
    setCurrentId(p.id);
  };
  const renameProject = () => {
    const name = prompt("プロジェクト名を変更", project.name);
    if (!name?.trim()) return;
    updateProject({ name: name.trim() });
  };
  const deleteProject = () => {
    if (projects.length <= 1) return alert("最後のプロジェクトは削除できません");
    if (!confirm(`「${project.name}」を削除しますか？記録も消えます。`)) return;
    const rest = projects.filter((p) => p.id !== currentId);
    setProjects(rest);
    setCurrentId(rest[0].id);
  };

  const getRecord = (role, name) => records[key(role, name)] || { w: 0, l: 0 };
  const addRecord = (role, name, field, diff) =>
    setRecords((r) => {
      const cur = r[key(role, name)] || { w: 0, l: 0 };
      return {
        ...r,
        [key(role, name)]: { ...cur, [field]: Math.max(0, cur[field] + diff) },
      };
    });
  const getMemos = (role, name) => memos[key(role, name)] || [];
  const changeMemos = (role, name, next) =>
    setMemos((m) => ({ ...m, [key(role, name)]: next }));
  const games = (role, name) => {
    const { w, l } = getRecord(role, name);
    return w + l;
  };
  const sumRecords = (roles) => {
    const total = { w: 0, l: 0 };
    for (const role of roles)
      for (const name of POOL[role]) {
        const { w, l } = getRecord(role, name);
        total.w += w;
        total.l += l;
      }
    return total;
  };

  const pick = () => {
    const result = {};
    for (const role of Object.keys(PICK_COUNT)) {
      result[role] = shuffle(POOL[role]).slice(0, PICK_COUNT[role]);
    }
    setPicked(result);
  };

  const resetRecords = () => {
    if (confirm(`「${project.name}」の勝敗記録をリセットしますか？`))
      setRecords(() => ({}));
  };

  if (!project) return null;

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: 16 }}>
      <h2>LoL ランダムピック</h2>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          marginBottom: 12,
        }}
      >
        <select
          value={currentId}
          onChange={(e) => setCurrentId(e.target.value)}
          style={{ fontSize: 16, height: 32, flex: "1 1 160px", minWidth: 0 }}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button onClick={addProject} style={{ height: 32 }}>
          新規
        </button>
        <button onClick={renameProject} style={{ height: 32 }}>
          名前変更
        </button>
        <button onClick={deleteProject} style={{ height: 32 }}>
          削除
        </button>
      </div>

      <div style={{ fontSize: 18, marginBottom: 12 }}>
        合計: <WinLoss record={sumRecords(Object.keys(POOL))} />
      </div>

      <button onClick={pick} style={{ fontSize: 20, padding: "8px 24px" }}>
        ランダム選出 (MID {PICK_COUNT.mid} / JG {PICK_COUNT.jg})
      </button>

      {picked &&
        Object.keys(PICK_COUNT).map((role) => (
          <div key={role} style={{ marginTop: 16 }}>
            <h3 style={{ marginBottom: 4 }}>{ROLE_LABEL[role]}</h3>
            {picked[role]
              .filter((name) => POOL[role].includes(name))
              .sort((a, b) => games(role, a) - games(role, b))
              .map((name) => (
                <Row
                  key={name}
                  role={role}
                  name={name}
                  record={getRecord(role, name)}
                  onAdd={(field, d) => addRecord(role, name, field, d)}
                  memos={getMemos(role, name)}
                  onMemosChange={(next) => changeMemos(role, name, next)}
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
            {ROLE_LABEL[role]} ({POOL[role].length}) —{" "}
            <WinLoss record={sumRecords([role])} />
          </h4>
          {POOL[role].map((name) => (
            <Row
              key={name}
              role={role}
              name={name}
              record={getRecord(role, name)}
              onAdd={(field, d) => addRecord(role, name, field, d)}
              memos={getMemos(role, name)}
              onMemosChange={(next) => changeMemos(role, name, next)}
            />
          ))}
        </div>
      ))}

      <button onClick={resetRecords}>勝敗記録リセット</button>
    </div>
  );
}

function WinLoss({ record: { w, l } }) {
  const n = w + l;
  return (
    <span>
      <b style={{ color: "#2185d0" }}>{w}勝</b>{" "}
      <b style={{ color: "#db2828" }}>{l}敗</b>
      <span style={{ color: "gray", marginLeft: 6, fontWeight: "normal" }}>
        {n ? `勝率 ${Math.round((w / n) * 100)}%` : "-"}
      </span>
    </span>
  );
}

function Row({ role, name, record, onAdd, memos, onMemosChange, big }) {
  const [open, setOpen] = useState(false);
  const size = big ? 48 : 32;
  const unresolved = memos.filter((m) => !m.resolved);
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
      <a
        href={opggUrl(role, name)}
        target="_blank"
        rel="noopener noreferrer"
        title={`${name} (OP.GG)`}
        style={{ display: "flex" }}
      >
        <img
          src={iconUrl(name)}
          alt={name}
          width={size}
          height={size}
          style={{ borderRadius: 4 }}
        />
      </a>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div>{name}</div>
        <div style={{ fontSize: 12 }}>
          <WinLoss record={record} />
        </div>
      </span>
      <Counter
        label="勝"
        color="#2185d0"
        value={record.w}
        onAdd={(d) => onAdd("w", d)}
      />
      <Counter
        label="負"
        color="#db2828"
        value={record.l}
        onAdd={(d) => onAdd("l", d)}
      />
      <button
        onClick={() => setOpen(true)}
        style={{
          height: 32,
          padding: "0 6px",
          fontSize: 12,
          whiteSpace: "nowrap",
          borderColor: unresolved.length ? "#db2828" : undefined,
          color: unresolved.length ? "#db2828" : undefined,
        }}
      >
        メモ
        {memos.length > 0 && ` ${unresolved.length}/${memos.length}`}
      </button>
      {open && (
        <MemoDialog
          name={name}
          memos={memos}
          onChange={onMemosChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

// 箇条書きのメモのポップアップ。チェックで解決済み / 未解決を切り替える
function MemoDialog({ name, memos, onChange, onClose }) {
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim();
    if (!t) return;
    onChange([...memos, { id: genId(), text: t, resolved: false }]);
    setText("");
  };
  const patch = (id, p) =>
    onChange(memos.map((m) => (m.id === id ? { ...m, ...p } : m)));

  return (
    <div
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        background: "rgba(0,0,0,0.4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: 8,
          padding: 16,
          width: "100%",
          maxWidth: 440,
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
          fontSize: 14,
        }}
      >
        <h3 style={{ margin: "0 0 8px" }}>メモ（{name}）</h3>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {memos.length === 0 && (
            <p style={{ color: "gray", margin: "4px 0" }}>
              メモはまだありません。
            </p>
          )}
          <ul style={{ margin: 0, paddingLeft: 16 }}>
            {memos.map((m) => (
              <li key={m.id} style={{ padding: "2px 0" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="checkbox"
                    title={m.resolved ? "未解決に戻す" : "解決済みにする"}
                    checked={!!m.resolved}
                    onChange={() => patch(m.id, { resolved: !m.resolved })}
                  />
                  <input
                    value={m.text}
                    onChange={(e) => patch(m.id, { text: e.target.value })}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 14,
                      padding: "2px 4px",
                      border: "1px solid transparent",
                      background: "transparent",
                      color: m.resolved ? "gray" : undefined,
                      textDecoration: m.resolved ? "line-through" : undefined,
                    }}
                  />
                  <button
                    onClick={() => onChange(memos.filter((x) => x.id !== m.id))}
                    style={{ fontSize: 12 }}
                  >
                    削除
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
          <input
            autoFocus
            placeholder="新しいメモ"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
            }}
            style={{ flex: 1, minWidth: 0, fontSize: 14, padding: 4 }}
          />
          <button onClick={add} disabled={!text.trim()}>
            追加
          </button>
        </div>
        <div style={{ textAlign: "right", marginTop: 12 }}>
          <button onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
}

function Counter({ label, color, value, onAdd }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 2 }}>
      <button onClick={() => onAdd(-1)} style={{ width: 28, height: 32 }}>
        -
      </button>
      <button
        onClick={() => onAdd(1)}
        style={{
          minWidth: 44,
          height: 32,
          color: "white",
          background: color,
          border: "none",
          borderRadius: 4,
          fontWeight: "bold",
        }}
      >
        {label} {value}
      </button>
    </span>
  );
}
