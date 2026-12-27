(function () {
  if (window.__RL_FB_WIDGET__) return;
  window.__RL_FB_WIDGET__ = true;

  var script = document.currentScript || (function () {
    var list = document.getElementsByTagName('script');
    return list[list.length - 1];
  })();

  var PROJECT = (script && script.getAttribute('data-project')) || 'other';
  var TITLE = (script && script.getAttribute('data-title')) || '提交反馈工单';
  var VERSION = (script && script.getAttribute('data-version')) || '';
  var POS = (script && script.getAttribute('data-pos')) || 'bottom-right';
  var MODES_RAW = (script && script.getAttribute('data-modes')) || 'other:综合 / 其他';
  var API_URL = 'https://returnlog.pages.dev/api/feedback';

  var modeOpts = MODES_RAW.split(',').map(function (s) {
    var parts = s.split(':');
    return { v: (parts[0] || 'other').trim(), l: (parts[1] || parts[0] || '其他').trim() };
  }).filter(function (x) { return x.v; });
  if (!modeOpts.length) modeOpts = [{ v: 'other', l: '综合 / 其他' }];

  var posCss = 'right:14px;bottom:14px;';
  if (POS === 'bottom-right-high') posCss = 'right:14px;bottom:74px;';
  else if (POS === 'bottom-left') posCss = 'left:14px;bottom:14px;';
  else if (POS === 'top-right') posCss = 'right:14px;top:14px;';
  else if (POS === 'top-left') posCss = 'left:14px;top:14px;';

  var style = document.createElement('style');
  style.textContent = [
    '#rl-fb-fab{position:fixed;z-index:99980;' + posCss +
      'display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:2px;' +
      'clip-path:polygon(6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%,0 6px);' +
      'background:rgba(17,21,28,.94);color:#E5E7EB;border:1px solid rgba(184,139,74,.52);' +
      'font:500 12px/1 system-ui,"Microsoft YaHei",sans-serif;cursor:pointer;' +
      'box-shadow:0 4px 16px rgba(0,0,0,.45);transition:transform .12s,border-color .15s}',
    '#rl-fb-fab:hover{border-color:#D4A862;transform:translateY(-1px)}',
    '#rl-fb-ov{position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(5,7,10,.88);font-family:system-ui,"Microsoft YaHei",sans-serif}',
    '#rl-fb-ov.hide{display:none}',
    '#rl-fb-ov .fc{background:linear-gradient(rgba(14,18,24,.88),rgba(10,13,18,.94)),url(\'assets/ui/panel-steel-bg.webp\') repeat;' +
      'background-size:auto,256px 256px;border:1px solid #5C4321;border-top:3px solid #D4A862;border-radius:2px;padding:20px 24px;' +
      'width:min(460px,92vw);max-height:90vh;overflow:auto;color:#E5E7EB;box-sizing:border-box}',
    '#rl-fb-ov h2{margin:0 0 4px;font-size:16px;font-weight:500;color:#E5E7EB}',
    '#rl-fb-ov .fs{color:#9CA3AF;font-size:12px;margin-bottom:14px;line-height:1.5}',
    '#rl-fb-ov .frow{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}',
    '#rl-fb-ov label{display:block;font-size:11.5px;color:#9CA3AF;margin-bottom:4px}',
    '#rl-fb-ov select,#rl-fb-ov input[type=text],#rl-fb-ov textarea{width:100%;box-sizing:border-box;' +
      'background:#0E1217;color:#E5E7EB;border:1px solid #2B333E;border-radius:2px;' +
      'padding:8px 10px;font-size:13px;font-family:inherit;outline:none}',
    '#rl-fb-ov select:focus,#rl-fb-ov input[type=text]:focus,#rl-fb-ov textarea:focus{border-color:#D4A862}',
    '#rl-fb-ov textarea{min-height:108px;resize:vertical;line-height:1.5}',
    '#rl-fb-ov .fmeta{margin-top:8px;font-size:11px;color:#646E7A}',
    '#rl-fb-ov .fmsg{margin-top:10px;min-height:18px;font-size:12px;color:#E0B66E}',
    '#rl-fb-ov .fmsg.ok{color:#C8A252}',
    '#rl-fb-ov .fmsg.err{color:#C9443A}',
    '#rl-fb-ov .fbtns{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}',
    '#rl-fb-ov .fbtns button{background:#151A22;color:#E5E7EB;border:1px solid #2B333E;border-radius:2px;' +
      'padding:7px 14px;font-size:12.5px;cursor:pointer}',
    '#rl-fb-ov .fbtns button.p{background:#3A2C18;border-color:#D4A862;color:#F3DFB8}',
    '#rl-fb-ov .fbtns button:disabled{opacity:.55;cursor:not-allowed}',
    '#rl-fb-ov .fhp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none}'
  ].join('\n');

  function mount() {
    if (!document.head || !document.body) return;
    document.head.appendChild(style);

    var fab = document.createElement('button');
    fab.id = 'rl-fb-fab';
    fab.type = 'button';
    fab.textContent = '提交反馈';
    document.body.appendChild(fab);

    var ov = document.createElement('div');
    ov.id = 'rl-fb-ov';
    ov.className = 'hide';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');

    var modeHtml = modeOpts.map(function (m) {
      return '<option value="' + m.v.replace(/"/g, '') + '">' + m.l.replace(/</g, '&lt;') + '</option>';
    }).join('');

    ov.innerHTML =
      '<div class="fc">' +
        '<h2>' + TITLE.replace(/</g, '&lt;') + '</h2>' +
        '<div class="fs">Bug、体验问题或修改建议可直接提交至云端工单库，作者会在后台统一查看。</div>' +
        '<div class="frow">' +
          '<div><label for="rl-fb-kind">反馈类型</label>' +
            '<select id="rl-fb-kind">' +
              '<option value="bug">Bug 反馈</option>' +
              '<option value="balance">数值 / 功能建议</option>' +
              '<option value="ux">操作与体验</option>' +
              '<option value="copy">文案错误</option>' +
              '<option value="idea">新功能想法</option>' +
              '<option value="other">其他</option>' +
            '</select></div>' +
          '<div><label for="rl-fb-mode">相关模块</label><select id="rl-fb-mode">' + modeHtml + '</select></div>' +
        '</div>' +
        '<label for="rl-fb-text">具体内容（5–1500 字）</label>' +
        '<textarea id="rl-fb-text" maxlength="1500" placeholder="请描述遇到的问题或建议…"></textarea>' +
        '<div style="margin-top:10px"><label for="rl-fb-contact">昵称 / 联系方式（选填）</label>' +
          '<input id="rl-fb-contact" type="text" maxlength="80" autocomplete="off" placeholder="选填，如 QQ / 邮箱 / 昵称"></div>' +
        '<input id="rl-fb-hp" class="fhp" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<div class="fmeta" id="rl-fb-meta"></div>' +
        '<div class="fmsg" id="rl-fb-msg" aria-live="polite"></div>' +
        '<div class="fbtns"><button type="button" id="rl-fb-close">关闭</button>' +
          '<button type="button" class="p" id="rl-fb-submit">提交工单</button></div>' +
      '</div>';
    document.body.appendChild(ov);

    var msgEl = document.getElementById('rl-fb-msg');
    var metaEl = document.getElementById('rl-fb-meta');
    var textEl = document.getElementById('rl-fb-text');
    var submitEl = document.getElementById('rl-fb-submit');

    function setMsg(t, c) {
      if (!msgEl) return;
      msgEl.textContent = t || '';
      msgEl.className = 'fmsg' + (c ? ' ' + c : '');
    }
    function open() {
      metaEl.textContent = '自动附带：项目 ' + PROJECT + (VERSION ? ' · ' + VERSION : '') + ' · 屏幕 ' + window.innerWidth + 'x' + window.innerHeight;
      setMsg('', '');
      ov.classList.remove('hide');
      setTimeout(function () { if (textEl) textEl.focus(); }, 30);
    }
    function close() { ov.classList.add('hide'); }

    fab.addEventListener('click', open);
    document.getElementById('rl-fb-close').addEventListener('click', close);
    ov.addEventListener('click', function (ev) { if (ev.target === ov) close(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !ov.classList.contains('hide')) {
        ev.stopPropagation();
        close();
      }
    }, true);

    submitEl.addEventListener('click', function () {
      var text = (textEl && textEl.value || '').trim();
      if (text.length < 5) {
        setMsg('请至少输入 5 个字再提交。', 'err');
        return;
      }
      var payload = {
        project: PROJECT,
        kind: (document.getElementById('rl-fb-kind') || {}).value || 'bug',
        mode: (document.getElementById('rl-fb-mode') || {}).value || 'other',
        message: text,
        contact: ((document.getElementById('rl-fb-contact') || {}).value || '').trim(),
        website: (document.getElementById('rl-fb-hp') || {}).value || '',
        version: VERSION || PROJECT,
        screen: window.innerWidth + 'x' + window.innerHeight
      };
      submitEl.disabled = true;
      setMsg('正在提交至云端…', '');
      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok && data && data.ok, status: res.status, data: data };
        });
      }).then(function (r) {
        if (!r.ok) {
          setMsg((r.data && r.data.error) || ('提交失败（HTTP ' + r.status + '），请稍后重试。'), 'err');
          return;
        }
        var idTag = r.data && r.data.id ? ' #' + r.data.id : '';
        setMsg('感谢反馈！工单' + idTag + '已写入云端。', 'ok');
        if (textEl) textEl.value = '';
      }).catch(function () {
        setMsg('网络异常，无法连接反馈接口，请稍后重试。', 'err');
      }).finally(function () {
        submitEl.disabled = false;
      });
    });

    window.RLFeedback = { open: open, close: close };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
