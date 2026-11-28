import Link from "next/link";

export default function Home() {
  return (
    <>
      <h2>自作ツール置き場</h2>
      <div
        style={{ display: "flex", flexDirection: "column", marginBottom: 16 }}
      >
        <Item
          href="/popn-card"
          title="ポップンカード"
          description="ポップンミュージックのカードのメモ帳"
        />
        <Item
          href="/counter"
          title="カウンター"
          description="シンプルなマルチカウンター"
        />
        <Item
          href="https://ssdh233.me/popn-score-tool"
          title="ポップンスコアツール"
          description="ケルパニさんのスコアツールから改造したポップンスコアツール"
        />
        <Item
          href="https://ssdh233.me/black"
          title="BLACK"
          description="真っ暗なだけ"
        />
        <Item
          href="/popn-sudden"
          title="ポップンSUDDEN計算"
          description="ポップン新筐体のSUDDEN+数値計算ツール"
        />
        <Item
          href="/count"
          title="count"
          description="タップでカウントアップするシンプルなカウンター"
        />
        <Item
          href="/lol-pick"
          title="LoL ランダムピック"
          description="Worlds 2026のMID/JGチャンピオンからランダム選出"
        />
        <Item
          href="/genshin-percentage"
          title="原神 ボスHP割合"
          description="スクショを貼り付けてボスの残りHP割合を計算"
        />
        <Item
          href="/stg"
          title="STG練習ツール"
          description="STGの区間ごとの練習・本番の通過率を記録"
        />
      </div>
      <a href="https://github.com/ssdh233/ssdh233-tools" style={{ marginRight: 8 }}>Github</a>
      <a href="https://ssdh233.me">Home</a>
    </>
  );
}

function Item({ href, title, description }) {
  return (
    <div>
      <Link href={href}>
        <a style={{ marginRight: 8 }}>{title}</a>
      </Link>
      <span style={{ color: "lightgray", fontSize: "90%" }}>{description}</span>
    </div>
  );
}
