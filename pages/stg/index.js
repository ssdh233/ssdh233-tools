import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";

// 保存先のキー。項目と記録はプロジェクトごとに「キー:プロジェクトID」で保存する
const PROJECTS_KEY = "stg-projects";
const ITEMS_KEY = "stg-items";
const RECORDS_KEY = "stg-records";
const itemsKey = (projectId) => `${ITEMS_KEY}:${projectId}`;
const recordsKey = (projectId) => `${RECORDS_KEY}:${projectId}`;

// 通過率の種類
const KINDS = [
  { key: "practice", label: "練習" },
  { key: "real", label: "本番" },
];

let nextId = 1;
const genId = () => `${Date.now()}-${nextId++}`;
// ID の先頭は作成時刻なので、項目や記録がいつ作られたかが分かる
const createdAt = (id) => Number(String(id).split("-")[0]) || 0;

// type: "item" は通過率つきの項目、"stage" はステージ見出し（計算には含めない）
function newItem(type = "item", name = "") {
  const id = genId();
  return type === "stage" ? { id, type, name } : { id, type, name, practice: "" };
}

// 古い形式のデータを今の形式にする
// - 通過率が1つの rate → 練習の通過率
// - 直入力していた本番の通過率 real → 記録から計算するようになったので捨てる
function migrate(it) {
  if (it.type === "stage") return it;
  const { rate, real, ...rest } = it;
  return { practice: rate ?? "", ...rest };
}

const isStage = (it) => it.type === "stage";

// ステージ左側の確率リストの幅
const STAGE_LIST_WIDTH = 240;
const RATE_INPUT_WIDTH = 88;
const REAL_CELL_WIDTH = 120;
const PRACTICE_BUTTON_WIDTH = 52;
const MEMO_BUTTON_WIDTH = 64;

// 項目のメモ: [{ id, text, resolved }]。未解決のメモ
const memosOf = (it) => it.memos || [];
const unresolvedMemos = (it) => memosOf(it).filter((m) => !m.resolved);

// 通過率の文字列を 0〜1 の数値にする。不正な値なら null
function parseRate(rate) {
  if (rate === "" || rate == null) return null;
  const n = Number(rate);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n / 100;
}

// 各項目の「ちょうど m ミス」の確率 dists[i][m] から、全体で「ちょうど k ミス」の確率を求める
// 練習は通過率 p から [p, 1-p]（失敗 = 1ミス）、本番は記録でのミス数の割合
function missDistribution(dists) {
  let dp = [1];
  for (const dist of dists) {
    const next = new Array(dp.length + dist.length - 1).fill(0);
    dp.forEach((a, i) => {
      dist.forEach((b, j) => {
        next[i + j] += a * b;
      });
    });
    dp = next;
  }
  return dp;
}

function formatPercent(x) {
  return `${(x * 100).toFixed(2)}%`;
}

// 「k ミス以下」の確率の一覧（k = 0, 1, ...）
function atMostList(dists) {
  let cumulative = 0;
  return missDistribution(dists).map((p) => Math.min((cumulative += p), 1));
}

// 記録の missed（同じ項目IDが n 回入っていれば n ミス）を { 項目ID: ミス数 } にする
function countMisses(missed) {
  const counts = {};
  for (const id of missed) counts[id] = (counts[id] || 0) + 1;
  return counts;
}

// クリアライン: 残りの項目で goal ミス以下に収まる確率が line 以上になる、
// 「ここまでのミス数」の上限 k と、その時の確率 p。0ミスでも届かなければ null
function clearLine(dists, goal, line) {
  const list = atMostList(dists);
  for (let k = goal; k >= 0; k--) {
    const rest = goal - k;
    const p = rest < list.length ? list[rest] : 1;
    if (p >= line) return { k, p };
  }
  return null;
}

const hasAnyRate = (ratesByKind) => KINDS.some((k) => ratesByKind[k.key].length > 0);

