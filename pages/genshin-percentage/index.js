import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import { detectHpBar } from "../../lib/genshin-percentage/detect.mjs";
import {
  detectOtherBars,
  measureRegion,
} from "../../lib/genshin-percentage/bars.mjs";
import {
  addHistory,
  deleteHistory,
  listHistory,
  restoreHistory,
  HISTORY_LIMIT,
} from "../../lib/genshin-percentage/history.mjs";

const ZOOM_PAD = 12; // px (in source scale) around the bar in the zoom view
const ZOOM_WIDTH = 720;

// Decodes an image blob and runs HP bar detection on it.
function analyzeBlob(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const pixels = { data, width: c.width, height: c.height };
      try {
        const result = detectHpBar(pixels);
        let others = [];
        try {
          others = detectOtherBars(pixels, result.bar);
        } catch (e) {
          console.error(e);
        }
        resolve({ img, pixels, result, others, error: "" });
      } catch (e) {
        resolve({ img, pixels, result: null, others: [], error: String(e) });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({
        img: null,
        pixels: null,
        result: null,
        others: [],
        error: "画像を読み込めませんでした",
      });
    };
    img.src = url;
  });
}

function fmt(v) {
  return `${(v * 100).toFixed(1)}%`;
}

const BAR_COLORS = { manual: "#ff00ff" };

