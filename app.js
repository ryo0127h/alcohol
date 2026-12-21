/*
 * おさけ診断 画面制御
 * データ: js/data.js / 判定: js/logic.js / 設定: js/config.js
 */
(function () {
  'use strict';

  var D = window.OSAKE_DATA;
  var L = window.OsakeLogic;
  var C = window.OSAKE_CONFIG || {};
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');

  var KEY_AGE = 'osake_age_ok';
  var KEY_MINOR = 'osake_minor';
  var KEY_MINE = 'osake_mine';

  var state = {
    screen: 'top',
    index: 0,
    answers: [],
    locked: false,
    pendingResult: false,
    firstRender: true
  };

  /* ---------- ユーティリティ ---------- */

  function ssGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) { /* 使えなくても動く */ } }

  // ストレージが使えない環境でも同じページ内では覚えておく
  var memo = {};
  function getFlag(k) { var v = ssGet(k); return v !== null ? v : (memo[k] || null); }
  function setFlag(k, v) { memo[k] = v; ssSet(k, v); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function render(html, focusSelector) {
    app.innerHTML = html;
    if (!state.firstRender) {
      window.scrollTo(0, 0);
      var el = app.querySelector(focusSelector || 'h1, h2');
      if (el) {
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      }
    }
    state.firstRender = false;
  }

  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2200);
  }

  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      toast(ok ? okMsg : 'コピーできませんでした。長押しで選択してコピーしてください。');
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else {
      fallback();
    }
  }

  function baseUrl() {
    if (C.SITE_URL) return C.SITE_URL;
    return window.location.href.split(/[?#]/)[0];
  }

  function resultQuery(code, strength, answers) {
    var q = '?t=' + code + '&s=' + L.strengthToParam(strength);
    if (answers) q += '&a=' + L.encodeAnswers(answers);
    return q;
  }

  function setUrl(query, push) {
    var url = window.location.pathname + (query || '');
    try {
      if (push) window.history.pushState(null, '', url);
      else window.history.replaceState(null, '', url);
    } catch (e) { /* file:// などで失敗しても続行 */ }
  }

  /* ---------- トップ ---------- */

  function renderTop() {
    state.screen = 'top';
    var ageOk = getFlag(KEY_AGE) === '1';
    var minor = getFlag(KEY_MINOR) === '1';

    var gate;
    if (minor) {
      gate =
        '<div class="card gate gate-minor">' +
          '<h2>ごめんなさい</h2>' +
          '<p>この診断は20歳以上の方向けです。20歳になったら、また遊びに来てくださいね。</p>' +
        '</div>';
    } else if (ageOk) {
      gate =
        '<div class="card gate">' +
          '<button type="button" class="btn btn-primary btn-lg" data-act="start">診断をはじめる</button>' +
        '</div>';
    } else {
      gate =
        '<div class="card gate">' +
          '<h2 class="gate-title">はじめに、年齢の確認です</h2>' +
          '<p>この診断はお酒に関する内容です。あなたは20歳以上ですか？</p>' +
          '<div class="btn-stack">' +
            '<button type="button" class="btn btn-primary btn-lg" data-act="age-yes">20歳以上です<span class="btn-sub">診断をはじめる</span></button>' +
            '<button type="button" class="btn btn-ghost" data-act="age-no">20歳未満です</button>' +
          '</div>' +
        '</div>';
    }

    render(
      '<section class="screen screen-top">' +
        '<p class="eyebrow">' + D.questions.length + '問・約2分</p>' +
        '<h1 class="hero-title">お酒の好み、<br>ことばにしてみよう。</h1>' +
        '<p class="lead">「お好みは？」と聞かれて、答えに困ったことはありませんか？ コーヒーやラーメン、スイーツなど身近な好みに答えるだけで、あなたのお酒の好みを16タイプで言葉にします。</p>' +
        '<ul class="features">' +
          '<li><span class="feat-icon" aria-hidden="true">1</span><span>お酒の知識はいりません。ふだんの好みで答えるだけ。</span></li>' +
          '<li><span class="feat-icon" aria-hidden="true">2</span><span>「甘党/ビター党」など4つの軸で、あなたの寄り具合がわかります。</span></li>' +
          '<li><span class="feat-icon" aria-hidden="true">3</span><span>お店でそのまま言える「注文の一言」つき。</span></li>' +
        '</ul>' +
        gate +
      '</section>',
      minor ? '.gate h2' : 'h1'
    );
  }

  /* ---------- 質問 ---------- */

  function startQuiz() {
    state.answers = [];
    state.index = 0;
    setUrl('', false);
    renderQuestion();
  }

  function renderQuestion() {
    state.screen = 'quiz';
    state.locked = false;
    var total = D.questions.length;
    var q = D.questions[state.index];
    var current = state.answers[state.index];
    var pct = Math.round(((state.index + 1) / total) * 100);

    var opts = q.options.map(function (o, i) {
      var sel = current === i;
      return '<li><button type="button" class="option' + (sel ? ' is-selected' : '') + '" data-act="answer" data-i="' + i + '" aria-pressed="' + sel + '">' +
        '<span class="option-key" aria-hidden="true">' + (i + 1) + '</span>' +
        '<span class="option-label">' + esc(o.label) + '</span></button></li>';
    }).join('');

    render(
      '<section class="screen screen-quiz">' +
        '<div class="quiz-head">' +
          '<button type="button" class="btn-back" data-act="back"><span aria-hidden="true">‹</span> 戻る</button>' +
          '<span class="progress-text" aria-hidden="true">' + (state.index + 1) + ' / ' + total + '</span>' +
        '</div>' +
        '<div class="progress" role="progressbar" aria-label="進み具合" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + (state.index + 1) + '" aria-valuetext="' + total + '問中' + (state.index + 1) + '問目">' +
          '<span class="progress-fill" style="width:' + pct + '%"></span>' +
        '</div>' +
        '<p class="q-no">Q' + q.no + '</p>' +
        '<h2 class="q-text" id="q-text">' + esc(q.text) + '</h2>' +
        (q.note ? '<p class="q-note">' + esc(q.note) + '</p>' : '') +
        '<ul class="options" aria-labelledby="q-text">' + opts + '</ul>' +
        '<p class="kbd-hint">キーボードの数字キー（1〜' + q.options.length + '）でも選べます</p>' +
      '</section>',
      '.q-text'
    );
  }

  function answer(i) {
    if (state.locked) return;
    state.locked = true;
    state.answers[state.index] = i;
    var btns = app.querySelectorAll('.option');
    for (var k = 0; k < btns.length; k++) {
      var on = k === i;
      btns[k].classList.toggle('is-selected', on);
      btns[k].setAttribute('aria-pressed', String(on));
    }
    setTimeout(function () {
      if (state.index < D.questions.length - 1) {
        state.index++;
        renderQuestion();
      } else {
        finish();
      }
    }, 180);
  }

  function back() {
    if (state.index > 0) {
      state.index--;
      renderQuestion();
    } else {
      renderTop();
    }
  }

  function finish() {
    var answers = state.answers.slice(0, D.questions.length);
    var res = L.judge(D, answers);
    setFlag(KEY_MINE, L.encodeAnswers(answers));
    setUrl(resultQuery(res.code, res.strength, answers), true);
    renderResult(res.code, res.strength, res, answers);
  }

  /* ---------- 結果 ---------- */

  function feedbackUrl(code, res, answers) {
    var base = C.FEEDBACK_FORM_URL;
    var ids = C.FEEDBACK_ENTRY_IDS || {};
    var params = [];
    function add(key, value) {
      var id = (ids[key] || '').trim();
      if (!id || value === undefined || value === null || value === '') return;
      if (id.indexOf('entry.') !== 0) id = 'entry.' + id;
      params.push(encodeURIComponent(id) + '=' + encodeURIComponent(value));
    }
    add('type', code);
    add('typeName', D.types[code].name);
    add('strength', D.strengths[res ? res.strength : 'normal'].label);
    add('version', D.version);
    if (res && answers) {
      res.axes.forEach(function (ax) {
        add('axis' + ax.id, ax.aLabel + ' ' + ax.percentA + '% / ' + ax.bLabel + ' ' + ax.percentB + '%（' + ax.aCode + ax.a + ':' + ax.bCode + ax.b + '）');
      });
      add('answers', D.questions.map(function (q, qi) { return 'Q' + q.no + ':' + (answers[qi] + 1); }).join(' '));
      add('answerCode', L.encodeAnswers(answers));
      D.questions.forEach(function (q, qi) { add(q.id, q.options[answers[qi]].label); });
    }
    if (!params.length) return base;
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'usp=pp_url&' + params.join('&');
  }

  function renderResult(code, strength, res, answers) {
    state.screen = 'result';
    var t = D.types[code];
    var phrase = L.buildPhrase(D, code, strength);
    var rec = L.buildRecommendations(D, code, strength);
    var isMine = !!answers && getFlag(KEY_MINE) === L.encodeAnswers(answers);
    var shareUrl = baseUrl() + resultQuery(code, strength, answers);

    var codeChars = code.split('').map(function (ch, i) {
      var ax = D.axes[i];
      var label = ch === ax.a.code ? ax.a.label : ax.b.label;
      return '<span class="code-char"><b>' + ch + '</b><small>' + esc(label) + '</small></span>';
    }).join('');

    var axesHtml = '';
    if (res) {
      axesHtml =
        '<section class="card block">' +
          '<h2 class="block-title">あなたの寄り度</h2>' +
          res.axes.map(function (ax) {
            var aWin = ax.pole === ax.aCode;
            return '<div class="axis">' +
              '<div class="axis-labels">' +
                '<span class="' + (aWin ? 'is-win' : '') + '">' + esc(ax.aLabel) + ' <b>' + ax.percentA + '%</b></span>' +
                '<span class="' + (!aWin ? 'is-win' : '') + '"><b>' + ax.percentB + '%</b> ' + esc(ax.bLabel) + '</span>' +
              '</div>' +
              '<div class="axis-bar" role="img" aria-label="' + esc(ax.aLabel) + ' ' + ax.percentA + '%、' + esc(ax.bLabel) + ' ' + ax.percentB + '%">' +
                '<span class="axis-fill-a" style="width:' + ax.percentA + '%"></span>' +
              '</div>' +
              (ax.balanced ? '<p class="axis-note">' + esc(D.balanceLabel) + '</p>' : '') +
            '</div>';
          }).join('') +
        '</section>';
    }

    var recHtml =
      '<section class="card block">' +
        '<h2 class="block-title">おすすめのお酒</h2>' +
        (rec.featured
          ? '<p class="rec-featured"><span class="rec-tag">' + (strength === 'weak' ? '弱めのあなたに' : '強めのあなたに') + '</span>' + esc(rec.featured) + '</p>'
          : '') +
        '<ul class="rec-list">' + rec.list.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
        (rec.lowAlcoholNote ? '<p class="rec-note">' + esc(rec.lowAlcoholNote) + '</p>' : '') +
      '</section>';

    function compatCard(label, sub, c) {
      return '<div class="compat">' +
        '<p class="compat-label">' + label + '</p>' +
        '<p class="compat-type"><span class="compat-code">' + c + '</span>' + esc(D.types[c].name) + '</p>' +
        '<p class="compat-sub">' + sub + '</p>' +
      '</div>';
    }

    var feedbackHtml = '';
    if (isMine && C.FEEDBACK_FORM_URL) {
      feedbackHtml =
        '<section class="card block feedback">' +
          '<h2 class="block-title">この結果、しっくりきた？</h2>' +
          '<p>試作版のテストにご協力ください。1分ほどのアンケートで、診断の精度を上げるのに使います。</p>' +
          '<a class="btn btn-primary" href="' + esc(feedbackUrl(code, res, answers)) + '" target="_blank" rel="noopener">アンケートに答える<span class="sr-only">（新しいタブで開きます）</span></a>' +
        '</section>';
    }

    var sharedBanner = isMine ? '' :
      '<div class="shared-banner"><p>共有された診断結果を表示しています。</p>' +
      '<button type="button" class="btn btn-small" data-act="retry">自分も診断してみる</button></div>';

    var tweet = '私のお酒タイプは『' + t.name + '』(' + code + ')でした #' + (C.HASHTAG || 'おさけ診断');
    var xUrl = 'https://x.com/intent/tweet?text=' + encodeURIComponent(tweet) + '&url=' + encodeURIComponent(shareUrl);

    render(
      '<section class="screen screen-result">' +
        sharedBanner +
        '<div class="result-hero">' +
          '<p class="result-pre">' + (isMine ? 'あなたのお酒タイプは' : 'このお酒タイプは') + '</p>' +
          '<div class="type-code" role="img" aria-label="タイプコード ' + code + '">' + codeChars + '</div>' +
          '<h1 class="type-name">' + esc(t.name) + '</h1>' +
          '<p class="type-catch">' + esc(t.catch) + '</p>' +
        '</div>' +
        '<p class="type-desc">' + esc(t.desc) + '</p>' +

        '<section class="phrase-card" aria-labelledby="phrase-title">' +
          '<h2 class="phrase-title" id="phrase-title">お店で「お好みは？」と聞かれたら</h2>' +
          '<p class="phrase-text" id="phrase-text">「' + esc(phrase.main) + '」</p>' +
          (phrase.alt ? '<p class="phrase-alt">「' + esc(phrase.alt) + '」と聞いてもOK</p>' : '') +
          '<button type="button" class="btn btn-dark" data-act="copy-phrase">一言をコピー</button>' +
        '</section>' +

        axesHtml +
        recHtml +

        '<section class="card block">' +
          '<h2 class="block-title">相性タイプ</h2>' +
          '<div class="compat-grid">' +
            compatCard('相性の良いタイプ', '好きな味は同じで、いつもの店担当と新しい店担当になれる。', t.good) +
            compatCard('意外なタイプ', '好みは正反対。だからこそ一口交換が楽しい。', t.opposite) +
          '</div>' +
        '</section>' +

        feedbackHtml +

        '<section class="card block share">' +
          '<h2 class="block-title">結果をシェア</h2>' +
          '<div class="btn-row">' +
            '<a class="btn btn-x" href="' + esc(xUrl) + '" target="_blank" rel="noopener">Xでシェア<span class="sr-only">（新しいタブで開きます）</span></a>' +
            '<button type="button" class="btn btn-ghost" data-act="copy-url">URLをコピー</button>' +
          '</div>' +
        '</section>' +

        '<div class="retry-wrap"><button type="button" class="btn btn-primary btn-lg" data-act="retry">もう一度診断する</button></div>' +
      '</section>',
      'h1'
    );

    state.lastPhrase = phrase.main;
    state.lastShareUrl = shareUrl;
  }

  /* ---------- ルーティング ---------- */

  function parseResultFromUrl() {
    var p = new URLSearchParams(window.location.search);
    if (!p.has('t') && !p.has('a')) return null;
    var answers = p.has('a') ? L.decodeAnswers(D, p.get('a')) : null;
    if (answers) {
      var res = L.judge(D, answers);
      return { code: res.code, strength: res.strength, res: res, answers: answers };
    }
    var code = (p.get('t') || '').toUpperCase();
    if (!L.isValidCode(D, code)) return null;
    return { code: code, strength: L.paramToStrength(p.get('s')), res: null, answers: null };
  }

  function route() {
    var r = parseResultFromUrl();
    if (r && getFlag(KEY_AGE) === '1') {
      renderResult(r.code, r.strength, r.res, r.answers);
    } else {
      state.pendingResult = !!r;
      renderTop();
    }
  }

  /* ---------- イベント ---------- */

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    switch (act) {
      case 'age-yes':
        setFlag(KEY_AGE, '1');
        if (state.pendingResult) {
          state.pendingResult = false;
          route();
        } else {
          startQuiz();
        }
        break;
      case 'age-no':
        setFlag(KEY_MINOR, '1');
        state.pendingResult = false;
        setUrl('', false);
        renderTop();
        break;
      case 'start':
        if (state.pendingResult) { state.pendingResult = false; route(); }
        else startQuiz();
        break;
      case 'answer':
        answer(Number(el.getAttribute('data-i')));
        break;
      case 'back':
        back();
        break;
      case 'retry':
        if (getFlag(KEY_AGE) === '1') startQuiz();
        else { setUrl('', false); renderTop(); }
        break;
      case 'copy-phrase':
        copyText(state.lastPhrase, '一言をコピーしました');
        break;
      case 'copy-url':
        copyText(state.lastShareUrl, 'URLをコピーしました');
        break;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (state.screen !== 'quiz' || e.altKey || e.ctrlKey || e.metaKey) return;
    var n = parseInt(e.key, 10);
    var q = D.questions[state.index];
    if (n >= 1 && n <= q.options.length) {
      e.preventDefault();
      answer(n - 1);
    }
  });

  window.addEventListener('popstate', route);

  // テストから画面を操作するための窓口
  window.OsakeApp = { route: route, state: state };

  route();
  document.documentElement.setAttribute('data-app-ready', '1');
})();
