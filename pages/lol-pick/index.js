import { useEffect, useLayoutEffect, useRef, useState } from "react";

// 自分のチャンピオンプール + Worlds 2026 Main Event でよく使われたもの
// (gol.gg, 2026-11-19 時点: mid 3回以上, jungle 5回以上)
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
    "Syndra",
    "Annie",
    "Ryze",
    // "Ahri",
    "Sylas",
    "Aurora",
  ],
  jg: [
    "Naafiri",
    "Pantheon",
    "Jarvan IV",
    "Qiyana",
    "Wukong",
    "Lee Sin",
    // "Nocturne",
    // "Vi",
    "Trundle",
    "Xin Zhao",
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
  "Xin Zhao": "XinZhao",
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

const PICK_COUNT = { mid: 3, jg: 2 };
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

// 1日の区切り (5時で日付が変わる)。ローカル時刻の YYYY-MM-DD
const DAY_START_HOUR = 5;
const dayKey = (date = new Date()) => {
  const d = new Date(date.getTime() - DAY_START_HOUR * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const newProject = (name, records = {}, picked = null) => ({
  id: genId(),
  name,
  records,
  picked,
});

export default function LolPick() {
  // projects: [{ id, name, records, picked, daily, selected }]
  // records: { "mid:Orianna": { w: 3, l: 1 }, ... }
  // daily: { "2026-11-16": { w: 2, l: 1 }, ... } (日ごとの合計)
  const [projects, setProjects] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  // memos: { "mid:Orianna": [{ id, text, resolved }] } (プロジェクト共通)
  const [memos, setMemos] = useState({});
  // 右画面のメインメモ (plain text, プロジェクト共通)
  const [mainMemo, setMainMemo] = useState("");
  const [loaded, setLoaded] = useState(false);
  // 5時をまたいだら本日の表示を切り替える
  const [today, setToday] = useState(dayKey);
  useEffect(() => {
    const timer = setInterval(() => setToday(dayKey()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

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
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      if (typeof saved.mainMemo === "string") setMainMemo(saved.mainMemo);
    } catch (e) {}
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
        JSON.stringify({ projects, currentId, memos, mainMemo })
      );
    } catch (e) {}
  }, [projects, currentId, memos, mainMemo, loaded]);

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
  // 選択中のチャンピオン { mid: ["Akali", "Yone"], jg: [] }。複数選べる。勝利 +1 で解除
  // プロジェクトに保存するのでリロードしても残る
  // (以前は { mid: "Akali" } の形で1体だけ保存していた)
  const selectedOf = (sel, role) => {
    const v = sel?.[role];
    return Array.isArray(v) ? v : v ? [v] : [];
  };
  const isSelected = (role, name) =>
    selectedOf(project?.selected, role).includes(name);
  const setSelected = (role, fn) =>
    updateProject((p) => ({
      selected: { ...p.selected, [role]: fn(selectedOf(p.selected, role)) },
    }));
  // ソート用: マーク中のものを先頭に
  const markedFirst = (role, a, b) =>
    isSelected(role, b) - isSelected(role, a);
  const toggleSelect = (role, name) =>
    setSelected(role, (list) =>
      list.includes(name) ? list.filter((n) => n !== name) : [...list, name]
    );
  const addRecord = (role, name, field, diff) => {
    if (field === "w" && diff > 0)
      setSelected(role, (list) => list.filter((n) => n !== name));
    updateProject((p) => {
      const r = p.records || {};
      const cur = r[key(role, name)] || { w: 0, l: 0 };
      const next = Math.max(0, cur[field] + diff);
      if (next === cur[field]) return {};
      const day = dayKey();
      const daily = p.daily || {};
      const d = daily[day] || { w: 0, l: 0 };
      return {
        records: { ...r, [key(role, name)]: { ...cur, [field]: next } },
        daily: {
          ...daily,
          [day]: { ...d, [field]: Math.max(0, d[field] + next - cur[field]) },
        },
      };
    });
  };
  const todayRecord = project?.daily?.[today] || { w: 0, l: 0 };
  const games = (role, name) => {
    const { w, l } = getRecord(role, name);
    return w + l;
  };
  const getMemos = (role, name) => memos[key(role, name)] || [];
  const changeMemos = (role, name, next) =>
    setMemos((m) => ({ ...m, [key(role, name)]: next }));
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
      // マーク中のチャンピオンは必ず含め、残りをランダムで埋める
      const marked = selectedOf(project.selected, role).filter((n) =>
        POOL[role].includes(n)
      );
      const rest = shuffle(POOL[role].filter((n) => !marked.includes(n)));
      result[role] = [
        ...marked,
        ...rest.slice(0, Math.max(0, PICK_COUNT[role] - marked.length)),
      ];
    }
    setPicked(result);
  };

  const resetRecords = () => {
    if (confirm(`「${project.name}」の勝敗記録をリセットしますか？`))
      updateProject({ records: {}, daily: {} });
  };

  if (!project) return null;

  return (
    <div className="layout">
      <GlobalStyles />
      <main className="left-pane">
        <h1 style={{ fontSize: 24, margin: "16px 0 24px" }}>LoL ランダムピック</h1>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            marginBottom: 16,
          }}
        >
          <select
            className="project-select"
            value={currentId}
            onChange={(e) => setCurrentId(e.target.value)}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button onClick={addProject}>新規</button>
          <button onClick={renameProject}>名前変更</button>
          <button onClick={deleteProject}>削除</button>
        </div>

        <div
          className="card"
          style={{
            fontSize: 18,
            marginBottom: 16,
            display: "flex",
            flexWrap: "wrap",
            gap: "4px 24px",
          }}
        >
          <span>
            <span className="label">本日</span>
            <WinLoss record={todayRecord} />
          </span>
          <span>
            <span className="label">合計</span>
            <WinLoss record={sumRecords(Object.keys(POOL))} />
          </span>
        </div>

        <button
          className="primary"
          onClick={pick}
          style={{ fontSize: 18, padding: "10px 24px", width: "100%" }}
        >
          ランダム選出 (MID {PICK_COUNT.mid} / JG {PICK_COUNT.jg})
        </button>

        {picked &&
          Object.keys(PICK_COUNT).map((role) => (
            <section key={role} style={{ marginTop: 20 }}>
              <h2 className="section-title">{ROLE_LABEL[role]}</h2>
              {picked[role]
                .filter((name) => POOL[role].includes(name))
                .sort(
                  (a, b) =>
                    markedFirst(role, a, b) ||
                    getRecord(role, a).w - getRecord(role, b).w
                )
                .map((name) => (
                  <Row
                    key={name}
                    role={role}
                    name={name}
                    record={getRecord(role, name)}
                    onAdd={(field, d) => addRecord(role, name, field, d)}
                    selected={isSelected(role, name)}
                    onToggleSelect={() => toggleSelect(role, name)}
                    memos={getMemos(role, name)}
                    onMemosChange={(next) => changeMemos(role, name, next)}
                    big
                  />
                ))}
            </section>
          ))}

        <h2 style={{ fontSize: 18, margin: "40px 0 8px" }}>チャンピオン一覧</h2>
        {Object.keys(POOL).map((role) => (
          <section key={role} style={{ marginBottom: 20 }}>
            <h3 className="section-title">
              <span>
                {ROLE_LABEL[role]}{" "}
                <span className="label">({POOL[role].length})</span>
              </span>
              <span style={{ fontSize: 13, fontWeight: "normal" }}>
                <WinLoss record={sumRecords([role])} />
              </span>
            </h3>
            {[...POOL[role]]
              .sort(
                (a, b) =>
                  markedFirst(role, a, b) ||
                  games(role, b) - games(role, a) ||
                  getRecord(role, b).w - getRecord(role, a).w
              )
              .map((name) => (
                <Row
                  key={name}
                  role={role}
                  name={name}
                  record={getRecord(role, name)}
                  onAdd={(field, d) => addRecord(role, name, field, d)}
                  selected={isSelected(role, name)}
                  onToggleSelect={() => toggleSelect(role, name)}
                  memos={getMemos(role, name)}
                  onMemosChange={(next) => changeMemos(role, name, next)}
                />
              ))}
          </section>
        ))}

        <button className="link-button danger" onClick={resetRecords}>
          勝敗記録リセット
        </button>
      </main>

      <aside className="memo-pane">
        <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>メインメモ</h2>
        <textarea
          className="main-memo"
          placeholder="ここに自由にメモ"
          value={mainMemo}
          onChange={(e) => setMainMemo(e.target.value)}
        />
      </aside>
    </div>
  );
}

