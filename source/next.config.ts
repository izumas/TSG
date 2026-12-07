import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.0.91"],
  turbopack: {
    resolveAlias: {
      // QRコードの台形補正（OpenCV.js）用。ブラウザでは使われないNode.js向けの
      // `fs`読み込み分岐をビルド時に解決できず失敗するための対処。
      fs: "./src/lib/emptyNodeModule.ts",
    },
  },
};

export default nextConfig;
