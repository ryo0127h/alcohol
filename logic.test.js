/*
 * 判定ロジックのテスト。js/data.js と js/logic.js（本番と同じファイル）を使う。
 * ブラウザ: test/run-tests.html を開く
 * Node（あれば）: node test/logic.test.js
 */
(function (global) {
  'use strict';

  var D, L;
  if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
    D = require('../js/data.js');
    L = require('../js/logic.js');
  } else {
    D = global.OSAKE_DATA;
    L = global.OsakeLogic;
  }

  var lines = [];
  var fails = 0;
  function log(s) { lines.push(s); }
  function check(cond, msg) {
    if (cond) log('  OK   ' + msg);
    else { fails++; log('  FAIL ' + msg); }
  }

  var Q = D.questions;
  var nQ = Q.length;
  var strengthIdx = Q.findIndex(function (q) { return q.kind === 'strength'; });
  var codes = Object.keys(D.types);

  // ---------- 0. データ整合性 ----------
  log('[0] データ整合性');
  check(nQ === 14, '質問は14問 (' + nQ + ')');
  check(strengthIdx === nQ - 1, '強さの質問が最後');
  check(codes.length === 16, 'タイプは16個 (' + codes.length + ')');
  var names = codes.map(function (c) { return D.types[c].name; });
  check(new Set(names).size === 16, '二つ名の重複なし');
  codes.forEach(function (c) {
    var t = D.types[c];
    var ok = t.name && t.catch && t.desc && t.phrase && t.recommend && t.recommend.length && t.weak && t.strong;
    if (!ok) check(false, c + ' の項目欠け');
    var rule = L.compatByRule(D, c);
    if (t.good !== rule.good || t.opposite !== rule.opposite) {
      check(false, c + ' の相性が設計書のルールと不一致 (data: ' + t.good + '/' + t.opposite + ', rule: ' + rule.good + '/' + rule.opposite + ')');
    }
  });
  check(true, '全タイプの項目・相性ルールを確認（不一致があれば上に FAIL 表示）');

  var expectedMax = { 1: 5, 2: 7, 3: 6, 4: 6 };
  D.axes.forEach(function (ax) {
    var maxA = 0, maxB = 0, balanced = true;
    Q.forEach(function (q) {
      if (q.kind === 'strength') return;
      var as = q.options.filter(function (o) { return o.pole === ax.a.code; }).map(function (o) { return o.score; }).sort().join(',');
      var bs = q.options.filter(function (o) { return o.pole === ax.b.code; }).map(function (o) { return o.score; }).sort().join(',');
      if (!as && !bs) return;
      if (as !== bs) balanced = false;
      maxA += Math.max.apply(null, q.options.map(function (o) { return o.pole === ax.a.code ? o.score : 0; }));
      maxB += Math.max.apply(null, q.options.map(function (o) { return o.pole === ax.b.code ? o.score : 0; }));
    });
    check(maxA === expectedMax[ax.id] && maxB === expectedMax[ax.id], '軸' + ax.id + ' 最大点 A=' + maxA + ' B=' + maxB + '（設計書: ' + expectedMax[ax.id] + '）');
    check(balanced, '軸' + ax.id + ' 各問で両極の選択肢が同数・同点');
    var tq = Q.find(function (q) { return q.id === ax.tiebreak; });
    check(tq && tq.axis === ax.id && tq.options.length === 2, '軸' + ax.id + ' の決め手 ' + ax.tiebreak + ' は同じ軸の2択');
  });

  // ---------- 1. 手計算と突き合わせ ----------
  log('');
  log('[1] 手計算との突き合わせ');
  var allFirst = Q.map(function () { return 0; });
  var r1 = L.judge(D, allFirst);
  // 手計算: 軸1 S2:B3→B / 軸2 L3:M3 同点→Q6(L)→L / 軸3 F2:T4→T / 軸4 C4:A2→C
  check(r1.code === 'BLTC', '全問1番目 → BLTC (' + r1.code + ')');
  check(r1.axes[1].tie === true, '全問1番目: 軸2は同点で決め手判定');
  check(r1.axes.map(function (a) { return a.percentA; }).join(',') === '40,50,33,67', '寄り度 40,50,33,67 (' + r1.axes.map(function (a) { return a.percentA; }).join(',') + ')');
  check(r1.strength === 'weak', '強さ 1番目 → weak');
  var ph = L.buildPhrase(D, 'BLFA', 'strong');
  check(ph.main === '甘くなくて、柑橘っぽい香りでほろ苦いものが好きです。何か変わったものがあれば試してみたいです。しっかりめでも大丈夫です。', '一言 BLFA+強め');
  check(L.buildPhrase(D, 'BLFA', 'normal').main === D.types.BLFA.phrase, '一言 普通は語尾なし');
  check(L.buildPhrase(D, 'SLFC', 'weak').main === '甘めで、さっぱりしたフルーツ系のものをお願いします。あと、軽めでお願いします。', '一言 SLFC+弱め');
  var strengthMap = Q[strengthIdx].options.map(function (o) { return o.strength; }).join(',');
  check(strengthMap === 'weak,normal,strong,weak', '強さの区分（わからない→弱め）');
  var enc = L.encodeAnswers(allFirst);
  check(JSON.stringify(L.decodeAnswers(D, enc)) === JSON.stringify(allFirst), '回答のURLエンコード往復');
  check(L.decodeAnswers(D, '00000000000009') === null, '範囲外の回答コードは無効');

  // ---------- 2. 同点時の決め手（手で組んだケース） ----------
  log('');
  log('[2] 同点時は決め手の質問で決まる');
  function withAnswers(map) {
    var a = Q.map(function () { return 0; });
    Object.keys(map).forEach(function (id) { a[Q.findIndex(function (q) { return q.id === id; })] = map[id]; });
    return a;
  }
  // 軸1: Q1 ミルクティー(S1) + Q9 いちご(S1) = S2、Q5 苦みがいい(B2) → 同点 → Q5=B
  var t1 = L.judge(D, withAnswers({ q1: 2, q9: 1, q5: 0 }));
  check(t1.axes[0].tie && t1.axes[0].pole === 'B', '軸1 S2:B2 → 決め手Q5(B) → B');
  var t1b = L.judge(D, withAnswers({ q1: 3, q9: 0, q5: 1 }));
  check(t1b.axes[0].tie && t1b.axes[0].pole === 'S', '軸1 B2:S2 → 決め手Q5(S) → S');
  // 軸3: Q3 柑橘(F2), Q7 ベビーカステラ(T1), Q11 烏龍茶(T1) → 同点 → F
  var t3 = L.judge(D, withAnswers({ q3: 0, q7: 2, q11: 2 }));
  check(t3.axes[2].tie && t3.axes[2].pole === 'F', '軸3 F2:T2 → 決め手Q3(F) → F');
  // 軸4: Q4 新作(A2), Q8 チェーン(C2), Q12 いつもの(C2)... C4:A2 → C（同点でない）
  var t4 = L.judge(D, withAnswers({ q4: 1, q8: 1, q12: 0 }));
  check(!t4.axes[3].tie && t4.axes[3].pole === 'C', '軸4 C4:A2 → 合計どおり C（決め手のA2より合計が優先）');
  // 軸4: Q4 新作(A2), Q8 有名店(C1), Q12 人気No.1(C1) → 同点 → A
  var t4b = L.judge(D, withAnswers({ q4: 1, q8: 3, q12: 3 }));
  check(t4b.axes[3].tie && t4b.axes[3].pole === 'A', '軸4 A2:C2 → 決め手Q4(A) → A');

  // ---------- 3. 全パターン列挙 ----------
  log('');
  log('[3] 全回答パターンの列挙（Q14を除く ' + Q.slice(0, strengthIdx).map(function (q) { return q.options.length; }).reduce(function (a, b) { return a * b; }, 1).toLocaleString() + ' 通り）');
  var counts = {}; codes.forEach(function (c) { counts[c] = 0; });
  var example = {};
  var tieTotal = [0, 0, 0, 0], tieWrong = 0;
  var tbIdx = D.axes.map(function (ax) { return Q.findIndex(function (q) { return q.id === ax.tiebreak; }); });
  var ans = Q.map(function () { return 0; });
  ans[strengthIdx] = 1;
  var total = 0;
  (function rec(i) {
    if (i === strengthIdx) {
      var r = L.judge(D, ans);
      counts[r.code]++;
      total++;
      if (!example[r.code]) example[r.code] = L.encodeAnswers(ans);
      for (var k = 0; k < 4; k++) {
        if (r.axes[k].tie) {
          tieTotal[k]++;
          if (r.axes[k].pole !== Q[tbIdx[k]].options[ans[tbIdx[k]]].pole) tieWrong++;
        }
      }
      return;
    }
    for (var o = 0; o < Q[i].options.length; o++) { ans[i] = o; rec(i + 1); }
  })(0);
  var reached = codes.filter(function (c) { return counts[c] > 0; });
  check(reached.length === 16, '16タイプすべてに到達できる (' + reached.length + '/16)');
  check(tieWrong === 0, '同点のケースはすべて決め手の質問どおり（同点件数 軸1〜4: ' + tieTotal.join(' / ') + '）');
  log('  各タイプの回答例（a= の値。0始まりの選択肢番号）:');
  codes.forEach(function (c) { log('    ' + c + '  ' + example[c] + '  ' + D.types[c].name); });
  log('  全列挙での分布（選択肢を等確率で選んだ場合の厳密値）:');
  codes.forEach(function (c) { log('    ' + c + '  ' + (counts[c] / total * 100).toFixed(2) + '%'); });

  // ---------- 4. ランダム回答 1万回 ----------
  log('');
  log('[4] ランダム回答 10,000 回（シード固定）');
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(20261221);
  var N = 10000;
  var rc = {}; codes.forEach(function (c) { rc[c] = 0; });
  var poleCount = {};
  var strengthCount = { weak: 0, normal: 0, strong: 0 };
  for (var n = 0; n < N; n++) {
    var a = Q.map(function (q) { return Math.floor(rand() * q.options.length); });
    var r = L.judge(D, a);
    rc[r.code]++;
    r.code.split('').forEach(function (ch) { poleCount[ch] = (poleCount[ch] || 0) + 1; });
    strengthCount[r.strength]++;
  }
  var rmin = Infinity, rmax = 0;
  codes.forEach(function (c) {
    rmin = Math.min(rmin, rc[c]); rmax = Math.max(rmax, rc[c]);
    var bar = new Array(Math.round(rc[c] / 20) + 1).join('#');
    log('    ' + c + '  ' + String(rc[c]).padStart(4) + '  (' + (rc[c] / N * 100).toFixed(1).padStart(4) + '%)  ' + bar);
  });
  log('  最小 ' + rmin + ' / 最大 ' + rmax + '（期待値 625）');
  log('  極ごと: ' + D.axes.map(function (ax) { return ax.a.code + ' ' + ((poleCount[ax.a.code] || 0) / N * 100).toFixed(1) + '% : ' + ax.b.code + ' ' + ((poleCount[ax.b.code] || 0) / N * 100).toFixed(1) + '%'; }).join(' ／ '));
  log('  強さ: 弱め ' + strengthCount.weak + ' / 普通 ' + strengthCount.normal + ' / 強め ' + strengthCount.strong);
  check(rmin > 450 && rmax < 800, 'ランダム回答で極端な偏りなし（各タイプ 450〜800 回）');

  log('');
  log(fails === 0 ? 'RESULT: ALL PASS' : 'RESULT: ' + fails + ' FAIL');

  var out = lines.join('\n');
  if (typeof document !== 'undefined' && document.getElementById('out')) {
    document.getElementById('out').textContent = out;
    document.title = fails === 0 ? 'PASS' : 'FAIL';
  } else if (typeof console !== 'undefined') {
    console.log(out);
    if (typeof process !== 'undefined' && fails) process.exitCode = 1;
  }
})(typeof window !== 'undefined' ? window : globalThis);
