/*
 * おさけ診断 判定ロジック（DOMに依存しない純粋関数のみ）
 * 画面(app.js)とテスト(test/)の両方がこのファイルを使う。
 *
 * answers: data.questions と同じ並びの配列。各要素は選んだ選択肢の index（0始まり）。未回答は null。
 */
(function (global) {
  'use strict';

  function findQuestionIndex(data, id) {
    for (var i = 0; i < data.questions.length; i++) {
      if (data.questions[i].id === id) return i;
    }
    return -1;
  }

  function isComplete(data, answers) {
    if (!answers || answers.length !== data.questions.length) return false;
    for (var i = 0; i < data.questions.length; i++) {
      var v = answers[i];
      if (typeof v !== 'number' || v < 0 || v >= data.questions[i].options.length || v !== Math.floor(v)) return false;
    }
    return true;
  }

  /** 軸ごとの合計点を出す。戻り値: [{ axis, a, b }]（a=極Aの合計, b=極Bの合計） */
  function computeScores(data, answers) {
    var totals = data.axes.map(function (ax) { return { axis: ax, a: 0, b: 0 }; });
    data.questions.forEach(function (q, qi) {
      if (q.kind === 'strength') return;
      var opt = q.options[answers[qi]];
      if (!opt) return;
      totals.forEach(function (t) {
        if (opt.pole === t.axis.a.code) t.a += opt.score;
        else if (opt.pole === t.axis.b.code) t.b += opt.score;
      });
    });
    return totals;
  }

  /** 寄り度（極Aの%）。a+b=0 のときは 50。 */
  function percentA(a, b) {
    if (a + b === 0) return 50;
    return Math.round((a / (a + b)) * 100);
  }

  function getStrength(data, answers) {
    var qi = -1;
    for (var i = 0; i < data.questions.length; i++) {
      if (data.questions[i].kind === 'strength') { qi = i; break; }
    }
    if (qi < 0) return 'normal';
    var opt = data.questions[qi].options[answers[qi]];
    return opt ? opt.strength : 'normal';
  }

  /**
   * 判定（設計書 2章）
   * 1. 軸ごとに極A・極Bの合計を出す
   * 2. 多いほうの極を採用
   * 3. 同点なら、その軸の決め手の質問で選んだ極を採用
   * 4. 軸の順に並べてタイプコードにする
   */
  function judge(data, answers) {
    if (!isComplete(data, answers)) throw new Error('answers が不完全です');
    var totals = computeScores(data, answers);
    var axes = totals.map(function (t) {
      var ax = t.axis;
      var pole, tie = false;
      if (t.a > t.b) pole = ax.a.code;
      else if (t.b > t.a) pole = ax.b.code;
      else {
        tie = true;
        var tq = findQuestionIndex(data, ax.tiebreak);
        pole = data.questions[tq].options[answers[tq]].pole;
      }
      var pa = percentA(t.a, t.b);
      return {
        id: ax.id,
        aCode: ax.a.code, aLabel: ax.a.label,
        bCode: ax.b.code, bLabel: ax.b.label,
        a: t.a, b: t.b,
        pole: pole, tie: tie,
        percentA: pa, percentB: 100 - pa,
        balanced: pa >= data.balanceRange[0] && pa <= data.balanceRange[1]
      };
    });
    return {
      code: axes.map(function (x) { return x.pole; }).join(''),
      axes: axes,
      strength: getStrength(data, answers)
    };
  }

  /** 店員に伝える一言 = 基本の一言 + 強さ別の語尾 */
  function buildPhrase(data, code, strength) {
    var t = data.types[code];
    var s = data.strengths[strength] || data.strengths.normal;
    return {
      main: s.suffix ? t.phrase + s.suffix : t.phrase,
      alt: s.altSuffix ? t.phrase + s.altSuffix : ''
    };
  }

  /**
   * おすすめ一覧。弱め/強めのときは強さ別のおすすめを先頭の枠（featured）に差し替える。
   * featured が一覧の項目を言い換えたもの（例:「カシスソーダを薄めで」）なら、一覧側の重複を外す。
   */
  function buildRecommendations(data, code, strength) {
    var t = data.types[code];
    var featured = strength === 'weak' ? t.weak : (strength === 'strong' ? t.strong : '');
    var list = t.recommend.slice();
    if (featured) {
      list = list.filter(function (item) { return featured.indexOf(item) !== 0; });
    }
    return {
      featured: featured,
      list: list,
      lowAlcoholNote: strength === 'weak' ? data.lowAlcoholNote : ''
    };
  }

  /** 相性ルール（設計書 3章）。good = 4文字目だけ逆、opposite = 4文字すべて逆 */
  function compatByRule(data, code) {
    var flip = function (ch, i) {
      var ax = data.axes[i];
      return ch === ax.a.code ? ax.b.code : ax.a.code;
    };
    var chars = code.split('');
    return {
      good: chars.slice(0, 3).join('') + flip(chars[3], 3),
      opposite: chars.map(flip).join('')
    };
  }

  function strengthToParam(s) { return s === 'weak' ? '0' : (s === 'strong' ? '2' : '1'); }
  function paramToStrength(p) { return p === '0' ? 'weak' : (p === '2' ? 'strong' : 'normal'); }

  /** 回答を URL 用の文字列に（各問の選択肢 index を1桁ずつ） */
  function encodeAnswers(answers) { return answers.join(''); }

  function decodeAnswers(data, str) {
    if (typeof str !== 'string' || !/^[0-9]+$/.test(str) || str.length !== data.questions.length) return null;
    var arr = str.split('').map(Number);
    return isComplete(data, arr) ? arr : null;
  }

  function isValidCode(data, code) {
    return typeof code === 'string' && Object.prototype.hasOwnProperty.call(data.types, code);
  }

  var Logic = {
    isComplete: isComplete,
    computeScores: computeScores,
    percentA: percentA,
    judge: judge,
    buildPhrase: buildPhrase,
    buildRecommendations: buildRecommendations,
    compatByRule: compatByRule,
    strengthToParam: strengthToParam,
    paramToStrength: paramToStrength,
    encodeAnswers: encodeAnswers,
    decodeAnswers: decodeAnswers,
    isValidCode: isValidCode
  };

  global.OsakeLogic = Logic;
  if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
})(typeof window !== 'undefined' ? window : globalThis);
