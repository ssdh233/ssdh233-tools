import { useState } from "react";

export default function Count() {
  const [count, setCount] = useState(0);

  return (
    <div
      onClick={() => setCount((c) => c + 1)}
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        userSelect: "none",
        touchAction: "manipulation",
      }}
    >
      <div style={{ fontSize: "25vw", fontWeight: "bold" }}>{count}</div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          setCount((c) => c - 1);
        }}
        style={{
          position: "fixed",
          left: 16,
          bottom: 16,
          width: 64,
          height: 64,
          fontSize: 28,
        }}
      >
        -
      </button>

      <button
        onClick={(e) => {
          e.stopPropagation();
          setCount((c) => c + 1);
        }}
        style={{
          position: "fixed",
          right: 16,
          bottom: 16,
          width: 64,
          height: 64,
          fontSize: 28,
        }}
      >
        +
      </button>

      <button
        onClick={(e) => {
          e.stopPropagation();
          setCount(0);
        }}
        style={{
          position: "fixed",
          right: 16,
          top: 16,
          width: 64,
          height: 40,
          fontSize: 16,
        }}
      >
        リセット
      </button>
    </div>
  );
}
