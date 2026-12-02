/* Recovery code popup, used after signup and after a password reset.
   showRecoveryCode(code, onDone) shows the code with a Copy button. The Continue
   button stays disabled until the student ticks the "I have saved it" box. */
(function () {
  "use strict";

  // Every rule starts with .rc-back so the page's own button and input styles
  // (like width:100%) don't change how the popup looks.
  var css = [
    ".rc-back { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; padding: 18px; background: rgba(10,30,60,.6); font-family: Inter, system-ui, sans-serif; text-align: left; }",
    ".rc-back .rc-box { width: 100%; max-width: 440px; padding: 26px; border-radius: 16px; background: #fff; color: #1A2A49; box-shadow: 0 20px 60px rgba(0,0,0,.35); }",
    ".rc-back h2 { margin: 0 0 6px; font-size: 21px; }",
    ".rc-back p { margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: #556583; }",
    ".rc-back .rc-code { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 6px 0 14px; padding: 12px 14px; border: 1.5px dashed #12325C; border-radius: 12px; background: #F6F7F9; }",
    ".rc-back .rc-code code { flex: 1 1 180px; min-width: 0; font: 700 19px/1.2 ui-monospace, Menlo, Consolas, monospace; letter-spacing: .06em; overflow-wrap: anywhere; user-select: all; }",
    ".rc-back button { display: inline-block; width: auto; margin: 0; padding: 10px 14px; border: 0; border-radius: 9px; font: 700 14px Inter, system-ui, sans-serif; cursor: pointer; }",
    ".rc-back .rc-copy { flex: none; background: #12325C; color: #fff; white-space: nowrap; }",
    ".rc-back .rc-copy.copied { background: #2E8B57; }",
    ".rc-back .rc-ack { display: flex; align-items: flex-start; gap: 9px; margin: 0 0 16px; padding: 0; font-size: 13.5px; font-weight: 500; cursor: pointer; }",
    ".rc-back .rc-ack input { flex: none; width: 18px; height: 18px; margin: 1px 0 0; padding: 0; }",
    ".rc-back .rc-go { display: block; width: 100%; padding: 13px; background: #F6B827; color: #0A1E3C; }",
    ".rc-back .rc-go:disabled { opacity: .45; cursor: not-allowed; }"
  ].join("\n");

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    // Older fallback for pages that aren't https
    return new Promise(function (resolve, reject) {
      var box = document.createElement("textarea");
      box.value = text;
      box.style.position = "fixed";
      box.style.opacity = "0";
      document.body.appendChild(box);
      box.select();
      try { document.execCommand("copy") ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(box);
    });
  }

  window.showRecoveryCode = function (code, onDone) {
    if (!document.getElementById("rc-style")) {
      var style = document.createElement("style");
      style.id = "rc-style";
      style.textContent = css;
      document.head.appendChild(style);
    }

    var back = document.createElement("div");
    back.className = "rc-back";
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-modal", "true");
    back.setAttribute("aria-labelledby", "rc-title");
    back.innerHTML =
      '<div class="rc-box">' +
        '<h2 id="rc-title">Save your recovery code</h2>' +
        "<p>If you forget your password, type this code as your password (or use Forgot password) " +
        "and you can choose a new one. It is shown <b>only once</b>, and you get a new code after you use it.</p>" +
        '<div class="rc-code"><code id="rc-val"></code><button type="button" class="rc-copy" id="rc-copy">Copy</button></div>' +
        '<label class="rc-ack"><input type="checkbox" id="rc-ack"/><span>I have saved this code.</span></label>' +
        '<button type="button" class="rc-go" id="rc-go" disabled>Continue</button>' +
      "</div>";
    document.body.appendChild(back);

    var codeEl = back.querySelector("#rc-val");
    var copyBtn = back.querySelector("#rc-copy");
    var ack = back.querySelector("#rc-ack");
    var goBtn = back.querySelector("#rc-go");
    codeEl.textContent = code;

    copyBtn.onclick = function () {
      copyText(code).then(function () {
        copyBtn.textContent = "Copied!";
        copyBtn.classList.add("copied");
        setTimeout(function () {
          copyBtn.textContent = "Copy";
          copyBtn.classList.remove("copied");
        }, 2000);
      }, function () {
        // Copy was blocked, so select the code and let them press Ctrl+C
        var range = document.createRange();
        range.selectNodeContents(codeEl);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        copyBtn.textContent = "Press Ctrl+C";
      });
    };

    ack.onchange = function () { goBtn.disabled = !ack.checked; };
    goBtn.onclick = function () {
      document.body.removeChild(back);
      if (onDone) onDone();
    };
  };
})();
