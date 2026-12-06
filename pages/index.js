import Link from "next/link";
import { useEffect, useState } from "react";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export default function Home() {
  // ローカルで開いているときだけ localhost:3001 のツールへのリンクを出す
  // (SSR と表示が食い違わないよう、マウント後に判定する)
  const [isLocal, setIsLocal] = useState(false);
  useEffect(() => {
    setIsLocal(LOCAL_HOSTS.includes(window.location.hostname));
  }, []);

  return (
    <>
      <h2>自作ツール置き場</h2>
      <h3>ポップン</h3>
      <Section>
        <Item
          href="/popn-card"
          title="ポップンカード"
          description="ポップンミュージックのカードのメモ帳"
        />
        <Item
          href="https://ssdh233.me/popn-score-tool"
          title="ポップンスコアツール"
          description="ケルパニさんのスコアツールから改造したポップンスコアツール"
        />
        <Item
          href="https://ssdh233.me/popn-sudden/"
          title="ポップンSUDDEN計算"
          description="ポップン新筐体のSUDDEN+数値計算ツール"
        />
      </Section>
      <h3>その他</h3>
      <Section>
        <Item
          href="https://ssdh233.me/black"
          title="BLACK"
          description="真っ暗なだけ"
        />
        <Item
          href="/count"
          title="count"
          description="タップでカウントアップするシンプルなカウンター"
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
      </Section>
      {isLocal && (
        <>
          <h3>ローカル</h3>
          <Section>
            <Item
              href="http://localhost:3001/popn"
              title="ポップン譜面管理"
              description="譜面にマーク・タグ・実BPMを付けて、BPM帯ごとの統計と選曲に使う"
            />
            <Item
              href="http://localhost:3001/lol"
              title="LoL ランダムピック"
              description="MID/JGのチャンピオンをランダム選出、OP.GGの対面勝率とメモ付き"
            />
          </Section>
        </>
      )}
      <a href="https://github.com/ssdh233/ssdh233-tools" style={{ marginRight: 8 }}>Github</a>
      <a href="https://ssdh233.me">Home</a>
    </>
  );
}

function Section({ children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", marginBottom: 16 }}>
      {children}
    </div>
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