function WinLoss({ record: { w, l } }) {
  const n = w + l;
  return (
    <span className="winloss">
      <b className="win">{w}勝</b> <b className="loss">{l}敗</b>
      <span className="label" style={{ marginLeft: 6 }}>
        {n ? `勝率 ${Math.round((w / n) * 100)}%` : "-"}
      </span>
    </span>
  );
}

function Row({
  role,
  name,
  record,
  onAdd,
  memos,
  onMemosChange,
  selected,
  onToggleSelect,
  big,
}) {
  const [open, setOpen] = useState(false);
  const size = big ? 48 : 32;
  const unresolved = memos.filter((m) => !m.resolved);
  return (
    <div
      className={`champ-row${selected ? " selected" : ""}`}
      style={{ fontSize: big ? 18 : 15 }}
      onClick={(e) => {
        // ボタン・リンク・メモのポップアップ内のクリックは無視
        if (e.target.closest("button, a, input, textarea, .overlay")) return;
        onToggleSelect();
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
          style={{ borderRadius: 6 }}
        />
      </a>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div className="champ-name">{name}</div>
        <div style={{ fontSize: 12 }}>
          <WinLoss record={record} />
        </div>
      </span>
      <Counter
        label="勝"
        kind="win"
        value={record.w}
        onAdd={(d) => onAdd("w", d)}
      />
      <Counter
        label="負"
        kind="loss"
        value={record.l}
        onAdd={(d) => onAdd("l", d)}
      />
      <button
        className={`memo-button${unresolved.length ? " has-memo" : ""}`}
        onClick={() => setOpen(true)}
      >
        メモ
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
      className="overlay"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
          メモ<span style={{ color: "#7aa2f7" }}>（{name}）</span>
        </h2>
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 12px" }}>
          チェックを入れると解決済みになります。
        </p>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {memos.length === 0 && (
            <p style={{ color: "#666", fontSize: 14 }}>メモはまだありません。</p>
          )}
          <ul className="memo-list">
            {memos.map((m) => (
              <li key={m.id} className={m.resolved ? "resolved" : ""}>
                <input
                  type="checkbox"
                  title={m.resolved ? "未解決に戻す" : "解決済みにする"}
                  checked={!!m.resolved}
                  onChange={() => patch(m.id, { resolved: !m.resolved })}
                />
                <AutoTextarea
                  className="memo-text"
                  value={m.text}
                  onChange={(e) => patch(m.id, { text: e.target.value })}
                />
                <button
                  className="link-button danger"
                  onClick={() => onChange(memos.filter((x) => x.id !== m.id))}
                >
                  削除
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <AutoTextarea
            autoFocus
            style={{ flex: 1, fontSize: 14, padding: 6 }}
            placeholder="新しいメモ (Shift+Enter で改行)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                add();
              }
            }}
          />
          <button onClick={add} disabled={!text.trim()}>
            追加
          </button>
        </div>
        <div
          style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}
        >
          <button className="primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// 内容に合わせて高さが伸びる textarea
function AutoTextarea(props) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

function Counter({ label, kind, value, onAdd }) {
  return (
    <button
      className={`counter-plus ${kind}`}
      title="クリックで +1 / 右クリックで -1"
      onClick={() => onAdd(1)}
      onContextMenu={(e) => {
        e.preventDefault();
        onAdd(-1);
      }}
    >
      {label} {value}
    </button>
  );
}

// STG練習ツールと同じダークテーマ
function GlobalStyles() {
  return (
    <style jsx global>{`
      html,
      body {
        margin: 0;
        background: #121212;
        color: #e6e6e6;
        color-scheme: dark;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      a {
        color: #7aa2f7;
      }
      .layout {
        display: flex;
        align-items: flex-start;
        min-height: 100vh;
      }
      .left-pane {
        width: 520px;
        flex-shrink: 0;
        box-sizing: border-box;
        padding: 16px 24px 32px;
      }
      .memo-pane {
        flex: 1;
        min-width: 0;
        position: sticky;
        top: 0;
        height: 100vh;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        padding: 32px 24px 24px;
        border-left: 1px solid #2c2c2c;
      }
      .main-memo {
        flex: 1;
        width: 100%;
        resize: none;
        overflow: auto;
        font-size: 15px;
        line-height: 1.6;
        padding: 12px;
      }
      input,
      textarea,
      select {
        background: #1e1e1e;
        color: #e6e6e6;
        border: 1px solid #3a3a3a;
        border-radius: 6px;
        padding: 8px;
        font-size: 16px;
        box-sizing: border-box;
        min-width: 0;
      }
      textarea {
        font-family: inherit;
        line-height: 1.4;
        resize: none;
        overflow: hidden;
      }
      input:focus,
      textarea:focus,
      select:focus {
        outline: none;
        border-color: #7aa2f7;
      }
      .project-select {
        flex: 1 1 160px;
        padding: 6px 8px;
        cursor: pointer;
      }
      button {
        background: #2a2a2a;
        color: #e6e6e6;
        border: 1px solid #3a3a3a;
        border-radius: 6px;
        padding: 8px 12px;
        font-size: 14px;
        cursor: pointer;
      }
      button:hover {
        background: #333;
      }
      button:disabled {
        opacity: 0.5;
        cursor: default;
      }
      button.primary {
        background: #3d59a1;
        border-color: #4a6bc0;
        color: #fff;
      }
      button.primary:hover:not(:disabled) {
        background: #4a6bc0;
      }
      .link-button {
        background: transparent;
        border: none;
        padding: 0 4px;
        color: #999;
        font-size: 12px;
      }
      .link-button:hover {
        background: transparent;
        color: #e6e6e6;
      }
      .link-button.danger {
        color: #e06c75;
      }
      .label {
        color: #999;
        font-size: 13px;
        font-weight: normal;
        margin-right: 8px;
      }
      .card {
        background: #1a1a1a;
        border: 1px solid #2c2c2c;
        border-radius: 8px;
        padding: 10px 14px;
      }
      .section-title {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 8px;
        margin: 0 0 4px;
        padding: 8px 0 6px;
        font-size: 17px;
        font-weight: bold;
        color: #7aa2f7;
        border-bottom: 1px solid #3a3a3a;
      }
      .winloss {
        font-variant-numeric: tabular-nums;
      }
      .win {
        color: #7aa2f7;
      }
      .loss {
        color: #e06c75;
      }
      .champ-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        margin: 0 -8px;
        border-bottom: 1px solid #242424;
        border-radius: 8px;
        cursor: pointer;
        user-select: none;
      }
      .champ-row.selected {
        background: #1a2233;
        box-shadow: inset 0 0 0 2px #7aa2f7;
      }
      .champ-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .counter-plus {
        min-width: 48px;
        height: 32px;
        padding: 0 8px;
        font-weight: bold;
        font-variant-numeric: tabular-nums;
      }
      .counter-plus.win {
        background: #3d59a1;
        border-color: #4a6bc0;
        color: #fff;
      }
      .counter-plus.win:hover {
        background: #4a6bc0;
      }
      .counter-plus.loss {
        background: #7a3a40;
        border-color: #a04a52;
        color: #fff;
      }
      .counter-plus.loss:hover {
        background: #a04a52;
      }
      .memo-button {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 32px;
        padding: 0 8px;
        font-size: 13px;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .memo-button.has-memo {
        color: #e06c75;
        border-color: #6b2f35;
      }
      .overlay {
        position: fixed;
        inset: 0;
        z-index: 100;
        background: rgba(0, 0, 0, 0.6);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .dialog {
        width: 100%;
        max-width: 480px;
        max-height: 85vh;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
        background: #1a1a1a;
        border: 1px solid #3a3a3a;
        border-radius: 12px;
        padding: 20px 24px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
      }
      .memo-list {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .memo-list li {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 4px 0;
      }
      .memo-list li::before {
        content: "•";
        color: #666;
        line-height: 29px;
      }
      .memo-list input[type="checkbox"] {
        width: 16px;
        height: 16px;
        margin: 6px 0 0;
        accent-color: #9ece6a;
      }
      .memo-list .link-button {
        line-height: 29px;
      }
      .memo-text {
        flex: 1;
        font-size: 14px;
        padding: 4px 6px;
        background: transparent;
        border-color: transparent;
      }
      .memo-text:hover,
      .memo-text:focus {
        border-color: #3a3a3a;
      }
      .memo-list li.resolved .memo-text {
        color: #666;
        text-decoration: line-through;
      }
    `}</style>
  );
}
