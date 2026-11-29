# コントリビューション

Flaxia Studio へのコントリビューションを歓迎します。変更は小さくまとめ、目的と影響を Pull Request に記載してください。

## 開発環境

- Node.js 22 以上（`.nvmrc` 推奨）
- npm（Node.js に同梱）
- デスクトップ版 Chromium が主対象です。Linux パネルのイメージを再構築する場合のみ Docker / buildx / c2w が必要です。

```bash
npm install
npm run dev        # http://localhost:4173
```

## 確認コマンド

```bash
npm run lint         # Biome
npm run typecheck    # tsc --noEmit
npm test             # node:test
npm run build        # 型チェック + 本番ビルド
npm run test:e2e     # 別途 npm run preview -- --port 4173 が必要
```

CI では lint・typecheck・test・build を実行します。Linux イメージや CSP に触れる変更では、対応する `npm run test:linux` / `npm run test:csp` なども実行してください。コードの振る舞いを変更する場合は、関連するテストも追加または更新してください。

## Issue と Pull Request

- バグ報告や機能提案は [GitHub Issues](https://github.com/TeamFlaxia/flaxia-studio/issues) へお願いします。再現手順・期待される動作・実際の動作を添え、投稿前に既存の Issue を確認してください。
- セキュリティ上の問題は公開せず、[SECURITY.md](./SECURITY.md) の手順で報告してください。
- PR は `main` ブランチを対象に、1 つの論理的な変更ごとに作成し、目的・影響・実行した確認を記載してください。
- Test Play のサンドボックス、CSP、Linux イメージの検証、サードパーティ製ランタイムを変更する場合は、セキュリティへの影響と互換性を説明してください。
- ライセンスは AGPL-3.0-only です。詳細は [LICENSE](./LICENSE)、同梱する第三者コンポーネントは [THIRD_PARTY.md](./THIRD_PARTY.md) を参照してください。
