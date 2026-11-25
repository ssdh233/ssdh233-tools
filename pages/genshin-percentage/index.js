import { useCallback, useEffect, useRef, useState } from "react";
import Head from "next/head";
import { detectHpBar } from "../../lib/genshin-percentage/detect.mjs";

const ZOOM_PAD = 12; // px (in source scale) around the bar in the zoom view
const ZOOM_WIDTH = 720;

function fmt(v) {
  return `${(v * 100).toFixed(1)}%`;
}

export default function GenshinPercentage() {
  const [image, setImage] = useState(null); // HTMLImageElement
  const [result, setResult] = useState(null);
  const [manual, setManual] = useState(null); // manual ratio override
  const [error, setError] = useState("");
  const mainRef = useRef(null);
  const zoomRef = useRef(null);

  const loadFile = useCallback((file) => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      try {
        setResult(detectHpBar({ data, width: c.width, height: c.height }));
        setError("");
      } catch (e) {
        setResult(null);
        setError(String(e));
      }
      setManual(null);
      setImage(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) =>
        i.type.startsWith("image/")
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

  // Draw the full screenshot and the zoomed bar with markers.
  useEffect(() => {
    if (!image || !result) return;
    const { bar } = result;
    const width = bar.right - bar.left + 1;
    const xAt = (ratio) => bar.left + ratio * width;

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
      width + lw * 2,
      bar.bottom - bar.top + 1 + lw * 2
    );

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

    // Uncertain range
    if (manual == null && result.max - result.min > 0.005) {
      zctx.fillStyle = "rgba(255, 255, 0, 0.35)";
      zctx.fillRect(
        zx(xAt(result.min)),
        0,
        zx(xAt(result.max)) - zx(xAt(result.min)),
        zoom.height
      );
    }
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

  const uncertain = result && result.max - result.min > 0.005;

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
        <h1 style={{ fontSize: 22, margin: "8px 0 4px" }}>原神 ボスHP割合計算</h1>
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
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, flexWrap: "wrap" }}>
              <div style={{ fontSize: 48, fontWeight: "bold" }}>
                {fmt(manual ?? result.estimate)}
              </div>
              <div style={{ color: "#555" }}>
                {manual != null ? (
                  <>
                    手動指定（自動: {fmt(result.estimate)}）{" "}
                    <button onClick={() => setManual(null)}>自動に戻す</button>
                  </>
                ) : uncertain ? (
                  <>範囲 {fmt(result.min)} 〜 {fmt(result.max)}（ダメージ数字等で境界が隠れています）</>
                ) : (
                  <>自動検出</>
                )}
              </div>
            </div>

            <p style={{ color: "gray", fontSize: 13, margin: "12px 0 4px" }}>
              HPバー拡大（クリックでHPの終端を手動指定）
            </p>
            <canvas
              ref={zoomRef}
              onClick={onZoomClick}
              style={{ width: "100%", cursor: "crosshair", display: "block" }}
            />

            <canvas
              ref={mainRef}
              style={{ width: "100%", marginTop: 16, display: "block" }}
            />
          </>
        )}
      </main>
    </>
  );
}
