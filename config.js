/*
 * おさけ診断 設定ファイル
 * 公開前にここだけ書き換えればよいようにしてある。使い方は README.md を参照。
 */
window.OSAKE_CONFIG = {
  // 公開URL（末尾の / まで）。空ならアクセス中のURLを使う。
  // 例: 'https://your-name.github.io/osake-shindan/'
  SITE_URL: '',

  // シェア文に付けるハッシュタグ（# は付けない）
  HASHTAG: 'おさけ診断',

  // パイロット用フィードバックの Googleフォーム URL。空文字なら結果ページに表示しない。
  // フォームの「事前入力したURLを取得」で出てくるURLの、? より前の部分を貼る。
  // 例: 'https://docs.google.com/forms/d/e/1FAIpQLSxxxxxxxx/viewform'
  FEEDBACK_FORM_URL: '',

  // Googleフォームの事前入力に使う entry ID（'entry.123456789' の形）。
  // 使わない項目は空文字のままでよい（空の項目は送らない）。
  FEEDBACK_ENTRY_IDS: {
    type: '',        // タイプコード（例: BLFA）
    typeName: '',    // 二つ名（例: 柑橘の冒険家）
    strength: '',    // 強さ（弱め/普通/強め）
    axis1: '',       // 軸1の寄り度（例: 甘党 29% / ビター党 71%（S2:B5））
    axis2: '',       // 軸2の寄り度
    axis3: '',       // 軸3の寄り度
    axis4: '',       // 軸4の寄り度
    answers: '',     // 全回答をまとめた文字列（例: Q1:2 Q2:1 ... ／ 数字は選んだ選択肢の番号）
    answerCode: '',  // 全回答の14桁コード（URLの a= と同じ。0始まり）
    version: '',     // 診断設計のバージョン（例: v1）
    // 1問ずつ選択肢の文面を入れたい場合（任意）
    q1: '', q2: '', q3: '', q4: '', q5: '', q6: '', q7: '',
    q8: '', q9: '', q10: '', q11: '', q12: '', q13: '', q14: ''
  }
};