// 「k ミス以下」の確率を練習・本番で並べた表
// ratesByKind: { practice: [...], real: [...] }
// maxMiss: 表示するミス数の上限（0〜maxMiss ミス以下まで出す）
function MissTable({ ratesByKind, compact = false, maxMiss = Infinity }) {
  const lists = KINDS.map((k) => atMostList(ratesByKind[k.key]));
  const rows = Math.min(Math.max(...lists.map((l) => l.length)), maxMiss + 1);
  const pad = compact ? "3px 0" : "6px 0";
  const num = { padding: pad, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: compact ? 13 : 15 }}>
      <thead>
        <tr style={{ color: "#999", fontSize: 12 }}>
          <th style={{ padding: pad }} />
          {KINDS.map((k) => (
            <th key={k.key} style={{ ...num, fontWeight: "normal" }}>
              {k.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rows }, (_, i) => (
          <tr key={i} style={{ borderBottom: "1px solid #2a2a2a" }}>
            <td style={{ padding: pad, color: compact ? "#999" : undefined }}>{i}ミス以下</td>
            {KINDS.map((k, j) => {
              const list = lists[j];
              // 項目がない種類は「-」、項目数を超えたミス数は 100%
              const text =
                ratesByKind[k.key].length === 0 ? "-" : formatPercent(i < list.length ? list[i] : 1);
              return (
                <td key={k.key} style={{ ...num, fontWeight: compact ? 600 : undefined }}>
                  {text}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ステージごとにまとめる。最初の見出しより前の項目は見出しなしのグループ
function groupItems(items) {
  const groups = [];
  items.forEach((it, index) => {
    if (isStage(it)) {
      groups.push({ key: it.id, stage: it, stageIndex: index, rows: [] });
      return;
    }
    if (groups.length === 0) groups.push({ key: "no-stage", stage: null, rows: [] });
    groups[groups.length - 1].rows.push({ it, index });
  });
  return groups;
}

function usePersistentState(key, initial, transform = (x) => x) {
  const [value, setValue] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) setValue(transform(saved));
    } catch (e) {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }, [value, loaded]);
  return [value, setValue];
}

// 日時を datetime-local 入力欄の形式にする
function toLocalInput(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTime(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 本番の記録を追加・編集するダイアログ
// stageKey を指定すると、そのステージの項目だけを記録する（null なら全項目）
// editing に記録を渡すと編集モード（その回のミス・END・日時を直せる）
// END を指定すると、END より後ろの項目はプレイしていない扱いになる
function RecordDialog({ items, stageKey, editing = null, onCancel, onSubmit }) {
  let groups = groupItems(items);
  // ステージが1つもなければ、見出しなしのグループを用意しておく（新規項目の追加先）
  if (groups.length === 0) {
    groups.push({ key: "no-stage", stage: null, rows: [] });
  }
  // 編集時も、範囲内（全体かそのステージ）の今ある項目をすべて出す（あとで追加した項目も含む）
  if (stageKey) groups = groups.filter((g) => g.key === stageKey);
  const target = stageKey ? items.find((it) => it.id === stageKey) : null;

  // { 項目ID: ミス数 }。チェックを入れると 1、＋で 2 以上にできる
  const [missed, setMissed] = useState(() => countMisses(editing ? editing.missed : []));
  const [at, setAt] = useState(() => toLocalInput(editing ? editing.at : Date.now()));
  const [drafts, setDrafts] = useState({}); // グループごとの新規項目 { groupKey: [item] }
  const [inputs, setInputs] = useState({}); // グループごとの新規項目名の入力欄
  const [endId, setEndId] = useState(editing ? editing.endId || null : null);

  const toggle = (id) =>
    setMissed((m) => {
      const next = { ...m };
      next[id] ? delete next[id] : (next[id] = 1);
      return next;
    });
  const changeCount = (id, delta) =>
    setMissed((m) => ({ ...m, [id]: Math.max(1, (m[id] || 1) + delta) }));

  const addDraft = (groupKey) => {
    const name = (inputs[groupKey] || "").trim();
    if (!name) return;
    setDrafts((d) => ({ ...d, [groupKey]: [...(d[groupKey] || []), newItem("item", name)] }));
    setInputs((s) => ({ ...s, [groupKey]: "" }));
  };
  const removeDraft = (groupKey, id) => {
    setDrafts((d) => ({ ...d, [groupKey]: d[groupKey].filter((it) => it.id !== id) }));
    if (endId === id) setEndId(null);
    setMissed((m) => {
      const next = { ...m };
      delete next[id];
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // ダイアログに並んでいる順の項目ID。END より後ろはプレイしていない扱い
  const orderedIds = groups.flatMap((g) => [
    ...g.rows.map((r) => r.it.id),
    ...(drafts[g.key] || []).map((it) => it.id),
  ]);
  const endIndex = endId ? orderedIds.indexOf(endId) : -1;
  const playedIds = endIndex >= 0 ? orderedIds.slice(0, endIndex + 1) : orderedIds;
  const playedSet = new Set(playedIds);
  const isAfterEnd = (id) => !playedSet.has(id);

  const totalCount = playedIds.length;
  const totalMisses = Object.entries(missed)
    .filter(([id]) => playedSet.has(id))
    .reduce((a, [, n]) => a + n, 0);

  const renderMissRow = (it, isNew = false, groupKey = null) => {
    const after = isAfterEnd(it.id);
    const isEnd = endId === it.id;
    return (
    <label
      key={it.id}
      className={`miss-row${missed[it.id] && !after ? " checked" : ""}${after ? " after-end" : ""}`}
    >
      <input
        type="checkbox"
        disabled={after}
        checked={!!missed[it.id] && !after}
        onChange={() => toggle(it.id)}
      />
      <span style={{ flex: 1 }}>
        {it.name || <span style={{ color: "#666" }}>（名前なし）</span>}
        {isNew && <span className="new-badge">新規</span>}
      </span>
      {missed[it.id] && !after && (
        <span className="miss-count">
          <button
            disabled={missed[it.id] <= 1}
            onClick={(e) => {
              e.preventDefault();
              changeCount(it.id, -1);
            }}
          >
            −
          </button>
          <span>{missed[it.id]}ミス</span>
          <button
            onClick={(e) => {
              e.preventDefault();
              changeCount(it.id, 1);
            }}
          >
            ＋
          </button>
        </span>
      )}
      <button
        className={`end-button${isEnd ? " active" : ""}`}
        title={isEnd ? "END を解除" : "ここで終了（これより後ろはプレイ数に入れない）"}
        onClick={(e) => {
          e.preventDefault();
          setEndId(isEnd ? null : it.id);
        }}
      >
        END
      </button>
      {isNew && (
        <button
          className="link-button"
          onClick={(e) => {
            e.preventDefault();
            removeDraft(groupKey, it.id);
          }}
        >
          取消
        </button>
      )}
    </label>
    );
  };

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog">
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
          {editing ? "記録を編集" : "本番の記録を追加"}
          {target && <span style={{ color: "#7aa2f7" }}>（{target.name || "名前なし"}）</span>}
        </h2>
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 12px" }}>
          {editing ? (
            "ミスした項目のチェック、END、日時を直せます。"
          ) : (
            <>
              ミスした項目にチェックを入れてください。{target ? "このステージの" : "全"}
              項目のプレイ数が +1 され、チェックした項目だけミス数が +1 されます。
            </>
          )}
          <br />
          途中で終わった場合は、終わった項目の「END」を押すと、それより後ろはプレイ数に入りません。
        </p>
        <label
          style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#999", marginBottom: 16 }}
        >
          日時
          <input
            type="datetime-local"
            style={{ fontSize: 14, padding: 4 }}
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </label>

        <div style={{ overflowY: "auto", flex: 1, paddingRight: 8 }}>
          {groups.map((g) => (
            <div key={g.key} style={{ marginBottom: 20 }}>
              <h3 style={{ fontSize: 15, color: "#7aa2f7", margin: "0 0 6px" }}>
                {g.stage ? g.stage.name || "（名前なし）" : "ステージなし"}
              </h3>
              {g.rows.map(({ it }) => (
                renderMissRow(it)
              ))}
              {(drafts[g.key] || []).map((it) => (
                renderMissRow(it, true, g.key)
              ))}
              {!editing && (
                <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                  <input
                    style={{ flex: 1, fontSize: 14, padding: 6 }}
                    placeholder="新しい項目を追加"
                    value={inputs[g.key] || ""}
                    onChange={(e) => setInputs((s) => ({ ...s, [g.key]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) addDraft(g.key);
                    }}
                  />
                  <button onClick={() => addDraft(g.key)}>追加</button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 16 }}>
          <span style={{ flex: 1, color: "#999", fontSize: 13 }}>
            {totalCount} 項目 / 合計 {totalMisses} ミス
          </span>
          <button onClick={onCancel}>キャンセル</button>
          <button
            className="primary"
            disabled={totalCount === 0}
            onClick={() => {
              const time = new Date(at).getTime();
              // ミス数の分だけ項目IDを並べて保存する（2ミスなら同じIDが2つ）。END より後ろは除く
              const missedList = Object.entries(missed)
                .filter(([id]) => playedSet.has(id))
                .flatMap(([id, n]) => Array(n).fill(id));
              onSubmit({
                drafts,
                played: playedIds,
                endId: endIndex >= 0 ? endId : null,
                missed: missedList,
                at: Number.isFinite(time) ? time : Date.now(),
              });
            }}
          >
            {editing ? "保存" : "記録する"}
          </button>
        </div>
      </div>
    </div>
  );
}

// メモのダイアログ。変更はその場で項目に保存する
function MemoDialog({ item, onChange, onClose }) {
  const [text, setText] = useState("");
  const memos = memosOf(item);
  const setMemos = (next) => onChange(next);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    setMemos([...memos, { id: genId(), text: t, resolved: false }]);
    setText("");
  };
  const patch = (id, p) => setMemos(memos.map((m) => (m.id === id ? { ...m, ...p } : m)));

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" style={{ width: 480 }}>
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
          メモ<span style={{ color: "#7aa2f7" }}>（{item.name || "名前なし"}）</span>
        </h2>
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 12px" }}>
          チェックを入れると解決済みになります。未解決のメモがある項目は赤く表示されます。
        </p>

        <div style={{ overflowY: "auto", flex: 1 }}>
          {memos.length === 0 && <p style={{ color: "#666", fontSize: 14 }}>メモはまだありません。</p>}
          <ul className="memo-list">
            {memos.map((m) => (
              <li key={m.id} className={m.resolved ? "resolved" : ""}>
                <input
                  type="checkbox"
                  title={m.resolved ? "未解決に戻す" : "解決済みにする"}
                  checked={!!m.resolved}
                  onChange={() => patch(m.id, { resolved: !m.resolved })}
                />
                <input
                  className="memo-text"
                  value={m.text}
                  onChange={(e) => patch(m.id, { text: e.target.value })}
                />
                <button
                  className="link-button danger"
                  onClick={() => setMemos(memos.filter((x) => x.id !== m.id))}
                >
                  削除
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input
            autoFocus
            style={{ flex: 1, fontSize: 14, padding: 6 }}
            placeholder="新しいメモ"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
            }}
          />
          <button onClick={add} disabled={!text.trim()}>
            追加
          </button>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <button className="primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// 練習セッションのダイアログ。成功・失敗を数えて、完了で練習の通過率にする
function PracticeDialog({ item, onCancel, onSubmit }) {
  const [success, setSuccess] = useState(0);
  const [fail, setFail] = useState(0);
  const total = success + fail;
  const rate = total > 0 ? success / total : null;

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog" style={{ width: 400 }}>
        <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
          練習<span style={{ color: "#7aa2f7" }}>（{item.name || "名前なし"}）</span>
        </h2>
        <p style={{ color: "#999", fontSize: 13, margin: "0 0 16px" }}>
          成功・失敗を押して数え、「完了」でこのセッションの通過率を練習の通過率にします。
          {item.practice !== "" && <>（今の値: {item.practice}%）</>}
        </p>

        <div style={{ display: "flex", gap: 12 }}>
          {[
            { label: "成功", count: success, set: setSuccess, cls: "practice-success" },
            { label: "失敗", count: fail, set: setFail, cls: "practice-fail" },
          ].map((b) => (
            <div key={b.label} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              <button className={`practice-big ${b.cls}`} onClick={() => b.set((n) => n + 1)}>
                <span>{b.label}</span>
                <span className="practice-count">{b.count}</span>
              </button>
              <button
                style={{ fontSize: 12, padding: "2px 0" }}
                disabled={b.count === 0}
                onClick={() => b.set((n) => Math.max(0, n - 1))}
              >
                −1
              </button>
            </div>
          ))}
        </div>

        <div style={{ textAlign: "center", margin: "16px 0 0", fontVariantNumeric: "tabular-nums" }}>
          {rate === null ? (
            <span style={{ color: "#666" }}>通過率 -</span>
          ) : (
            <>
              通過率 <b style={{ fontSize: 20 }}>{formatPracticeRate(rate)}%</b>
              <span style={{ color: "#888", fontSize: 12 }}>
                {" "}
                ({success}/{total})
              </span>
            </>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button onClick={onCancel}>キャンセル</button>
          <button className="primary" disabled={total === 0} onClick={() => onSubmit(formatPracticeRate(rate))}>
            完了
          </button>
        </div>
      </div>
    </div>
  );
}

// 0〜1 の通過率を、練習の入力欄と同じ「%の数値文字列」にする（小数1桁まで）
const formatPracticeRate = (rate) => String(Math.round(rate * 1000) / 10);

// 1つのプロジェクトの画面
function ProjectView({ project, onBack }) {
  const [items, setItems] = usePersistentState(itemsKey(project.id), [], (list) => list.map(migrate));
  // 本番の記録（履歴）: { id, at, stageId, endId, played: [項目ID], missed: [項目ID] }
  // 本番の通過率はこの履歴から計算する
  const [records, setRecords] = usePersistentState(recordsKey(project.id), []);
  // 記録ダイアログの対象: null なら閉じている、"all" なら全項目、それ以外はステージID
  const [recordTarget, setRecordTarget] = useState(null);
  // 編集中の記録ID
  const [editingId, setEditingId] = useState(null);
  // 練習ダイアログを開いている項目ID
  const [practiceId, setPracticeId] = useState(null);
  // メモダイアログを開いている項目ID
  const [memoId, setMemoId] = useState(null);
  const editingRecord = records.find((r) => r.id === editingId) || null;

  const updateItem = (id, patch) =>
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  // 指定位置に項目かステージ見出しを入れて、その名前欄にフォーカスする
  const insertAt = (index, type) => {
    const item = newItem(type);
    setItems((list) => [...list.slice(0, index), item, ...list.slice(index)]);
    focusId.current = item.id;
    setMenuId(null);
  };
  const removeItem = (id) => {
    setItems((list) => list.filter((it) => it.id !== id));
    setMenuId(null);
  };
  // 隣が同じステージ内の項目なら入れ替えられる（ステージ見出しはまたがない）
  const canMove = (index, dir) => {
    const neighbor = items[index + dir];
    return !isStage(items[index]) && neighbor !== undefined && !isStage(neighbor);
  };
  const moveItem = (index, dir) => {
    if (!canMove(index, dir)) return;
    setItems((list) => {
      const next = [...list];
      [next[index], next[index + dir]] = [next[index + dir], next[index]];
      return next;
    });
  };

  // 本番の記録を保存する。新規項目は各グループの末尾に追加する
  // ステージ単位の記録なら、そのステージの項目だけをプレイしたことにする
  const submitRecord = ({ drafts, played, endId, missed, at }) => {
    const stageId = recordTarget === "all" ? null : recordTarget;
    const nextItems = [];
    const groups = groupItems(items);
    if (groups.length === 0) groups.push({ key: "no-stage", stage: null, rows: [] });
    for (const g of groups) {
      if (g.stage) nextItems.push(g.stage);
      nextItems.push(...g.rows.map((r) => r.it), ...(drafts[g.key] || []));
    }
    setItems(nextItems);
    setRecords((list) => [...list, { id: genId(), at, stageId, endId, played, missed }]);
    setRecordTarget(null);
  };

  const saveEditedRecord = ({ played, endId, missed, at }) => {
    setRecords((list) =>
      list.map((r) => (r.id === editingId ? { ...r, played, endId, missed, at } : r))
    );
    setEditingId(null);
  };
  const deleteRecord = (id) => {
    if (!window.confirm("この記録を削除しますか？")) return;
    setRecords((list) => list.filter((r) => r.id !== id));
  };

  // 項目ごとの本番のプレイ数・ミス数
  // 記録の played に入っている項目はプレイしたものとして数える。
  // さらに、記録より後に追加した項目は、その記録の範囲内（全体、または同じステージ）で
  // END より前にあれば、通過したものとして数える
  const stageOf = {}; // 項目ID → 所属ステージID（最初の見出しより前なら null）
  {
    let current = null;
    for (const it of items) {
      if (isStage(it)) current = it.id;
      else stageOf[it.id] = current;
    }
  }
  // stats[id] = { plays, passes, counts }。counts[m] は「m ミスした回数」
  const stats = {};
  for (const it of items) {
    if (!isStage(it)) stats[it.id] = { plays: 0, passes: 0, counts: [0] };
  }
  const position = Object.fromEntries(items.map((it, i) => [it.id, i]));
  for (const r of records) {
    const played = new Set(r.played);
    const missCounts = countMisses(r.missed);
    const recordTime = createdAt(r.id);
    const endPos = r.endId != null && position[r.endId] != null ? position[r.endId] : Infinity;
    for (const id in stats) {
      if (!played.has(id)) {
        const covered = !r.stageId || r.stageId === stageOf[id];
        const addedLater = createdAt(id) > recordTime;
        if (!covered || !addedLater || position[id] > endPos) continue;
      }
      const s = stats[id];
      const m = missCounts[id] || 0;
      s.plays++;
      if (m === 0) s.passes++;
      while (s.counts.length <= m) s.counts.push(0);
      s.counts[m]++;
    }
  }

  // 面ごとの本番の通過記録: stageStats[ステージID] = { passes, counts }。counts[m] は「その面を m ミスで通過した回数」
  // その面を最後まで通った記録だけ数える（面の途中や手前で END した記録は除く）
  const stageStats = {};
  items.forEach((st, i) => {
    if (!isStage(st)) return;
    const next = items.findIndex((it, j) => j > i && isStage(it));
    const stageEnd = next === -1 ? items.length : next; // この面の項目は (i, stageEnd)
    const ids = new Set(items.slice(i + 1, stageEnd).map((it) => it.id));
    const s = { passes: 0, counts: [0] };
    for (const r of records) {
      if (r.stageId && r.stageId !== st.id) continue;
      if (!r.played.some((id) => ids.has(id))) continue;
      const endPos = r.endId != null && position[r.endId] != null ? position[r.endId] : Infinity;
      if (endPos < stageEnd) continue;
      const m = r.missed.filter((id) => ids.has(id)).length;
      s.passes++;
      while (s.counts.length <= m) s.counts.push(0);
      s.counts[m]++;
    }
    stageStats[st.id] = s;
  });
  const stageTitle = (id) => {
    const s = stageStats[id];
    if (!s || s.passes === 0) return "本番でこの面を通過した記録はまだありません";
    return [
      `合計: ${s.passes}回`,
      ...s.counts.map((n, m) => `${m}ミス: ${n}回 (${((n / s.passes) * 100).toFixed(1)}%)`),
    ].join("\n");
  };

  // 項目の通過率（0〜1）。練習は入力値（なければ本番の値で代用）、本番は 通過数 / プレイ数
  const rateOf = (it, kind) => {
    if (kind === "practice") {
      const p = parseRate(it.practice);
      return p !== null ? p : rateOf(it, "real");
    }
    const s = stats[it.id];
    return s && s.plays > 0 ? s.passes / s.plays : null;
  };
  // 練習の通過率が入っておらず、本番の値で代用しているか
  const practiceFallback = (it) => parseRate(it.practice) === null && rateOf(it, "real") !== null;
  // 項目の「m ミスする確率」の分布。練習は失敗 = 1ミス、本番は記録のミス数の割合
  const distOf = (it, kind) => {
    if (kind === "practice") {
      const p = rateOf(it, "practice");
      return p === null ? null : [p, 1 - p];
    }
    const s = stats[it.id];
    return s && s.plays > 0 ? s.counts.map((n) => n / s.plays) : null;
  };
  const collectRates = (list) => {
    const result = {};
    for (const k of KINDS) {
      result[k.key] = list.map((it) => distOf(it, k.key)).filter((d) => d !== null);
    }
    return result;
  };

  // 編集モード。オフの時は項目名・練習の通過率・メニューを編集できない
  const [editMode, setEditMode] = useState(false);
  // 開いている行メニューの項目ID
  const [menuId, setMenuId] = useState(null);
  const focusId = useRef(null);

  useEffect(() => {
    if (!focusId.current) return;
    const el = document.getElementById(`name-${focusId.current}`);
    if (el) el.focus();
    focusId.current = null;
  }, [items]);

  // メニューの外をクリックしたら閉じる
  useEffect(() => {
    if (menuId === null) return;
    const close = (e) => {
      if (!e.target.closest(".row-menu")) setMenuId(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuId]);

  // 「どのステージまで」を集計するか（ステージID）。未設定・削除済みなら最後のステージまで
  const stageList = items.filter(isStage);
  const [upToId, setUpToId] = useState(null);
  const upToKey = `stg-upto:${project.id}`;
  useEffect(() => {
    try {
      setUpToId(localStorage.getItem(upToKey));
    } catch (e) {}
  }, [upToKey]);
  const changeUpTo = (id) => {
    setUpToId(id);
    try {
      localStorage.setItem(upToKey, id);
    } catch (e) {}
  };
  const upToStage = stageList.find((st) => st.id === upToId) || stageList[stageList.length - 1] || null;

  // 選んだステージまで（最初の見出しより前の項目も含む）の項目
  const itemsUpTo = (stage) => {
    if (!stage) return items.filter((it) => !isStage(it));
    const end = items.indexOf(stage);
    const nextStage = items.findIndex((it, i) => i > end && isStage(it));
    const slice = nextStage === -1 ? items : items.slice(0, nextStage);
    return slice.filter((it) => !isStage(it));
  };
  const rateItems = itemsUpTo(upToStage);
  const totalRates = collectRates(rateItems);

  // クリア目標: [目標ミス数, ライン(%), 目標の面ID]。
  // 各面の開始時に何ミス以内なら「目標の面まで目標ミス数以下」の確率がラインを超えるかを出す
  const [goal, setGoal] = usePersistentState(`stg-goal:${project.id}`, ["8", "10", null]);
  const setGoalAt = (i, v) => setGoal((g) => Object.assign([...g], { [i]: v }));
  // 目標の面。未設定・削除済みなら「6面」という名前の面、なければ最後の面
  const goalStage =
    stageList.find((st) => st.id === goal[2]) ||
    stageList.find((st) => st.name.trim() === "6面") ||
    stageList[stageList.length - 1] ||
    null;
  const goalItems = itemsUpTo(goalStage);
  const goalMiss = /^\d+$/.test(String(goal[0]).trim()) ? Number(goal[0]) : null;
  const goalLine = parseRate(goal[1]);
  const goalItemPos = Object.fromEntries(goalItems.map((it, i) => [it.id, i]));
  // グループの最初の項目から、目標の面の最後までの通過率。範囲外なら null
  const remainingRatesOf = (g) => {
    const first = g.rows.find((r) => goalItemPos[r.it.id] != null);
    return first ? collectRates(goalItems.slice(goalItemPos[first.it.id])) : null;
  };
  const goalStageName = goalStage ? goalStage.name || "（名前なし）" : "最後";

  // 到達ライン: 目標の面までの各項目について「その項目までを目標ミス数以下で通せる確率」を求め、
  // 確率 X 以上で通せる一番遠い項目を出す。通過率のない項目は 0ミス扱い
  const REACH_LEVELS = [0.01, 0.05, 0.1, 0.25, 0.5];
  const reachOf = (kind) => {
    if (goalMiss === null) return null;
    const probs = []; // probs[i] = goalItems[i] までを goalMiss 以下で通す確率
    let dp = [1];
    let any = false;
    for (const it of goalItems) {
      const d = distOf(it, kind);
      if (d) {
        any = true;
        dp = missDistribution([dp, d]).slice(0, goalMiss + 1);
      }
      probs.push(dp.reduce((a, b) => a + b, 0));
    }
    if (!any) return null;
    return REACH_LEVELS.map((x) => {
      let last = -1;
      probs.forEach((p, i) => {
        if (p >= x - 1e-12) last = i;
      });
      return {
        x,
        it: last >= 0 ? goalItems[last] : null,
        done: last === goalItems.length - 1,
        p: last >= 0 ? probs[last] : null,
      };
    });
  };
  const reach = Object.fromEntries(KINDS.map((k) => [k.key, reachOf(k.key)]));
  const practiceMissing = rateItems.length - totalRates.practice.length;
  const practiceFallbackCount = rateItems.filter(practiceFallback).length;
  const realMissing = rateItems.length - totalRates.real.length;

  const groups = groupItems(items);
  const itemById = Object.fromEntries(items.map((it) => [it.id, it]));

  const renderRow = (it, index) => {
    // 編集モードでない時はメニューの代わりに同じ幅の空きを置いて、列をそろえる
    const menu = !editMode ? (
      <span style={{ width: 32, flexShrink: 0 }} />
    ) : (
      <div className="row-menu" style={{ position: "relative" }}>
        <button
          className="menu-toggle"
          aria-label="メニュー"
          onClick={() => setMenuId(menuId === it.id ? null : it.id)}
        >
          ⋮
        </button>
        {menuId === it.id && (
          <div className="menu">
            {!isStage(it) && (
              <>
                <button disabled={!canMove(index, -1)} onClick={() => moveItem(index, -1)}>
                  上へ移動
                </button>
                <button disabled={!canMove(index, 1)} onClick={() => moveItem(index, 1)}>
                  下へ移動
                </button>
                <div style={{ borderTop: "1px solid #3a3a3a", margin: "4px 0" }} />
              </>
            )}
            {/* ステージ見出しの上に項目を足すと前のステージに入ってしまうので、見出しでは「下」だけ */}
            {!isStage(it) && <button onClick={() => insertAt(index, "item")}>上に項目を追加</button>}
            <button onClick={() => insertAt(index + 1, "item")}>下に項目を追加</button>
            <div style={{ borderTop: "1px solid #3a3a3a", margin: "4px 0" }} />
            <button onClick={() => insertAt(index, "stage")}>上にステージを追加</button>
            <button onClick={() => insertAt(index + 1, "stage")}>下にステージを追加</button>
            <button className="danger" onClick={() => removeItem(it.id)}>
              削除
            </button>
          </div>
        )}
      </div>
    );

    if (isStage(it)) {
      return (
        <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          {editMode ? (
            <input
              id={`name-${it.id}`}
              className="stage-name"
              style={{ flex: 1 }}
              placeholder="ステージ名（例: 6面）"
              value={it.name}
              onChange={(e) => updateItem(it.id, { name: e.target.value })}
            />
          ) : (
            <div className="stage-name view" style={{ flex: 1 }} title={stageTitle(it.id)}>
              {it.name || <span className="empty">（名前なし）</span>}
            </div>
          )}
          <button style={{ padding: "4px 10px", fontSize: 13 }} onClick={() => setRecordTarget(it.id)}>
            このステージを記録
          </button>
          {menu}
        </div>
      );
    }

    const practiceInvalid = it.practice !== "" && parseRate(it.practice) === null;
    const s = stats[it.id];
    const real = rateOf(it, "real");
    const unresolved = unresolvedMemos(it);
    const memoTitle = unresolved.length ? unresolved.map((m) => `・${m.text}`).join("\n") : undefined;
    return (
      <div key={it.id} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
        {editMode ? (
          <>
            <input
              id={`name-${it.id}`}
              style={{ flex: 1 }}
              className={unresolved.length ? "has-memo" : ""}
              title={memoTitle}
              placeholder="項目名"
              value={it.name}
              onChange={(e) => updateItem(it.id, { name: e.target.value })}
            />
            <input
              style={{ width: RATE_INPUT_WIDTH }}
              className={practiceInvalid ? "invalid" : ""}
              type="text"
              inputMode="decimal"
              placeholder="練習 %"
              value={it.practice}
              onChange={(e) => updateItem(it.id, { practice: e.target.value })}
            />
          </>
        ) : (
          <>
            <div
              className={`view-cell${unresolved.length ? " has-memo" : ""}`}
              style={{ flex: 1 }}
              title={memoTitle}
            >
              {it.name || <span className="empty">（名前なし）</span>}
            </div>
            <div
              className={`view-cell${practiceInvalid ? " invalid" : ""}`}
              style={{ width: RATE_INPUT_WIDTH, fontVariantNumeric: "tabular-nums" }}
            >
              {it.practice !== "" ? (
                `${it.practice}%`
              ) : practiceFallback(it) ? (
                <span className="empty" title="練習の通過率がないので本番の値を使っています">
                  ({formatPracticeRate(real)}%)
                </span>
              ) : (
                <span className="empty">-</span>
              )}
            </div>
          </>
        )}
        <div
          className="real-cell"
          style={{ width: REAL_CELL_WIDTH }}
          title={
            real === null
              ? undefined
              : s.counts
                  .map((n, m) => `${m}ミス: ${((n / s.plays) * 100).toFixed(1)}% (${n}/${s.plays})`)
                  .join("\n")
          }
        >
          {real === null ? (
            <span style={{ color: "#666" }}>-</span>
          ) : (
            <>
              <span>{formatPercent(real)}</span>
              <span className="sub">
                {s.passes}/{s.plays}
              </span>
            </>
          )}
        </div>
        <button
          style={{ width: PRACTICE_BUTTON_WIDTH, padding: "4px 0", fontSize: 13, flexShrink: 0 }}
          onClick={() => setPracticeId(it.id)}
        >
          練習
        </button>
        <button
          className={`memo-button${unresolved.length ? " has-memo" : ""}`}
          style={{ width: MEMO_BUTTON_WIDTH }}
          onClick={() => setMemoId(it.id)}
        >
          メモ{memosOf(it).length > 0 && <span className="memo-count">{unresolved.length}/{memosOf(it).length}</span>}
        </button>
        {menu}
      </div>
    );
  };

  return (
    <>
      <main style={{ maxWidth: 1280, margin: "auto", padding: "16px 32px" }}>
        <div style={{ margin: "8px 0 0" }}>
          <button className="link-button" style={{ fontSize: 13, padding: 0 }} onClick={onBack}>
            ← プロジェクト一覧
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, margin: "8px 0 24px" }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{project.name || "（名前なし）"}</h1>
          <button
            className={editMode ? "primary" : ""}
            onClick={() => {
              setEditMode(!editMode);
              setMenuId(null);
            }}
          >
            {editMode ? "編集を終了" : "編集"}
          </button>
        </div>

        <div style={{ display: "flex", gap: 40, alignItems: "flex-start" }}>
          <section style={{ flex: 1, minWidth: 0 }}>
            {/* 列見出し */}
            <div
              style={{
                display: "flex",
                gap: 8,
                marginLeft: STAGE_LIST_WIDTH + 24,
                marginBottom: 4,
                fontSize: 12,
                color: "#999",
              }}
            >
              <span style={{ flex: 1 }}>項目</span>
              <span style={{ width: RATE_INPUT_WIDTH }}>練習 (%)</span>
              <span style={{ width: REAL_CELL_WIDTH, paddingLeft: 4 }}>本番（通過/プレイ）</span>
              <span style={{ width: PRACTICE_BUTTON_WIDTH }} />
              <span style={{ width: MEMO_BUTTON_WIDTH }} />
              <span style={{ width: 32 }} />
            </div>

            {groups.map((g) => {
              const stageRates = g.stage ? collectRates(g.rows.map((r) => r.it)) : null;
              const remaining = goalMiss !== null && goalLine !== null ? remainingRatesOf(g) : null;
              return (
                <div key={g.key} style={{ marginBottom: 24 }}>
                  {/* ステージ見出し（全幅） */}
                  {g.stage && renderRow(g.stage, g.stageIndex)}

                  <div style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
                    {/* 左: このステージの「k ミス以下」の確率 */}
                    <div style={{ width: STAGE_LIST_WIDTH, flexShrink: 0 }}>
                      {remaining && hasAnyRate(remaining) && (
                        <div className="clear-line" title={`この面の開始時点で何ミス以内ならクリア（${goalStageName}までを${goalMiss}ミス以下）できる確率が${goal[1]}%以上か`}>
                          <div className="clear-line-title">
                            クリア {goal[1]}%ライン（面開始時）
                          </div>
                          {KINDS.map((k) => {
                            if (remaining[k.key].length === 0)
                              return (
                                <div key={k.key} className="clear-line-row">
                                  <span>{k.label}</span>
                                  <span className="empty">-</span>
                                </div>
                              );
                            const r = clearLine(remaining[k.key], goalMiss, goalLine);
                            return (
                              <div key={k.key} className="clear-line-row">
                                <span>{k.label}</span>
                                {r ? (
                                  <span>
                                    <b>{r.k}ミス以内</b>
                                    <span className="sub"> {formatPercent(r.p)}</span>
                                  </span>
                                ) : (
                                  <span style={{ color: "#e06c75" }}>届かない</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {stageRates && hasAnyRate(stageRates) && (
                        <MissTable ratesByKind={stageRates} compact maxMiss={5} />
                      )}
                    </div>

                    {/* 右: 項目 */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {g.rows.map(({ it, index }) => renderRow(it, index))}
                    </div>
                  </div>
                </div>
              );
            })}

            {rateItems.length === 0 && (
              <p style={{ marginLeft: STAGE_LIST_WIDTH + 24, color: "#999", fontSize: 14 }}>
                項目は「編集」か「本番の記録を追加」から追加できます。
              </p>
            )}
            {editMode && (
              <div style={{ display: "flex", gap: 8, marginLeft: STAGE_LIST_WIDTH + 24 }}>
                <button style={{ flex: 1 }} onClick={() => insertAt(items.length, "item")}>
                  ＋ 項目を追加
                </button>
                <button style={{ flex: 1 }} onClick={() => insertAt(items.length, "stage")}>
                  ＋ ステージを追加
                </button>
              </div>
            )}
          </section>

          <aside style={{ width: 320, flexShrink: 0, position: "sticky", top: 16 }}>
            <button
              className="primary"
              style={{ width: "100%", padding: "12px", fontSize: 15 }}
              onClick={() => setRecordTarget("all")}
            >
              本番の記録を追加
            </button>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                margin: "8px 0 24px",
                fontSize: 13,
                color: "#999",
              }}
            >
              <span>記録 {records.length} 件</span>
              {records.length > 0 && (
                <a href="#history" style={{ color: "#999", fontSize: 12 }}>
                  履歴を見る
                </a>
              )}
            </div>

            <h2 style={{ fontSize: 18, margin: "0 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
              {stageList.length > 0 ? (
                <>
                  <select
                    className="upto-select"
                    value={upToStage ? upToStage.id : ""}
                    onChange={(e) => changeUpTo(e.target.value)}
                  >
                    {stageList.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name || "（名前なし）"}
                      </option>
                    ))}
                  </select>
                  までのミス数
                </>
              ) : (
                "全項目を通した時のミス数"
              )}
            </h2>
            <div className="goal-settings">
              クリア条件:
              {stageList.length > 0 && (
                <>
                  <select
                    className="upto-select"
                    value={goalStage ? goalStage.id : ""}
                    onChange={(e) => setGoalAt(2, e.target.value)}
                  >
                    {stageList.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name || "（名前なし）"}
                      </option>
                    ))}
                  </select>
                  まで
                </>
              )}
              <input
                className={goalMiss === null ? "invalid" : ""}
                inputMode="numeric"
                value={goal[0]}
                onChange={(e) => setGoalAt(0, e.target.value)}
              />
              ミス以下、ライン
              <input
                className={goalLine === null ? "invalid" : ""}
                inputMode="decimal"
                value={goal[1]}
                onChange={(e) => setGoalAt(1, e.target.value)}
              />
              %
            </div>
            {goalMiss !== null && KINDS.some((k) => reach[k.key]) && (
              <div style={{ marginBottom: 24 }}>
                <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>到達ライン</h2>
                <p style={{ color: "#999", fontSize: 12, margin: "0 0 6px" }}>
                  {goalMiss}ミス以内で進んだ時、その確率で到達できる一番先の項目（{goalStageName}の最後まで行けばクリア）
                </p>
                <table className="reach-table">
                  <thead>
                    <tr>
                      <th />
                      {KINDS.map((k) => (
                        <th key={k.key}>{k.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {REACH_LEVELS.map((x, i) => (
                      <tr key={x}>
                        <td className="reach-level">{x * 100}%</td>
                        {KINDS.map((k) => {
                          const r = reach[k.key] && reach[k.key][i];
                          if (!r) return <td key={k.key} className="empty">-</td>;
                          if (r.done)
                            return (
                              <td key={k.key} style={{ color: "#9ece6a" }} title={formatPercent(r.p)}>
                                クリア
                              </td>
                            );
                          if (!r.it)
                            return (
                              <td key={k.key} style={{ color: "#e06c75" }}>
                                届かない
                              </td>
                            );
                          const st = stageOf[r.it.id] ? itemById[stageOf[r.it.id]] : null;
                          return (
                            <td key={k.key} title={formatPercent(r.p)}>
                              {st && <div className="sub">{st.name || "（名前なし）"}</div>}
                              {r.it.name || "（名前なし）"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!hasAnyRate(totalRates) ? (
              <p style={{ color: "#999" }}>通過率を入力すると計算されます。</p>
            ) : (
              <MissTable ratesByKind={totalRates} maxMiss={10} />
            )}
            {practiceMissing > 0 && (
              <p style={{ color: "#e0a060", fontSize: 13 }}>
                練習・本番とも通過率がない項目が {practiceMissing} 件あり、練習の計算から除外しています。
              </p>
            )}
            {practiceFallbackCount > 0 && (
              <p style={{ color: "#999", fontSize: 13 }}>
                練習の通過率がない {practiceFallbackCount} 件は、本番の通過率で代用しています。
              </p>
            )}
            {realMissing > 0 && records.length > 0 && (
              <p style={{ color: "#e0a060", fontSize: 13 }}>
                本番の記録がない項目が {realMissing} 件あり、本番の計算から除外しています。
              </p>
            )}
          </aside>
        </div>

        <section id="history" style={{ marginTop: 48, marginBottom: 48 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>本番の履歴</h2>
          {records.length === 0 ? (
            <p style={{ color: "#999", fontSize: 14 }}>まだ記録がありません。</p>
          ) : (
            <table className="history">
              <thead>
                <tr>
                  <th style={{ width: 150 }}>日時</th>
                  <th style={{ width: 160 }}>対象</th>
                  <th style={{ width: 120 }}>結果</th>
                  <th>ミスした項目</th>
                  <th style={{ width: 100 }} />
                </tr>
              </thead>
              <tbody>
                {[...records]
                  .sort((a, b) => b.at - a.at)
                  .map((r) => {
                    const stage = r.stageId ? itemById[r.stageId] : null;
                    const missedNames = Object.entries(countMisses(r.missed)).map(([id, n]) => {
                      const name = itemById[id] ? itemById[id].name || "（名前なし）" : "（削除済み）";
                      return n > 1 ? `${name}×${n}` : name;
                    });
                    return (
                      <tr key={r.id}>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>{formatDateTime(r.at)}</td>
                        <td>
                          {r.stageId ? (
                            stage ? (
                              <span style={{ color: "#7aa2f7" }}>{stage.name || "（名前なし）"}</span>
                            ) : (
                              <span style={{ color: "#666" }}>（削除済みステージ）</span>
                            )
                          ) : (
                            "全体"
                          )}
                        </td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          <span style={{ color: r.missed.length ? "#e06c75" : "#9ece6a" }}>
                            {r.missed.length}ミス
                          </span>
                          <span style={{ color: "#888", fontSize: 12 }}> / {r.played.length}項目</span>
                          {r.endId && (
                            <div style={{ color: "#e0a060", fontSize: 12 }}>
                              END: {itemById[r.endId] ? itemById[r.endId].name || "（名前なし）" : "（削除済み）"}
                            </div>
                          )}
                        </td>
                        <td style={{ color: "#bbb" }}>{missedNames.join("、") || "-"}</td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <button className="link-button" onClick={() => setEditingId(r.id)}>
                            編集
                          </button>
                          <button className="link-button danger" onClick={() => deleteRecord(r.id)}>
                            削除
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </section>
      </main>

      {editingRecord && (
        <RecordDialog
          items={items}
          stageKey={editingRecord.stageId || null}
          editing={editingRecord}
          onCancel={() => setEditingId(null)}
          onSubmit={saveEditedRecord}
        />
      )}
      {recordTarget && (
        <RecordDialog
          items={items}
          stageKey={recordTarget === "all" ? null : recordTarget}
          onCancel={() => setRecordTarget(null)}
          onSubmit={submitRecord}
        />
      )}
      {memoId && itemById[memoId] && (
        <MemoDialog
          item={itemById[memoId]}
          onChange={(memos) => updateItem(memoId, { memos })}
          onClose={() => setMemoId(null)}
        />
      )}
      {practiceId && itemById[practiceId] && (
        <PracticeDialog
          item={itemById[practiceId]}
          onCancel={() => setPracticeId(null)}
          onSubmit={(practice) => {
            updateItem(practiceId, { practice });
            setPracticeId(null);
          }}
        />
      )}
    </>
  );
}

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
        input {
          background: #1e1e1e;
          color: #e6e6e6;
          border: 1px solid #3a3a3a;
          border-radius: 6px;
          padding: 8px;
          font-size: 16px;
          box-sizing: border-box;
          min-width: 0;
        }
        input:focus {
          outline: none;
          border-color: #7aa2f7;
        }
        input.invalid {
          border-color: #e06c75;
        }
        .view-cell {
          padding: 8px;
          font-size: 16px;
          border: 1px solid transparent;
          box-sizing: border-box;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          min-width: 0;
        }
        .view-cell.invalid {
          color: #e06c75;
        }
        .empty {
          color: #666;
        }
        .stage-name.view {
          border-bottom: 1px solid #3a3a3a;
          padding: 8px 0 6px;
          font-size: 17px;
          font-weight: bold;
          color: #7aa2f7;
          box-sizing: border-box;
        }
        input.stage-name {
          background: transparent;
          border-color: transparent;
          border-bottom: 1px solid #3a3a3a;
          border-radius: 0;
          padding: 8px 0 6px;
          font-size: 17px;
          font-weight: bold;
          color: #7aa2f7;
        }
        input.stage-name:focus {
          border-bottom-color: #7aa2f7;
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
        .history {
          width: 100%;
          border-collapse: collapse;
          font-size: 14px;
        }
        .history th {
          text-align: left;
          font-weight: normal;
          font-size: 12px;
          color: #999;
          padding: 6px 8px;
          border-bottom: 1px solid #3a3a3a;
        }
        .history td {
          padding: 8px;
          border-bottom: 1px solid #242424;
          vertical-align: top;
        }
        .history tr:hover td {
          background: #181818;
        }
        .project-card {
          display: flex;
          align-items: center;
          gap: 8px;
          background: #1a1a1a;
          border: 1px solid #2c2c2c;
          border-radius: 8px;
          padding: 8px 12px;
        }
        .project-open {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 2px;
          text-align: left;
          background: transparent;
          border: none;
          padding: 6px 0;
        }
        .project-open:hover {
          background: transparent;
          color: #7aa2f7;
        }
        .upto-select {
          background: #1e1e1e;
          color: #7aa2f7;
          border: 1px solid #3a3a3a;
          border-radius: 6px;
          padding: 4px 6px;
          font-size: 16px;
          font-weight: bold;
          cursor: pointer;
        }
        .miss-row.after-end {
          opacity: 0.35;
        }
        .end-button {
          padding: 2px 8px;
          font-size: 11px;
          font-weight: 600;
          color: #888;
          background: transparent;
          border: 1px solid #3a3a3a;
          border-radius: 4px;
          opacity: 1;
        }
        .miss-row.after-end .end-button {
          opacity: 1;
        }
        .end-button.active {
          color: #1a1a1a;
          background: #e0a060;
          border-color: #e0a060;
        }
        .miss-count {
          display: flex;
          align-items: center;
          gap: 6px;
          color: #e06c75;
          font-size: 13px;
          font-variant-numeric: tabular-nums;
        }
        .miss-count button {
          width: 24px;
          height: 24px;
          padding: 0;
          font-size: 14px;
          line-height: 1;
        }
        .menu-toggle {
          width: 32px;
          height: 100%;
          padding: 0;
          background: transparent;
          border-color: transparent;
          color: #999;
          font-size: 18px;
        }
        .menu {
          position: absolute;
          right: 0;
          top: calc(100% + 4px);
          z-index: 10;
          display: flex;
          flex-direction: column;
          min-width: 120px;
          background: #1e1e1e;
          border: 1px solid #3a3a3a;
          border-radius: 8px;
          padding: 4px;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
        }
        .menu button {
          text-align: left;
          background: transparent;
          border: none;
          white-space: nowrap;
        }
        .menu button:hover {
          background: #2a2a2a;
        }
        .menu button.danger {
          color: #e06c75;
        }
        .real-cell {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 6px;
          padding: 0 4px;
          font-variant-numeric: tabular-nums;
          box-sizing: border-box;
        }
        .real-cell .sub {
          color: #888;
          font-size: 12px;
        }
        .overlay {
          position: fixed;
          inset: 0;
          z-index: 100;
          background: rgba(0, 0, 0, 0.6);
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .dialog {
          width: 560px;
          max-height: 85vh;
          display: flex;
          flex-direction: column;
          background: #1a1a1a;
          border: 1px solid #3a3a3a;
          border-radius: 12px;
          padding: 20px 24px;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
        }
        .miss-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 6px 8px;
          border-radius: 6px;
          cursor: pointer;
        }
        .miss-row:hover {
          background: #242424;
        }
        .miss-row.checked {
          background: #2a1d20;
        }
        .miss-row input[type="checkbox"] {
          width: 16px;
          height: 16px;
          accent-color: #e06c75;
        }
        .clear-line {
          margin-bottom: 10px;
          padding: 6px 8px;
          border: 1px solid #3d59a1;
          border-radius: 6px;
          font-size: 13px;
        }
        .clear-line-title {
          color: #7aa2f7;
          font-size: 12px;
          margin-bottom: 2px;
        }
        .clear-line-row {
          display: flex;
          justify-content: space-between;
          font-variant-numeric: tabular-nums;
        }
        .clear-line-row > span:first-child {
          color: #999;
        }
        .clear-line .sub {
          color: #888;
          font-size: 12px;
        }
        .goal-settings {
          display: flex;
          align-items: center;
          gap: 4px;
          margin-bottom: 12px;
          font-size: 13px;
          color: #999;
        }
        .reach-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
          table-layout: fixed;
        }
        .reach-table th {
          color: #999;
          font-size: 12px;
          font-weight: normal;
          text-align: left;
          padding: 3px 4px;
        }
        .reach-table th:first-child {
          width: 44px;
        }
        .reach-table td {
          padding: 4px;
          border-bottom: 1px solid #2a2a2a;
          vertical-align: top;
          word-break: break-all;
        }
        .reach-table .reach-level {
          color: #999;
          font-variant-numeric: tabular-nums;
        }
        .reach-table .sub {
          color: #888;
          font-size: 11px;
        }
        .goal-settings input {
          width: 44px;
          padding: 2px 4px;
          font-size: 13px;
          text-align: right;
        }
        .has-memo {
          color: #e06c75;
        }
        input.has-memo {
          border-color: #6b2f35;
        }
        .memo-button {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 4px 0;
          font-size: 13px;
          flex-shrink: 0;
        }
        .memo-button.has-memo {
          border-color: #6b2f35;
        }
        .memo-count {
          font-size: 11px;
          font-variant-numeric: tabular-nums;
        }
        .memo-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }
        .memo-list li {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 4px 0;
        }
        .memo-list li::before {
          content: "•";
          color: #666;
        }
        .memo-list input[type="checkbox"] {
          width: 16px;
          height: 16px;
          accent-color: #9ece6a;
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
        .practice-big {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          padding: 16px 0;
          font-size: 16px;
          border-radius: 10px;
        }
        .practice-count {
          font-size: 32px;
          font-variant-numeric: tabular-nums;
        }
        .practice-success {
          color: #9ece6a;
          border-color: #4d6b2f;
        }
        .practice-fail {
          color: #e06c75;
          border-color: #6b2f35;
        }
        .new-badge {
          margin-left: 8px;
          font-size: 11px;
          color: #7aa2f7;
          border: 1px solid #3d59a1;
          border-radius: 4px;
          padding: 0 4px;
        }
    `}</style>
  );
}

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    return null;
  }
}

// プロジェクト一覧を読み込む。プロジェクト導入前のデータがあれば、最初のプロジェクトとして引き継ぐ
function loadProjects() {
  const projects = readJson(PROJECTS_KEY);
  if (Array.isArray(projects)) return projects;
  const legacyItems = readJson(ITEMS_KEY);
  const legacyRecords = readJson(RECORDS_KEY);
  if (!Array.isArray(legacyItems) && !Array.isArray(legacyRecords)) return [];
  const project = { id: genId(), name: "プロジェクト1", createdAt: Date.now() };
  try {
    localStorage.setItem(itemsKey(project.id), JSON.stringify(legacyItems || []));
    localStorage.setItem(recordsKey(project.id), JSON.stringify(legacyRecords || []));
    localStorage.setItem(PROJECTS_KEY, JSON.stringify([project]));
    localStorage.removeItem(ITEMS_KEY);
    localStorage.removeItem(RECORDS_KEY);
  } catch (e) {}
  return [project];
}

// プロジェクト選択画面
function ProjectList({ projects, onOpen, onCreate, onRename, onDelete }) {
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState("");

  const create = () => {
    const name = newName.trim();
    if (!name) return;
    onCreate(name);
    setNewName("");
  };

  // 一覧に出す件数（項目数・記録数）
  const summary = (id) => {
    const items = readJson(itemsKey(id)) || [];
    const records = readJson(recordsKey(id)) || [];
    return `${items.filter((it) => !isStage(it)).length} 項目 / 記録 ${records.length} 件`;
  };

  return (
    <main style={{ maxWidth: 720, margin: "auto", padding: "16px 32px" }}>
      <h1 style={{ fontSize: 24, margin: "16px 0 24px" }}>STG練習ツール</h1>
      <h2 style={{ fontSize: 16, color: "#999", fontWeight: "normal", margin: "0 0 8px" }}>
        プロジェクトを選んでください
      </h2>

      {projects.length === 0 && (
        <p style={{ color: "#999", fontSize: 14 }}>まだプロジェクトがありません。下から作成してください。</p>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
        {projects.map((pr) => (
          <div key={pr.id} className="project-card">
            {renamingId === pr.id ? (
              <input
                autoFocus
                style={{ flex: 1 }}
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    onRename(pr.id, renameText.trim() || pr.name);
                    setRenamingId(null);
                  }
                  if (e.key === "Escape") setRenamingId(null);
                }}
                onBlur={() => {
                  onRename(pr.id, renameText.trim() || pr.name);
                  setRenamingId(null);
                }}
              />
            ) : (
              <button className="project-open" onClick={() => onOpen(pr.id)}>
                <span style={{ fontSize: 17, fontWeight: 600 }}>{pr.name || "（名前なし）"}</span>
                <span style={{ fontSize: 12, color: "#888" }}>{summary(pr.id)}</span>
              </button>
            )}
            <button
              className="link-button"
              onClick={() => {
                setRenamingId(pr.id);
                setRenameText(pr.name);
              }}
            >
              名前を変更
            </button>
            <button className="link-button danger" onClick={() => onDelete(pr.id)}>
              削除
            </button>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <input
          style={{ flex: 1 }}
          placeholder="新しいプロジェクト名（例: 東方紅魔郷 Lunatic）"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) create();
          }}
        />
        <button className="primary" disabled={!newName.trim()} onClick={create}>
          作成
        </button>
      </div>
    </main>
  );
}

export default function Page() {
  const router = useRouter();
  const [projects, setProjects] = useState(null); // null = 読み込み前

  useEffect(() => {
    setProjects(loadProjects());
  }, []);

  const saveProjects = (next) => {
    setProjects(next);
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
    } catch (e) {}
  };

  const openProject = (id) => router.push({ pathname: router.pathname, query: { p: id } });
  const backToList = () => router.push({ pathname: router.pathname });

  const createProject = (name) => {
    const project = { id: genId(), name, createdAt: Date.now() };
    saveProjects([...projects, project]);
    openProject(project.id);
  };
  const renameProject = (id, name) =>
    saveProjects(projects.map((pr) => (pr.id === id ? { ...pr, name } : pr)));
  const deleteProject = (id) => {
    const pr = projects.find((x) => x.id === id);
    if (!window.confirm(`プロジェクト「${pr.name}」を削除しますか？項目と記録もすべて消えます。`)) return;
    saveProjects(projects.filter((x) => x.id !== id));
    try {
      localStorage.removeItem(itemsKey(id));
      localStorage.removeItem(recordsKey(id));
    } catch (e) {}
  };

  const projectId = router.isReady ? router.query.p : undefined;
  const current = projects && projectId ? projects.find((pr) => pr.id === projectId) : null;

  return (
    <>
      <Head>
        <title>{current ? `${current.name} - STG練習ツール` : "STG練習ツール"}</title>
        <meta name="theme-color" content="#121212" />
      </Head>
      <GlobalStyles />
      {projects === null || !router.isReady ? null : current ? (
        <ProjectView key={current.id} project={current} onBack={backToList} />
      ) : (
        <ProjectList
          projects={projects}
          onOpen={openProject}
          onCreate={createProject}
          onRename={renameProject}
          onDelete={deleteProject}
        />
      )}
    </>
  );
}