// Draws a box around a bar and its percentage beside it.
function drawBarLabel(ctx, { kind, bar, ratio }, s) {
  const color = BAR_COLORS[kind] ?? "#ffe600";
  const lw = Math.max(2, 2 * s);
  ctx.lineWidth = lw;
  ctx.strokeStyle = color;
  ctx.strokeRect(
    bar.left - lw,
    bar.top - lw,
    bar.right - bar.left + 1 + lw * 2,
    bar.bottom - bar.top + 1 + lw * 2,
  );
  if (ratio == null) return;
  const text = fmt(ratio);
  const size = Math.max(14, Math.round(30 * s));
  // Party bars sit next to the portraits, so label them on the left.
  const onLeft = kind === "party";
  ctx.font = `bold ${size}px sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = onLeft ? "right" : "left";
  const x = onLeft ? bar.left - 8 * s : bar.right + 8 * s;
  const y = (bar.top + bar.bottom) / 2;
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.strokeStyle = "black";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export default function GenshinPercentage() {
  const [image, setImage] = useState(null); // HTMLImageElement
  const [result, setResult] = useState(null);
  const [pixels, setPixels] = useState(null); // { data, width, height }
  const [others, setOthers] = useState([]); // auto-detected non-boss bars
  const [regions, setRegions] = useState([]); // user-drawn boxes
  const [draft, setDraft] = useState(null); // box being dragged
  const [showOthers, setShowOthers] = useState(true); // labels on other bars

  useEffect(() => {
    setShowOthers(localStorage.getItem("genshin-percentage:showOthers") !== "0");
  }, []);

  const toggleOthers = () => {
    setShowOthers((v) => {
      localStorage.setItem("genshin-percentage:showOthers", v ? "0" : "1");
      return !v;
    });
  };
  const [manual, setManual] = useState(null); // manual ratio override
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]); // [{ id, blob, createdAt, url }]
  const [selectedId, setSelectedId] = useState(null);
  const [deleted, setDeleted] = useState([]); // undo stack of removed records
  const mainRef = useRef(null);
  const zoomRef = useRef(null);
  const analyzedRef = useRef(new Set()); // record ids already sent to detection

  const showBlob = useCallback((blob) => {
    analyzeBlob(blob).then(({ img, pixels, result, others, error }) => {
      setResult(result);
      setPixels(pixels);
      setOthers(others);
      setRegions([]);
      setDraft(null);
      setError(error);
      setManual(null);
      setImage(img);
    });
  }, []);

  // Keeps object URLs and computed estimates for records already shown, and
  // runs detection for new ones in the background.
  const applyHistory = useCallback((records) => {
    setHistory((prev) => {
      const byId = new Map(prev.map((r) => [r.id, r]));
      const keep = new Set(records.map((r) => r.id));
      prev.forEach((r) => !keep.has(r.id) && URL.revokeObjectURL(r.url));
      return records.map((r) => {
        const old = byId.get(r.id);
        return (
          old ?? { ...r, url: URL.createObjectURL(r.blob), estimate: undefined }
        );
      });
    });
    for (const r of records) {
      if (analyzedRef.current.has(r.id)) continue;
      analyzedRef.current.add(r.id);
      analyzeBlob(r.blob).then(({ result }) => {
        setHistory((prev) =>
          prev.map((h) =>
            h.id === r.id && h.estimate === undefined
              ? { ...h, estimate: result ? result.estimate : null }
              : h,
          ),
        );
      });
    }
  }, []);

  const selectRecord = useCallback(
    (record) => {
      setSelectedId(record.id);
      showBlob(record.blob);
    },
    [showBlob],
  );

  // Restore the latest image after a reload.
  useEffect(() => {
    listHistory().then((records) => {
      applyHistory(records);
      if (records[0]) selectRecord(records[0]);
    });
  }, [applyHistory, selectRecord]);

  const removeRecord = async (record) => {
    const records = await deleteHistory(record.id);
    applyHistory(records);
    setDeleted((d) => [...d, record]);
    if (record.id === selectedId) {
      if (records[0]) selectRecord(records[0]);
      else {
        setSelectedId(null);
        setImage(null);
        setResult(null);
      }
    }
  };

  const undoRemove = async () => {
    const record = deleted[deleted.length - 1];
    if (!record) return;
    setDeleted((d) => d.slice(0, -1));
    analyzedRef.current.delete(record.id);
    const records = await restoreHistory(record);
    applyHistory(records);
    const restored = records.find((r) => r.id === record.id);
    if (restored) selectRecord(restored);
  };

  const loadFile = useCallback(
    async (file) => {
      if (!file || !file.type.startsWith("image/")) return;
      const { records, id } = await addHistory(file);
      applyHistory(records);
      // A duplicate paste resolves to the earlier record; show that one.
      const existing = records.find((r) => r.id === id);
      if (existing) selectRecord(existing);
      else {
        setSelectedId(null);
        showBlob(file);
      }
    },
    [showBlob, applyHistory, selectRecord],
  );

  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) =>
        i.type.startsWith("image/"),
      );
      if (item) {
        e.preventDefault();
        loadFile(item.getAsFile());
      }
    };
    const onDrop = (e) => {
      e.preventDefault();
      loadFile(e.dataTransfer?.files?.[0]);
    };
    const onDragOver = (e) => e.preventDefault();
    window.addEventListener("paste", onPaste);
    window.addEventListener("drop", onDrop);
    window.addEventListener("dragover", onDragOver);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("dragover", onDragOver);
    };
  }, [loadFile]);

  // Draw the zoomed boss bar with markers.
  useEffect(() => {
    if (!image || !result) return;
    const { bar } = result;
    const width = bar.right - bar.left + 1;
    const xAt = (ratio) => bar.left + ratio * width;

    const zoom = zoomRef.current;
    const sx = bar.left - ZOOM_PAD;
    const sy = bar.top - ZOOM_PAD;
    const sw = width + ZOOM_PAD * 2;
    const sh = bar.bottom - bar.top + 1 + ZOOM_PAD * 2;
    const k = ZOOM_WIDTH / sw;
    zoom.width = ZOOM_WIDTH;
    zoom.height = Math.round(sh * k);
    const zctx = zoom.getContext("2d");
    zctx.imageSmoothingEnabled = false;
    zctx.drawImage(image, sx, sy, sw, sh, 0, 0, zoom.width, zoom.height);
    const zx = (x) => (x - sx) * k;

    const marker = manual ?? result.estimate;
    zctx.strokeStyle = manual == null ? "#00e5ff" : "#ff00ff";
    zctx.lineWidth = 2;
    zctx.beginPath();
    zctx.moveTo(zx(xAt(marker)), 0);
    zctx.lineTo(zx(xAt(marker)), zoom.height);
    zctx.stroke();
    // Bar ends
    zctx.strokeStyle = "#00e5ff";
    zctx.setLineDash([4, 4]);
    for (const x of [bar.left, bar.right + 1]) {
      zctx.beginPath();
      zctx.moveTo(zx(x), 0);
      zctx.lineTo(zx(x), zoom.height);
      zctx.stroke();
    }
    zctx.setLineDash([]);
  }, [image, result, manual]);

  const measured = useMemo(
    () => (pixels ? regions.map((box) => measureRegion(pixels, box)) : []),
    [pixels, regions],
  );

  // Draw the full screenshot with the boss bar box and the other bars'
  // percentages beside them.
  useEffect(() => {
    if (!image || !result) return;
    const { bar } = result;
    const main = mainRef.current;
    main.width = image.naturalWidth;
    main.height = image.naturalHeight;
    const mctx = main.getContext("2d");
    mctx.drawImage(image, 0, 0);
    const lw = Math.max(2, image.naturalHeight / 400);
    mctx.lineWidth = lw;
    mctx.strokeStyle = "#00e5ff";
    mctx.strokeRect(
      bar.left - lw,
      bar.top - lw,
      bar.right - bar.left + 1 + lw * 2,
      bar.bottom - bar.top + 1 + lw * 2,
    );

    const s = Math.min(image.naturalHeight / 1080, image.naturalWidth / 1920);
    for (const b of [...(showOthers ? others : []), ...measured]) {
      drawBarLabel(mctx, b, s);
    }
    if (draft) {
      mctx.save();
      mctx.setLineDash([6, 4]);
      mctx.lineWidth = Math.max(2, 2 * s);
      mctx.strokeStyle = "#ff00ff";
      mctx.strokeRect(
        Math.min(draft.left, draft.right),
        Math.min(draft.top, draft.bottom),
        Math.abs(draft.right - draft.left),
        Math.abs(draft.bottom - draft.top),
      );
      mctx.restore();
    }
  }, [image, result, others, showOthers, measured, draft]);

  const toSource = (e) => {
    const canvas = mainRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onMainPointerDown = (e) => {
    if (!pixels) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = toSource(e);
    setDraft({ left: x, top: y, right: x, bottom: y });
  };

  const onMainPointerMove = (e) => {
    if (!draft) return;
    const { x, y } = toSource(e);
    setDraft((d) => d && { ...d, right: x, bottom: y });
  };

  const onMainPointerUp = () => {
    if (!draft) return;
    const box = draft;
    setDraft(null);
    if (Math.abs(box.right - box.left) >= 5) setRegions((r) => [...r, box]);
  };

  const onZoomClick = (e) => {
    if (!result) return;
    const { bar } = result;
    const rect = zoomRef.current.getBoundingClientRect();
    const k = ZOOM_WIDTH / (bar.right - bar.left + 1 + ZOOM_PAD * 2);
    const cx = ((e.clientX - rect.left) / rect.width) * ZOOM_WIDTH;
    const srcX = cx / k + bar.left - ZOOM_PAD;
    const ratio = (srcX - bar.left) / (bar.right - bar.left + 1);
    setManual(Math.min(1, Math.max(0, ratio)));
  };

  return (
    <>
      <Head>
        <title>原神 ボスHP割合</title>
      </Head>
      <main
        style={{
          maxWidth: 960,
          margin: "auto",
          padding: 16,
          fontFamily: "sans-serif",
        }}
      >
        <h1 style={{ fontSize: 22, margin: "8px 0 4px" }}>
          原神 ボスHP割合計算
        </h1>
        <p style={{ color: "gray", margin: "0 0 16px" }}>
          スクリーンショットを Ctrl+V で貼り付け（ドロップ・ファイル選択も可）
          <input
            type="file"
            accept="image/*"
            onChange={(e) => loadFile(e.target.files?.[0])}
            style={{ marginLeft: 12 }}
          />
        </p>

        {error && <p style={{ color: "red" }}>{error}</p>}

        {!image && (
          <div
            style={{
              border: "2px dashed #ccc",
              borderRadius: 8,
              padding: 48,
              textAlign: "center",
              color: "#999",
            }}
          >
            ここに画像を貼り付け
          </div>
        )}

        {image && result && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 48, fontWeight: "bold" }}>
                {fmt(manual ?? result.estimate)}
              </div>
              <div style={{ color: "#555" }}>
                {manual != null ? (
                  <>
                    手動指定（自動: {fmt(result.estimate)}）{" "}
                    <button onClick={() => setManual(null)}>自動に戻す</button>
                  </>
                ) : (
                  <>自動検出</>
                )}
              </div>
              {others
                .filter((b) => b.kind === "top-left")
                .map((b) => (
                  <div key="top-left" style={{ fontSize: 28 }}>
                    <span style={{ color: "#555", fontSize: 16 }}>左上 </span>
                    <b>{fmt(b.ratio)}</b>
                  </div>
                ))}
            </div>

            <p style={{ color: "gray", fontSize: 13, margin: "12px 0 4px" }}>
              HPバー拡大（クリックでHPの終端を手動指定）
            </p>
            <canvas
              ref={zoomRef}
              onClick={onZoomClick}
              style={{ width: "100%", cursor: "crosshair", display: "block" }}
            />

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                margin: "16px 0 4px",
              }}
            >
              <span style={{ color: "gray", fontSize: 13 }}>
                他のHPバーも自動で表示。見つからないバーはドラッグで囲むと計算（左端から枠の右端までを100%とする）
              </span>
              <button onClick={toggleOthers}>
                他のHPバーの%を{showOthers ? "隠す" : "表示"}
              </button>
              {regions.length > 0 && (
                <button onClick={() => setRegions((r) => r.slice(0, -1))}>
                  枠を1つ消す
                </button>
              )}
            </div>
            <canvas
              ref={mainRef}
              onPointerDown={onMainPointerDown}
              onPointerMove={onMainPointerMove}
              onPointerUp={onMainPointerUp}
              style={{
                width: "100%",
                display: "block",
                cursor: "crosshair",
                touchAction: "none",
              }}
            />
          </>
        )}

        {(history.length > 0 || deleted.length > 0) && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                margin: "24px 0 8px",
              }}
            >
              <h2 style={{ fontSize: 16, margin: 0 }}>
                履歴（直近{HISTORY_LIMIT}枚）
              </h2>
              <button onClick={undoRemove} disabled={deleted.length === 0}>
                削除を元に戻す
                {deleted.length > 0 ? `（${deleted.length}）` : ""}
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                gap: 8,
              }}
            >
              {history.map((r) => (
                <div key={r.id} style={{ position: "relative" }}>
                  <button
                    onClick={() => selectRecord(r)}
                    style={{
                      width: "100%",
                      padding: 0,
                      border: `3px solid ${r.id === selectedId ? "#00b5d8" : "transparent"}`,
                      borderRadius: 6,
                      background: "none",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <img
                      src={r.url}
                      alt=""
                      style={{
                        width: "100%",
                        display: "block",
                        borderRadius: 3,
                      }}
                    />
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        padding: "2px 4px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 16,
                          fontWeight: "bold",
                          color: "#222",
                        }}
                      >
                        {r.estimate === undefined
                          ? "…"
                          : r.estimate === null
                            ? "-"
                            : fmt(r.estimate)}
                      </span>
                      <span style={{ fontSize: 12, color: "#666" }}>
                        {new Date(r.createdAt).toLocaleString("ja-JP")}
                      </span>
                    </div>
                  </button>
                  <button
                    onClick={() => removeRecord(r)}
                    title="削除"
                    aria-label="削除"
                    style={{
                      position: "absolute",
                      top: 6,
                      right: 6,
                      width: 24,
                      height: 24,
                      padding: 0,
                      border: "none",
                      borderRadius: "50%",
                      background: "rgba(0, 0, 0, 0.6)",
                      color: "white",
                      fontSize: 14,
                      lineHeight: "24px",
                      cursor: "pointer",
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
