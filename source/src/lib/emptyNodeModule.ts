// OpenCV.js（@techstark/opencv-js）は、Node.js環境向けの`fs`読み込み分岐を
// 内部に含んだ1つのファイルとして配布されている。ブラウザでは絶対に実行されない
// コードだが、バンドラーが静的解析の際に`fs`モジュールを解決しようとしてビルドが
// 失敗するため、ブラウザ向けビルドでは`fs`をこの空モジュールに置き換える
// （next.config.tsのturbopack.resolveAliasで設定）。
export {};
