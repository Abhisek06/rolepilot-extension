// Companion Content Script v2.3.15
if (!window.__ROLEPILOT_CONTENT_V2315__) {
  const CONTENT_SCRIPT_VER = '2.3.15';
  window.__ROLEPILOT_CONTENT_V2315__ = true;
  window.__ROLEPILOT_ACTIVE_CONTENT_VER__ = CONTENT_SCRIPT_VER;
  window.__ROLEPILOT_CONTENT_READY__ = true;

  let activeApplyRunInProgress = false;

  function queryAllDeep(root, selector) {
    if (window.__RP_FORM_ADAPTERS__?.querySelectorAllDeep) {
      return window.__RP_FORM_ADAPTERS__.querySelectorAllDeep(root || document, selector);
    }
    try {
      return Array.from((root || document).querySelectorAll(selector));
    } catch {
      return [];
    }
  }

  function queryOneDeep(root, selector) {
    if (window.__RP_FORM_ADAPTERS__?.querySelectorDeep) {
      return window.__RP_FORM_ADAPTERS__.querySelectorDeep(root || document, selector);
    }
    const all = queryAllDeep(root, selector);
    return all.length > 0 ? all[0] : null;
  }

  function getActiveAdapter() {
    if (window.__RP_FORM_ADAPTERS__?.resolveActiveAdapter) {
      return window.__RP_FORM_ADAPTERS__.resolveActiveAdapter();
    }
    return { id: 'enterprise_and_generic', minInputsForForm: 2, requiresTypeaheadClick: true };
  }

  function findGoogleSsoButtonOnPage(root = document) {
    if (window.__RP_FORM_ADAPTERS__?.findGoogleSsoButton) {
      return window.__RP_FORM_ADAPTERS__.findGoogleSsoButton(
        root,
        isElementVisible,
        isButtonDisabled,
        extractCleanButtonTexts
      );
    }
    return null;
  }

  function isCompetingSsoBtn(el) {
    if (window.__RP_FORM_ADAPTERS__?.isCompetingNonGoogleSsoButton) {
      return Boolean(
        window.__RP_FORM_ADAPTERS__.isCompetingNonGoogleSsoButton(el, extractCleanButtonTexts)
      );
    }
    return false;
  }

  function sleep(ms) {
    const waitMs = Math.max(0, Number(ms) || 0);
    if (
      waitMs >= 45 &&
      typeof document !== 'undefined' &&
      (document.hidden || window !== window.top) &&
      typeof chrome !== 'undefined' &&
      chrome.runtime?.sendMessage
    ) {
      return new Promise((resolve) => {
        let doneFlag = false;
        const done = () => {
          if (!doneFlag) {
            doneFlag = true;
            resolve();
          }
        };
        const safetyTimer = setTimeout(done, waitMs + 2500);
        try {
          chrome.runtime
            .sendMessage({ type: 'CONTENT_UNTHROTTLED_SLEEP', ms: waitMs })
            .then(() => {
              clearTimeout(safetyTimer);
              done();
            })
            .catch(() => {
              clearTimeout(safetyTimer);
              setTimeout(done, Math.min(waitMs, 200));
            });
        } catch {
          clearTimeout(safetyTimer);
          setTimeout(done, waitMs);
        }
      });
    }
    return new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  function humanPause(minMs, maxMs) {
    const wait = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
    return sleep(wait);
  }

  function isNaukriOopsErrorPage() {
    if (!window.location.hostname.includes('naukri.com')) return false;
    const hasCards = Boolean(
      document.querySelector(
        '.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, [data-job-id]'
      )
    );
    if (hasCards) return false;
    const txt = (document.body?.innerText || '').slice(0, 1600);
    return /oops!\s*something went wrong|there was an error loading the page/i.test(txt);
  }

  if (window === window.top && window.location.hostname.includes('naukri.com')) {
    try {
      const curUrl = new URL(window.location.href);
      if (curUrl.searchParams.get('sort') === 'date') {
        curUrl.searchParams.set('sort', 'f');
        window.location.replace(curUrl.toString());
      } else if (/-jobs/i.test(curUrl.pathname)) {
        const checkAndRecoverNaukri = () => {
          if (!isNaukriOopsErrorPage()) {
            const hasCards = Boolean(
              document.querySelector(
                '.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, [data-job-id]'
              )
            );
            if (hasCards) {
              try {
                sessionStorage.removeItem('rp_nk_err_step');
              } catch {
                // ignore
              }
            }
            return;
          }
          let step = '0';
          try {
            step = sessionStorage.getItem('rp_nk_err_step') || '0';
          } catch {
            // ignore
          }
          const nextUrl = new URL(window.location.href);
          if (step === '0') {
            try {
              sessionStorage.setItem('rp_nk_err_step', '1');
            } catch {
              // ignore
            }
            if (nextUrl.searchParams.has('sort')) {
              nextUrl.searchParams.delete('sort');
              window.location.replace(nextUrl.toString());
              return;
            }
            const reloadBtn = Array.from(document.querySelectorAll('button, a')).find((el) =>
              /^reload$/i.test((el.textContent || '').trim())
            );
            if (reloadBtn) reloadBtn.click();
            else window.location.reload();
          } else if (step === '1') {
            try {
              sessionStorage.setItem('rp_nk_err_step', '2');
            } catch {
              // ignore
            }
            window.location.replace(`${nextUrl.origin}${nextUrl.pathname}?jobAge=7`);
          }
        };
        setTimeout(checkAndRecoverNaukri, 1700);
        setTimeout(checkAndRecoverNaukri, 3600);
      }
    } catch {
      // ignore URL parse errors
    }
  }

  // ============================================================================
  // 1. 100% CSS-Isolated Shadow DOM UI (Toast + Clean Missing-Details Modal)
  // ============================================================================
  function getShadowRootContainer() {
    let host = document.getElementById('rolepilot-shadow-ui-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rolepilot-shadow-ui-host';
      host.style.cssText =
        'all: initial !important; position: fixed !important; inset: 0 !important; pointer-events: none !important; z-index: 2147483647 !important;';
      (document.documentElement || document.body).appendChild(host);
    }
    if (!host.shadowRoot) {
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
          color: #0f172a;
        }
        *, *::before, *::after {
          box-sizing: border-box;
          font-family: inherit;
        }
        .rp-toast {
          pointer-events: auto;
          position: fixed;
          top: 16px;
          right: 16px;
          max-width: 400px;
          padding: 12px 16px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 600;
          line-height: 1.45;
          box-shadow: 0 12px 32px rgba(15, 23, 42, 0.24);
          transition: opacity 0.2s ease;
        }
        .rp-toast.green {
          background: #0f5132;
          color: #ffffff;
          border: 1px solid #0a3622;
        }
        .rp-toast.amber {
          background: #fffbeb;
          color: #78350f;
          border: 1.5px solid #f59e0b;
        }
        .rp-toast.red {
          background: #fef2f2;
          color: #991b1b;
          border: 1.5px solid #ef4444;
        }
        .rp-modal {
          pointer-events: auto;
          position: fixed;
          bottom: 20px;
          right: 20px;
          width: min(400px, calc(100vw - 32px));
          max-height: calc(100vh - 96px);
          display: flex;
          flex-direction: column;
          background: #ffffff;
          color: #0f172a;
          border: 1.5px solid #cbd5e1;
          border-radius: 14px;
          box-shadow: 0 22px 50px rgba(15, 23, 42, 0.32);
          overflow: hidden;
        }
        .rp-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 14px 16px;
          background: #0f172a;
          color: #ffffff;
        }
        .rp-modal-title-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .rp-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          border-radius: 6px;
          background: #10b981;
          color: #052e16;
          font-weight: 800;
          font-size: 11px;
          flex-shrink: 0;
        }
        .rp-modal-title {
          font-size: 13.5px;
          font-weight: 700;
          margin: 0;
          color: #ffffff;
        }
        .rp-icon-btn {
          background: rgba(255, 255, 255, 0.12);
          color: #ffffff;
          border: none;
          border-radius: 6px;
          padding: 4px 8px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .rp-icon-btn:hover {
          background: rgba(255, 255, 255, 0.22);
        }
        .rp-modal-sub {
          padding: 10px 16px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          font-size: 12px;
          line-height: 1.45;
          color: #475569;
        }
        .rp-modal-body {
          padding: 14px 16px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 14px;
          max-height: 52vh;
        }
        .rp-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .rp-label {
          display: block;
          position: static;
          font-size: 12.5px;
          font-weight: 600;
          line-height: 1.35;
          color: #1e293b;
          margin: 0;
        }
        .rp-input, .rp-select {
          display: block;
          position: static;
          width: 100%;
          min-height: 38px;
          padding: 8px 11px;
          font-size: 13px;
          line-height: 1.4;
          color: #0f172a;
          background: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 8px;
          outline: none;
          margin: 0;
          appearance: auto;
        }
        .rp-input:focus, .rp-select:focus {
          border-color: #0f766e;
          box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.15);
        }
        .rp-modal-footer {
          display: flex;
          gap: 8px;
          padding: 12px 16px;
          background: #f8fafc;
          border-top: 1px solid #e2e8f0;
        }
        .rp-btn-primary {
          flex: 1;
          padding: 9px 12px;
          background: #0f766e;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .rp-btn-primary:hover {
          background: #115e59;
        }
        .rp-btn-primary:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .rp-btn-secondary {
          padding: 9px 12px;
          background: #ffffff;
          color: #334155;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .rp-btn-secondary:hover {
          background: #f1f5f9;
        }
      `;
      const rootWrap = document.createElement('div');
      rootWrap.id = 'rp-shadow-wrap';
      shadow.appendChild(style);
      shadow.appendChild(rootWrap);
    }
    return host.shadowRoot.getElementById('rp-shadow-wrap');
  }

  function showBanner(text, tone = 'green') {
    const wrap = getShadowRootContainer();
    let el = wrap.querySelector('#rp-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'rp-toast';
      wrap.appendChild(el);
    }
    el.className = `rp-toast ${tone === 'amber' ? 'amber' : tone === 'red' ? 'red' : 'green'}`;
    el.textContent = text;
  }

  function renderMissingDetailsOverlay(application, missingQuestions) {
    const wrap = getShadowRootContainer();
    const old = wrap.querySelector('#rp-missing-modal');
    if (old) old.remove();
    if (!missingQuestions || missingQuestions.length === 0) return;

    const modal = document.createElement('div');
    modal.id = 'rp-missing-modal';
    modal.className = 'rp-modal';

    const header = document.createElement('div');
    header.className = 'rp-modal-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'rp-modal-title-wrap';

    const badge = document.createElement('span');
    badge.className = 'rp-badge';
    badge.textContent = 'RP';

    const title = document.createElement('div');
    title.className = 'rp-modal-title';
    title.textContent = `Human Input Needed (${missingQuestions.length})`;

    titleWrap.appendChild(badge);
    titleWrap.appendChild(title);

    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'rp-icon-btn';
    minBtn.textContent = 'Minimize';

    header.appendChild(titleWrap);
    header.appendChild(minBtn);

    const sub = document.createElement('div');
    sub.className = 'rp-modal-sub';
    sub.textContent =
      'These personal/legal facts are not in your resume. Answer once below to save permanently for all future applications and submit now:';

    const body = document.createElement('div');
    body.className = 'rp-modal-body';

    const formInputs = [];
    for (const q of missingQuestions.slice(0, 7)) {
      const fieldDiv = document.createElement('div');
      fieldDiv.className = 'rp-field';

      const lbl = document.createElement('label');
      lbl.className = 'rp-label';
      lbl.textContent = q.question;
      fieldDiv.appendChild(lbl);

      let control;
      if (Array.isArray(q.options) && (q.options.length > 12 || q.optionsTruncated)) {
        // Long lists: searchable text box with suggestions (typing any value is allowed)
        const listId = `rp-dl-${Math.random().toString(36).slice(2, 9)}`;
        control = document.createElement('input');
        control.type = 'text';
        control.className = 'rp-input';
        control.placeholder = `Type to search ${q.options.length}+ options…`;
        control.setAttribute('list', listId);
        const dl = document.createElement('datalist');
        dl.id = listId;
        for (const opt of q.options) {
          const o = document.createElement('option');
          o.value = opt;
          dl.appendChild(o);
        }
        fieldDiv.appendChild(dl);
      } else if (Array.isArray(q.options) && q.options.length > 0) {
        control = document.createElement('select');
        control.className = 'rp-select';
        const blank = document.createElement('option');
        blank.value = '';
        blank.textContent = 'Choose an option...';
        control.appendChild(blank);
        for (const opt of q.options) {
          const o = document.createElement('option');
          o.value = opt;
          o.textContent = opt;
          control.appendChild(o);
        }
      } else {
        control = document.createElement('input');
        control.type = 'text';
        control.className = 'rp-input';
        control.placeholder = 'Type exact answer to remember forever...';
      }
      fieldDiv.appendChild(control);
      body.appendChild(fieldDiv);
      formInputs.push({ question: q.question, control });
    }

    const footer = document.createElement('div');
    footer.className = 'rp-modal-footer';
    footer.style.flexWrap = 'wrap';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'rp-btn-primary';
    saveBtn.textContent = 'Save Forever & Submit Now';

    const removeJobBtn = document.createElement('button');
    removeJobBtn.type = 'button';
    removeJobBtn.className = 'rp-btn-secondary';
    removeJobBtn.style.color = '#b91c1c';
    removeJobBtn.style.borderColor = '#fecaca';
    removeJobBtn.textContent = 'Skip & Remove Job';
    removeJobBtn.title = 'Not interested in answering — remove this job from RolePilot and close tab';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rp-btn-secondary';
    closeBtn.textContent = 'Hide';

    let minimized = false;
    minBtn.addEventListener('click', () => {
      minimized = !minimized;
      sub.style.display = minimized ? 'none' : '';
      body.style.display = minimized ? 'none' : 'flex';
      footer.style.display = minimized ? 'none' : 'flex';
      minBtn.textContent = minimized ? 'Expand' : 'Minimize';
    });

    closeBtn.addEventListener('click', () => modal.remove());

    removeJobBtn.addEventListener('click', async () => {
      removeJobBtn.disabled = true;
      removeJobBtn.textContent = 'Removing...';
      if (application?.id) {
        await chrome.runtime.sendMessage({
          type: 'CONTENT_ARCHIVE_APPLICATION',
          applicationId: application.id,
        });
      }
      modal.remove();
      showBanner('Removed this job from your RolePilot list.', 'amber');
    });

    saveBtn.addEventListener('click', async () => {
      const answers = {};
      for (const item of formInputs) {
        const v = String(item.control.value || '').trim();
        if (v) answers[item.question] = v;
      }
      if (Object.keys(answers).length === 0) return;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving & Submitting...';
      const resp = await chrome.runtime.sendMessage({
        type: 'CONTENT_SAVE_ANSWERS_AND_RETRY',
        answers,
        application,
      });
      modal.remove();
      if (!resp?.ok) {
        showBanner(resp?.error || 'Could not save answers', 'amber');
      }
    });

    footer.appendChild(saveBtn);
    if (application?.id) {
      footer.appendChild(removeJobBtn);
    }
    footer.appendChild(closeBtn);

    modal.appendChild(header);
    modal.appendChild(sub);
    modal.appendChild(body);
    modal.appendChild(footer);
    wrap.appendChild(modal);
  }

  // ============================================================================
  // 2. DOM Visibility, Gates, Email-Apply Popups & Validation Error Inspection
  // ============================================================================
  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  let lastLoggedGateSignature = '';

  // A reCAPTCHA/hCaptcha widget inside a job-alert / talent-community / newsletter / search form (e.g. the
  // TalentBrew footer "Join our Talent Community" on careers.cargill.com) is NOT a gate on the job application.
  function isNonBlockingCaptchaContext(node) {
    if (!node) return false;
    const ctx = node.closest?.(
      'footer, [role="contentinfo"], form[role="search"], #talent-community, [id*="talent-community" i], [class*="talent-community" i], [id*="talentcommunity" i], [class*="talentcommunity" i], [id*="job-alert" i], [class*="job-alert" i], [id*="jobalert" i], [class*="jobalert" i], [id*="newsletter" i], [class*="newsletter" i], [id*="subscribe" i], [class*="subscribe" i], [class*="signup" i], [id*="signup" i]'
    );
    if (ctx) return true;
    const form = node.closest?.('form, section');
    if (form) {
      const hasFileOrResume = Boolean(form.querySelector('input[type="file"]')) || /\b(resume|cv|cover\s*letter)\b/i.test(form.textContent || '');
      const ftxt = (form.textContent || '').replace(/\s+/g, ' ').slice(0, 1500);
      if (
        !hasFileOrResume &&
        /\b(job\s*alerts?|talent\s*(community|network|pool)|newsletter|subscribe|sign\s*up\s+for|stay\s+(connected|in\s+touch)|get\s+notified|join\s+our\s+(talent|community|network)|email\s+me\s+(similar\s+)?jobs)\b/i.test(ftxt)
      ) {
        return true;
      }
    }
    return false;
  }

  function detectCaptchaOrOtpGate() {
    const captchaSelectors = [
      'iframe[src*="recaptcha"]',
      'iframe[src*="hcaptcha"]',
      'iframe[src*="challenges.cloudflare.com"]',
      '.g-recaptcha',
      '.h-captcha',
      '#cf-turnstile',
    ];
    for (const sel of captchaSelectors) {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        if (!isElementVisible(node)) continue;
        const src = (node.getAttribute('src') || '').toLowerCase();
        if (
          src.includes('size=invisible') ||
          node.closest?.('.grecaptcha-badge') ||
          node.classList?.contains('grecaptcha-badge')
        ) {
          continue;
        }
        const rect = node.getBoundingClientRect();
        if (src.includes('recaptcha') && rect.width <= 80 && rect.height <= 70) {
          continue;
        }
        if (isNonBlockingCaptchaContext(node)) {
          continue;
        }
        // A bare .g-recaptcha / .h-captcha container only blocks once its checkbox/challenge iframe has rendered
        if (node.tagName !== 'IFRAME') {
          const innerFrame = Array.from(node.querySelectorAll('iframe')).find((f) => {
            const fr = f.getBoundingClientRect();
            return isElementVisible(f) && fr.width >= 150 && fr.height >= 50 && !/size=invisible/i.test(f.getAttribute('src') || '');
          });
          if (!innerFrame) continue;
        }
        return 'CAPTCHA challenge on page — waiting for human verification';
      }
    }

    const rawBodyText = (document.body?.innerText || '').slice(0, 8000);
    const bodyText = rawBodyText.toLowerCase();
    const pageHasExplicitOtpPrompt =
      /\b(enter\s+the\s+\d+[\s-]*(character|digit)\s+(security|verification)\s+code|verification\s+code\s+(was\s+|has\s+been\s+)?sent\s+to\s+(your|this|the)\s+(email|phone|mobile|inbox|address)|security\s+code\s+(was\s+|has\s+been\s+)?sent\s+to\s+(your|this|the)\s+(email|address)|when\s+you\s+get\s+the\s+code,\s+type\s+the\s+code\s+into\s+the\s+field|enter\s+(the\s+)?(otp|one[\s-]?time\s+(code|password|pin))\s+(sent\s+to|to\s+continue|below)|we('ve|\s+have)\s+sent\s+a\s+(verification|security|one[\s-]?time)\s+code\s+to)\b/i.test(
        rawBodyText
      );

    const candidateOtpInputs = document.querySelectorAll(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([disabled]):not([readonly])'
    );
    const strictOtpAttrRegex =
      /(^|[^a-z0-9])(otp|one[_-]?time[_-]?(pin|code|password)|verification[_-]?code|security[_-]?code)([^a-z0-9]|$)/i;
    const otpLabelHintRegex =
      /\b(otp|verification\s*code|security\s*code|one[\s-]?time\s*(code|password|pin)|authentication\s*code|2fa\s*code|6[\s-]?digit\s*code|8[\s-]?character\s*code|enter\s*(the\s*)?code\s*sent|passcode)\b/i;
    const splitDigitOtpRegex =
      /\b(verification|security|authentication|otp|one[\s-]?time)\s+code\s+digit\s+\d+\b/i;
    const nonOtpProfileFieldRegex =
      /\b(first\s*name|last\s*name|preferred\s*name|legal\s*name|full\s*name|email|e-mail|phone|mobile|telephone|location|city|state|country|zip|postal|pin\s*code|address|linkedin|github|portfolio|website|university|college|school|degree|gpa|company|employer|job\s*title|salary|ctc|compensation|notice|experience|resume|cover\s*letter|military|government|non-compete|subsidiary|sponsorship|authorized)\b/i;

    for (const inp of candidateOtpInputs) {
      if (
        inp.getAttribute('role') === 'combobox' ||
        inp.closest?.(
          '[role="combobox"], [role="listbox"], .ant-select, .rc-select, .select__control, .select2-container, [class*="select-selector" i], [class*="select-selection" i], [class*="typeahead" i]'
        )
      ) {
        continue;
      }
      if (!isElementVisible(inp)) continue;

      const hintStr = `${getCleanFieldLabel(inp)} ${inp.placeholder || ''} ${inp.getAttribute('aria-label') || ''}`
        .replace(/\s+/g, ' ')
        .trim();
      const isSplitDigitOtp =
        splitDigitOtpRegex.test(hintStr) ||
        (Boolean(inp.classList?.contains('pin-code-input__input')) && pageHasExplicitOtpPrompt);
      if (!isSplitDigitOtp && nonOtpProfileFieldRegex.test(hintStr) && !otpLabelHintRegex.test(hintStr)) {
        continue;
      }

      const hasExplicitOtpLabel = otpLabelHintRegex.test(hintStr) || isSplitDigitOtp;
      const hasOneTimeAuto = (inp.getAttribute('autocomplete') || '').toLowerCase() === 'one-time-code';
      const attrStr = `${inp.name || ''} ${inp.id || ''}`;
      const hasStrictOtpAttr = strictOtpAttrRegex.test(attrStr);
      const maxLen = Number(inp.getAttribute('maxlength') || 0);

      // Note: React/Octuple/AntD forms routinely set autocomplete="one-time-code" on ordinary inputs to suppress Chrome autofill popups.
      // Never treat autocomplete="one-time-code" or id substrings as an OTP gate unless corroborated by an explicit OTP label or visible OTP prompt on page!
      const isGenuineOtpInput =
        isSplitDigitOtp ||
        (hasExplicitOtpLabel &&
          (hasOneTimeAuto || hasStrictOtpAttr || pageHasExplicitOtpPrompt || (maxLen >= 4 && maxLen <= 10))) ||
        (pageHasExplicitOtpPrompt && (hasOneTimeAuto || hasStrictOtpAttr));

      if (isGenuineOtpInput) {
        const sig = `inp:${inp.id || ''}:${inp.name || ''}:${hintStr.slice(0, 40)}`;
        if (lastLoggedGateSignature !== sig && typeof recordFlightEvent === 'function') {
          lastLoggedGateSignature = sig;
          recordFlightEvent('gate', 'otp_gate_detected', {
            id: String(inp.id || '').slice(0, 40),
            name: String(inp.name || '').slice(0, 40),
            autocomplete: String(inp.getAttribute('autocomplete') || '').slice(0, 24),
            hint: hintStr.slice(0, 80),
            pagePrompt: pageHasExplicitOtpPrompt,
          });
        }
        return 'OTP / email verification code required on page';
      }
    }

    if (
      pageHasExplicitOtpPrompt ||
      bodyText.includes('enter the 8-character security code') ||
      bodyText.includes('verification code sent to your email') ||
      bodyText.includes('enter otp to continue')
    ) {
      if (lastLoggedGateSignature !== 'body_otp' && typeof recordFlightEvent === 'function') {
        lastLoggedGateSignature = 'body_otp';
        recordFlightEvent('gate', 'otp_text_prompt_detected', {});
      }
      return 'OTP / email security code required to submit';
    }
    if (
      bodyText.includes('reached the maximum number of applications') ||
      bodyText.includes('application limit reached') ||
      bodyText.includes('maximum of 3 applications')
    ) {
      return 'PORTAL_LIMIT';
    }
    return null;
  }

  // Detect popups/modals/notices instructing user to email resume to xyz@company.com
  function detectRecruiterEmailPopup() {
    const ignoreEmailPrefix =
      /^(privacy|support|help|security|abuse|press|media|legal|compliance|accessibility|noreply|no-reply|donotreply|webmaster|sales|marketing|billing)@/i;
    const emailApplyRegex =
      /\b(send|mail|email|e-mail|forward|share|drop|submit)\b[\s\S]{0,110}\b(resume|cv|curriculum vitae|profile|application|candidature|biodata)\b|\b(apply|interested candidates)\b[\s\S]{0,80}\b(at|to|via email)\b/i;

    // 1. Check active dialogs/modals/popups first (highest signal after clicking Apply/Submit!)
    const modals = Array.from(
      document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], [aria-modal="true"], .modal, .popup, [class*="modal" i], [class*="popup" i], [class*="dialog" i]'
      )
    ).filter((m) => isElementVisible(m));

    for (const modal of modals) {
      const text = (modal.innerText || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 2200) continue;

      const mailtoAnchor = modal.querySelector('a[href^="mailto:"]');
      const mailtoAddr = mailtoAnchor
        ? mailtoAnchor.getAttribute('href').replace(/^mailto:/i, '').split('?')[0].trim()
        : '';
      const textEmails = (
        text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []
      ).filter((e) => !ignoreEmailPrefix.test(e));

      const targetEmail =
        (mailtoAddr && !ignoreEmailPrefix.test(mailtoAddr) ? mailtoAddr : '') ||
        textEmails[0] ||
        '';
      if (targetEmail && (emailApplyRegex.test(text) || Boolean(mailtoAnchor))) {
        return {
          recruiterEmail: targetEmail,
          instructions: text.slice(0, 500),
        };
      }
    }

    // 2. Check visible mailto: apply links or explicit email-only application boxes on page
    if (countVisibleFormInputs() <= 2) {
      const mailtoLinks = Array.from(document.querySelectorAll('a[href^="mailto:"]')).filter((a) =>
        isElementVisible(a)
      );
      for (const link of mailtoLinks) {
        const addr = (link.getAttribute('href') || '')
          .replace(/^mailto:/i, '')
          .split('?')[0]
          .trim();
        if (!addr || ignoreEmailPrefix.test(addr)) continue;
        const boxText = (
          link.closest('section, article, div, p')?.innerText ||
          link.innerText ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim();
        if (
          emailApplyRegex.test(boxText) ||
          /\b(careers|jobs|hr|hiring|talent|recruit)/i.test(addr)
        ) {
          return {
            recruiterEmail: addr,
            instructions: boxText.slice(0, 500),
          };
        }
      }
    }

    return null;
  }

  function queryRootForElement(el) {
    const rn = el?.getRootNode?.();
    return rn && typeof rn.querySelector === 'function' ? rn : document;
  }

  function findAssociatedLabelElement(el) {
    if (!el) return null;
    const wrapping = el.closest?.('label');
    if (wrapping) return wrapping;
    if (el.id) {
      try {
        const localRoot = queryRootForElement(el);
        const sel = `label[for="${CSS.escape(el.id)}"]`;
        const linked = localRoot.querySelector(sel) || queryOneDeep(document, sel);
        if (linked) return linked;
      } catch {
        // ignore invalid selector
      }
    }
    const next = el.nextElementSibling;
    if (next && next.tagName === 'LABEL') return next;
    const prev = el.previousElementSibling;
    if (prev && prev.tagName === 'LABEL') return prev;
    return null;
  }

  function isControlOrLabelVisible(el) {
    if (!el) return false;
    if (isElementVisible(el)) return true;
    const lbl = findAssociatedLabelElement(el);
    if (lbl && isElementVisible(lbl)) return true;
    if (el.type === 'radio' || el.type === 'checkbox' || el.tagName === 'SELECT') {
      const wrapper =
        el.closest?.(
          '.field, .application-field, .form-group, .fb-dash-form-element, fieldset, [role="radiogroup"], [class*="select" i], [class*="checkbox" i], [class*="radio" i]'
        ) || el.parentElement;
      if (wrapper && isElementVisible(wrapper)) {
        return true;
      }
    }
    return false;
  }

  let activeFlightRecorder = null;

  function redactSensitiveText(raw = '') {
    return String(raw || '')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '<email>')
      .replace(/(?:\+?\d[\d\s()-]{8,}\d)/g, '<phone>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function startFlightRecorder(application = null) {
    activeFlightRecorder = {
      reportId: `diag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      startedAtMs: Date.now(),
      createdAtIso: new Date().toISOString(),
      application: application || null,
      initialUrl: window.location.href,
      timeline: [],
    };
    recordFlightEvent('init', 'run_started', {
      url: window.location.href.split('?')[0],
      host: window.location.hostname.toLowerCase(),
      isTopFrame: window === window.top,
      atsAdapter: getActiveAdapter()?.id || 'generic',
    });
  }

  function recordFlightEvent(phase, event, detail = {}) {
    if (!activeFlightRecorder) return;
    if (activeFlightRecorder.timeline.length >= 55) return;
    let safeDetail = {};
    try {
      safeDetail = JSON.parse(
        JSON.stringify(detail || {}, (_k, v) =>
          typeof v === 'string' ? redactSensitiveText(v).slice(0, 220) : v
        )
      );
    } catch {
      safeDetail = {};
    }
    const entry = {
      tMs: Date.now() - activeFlightRecorder.startedAtMs,
      phase: String(phase || '').slice(0, 40),
      event: String(event || '').slice(0, 60),
      detail: safeDetail,
    };
    activeFlightRecorder.timeline.push(entry);
    try {
      void chrome.runtime
        .sendMessage({
          type: 'CONTENT_RECORD_FLIGHT_EVENT',
          applicationId: activeFlightRecorder.application?.id || '',
          entry,
        })
        .catch(() => {});
    } catch {
      // ignore if extension context reloaded
    }
  }

  function describeNodeSkeleton(el) {
    if (!el || !el.tagName) return null;
    let rectObj = { x: 0, y: 0, w: 0, h: 0 };
    try {
      const r = el.getBoundingClientRect();
      rectObj = {
        x: Math.round(r.left),
        y: Math.round(r.top),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    } catch {
      // ignore
    }
    const cls =
      typeof el.className === 'string'
        ? el.className.replace(/\s+/g, ' ').trim().slice(0, 110)
        : '';
    const rootNode = el.getRootNode?.();
    return {
      tag: el.tagName.toLowerCase(),
      type: (el.getAttribute?.('type') || '').slice(0, 24),
      id: (el.id || '').slice(0, 64),
      name: (el.getAttribute?.('name') || '').slice(0, 64),
      className: cls,
      role: (el.getAttribute?.('role') || '').slice(0, 32),
      autocomplete: (el.getAttribute?.('autocomplete') || '').slice(0, 28),
      placeholder: redactSensitiveText(el.getAttribute?.('placeholder') || '').slice(0, 64),
      ariaLabel: redactSensitiveText(el.getAttribute?.('aria-label') || '').slice(0, 80),
      dataAutoId: (
        el.getAttribute?.('data-automation-id') ||
        el.getAttribute?.('data-testid') ||
        el.getAttribute?.('data-test-modal-id') ||
        ''
      ).slice(0, 64),
      ancestorPath: getElementAncestorPath(el, 4),
      disabled: Boolean(isButtonDisabled(el) || el.disabled),
      readOnly: Boolean(el.readOnly),
      inShadowDom: Boolean(rootNode && rootNode !== document && rootNode.host),
      rect: rectObj,
    };
  }

  function getElementAncestorPath(el, maxDepth = 4) {
    if (!el) return '';
    const chain = [];
    let cur = el.parentElement;
    let d = 0;
    while (cur && cur !== document.body && cur !== document.documentElement && d < maxDepth) {
      let seg = cur.tagName.toLowerCase();
      if (cur.tagName === 'DIALOG' && cur.open) seg += '[open]';
      const role = cur.getAttribute?.('role');
      if (role) seg += `[role="${role.slice(0, 20)}"]`;
      if (cur.id) {
        seg += `#${cur.id.slice(0, 28)}`;
      } else if (typeof cur.className === 'string' && cur.className.trim()) {
        const firstTwo = cur.className.trim().split(/\s+/).slice(0, 2).join('.');
        if (firstTwo) seg += `.${firstTwo.slice(0, 44)}`;
      }
      chain.unshift(seg);
      cur = cur.parentElement;
      d += 1;
    }
    return chain.join(' > ').slice(0, 180);
  }

  function escapeHtmlAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeHtmlText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function serializeSanitizedHtmlSkeleton(activeRoot = document, maxChars = 28000) {
    try {
      const SKIP_TAGS = new Set([
        'SCRIPT',
        'STYLE',
        'NOSCRIPT',
        'LINK',
        'META',
        'HEAD',
        'PATH',
        'DEFS',
        'CLIPPATH',
        'LINEARGRADIENT',
        'RADIALGRADIENT',
        'POLYGON',
        'POLYLINE',
        'CIRCLE',
        'RECT',
        'G',
        'VIDEO',
        'AUDIO',
        'CANVAS',
      ]);
      const VOID_TAGS = new Set(['AREA', 'BASE', 'BR', 'COL', 'EMBED', 'HR', 'IMG', 'INPUT', 'WBR']);
      const KEEP_ATTRS = [
        'id',
        'name',
        'type',
        'role',
        'class',
        'for',
        'autocomplete',
        'maxlength',
        'placeholder',
        'aria-label',
        'aria-labelledby',
        'aria-required',
        'aria-expanded',
        'aria-controls',
        'aria-owns',
        'aria-checked',
        'aria-selected',
        'aria-disabled',
        'aria-modal',
        'aria-haspopup',
        'aria-live',
        'data-testid',
        'data-test-id',
        'data-test-modal-id',
        'data-automation-id',
        'data-qa',
        'data-ui',
        'data-easy-apply-next-button',
        'data-live-test-easy-apply-next-button',
        'data-live-test-easy-apply-review-button',
        'data-live-test-easy-apply-submit-button',
      ];
      const BOOL_ATTRS = ['open', 'required', 'disabled', 'readonly', 'checked', 'selected', 'multiple'];

      const chunks = [];
      let totalLen = 0;
      const pushChunk = (s) => {
        if (totalLen >= maxChars) return false;
        const remain = maxChars - totalLen;
        const slice = s.length <= remain ? s : s.slice(0, remain);
        chunks.push(slice);
        totalLen += slice.length;
        return totalLen < maxChars;
      };

      const serializeNode = (node, depth) => {
        if (!node || totalLen >= maxChars || depth > 26) return;
        if (node.nodeType === Node.TEXT_NODE) {
          const raw = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
          if (!raw) return;
          const parentTag = node.parentElement?.tagName || '';
          const limit = /^(LABEL|BUTTON|OPTION|LEGEND|H1|H2|H3|H4)$/.test(parentTag) ? 220 : 120;
          const clean = redactSensitiveText(raw).slice(0, limit);
          pushChunk(escapeHtmlText(clean));
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        const el = node;
        if (el.id === 'rolepilot-shadow-ui-host') return;
        const tagUpper = el.tagName.toUpperCase();
        if (SKIP_TAGS.has(tagUpper)) return;
        if (tagUpper === 'SVG') {
          pushChunk('<svg aria-hidden="true"></svg>');
          return;
        }

        if (
          tagUpper !== 'OPTION' &&
          !(tagUpper === 'INPUT' && (el.type || '').toLowerCase() === 'file')
        ) {
          try {
            const st = window.getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') return;
          } catch {
            // ignore
          }
        }

        const tagLower = tagUpper.toLowerCase();
        let openTag = `<${tagLower}`;

        for (const attr of KEEP_ATTRS) {
          const v = el.getAttribute(attr);
          if (v !== null && v !== '') {
            const maxAttrLen = attr === 'class' ? 120 : 90;
            const safeVal =
              attr === 'aria-label' || attr === 'placeholder'
                ? redactSensitiveText(v).slice(0, maxAttrLen)
                : String(v).replace(/\s+/g, ' ').trim().slice(0, maxAttrLen);
            openTag += ` ${attr}="${escapeHtmlAttr(safeVal)}"`;
          }
        }

        for (const bAttr of BOOL_ATTRS) {
          const propVal =
            bAttr === 'readonly'
              ? el.readOnly
              : bAttr === 'open'
                ? Boolean(el.open || el.hasAttribute('open'))
                : Boolean(el[bAttr] || el.hasAttribute(bAttr));
          if (propVal) {
            openTag += ` ${bAttr}`;
          }
        }

        if (tagUpper === 'OPTION') {
          const optVal = redactSensitiveText(el.getAttribute('value') || '').slice(0, 80);
          if (optVal) openTag += ` value="${escapeHtmlAttr(optVal)}"`;
        } else if (tagUpper === 'INPUT') {
          const inpType = (el.getAttribute('type') || 'text').toLowerCase();
          if (inpType === 'submit' || inpType === 'button') {
            const btnVal = redactSensitiveText(el.value || '').slice(0, 80);
            if (btnVal) openTag += ` value="${escapeHtmlAttr(btnVal)}"`;
          } else if (inpType !== 'hidden' && String(el.value || '').trim().length > 0) {
            openTag += ` data-rp-has-val="${String(el.value).trim().length}"`;
          }
        } else if (tagUpper === 'A' && el.hasAttribute('href')) {
          const rawHref = el.getAttribute('href') || '';
          if (!rawHref.startsWith('javascript:') && !rawHref.startsWith('data:')) {
            openTag += ` href="${escapeHtmlAttr(rawHref.split('?')[0].slice(0, 120))}"`;
          }
        }

        openTag += '>';
        if (!pushChunk(openTag)) return;
        if (VOID_TAGS.has(tagUpper)) return;

        if (tagUpper === 'TEXTAREA') {
          const len = String(el.value || '').trim().length;
          if (len > 0) pushChunk(`[REDACTED_TEXT len=${len}]`);
          pushChunk(`</${tagLower}>`);
          return;
        }

        if (el.shadowRoot) {
          pushChunk('<template data-rp-shadow-root="open">');
          const sKids = el.shadowRoot.childNodes || [];
          for (let i = 0; i < sKids.length && totalLen < maxChars; i += 1) {
            serializeNode(sKids[i], depth + 1);
          }
          pushChunk('</template>');
        }

        const kids = el.childNodes || [];
        const maxKids = tagUpper === 'SELECT' ? 35 : 80;
        for (let i = 0; i < kids.length && i < maxKids && totalLen < maxChars; i += 1) {
          serializeNode(kids[i], depth + 1);
        }

        pushChunk(`</${tagLower}>`);
      };

      const rootsToCapture = [];
      const seenRoots = new Set();
      const addCaptureRoot = (r) => {
        if (!r || r === document || seenRoots.has(r)) return;
        seenRoots.add(r);
        rootsToCapture.push(r);
      };

      if (activeRoot && activeRoot !== document && activeRoot !== document.body) {
        addCaptureRoot(activeRoot);
      }

      const extraModals = queryAllDeep(
        document,
        'dialog[open], [role="dialog"], [aria-modal="true"], .jobs-easy-apply-modal, .chatbot_DrawerContentWrapper, #interop-outlet'
      ).filter((m) => m.id === 'interop-outlet' || isElementVisible(m));
      for (const m of extraModals.slice(0, 3)) {
        if (!rootsToCapture.some((r) => r.contains?.(m) || m.contains?.(r))) {
          addCaptureRoot(m);
        }
      }

      if (rootsToCapture.length === 0) {
        const mainOrForm =
          document.querySelector('form, main, [role="main"], #main, #content') || document.body;
        addCaptureRoot(mainOrForm);
      }

      for (const r of rootsToCapture) {
        if (totalLen >= maxChars) break;
        serializeNode(r, 0);
      }

      return chunks.join('');
    } catch {
      return '';
    }
  }

  function captureSanitizedDomSnapshot(options = {}) {
    const { includeHtmlSkeleton = true } = options;
    const activeRoot = typeof getActiveFormRoot === 'function' ? getActiveFormRoot() : document;

    const allIframes = queryAllDeep(document, 'iframe')
      .slice(0, 16)
      .map((f) => {
        let srcClean = '';
        try {
          if (f.src) {
            const u = new URL(f.src, window.location.href);
            srcClean = `${u.origin}${u.pathname}`.slice(0, 180);
          }
        } catch {
          srcClean = String(f.src || '').split('?')[0].slice(0, 180);
        }
        const r = f.getBoundingClientRect();
        return {
          id: (f.id || '').slice(0, 60),
          name: (f.name || '').slice(0, 60),
          className: typeof f.className === 'string' ? f.className.slice(0, 80) : '',
          src: srcClean,
          visible: isElementVisible(f),
          rect: {
            x: Math.round(r.left),
            y: Math.round(r.top),
            w: Math.round(r.width),
            h: Math.round(r.height),
          },
        };
      });

    let openShadowHostsCount = 0;
    try {
      const sampleAll = document.querySelectorAll('*');
      for (let i = 0; i < sampleAll.length && i < 2500; i += 1) {
        if (sampleAll[i].shadowRoot) openShadowHostsCount += 1;
      }
    } catch {
      // ignore
    }

    const visibleButtons = queryAllDeep(
      activeRoot,
      'button, a[href], input[type="submit"], input[type="button"], [role="button"]'
    )
      .filter((b) => isElementVisible(b))
      .slice(0, 28)
      .map((b) => ({
        ...describeNodeSkeleton(b),
        text: redactSensitiveText(
          typeof extractCleanButtonTexts === 'function'
            ? extractCleanButtonTexts(b).join(' | ')
            : b.innerText || b.value || ''
        ).slice(0, 90),
      }));

    const visibleFormControls = queryAllDeep(
      activeRoot,
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea, [role="combobox"], [role="radio"], [role="checkbox"], [aria-haspopup="listbox"], [contenteditable="true"]'
    )
      .filter((c) =>
        typeof isControlOrLabelVisible === 'function'
          ? isControlOrLabelVisible(c)
          : isElementVisible(c)
      )
      .slice(0, 42)
      .map((c) => {
        const rawVal =
          c.getAttribute?.('role') === 'combobox' &&
          typeof readComboboxCurrentDisplayValue === 'function'
            ? readComboboxCurrentDisplayValue(c)
            : c.isContentEditable
              ? c.textContent || ''
              : c.tagName === 'SELECT'
                ? c.options?.[c.selectedIndex]?.text || c.value || ''
                : c.value || '';
        const optsSample =
          c.tagName === 'SELECT'
            ? Array.from(c.options || [])
                .slice(0, 8)
                .map((o) => (o.text || '').trim().slice(0, 40))
                .filter(Boolean)
            : [];
        return {
          ...describeNodeSkeleton(c),
          label: redactSensitiveText(
            typeof getCleanFieldLabel === 'function' ? getCleanFieldLabel(c) : ''
          ).slice(0, 110),
          required: typeof isFieldRequired === 'function' ? isFieldRequired(c) : Boolean(c.required),
          hasValue: Boolean(String(rawVal).trim().length > 0),
          valueLength: String(rawVal).trim().length,
          checked:
            c.type === 'radio' || c.type === 'checkbox'
              ? Boolean(c.checked)
              : c.getAttribute?.('aria-checked') === 'true',
          optionsSample: optsSample,
          fieldError: redactSensitiveText(extractNearestFieldError(c)).slice(0, 120),
        };
      });

    const loginGate =
      typeof detectPortalLoginGate === 'function'
        ? detectPortalLoginGate(document)
        : { isLoginGate: false, reason: '' };
    const captchaOrOtp =
      typeof detectCaptchaOrOtpGate === 'function' ? detectCaptchaOrOtpGate() || '' : '';

    let naukriDrawerSkeleton = null;
    if (window.location.hostname.toLowerCase().includes('naukri.com')) {
      const drawer = queryOneDeep(
        document,
        '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"], .chatbot_MessageContainer'
      );
      if (drawer && isElementVisible(drawer)) {
        const botMsgs = queryAllDeep(drawer, '.botItem .botMsg, .botMsg, [class*="botMsg"]');
        const lastQ = redactSensitiveText(
          botMsgs[botMsgs.length - 1]?.textContent || ''
        ).slice(0, 180);
        const drawerWidgets = queryAllDeep(
          drawer,
          'input, select, textarea, button, label, [contenteditable="true"], [role="radio"], [role="combobox"], [class*="chip" i], [class*="datepicker" i], [class*="calendar" i]'
        )
          .filter((w) =>
            typeof isControlOrLabelVisible === 'function'
              ? isControlOrLabelVisible(w)
              : isElementVisible(w)
          )
          .slice(0, 24)
          .map((w) => ({
            ...describeNodeSkeleton(w),
            text: redactSensitiveText(w.innerText || w.textContent || '').slice(0, 60),
          }));
        naukriDrawerSkeleton = {
          botMessageCount: botMsgs.length,
          lastBotQuestion: lastQ,
          visibleDrawerWidgets: drawerWidgets,
        };
      }
    }

    const visibleErrors =
      typeof collectVisibleFormErrors === 'function'
        ? collectVisibleFormErrors(activeRoot, { includeHtml5Invalid: true })
            .slice(0, 10)
            .map((e) => redactSensitiveText(e).slice(0, 160))
        : [];

    const htmlSkeleton = includeHtmlSkeleton
      ? serializeSanitizedHtmlSkeleton(activeRoot, 28000)
      : '';

    return {
      url: window.location.href.split('#')[0].slice(0, 320),
      host: window.location.hostname.toLowerCase(),
      pageTitle: redactSensitiveText(document.title || '').slice(0, 140),
      isTopFrame: window === window.top,
      atsAdapter: getActiveAdapter()?.id || 'generic',
      activeRootTag:
        activeRoot && activeRoot !== document && activeRoot.tagName
          ? `${activeRoot.tagName.toLowerCase()}${activeRoot.id ? `#${activeRoot.id.slice(0, 32)}` : ''}`
          : 'document',
      viewport: { w: window.innerWidth, h: window.innerHeight },
      hasOpenModal:
        typeof hasOpenApplicationModal === 'function' ? hasOpenApplicationModal() : false,
      loginWallSignals: {
        isLoginGate: Boolean(loginGate?.isLoginGate),
        reason: String(loginGate?.reason || '').slice(0, 120),
        hasPasswordInput: Boolean(queryOneDeep(document, 'input[type="password"]')),
        captchaOrOtp: String(captchaOrOtp).slice(0, 100),
      },
      shadowInfo: {
        openShadowHostsCount,
        hasLinkedInInteropShadow: Boolean(document.querySelector('#interop-outlet')?.shadowRoot),
      },
      iframes: allIframes,
      visibleButtons,
      visibleFormControls,
      visibleErrors,
      naukriDrawerSkeleton,
      pageTextExcerpt: redactSensitiveText((activeRoot.innerText || '').slice(0, 1200)).slice(
        0,
        950
      ),
      ...(htmlSkeleton ? { htmlSkeleton } : {}),
    };
  }

  function classifyFailureCategory(status = '', notes = '', domSnapshot = null) {
    if (status === 'applied_form') return 'applied_verified';
    if (status === 'email_draft_ready') return 'converted_to_email';
    if (status === 'skipped_portal_limit' || status === 'rate_limited_cooldown') {
      return 'portal_closed_or_limit';
    }
    const n = String(notes || '').toLowerCase();
    if (/missing (personal|required|naukri|mandatory)/.test(n)) return 'missing_personal_fact';
    if (
      domSnapshot?.loginWallSignals?.captchaOrOtp ||
      /\b(captcha|otp|verification code|security check|2fa)\b/.test(n)
    ) {
      return 'human_verification_gate';
    }
    if (
      domSnapshot?.loginWallSignals?.isLoginGate ||
      (domSnapshot?.loginWallSignals?.hasPasswordInput && /\b(sign[\s-]?in|log[\s-]?in|account|register)\b/.test(n)) ||
      /\b(account sign-in|registration required|login required)\b/.test(n)
    ) {
      return 'account_login_wall';
    }
    if (/naukri chatbot/.test(n)) return 'naukri_chatbot_stuck';
    if ((domSnapshot?.visibleErrors?.length || 0) > 0 || /\b(validation error|form error)\b/.test(n)) {
      return 'validation_error_unresolved';
    }
    if (
      (domSnapshot?.visibleFormControls?.length || 0) === 0 &&
      (domSnapshot?.iframes || []).some((f) => f.visible && f.rect.w >= 240 && f.rect.h >= 160)
    ) {
      return 'cross_origin_iframe_blocked';
    }
    if (/\b(did not advance|remained disabled|unconfirmed submit|tried 3 times|stopped after 3)\b/.test(n)) {
      return 'button_click_stalled';
    }
    if (/\bno active submit button\b/.test(n)) return 'no_apply_or_submit_button';
    return 'other_stuck';
  }

  function finalizeFlightRecorderReport(res, fallbackApp = null) {
    const status = String(res?.status || 'needs_human_click');
    const snap = captureSanitizedDomSnapshot({
      includeHtmlSkeleton: status !== 'applied_form',
    });
    const app = fallbackApp || activeFlightRecorder?.application || null;
    const notes = String(res?.notes || '');
    return {
      reportId:
        activeFlightRecorder?.reportId ||
        `diag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      createdAtIso: activeFlightRecorder?.createdAtIso || new Date().toISOString(),
      durationMs: activeFlightRecorder ? Date.now() - activeFlightRecorder.startedAtMs : 0,
      extensionVersion: CONTENT_SCRIPT_VER,
      applicationId: app?.id || '',
      company: app?.company || window.location.hostname,
      roleTitle:
        app?.roleTitle ||
        document.querySelector('h1')?.textContent?.trim()?.slice(0, 120) ||
        document.title?.slice(0, 120) ||
        'Role',
      sourcePortal: app?.sourcePortal || (typeof detectPortalLabel === 'function' ? detectPortalLabel() : ''),
      initialJobUrl: app?.jobUrl || activeFlightRecorder?.initialUrl || window.location.href,
      finalUrl: window.location.href.split('#')[0].slice(0, 350),
      finalHost: window.location.hostname.toLowerCase(),
      atsAdapter: getActiveAdapter()?.id || 'generic',
      outcomeStatus: status,
      failureCategory: classifyFailureCategory(status, notes, snap),
      summaryNotes: redactSensitiveText(notes).slice(0, 500),
      timeline: activeFlightRecorder?.timeline || [],
      domSnapshot: snap,
    };
  }

  function deepElementFromPoint(x, y) {
    let hit = null;
    try {
      hit = document.elementFromPoint(x, y);
      let guard = 0;
      while (hit && hit.shadowRoot && guard < 6) {
        const inner = hit.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === hit) break;
        hit = inner;
        guard += 1;
      }
    } catch {
      return hit;
    }
    return hit;
  }

  function isSameOrRelatedClickTarget(targetEl, hitEl) {
    if (!targetEl || !hitEl) return false;
    if (targetEl === hitEl || targetEl.contains?.(hitEl) || hitEl.contains?.(targetEl)) return true;
    const tRoot = targetEl.getRootNode?.();
    const hRoot = hitEl.getRootNode?.();
    if (tRoot && tRoot !== document && tRoot === hRoot) {
      if (
        targetEl.closest?.('button, label, a, [role="button"]') ===
        hitEl.closest?.('button, label, a, [role="button"]')
      ) {
        return true;
      }
    }
    if (targetEl.id && hitEl.closest?.(`label[for="${CSS.escape(targetEl.id)}"]`)) return true;
    if (targetEl.tagName === 'LABEL' && targetEl.getAttribute('for')) {
      const linkedId = targetEl.getAttribute('for');
      if (hitEl.id === linkedId) return true;
    }
    // Tight Stencil / Emotion / Web-Component button skin wrapper (e.g. Amazon A-to-Z <div class="css-..."> overlaying single <button>)
    if (
      !hitEl.closest?.(
        '#onetrust-banner-sdk, #CybotCookiebotDialog, [class*="cookie" i], [id*="cookie" i]'
      )
    ) {
      const tRect = targetEl.getBoundingClientRect?.();
      if (tRect && tRect.width >= 8 && tRect.height >= 8) {
        let wrap = targetEl.parentElement;
        for (let d = 0; d < 2 && wrap && wrap !== document.body; d += 1) {
          if (wrap.contains(hitEl)) {
            const wRect = wrap.getBoundingClientRect();
            const interactiveSibs = wrap.querySelectorAll('button, a[href], input, select, textarea').length;
            if (
              interactiveSibs <= 1 &&
              wRect.width <= tRect.width + 36 &&
              wRect.height <= tRect.height + 30
            ) {
              return true;
            }
          }
          wrap = wrap.parentElement;
        }
      }
    }
    return false;
  }

  let cookieBannerDismissAttemptedUrl = '';

  async function dismissObstructingCookieBannerIfPresent(forceRetry = false) {
    try {
      const urlKey = window.location.href.split('#')[0];
      if (!forceRetry && cookieBannerDismissAttemptedUrl === urlKey) return false;

      // 1. Known OneTrust / Cookiebot / TrustArc reject-first, then accept fallback
      const directCookieBtn =
        queryAllDeep(
          document,
          '#onetrust-reject-all-handler, #CybotCookiebotDialogBodyButtonDecline, button[id*="cookie-reject" i], button[id*="reject-cookies" i], button[data-testid*="cookie-reject" i]'
        ).find((b) => isElementVisible(b)) || null;

      let btnToDismiss = directCookieBtn;

      // 2. Custom floating Cookie Consent banner/dialog (e.g. Amazon A-to-Z "Cookie consent" -> "Continue without accepting" / "Accept all")
      if (!btnToDismiss) {
        const candidateRegions = queryAllDeep(
          document,
          'aside, section, [role="dialog"], [role="region"], [aria-label*="cookie" i], [id*="cookie" i], [class*="cookie" i], div'
        ).filter((box) => {
          if (!isElementVisible(box)) return false;
          const r = box.getBoundingClientRect();
          if (r.width < 180 || r.height < 50 || r.height > window.innerHeight * 0.75) return false;
          if (
            box.querySelectorAll(
              'input:not([type="checkbox"]):not([type="hidden"]), textarea, select, input[type="file"]'
            ).length > 0
          ) {
            return false;
          }
          const headingTxt = (
            box.querySelector('h1, h2, h3, h4, [role="heading"]')?.textContent ||
            box.getAttribute('aria-label') ||
            ''
          )
            .replace(/\s+/g, ' ')
            .trim();
          return /^(cookie\s*(consent|preferences|notice|settings|policy|banner)|manage\s*cookies|we\s*use\s*cookies|cookies\s+on\s+this\s+site)$/i.test(
            headingTxt
          );
        });

        for (const region of candidateRegions) {
          const btns = Array.from(region.querySelectorAll('button, [role="button"]')).filter((b) =>
            isElementVisible(b)
          );
          const rejectBtn = btns.find((b) =>
            /^(continue\s+without\s+accepting|reject\s+all|reject\s+optional|decline(\s+all|\s+optional)?|essential\s+only|necessary\s+only|only\s+essential)$/i.test(
              (b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim()
            )
          );
          const acceptBtn = btns.find((b) =>
            /^(accept\s+all|accept\s+cookies|allow\s+all|allow\s+cookies|got\s+it|i\s+accept|ok)$/i.test(
              (b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim()
            )
          );
          btnToDismiss = rejectBtn || acceptBtn || null;
          if (btnToDismiss) break;
        }
      }

      if (!btnToDismiss) {
        btnToDismiss =
          queryAllDeep(
            document,
            '#onetrust-accept-btn-handler, #CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, button[id*="cookie-accept" i], button[id*="accept-cookies" i], button[data-testid*="cookie-accept" i]'
          ).find((b) => isElementVisible(b)) || null;
      }

      cookieBannerDismissAttemptedUrl = urlKey;
      if (!btnToDismiss) return false;

      if (true) {
        const r = btnToDismiss.getBoundingClientRect();
        const bx = Math.round(r.left + r.width / 2);
        const by = Math.round(r.top + r.height / 2);
        if (bx >= 2 && by >= 2 && bx <= window.innerWidth - 2 && by <= window.innerHeight - 2) {
          const cdpOk = await chrome.runtime
            .sendMessage({ type: 'CONTENT_CDP_TRUSTED_CLICK', x: bx, y: by })
            .catch(() => null);
          if (cdpOk?.ok) {
            recordFlightEvent('input', 'dismissed_cookie_banner', {
              text: (btnToDismiss.innerText || btnToDismiss.textContent || '').trim().slice(0, 40),
            });
            await new Promise((res) => setTimeout(res, 180));
            return true;
          }
        }
      }
      dispatchHumanClick(btnToDismiss);
      recordFlightEvent('input', 'dismissed_cookie_banner', {
        text: (btnToDismiss.innerText || btnToDismiss.textContent || '').trim().slice(0, 40),
      });
      await new Promise((res) => setTimeout(res, 180));
      return true;
    } catch {
      return false;
    }
  }

  function dispatchHumanClick(el) {
    if (!el) return false;
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch {
      // ignore
    }
    const evtInit = { bubbles: true, cancelable: true, view: window };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', evtInit));
      el.dispatchEvent(new MouseEvent('mousedown', evtInit));
      el.dispatchEvent(new PointerEvent('pointerup', evtInit));
      el.dispatchEvent(new MouseEvent('mouseup', evtInit));
    } catch {
      // fallback to click
    }
    if (typeof el.click === 'function') {
      el.click();
    } else {
      el.dispatchEvent(new MouseEvent('click', evtInit));
    }
    return true;
  }

  function findUnobstructedClickPoint(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return { point: null, hitEl: null };
    const cx = Math.round(rect.left + rect.width / 2);
    const cy = Math.round(rect.top + rect.height / 2);
    const candidatePoints = [
      [cx, cy],
      [Math.round(rect.left + Math.max(6, rect.width * 0.22)), cy],
      [Math.round(rect.left + Math.min(rect.width - 6, rect.width * 0.78)), cy],
      [cx, Math.round(rect.top + Math.max(5, rect.height * 0.28))],
      [cx, Math.round(rect.top + Math.min(rect.height - 5, rect.height * 0.72))],
    ];
    let firstHit = null;
    for (const [px, py] of candidatePoints) {
      if (px < 2 || py < 2 || px > window.innerWidth - 2 || py > window.innerHeight - 2) {
        continue;
      }
      const hit = deepElementFromPoint(px, py);
      if (!firstHit && hit) firstHit = hit;
      if (!hit || isSameOrRelatedClickTarget(el, hit)) {
        return { point: { x: px, y: py }, hitEl: hit };
      }
    }
    return { point: null, hitEl: firstHit };
  }

  async function dispatchTrustedOrHumanClick(el, labelHint = '') {
    if (!el) return false;
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    } catch {
      try {
        el.scrollIntoView({ block: 'nearest' });
      } catch {
        // ignore
      }
    }
    await new Promise((r) => setTimeout(r, 55));

    if (true) {
      try {
        let probe = findUnobstructedClickPoint(el);
        if (!probe.point && probe.hitEl) {
          // 1. If a floating cookie consent banner is obstructing the button, dismiss it and re-probe!
          const dismissedCookie = await dismissObstructingCookieBannerIfPresent(true);
          if (dismissedCookie) {
            probe = findUnobstructedClickPoint(el);
          }
        }
        if (!probe.point && probe.hitEl) {
          // 2. If a sticky header or sticky bottom bar covers block:'center', shift scroll position and re-probe!
          try {
            el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
            window.scrollBy(0, -120);
          } catch {
            // ignore
          }
          await new Promise((r) => setTimeout(r, 45));
          probe = findUnobstructedClickPoint(el);
        }

        // Verify the hardware click actually landed on the intended element. The first debugger attach shows a
        // browser-wide infobar that shrinks the viewport, so coordinates probed beforehand can hit the wrong spot.
        for (let cdpAttempt = 0; cdpAttempt < 2 && probe.point; cdpAttempt += 1) {
          let landed = false;
          const onTrustedPress = (ev) => {
            if (!ev.isTrusted) return;
            try {
              const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
              if (path.includes(el) || isSameOrRelatedClickTarget(el, ev.target)) landed = true;
            } catch {
              // ignore
            }
          };
          window.addEventListener('mousedown', onTrustedPress, true);
          window.addEventListener('pointerdown', onTrustedPress, true);
          let cdpResp = null;
          try {
            cdpResp = await chrome.runtime
              .sendMessage({
                type: 'CONTENT_CDP_TRUSTED_CLICK',
                x: probe.point.x,
                y: probe.point.y,
              })
              .catch(() => null);
            if (cdpResp?.ok && !landed) {
              await new Promise((r) => setTimeout(r, 160));
            }
          } finally {
            window.removeEventListener('mousedown', onTrustedPress, true);
            window.removeEventListener('pointerdown', onTrustedPress, true);
          }

          if (cdpResp?.ok && landed) {
            recordFlightEvent('input', 'click_cdp_trusted', {
              hint: labelHint.slice(0, 60),
              tag: el.tagName?.toLowerCase() || '',
              x: probe.point.x,
              y: probe.point.y,
            });
            return true;
          }
          if (!cdpResp?.ok && !cdpResp?.retry) break;
          recordFlightEvent('input', 'click_cdp_missed_reprobe', {
            hint: labelHint.slice(0, 60),
            attempt: cdpAttempt + 1,
            freshAttach: Boolean(cdpResp?.retry),
          });
          await new Promise((r) => setTimeout(r, 260));
          if (!el.isConnected) return true;
          try {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          } catch {
            // ignore
          }
          await new Promise((r) => setTimeout(r, 60));
          probe = findUnobstructedClickPoint(el);
        }
        if (!probe.point && probe.hitEl) {
          recordFlightEvent('input', 'click_obstructed_fallback_dom', {
            hint: labelHint.slice(0, 60),
            obstructedBy: `${probe.hitEl.tagName?.toLowerCase() || ''}.${String(
              probe.hitEl.className || ''
            ).slice(0, 50)}`,
          });
        }
      } catch {
        // fall through to synthetic click
      }
    }

    const ok = dispatchHumanClick(el);
    recordFlightEvent('input', 'click_dom_synthetic', {
      hint: labelHint.slice(0, 60),
      tag: el.tagName?.toLowerCase() || '',
    });
    return ok;
  }

  async function setTrustedInputValue(el, value, fieldLabel = '', forceCdp = false) {
    if (!el || value === undefined || value === null || String(value) === '') return false;
    const strVal = String(value);

    // Native <select>, date, month, radio, checkbox stay on setReactSafeValue
    if (
      el.tagName === 'SELECT' ||
      el.type === 'date' ||
      el.type === 'month' ||
      el.type === 'checkbox' ||
      el.type === 'radio'
    ) {
      return setReactSafeValue(el, strVal, fieldLabel);
    }

    let syntheticOk = false;
    if (!(el.isContentEditable && forceCdp)) {
      syntheticOk = setReactSafeValue(el, strVal, fieldLabel);
    }

    const readCurrent = () =>
      (el.isContentEditable ? el.textContent || '' : el.value || '').trim();

    const stuckAfterSynthetic = readCurrent() === strVal.trim();
    if (syntheticOk && stuckAfterSynthetic && !forceCdp) {
      return true;
    }

    // Upgrade to Chrome Debugger CDP hardware text insertion (isTrusted: true) whenever forceCdp is requested or React/Angular wiped the synthetic assignment!
    if (isElementVisible(el)) {
      try {
        el.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 45));
        const rect = el.getBoundingClientRect();
        const cx = Math.round(rect.left + Math.min(rect.width / 2, 60));
        const cy = Math.round(rect.top + rect.height / 2);
        const hitEl = deepElementFromPoint(cx, cy);
        const useCoords =
          rect.width >= 6 &&
          rect.height >= 6 &&
          cx >= 2 &&
          cy >= 2 &&
          cx <= window.innerWidth - 2 &&
          cy <= window.innerHeight - 2 &&
          (!hitEl || isSameOrRelatedClickTarget(el, hitEl));

        if (!useCoords) {
          el.focus?.();
        }
        const cdpResp = await chrome.runtime
          .sendMessage({
            type: 'CONTENT_CDP_TRUSTED_TYPE',
            x: useCoords ? cx : null,
            y: useCoords ? cy : null,
            text: strVal,
            clearExisting: true,
          })
          .catch(() => null);

        if (cdpResp?.ok) {
          el.dispatchEvent(new Event('change', { bubbles: true }));
          const stuckAfterCdp = readCurrent().length > 0;
          recordFlightEvent('input', 'type_cdp_trusted', {
            field: fieldLabel.slice(0, 60),
            stuck: stuckAfterCdp,
          });
          if (stuckAfterCdp) return true;
        }
      } catch {
        // fallback below
      }
    }

    if (!syntheticOk) {
      syntheticOk = setReactSafeValue(el, strVal, fieldLabel);
    }
    if (readCurrent().length === 0) {
      recordFlightEvent('input', 'value_failed_to_stick', {
        field: fieldLabel.slice(0, 60),
        tag: el.tagName?.toLowerCase() || '',
        type: el.type || '',
      });
    }
    return syntheticOk;
  }

  function extractNearestFieldError(el) {
    if (!el) return '';
    const localRoot = queryRootForElement(el);

    const errId = el.getAttribute?.('aria-errormessage') || '';
    if (errId) {
      const target =
        (typeof localRoot.getElementById === 'function' ? localRoot.getElementById(errId) : null) ||
        document.getElementById(errId);
      const t = (target?.innerText || target?.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) return t.slice(0, 200);
    }

    const descBy = el.getAttribute?.('aria-describedby') || '';
    if (descBy) {
      for (const id of descBy.split(/\s+/).filter(Boolean)) {
        const node =
          (typeof localRoot.getElementById === 'function' ? localRoot.getElementById(id) : null) ||
          document.getElementById(id);
        if (!node || !isElementVisible(node)) continue;
        const clsAndId = `${node.id || ''} ${node.className || ''} ${node.getAttribute('role') || ''}`;
        if (/\b(error|invalid|alert|feedback--error)\b/i.test(clsAndId)) {
          const t = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) return t.slice(0, 200);
        }
      }
    }

    const container = el.closest?.(
      '.fb-dash-form-element, .artdeco-text-input--container, .field, .application-field, .form-group, [data-automation-id*="formField" i], fieldset, [class*="field" i], [class*="question" i]'
    );
    if (container) {
      const adapter = getActiveAdapter();
      const errSel = [
        adapter?.errorSelectors || '',
        '.artdeco-inline-feedback--error',
        '[data-test-form-element-error-messages]',
        '.field-error',
        '.error-message',
        '.invalid-feedback',
        '[role="alert"]',
        '[class*="error-msg" i]',
        '[class*="errorMessage" i]',
        '[class*="fieldError" i]',
        '[data-automation-id*="error" i]',
      ]
        .filter(Boolean)
        .join(', ');
      const errNode = queryAllDeep(container, errSel).find((n) => isElementVisible(n));
      if (errNode) {
        const t = (errNode.innerText || errNode.textContent || '').replace(/\s+/g, ' ').trim();
        if (t && t.length <= 220) return t;
      }
    }

    if (el.getAttribute?.('aria-invalid') === 'true' && el.validationMessage) {
      return String(el.validationMessage).slice(0, 200);
    }
    return '';
  }

  function collectVisibleFormErrors(root = document, options = {}) {
    const { includeHtml5Invalid = false } = options;
    const adapter = getActiveAdapter();
    const errors = [];
    const seen = new Set();

    const pushErr = (msg) => {
      const clean = String(msg || '').replace(/\s+/g, ' ').trim();
      if (clean.length < 3 || clean.length > 260) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      errors.push(clean);
    };

    // 1. aria-invalid="true" (and HTML5 :invalid ONLY after clicking Next/Submit when includeHtml5Invalid is true!)
    const invalidSel = includeHtml5Invalid
      ? 'input:invalid, select:invalid, textarea:invalid, [aria-invalid="true"]'
      : '[aria-invalid="true"]';
    const invalidFields = queryAllDeep(root, invalidSel);
    for (const el of invalidFields) {
      if (isNonApplicationChromeControl(el) || !isControlOrLabelVisible(el)) continue;
      const lbl = getCleanFieldLabel(el) || el.name || 'Required field';
      const inlineMsg = extractNearestFieldError(el) || el.validationMessage || 'Invalid or required value';
      pushErr(`${lbl}: ${inlineMsg}`);
    }

    // 2. Visible ATS adapter error banners & inline field error messages (across Light + Shadow DOM)
    const errSelector = [
      adapter?.errorSelectors || '',
      '[role="alert"]',
      '.artdeco-inline-feedback--error',
      '[data-test-form-element-error-messages]',
      '.error',
      '.error-message',
      '.field-error',
      '.invalid-feedback',
      '.form-error',
      '.has-error',
      '.field-with-errors',
      '[class*="error-msg" i]',
      '[class*="errorMessage" i]',
      '[class*="fieldError" i]',
      '[class*="input-error" i]',
      '[id*="-error" i]',
      '[data-automation-id*="error" i]',
    ]
      .filter(Boolean)
      .join(', ');

    const errNodes = queryAllDeep(root, errSelector);
    for (const node of errNodes) {
      if (!isElementVisible(node)) continue;
      // Avoid grabbing an entire <form class="has-error"> container's full innerText
      if (queryAllDeep(node, 'input, select, textarea').length > 3) continue;
      const txt = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      if (/^(job alert|create alert|saved|cookie)/i.test(txt)) continue;
      if (
        /\b(successfully\s+uploaded|upload\s+successful|resume\s+uploaded|file\s+uploaded|autofill\s+complete|successfully\s+saved|changes\s+saved|job\s+moved\s+to\s+in\s+progress)\b/i.test(
          txt
        ) &&
        !/\b(error|invalid|failed|required)\b/i.test(txt)
      ) {
        continue;
      }
      pushErr(txt);
    }

    return errors.slice(0, 14);
  }

  function detectPositiveSubmissionConfirmation(beforeUrl = '', beforeInputCount = 0) {
    const shadowDialogsText = queryAllDeep(
      document,
      'dialog[open], [role="dialog"], [aria-modal="true"], .artdeco-modal'
    )
      .filter((d) => isElementVisible(d))
      .map((d) => d.innerText || d.textContent || '')
      .join(' ');
    const text = `${document.body?.innerText || ''} ${shadowDialogsText}`
      .slice(0, 9500)
      .toLowerCase();
    const explicitPhrases = [
      'thank you for applying',
      'thanks for applying',
      'thank you for your application',
      'your application has been submitted',
      'application submitted successfully',
      'application submitted',
      'your application was submitted',
      'your application has been sent',
      'your application was sent',
      'application sent',
      'your application has been received',
      'you have successfully applied',
      'we have received your application',
      "we've received your application",
      'application complete',
      'you have already applied',
      'candidacy submitted',
      'application received',
    ];
    if (explicitPhrases.some((p) => text.includes(p))) {
      return true;
    }

    const currentUrl = window.location.href.toLowerCase();
    if (
      beforeUrl &&
      currentUrl !== beforeUrl.toLowerCase() &&
      /\/(confirmation|confirmed|thank-you|thankyou|thanks|submitted|success|post-apply)\b/.test(
        currentUrl
      )
    ) {
      return true;
    }

    const host = window.location.hostname.toLowerCase();
    if (host.includes('naukri.com')) {
      const appliedSpan = queryOneDeep(document, '.already-applied, #already-applied');
      if (appliedSpan && isElementVisible(appliedSpan)) return true;
    }
    if (host.includes('linkedin.com')) {
      const liApplied = queryAllDeep(
        document,
        '.jobs-s-apply .artdeco-inline-feedback--success, .jobs-unified-top-card .artdeco-inline-feedback--success, [data-test-modal-id="easy-apply-modal"] h2, [data-test-modal-id="easy-apply-modal"] h3, .artdeco-modal h2, .artdeco-modal h3, [role="dialog"] h2, [role="dialog"] h3, dialog[open] h1, dialog[open] h2, dialog[open] h3, dialog[open] [role="heading"]'
      ).some(
        (el) =>
          isElementVisible(el) &&
          /\b(applied\b|application sent\b|your application was sent\b)/i.test(
            (el.textContent || '').trim()
          )
      );
      if (liApplied) return true;
    }

    void beforeInputCount;
    return false;
  }

  async function waitForSubmissionSettle(maxWaitMs = 6800) {
    const start = Date.now();
    await sleep(1600);
    while (Date.now() - start < maxWaitMs) {
      if (detectPositiveSubmissionConfirmation() || detectRecruiterEmailPopup()) {
        return;
      }
      const busyIndicator = queryOneDeep(
        document,
        '[aria-busy="true"], button[disabled] [class*="spinner" i], [class*="loading" i], [class*="submitting" i]'
      );
      if (!busyIndicator || !isElementVisible(busyIndicator)) {
        await sleep(900);
        return;
      }
      await sleep(900);
    }
  }

  function readComboboxCurrentDisplayValue(combo) {
    if (!combo) return '';
    if (isWorkdayMultiSelectInput(combo)) {
      const wdVal = readWorkdayMultiSelectDisplayValue(combo);
      if (wdVal && combo.value) {
        try {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(combo, '');
          else combo.value = '';
          combo.dispatchEvent(new InputEvent('input', { bubbles: true, data: '' }));
        } catch {
          // ignore
        }
      }
      return wdVal;
    }
    const isNoise = (s) => !s || isSelectPlaceholderText(s);
    const cleanPill = (raw) =>
      String(raw || '')
        .replace(/^[×✕✖]\s*/g, '')
        .replace(/\s*[×✕✖]$/g, '')
        .replace(/^remove\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    const searchInp = combo.tagName === 'INPUT' ? combo : combo.querySelector?.('input');
    const rawVal = cleanPill(combo.value || searchInp?.value || '');
    if (!isNoise(rawVal)) return rawVal.slice(0, 140);

    let wrapper = combo.closest?.(
      '.ant-select, .rc-select, .select__control, [class*="select-selector" i], [class*="select__control" i], [class*="select-wrapper" i], [class*="select-module" i], .field, .application-field, [class*="field" i]'
    );
    if (!wrapper) {
      let anc = combo.parentElement;
      for (let d = 0; d < 5 && anc && anc !== document.body; d += 1) {
        if (anc.querySelectorAll('input:not([type="hidden"]), select, textarea').length <= 2) {
          wrapper = anc;
        } else {
          break;
        }
        anc = anc.parentElement;
      }
    }

    if (wrapper) {
      const ownLbl = typeof getCleanFieldLabel === 'function' ? getCleanFieldLabel(combo).toLowerCase() : '';
      const pillNodes = Array.from(
        wrapper.querySelectorAll(
          '.ant-select-selection-item, .rc-select-selection-item, [class*="selection-item" i], .select__single-value, .select__multi-value__label, [class*="singleValue" i], [class*="single-value" i], [class*="multiValue" i], [class*="selected-value" i], [data-automation-id*="selectedItem" i], [class*="pill-label" i], [class*="chip-label" i], [class*="tag-label" i], [class*="pill" i]:not(input):not(label):not([role="combobox"]), [class*="chip" i]:not(input):not(label):not([role="combobox"])'
        )
      ).filter(
        (n) =>
          !n.contains(combo) &&
          (!searchInp || !n.contains(searchInp)) &&
          (n.children?.length || 0) <= 4
      );
      const vals = pillNodes
        .map((n) => cleanPill(n.getAttribute?.('title') || n.textContent || ''))
        .filter((v) => !isNoise(v) && v.length <= 110 && (!ownLbl || v.toLowerCase() !== ownLbl));
      if (vals.length > 0) {
        return Array.from(new Set(vals)).join(', ').slice(0, 140);
      }

      const removeBtns = Array.from(
        wrapper.querySelectorAll('button[aria-label^="Remove " i], [role="button"][aria-label^="Remove " i]')
      );
      const remVals = removeBtns
        .map((b) => cleanPill(b.getAttribute('aria-label') || ''))
        .filter((v) => !isNoise(v) && v.length <= 110);
      if (remVals.length > 0) {
        return Array.from(new Set(remVals)).join(', ').slice(0, 140);
      }
    }

    if (combo.tagName !== 'INPUT') {
      const txt = cleanPill(combo.innerText || combo.textContent || '');
      if (!isNoise(txt) && txt.length <= 120) return txt.slice(0, 140);
    }

    const stamped =
      combo.dataset?.rolepilotComboSelectedValue ||
      searchInp?.dataset?.rolepilotComboSelectedValue ||
      '';
    if (stamped && !extractNearestFieldError(combo)) {
      return stamped.slice(0, 140);
    }
    return '';
  }

  function getTaggedControlCurrentValue(meta) {
    if (!meta) return '';
    if (meta.kind === 'combobox' && meta.el) {
      return readComboboxCurrentDisplayValue(meta.el);
    }
    if (meta.kind === 'radio' && Array.isArray(meta.optionMap)) {
      const checked = meta.optionMap.find((o) => {
        if (o.radio) return Boolean(o.radio.checked);
        if (o.el) {
          return (
            o.el.getAttribute('aria-checked') === 'true' ||
            o.el.getAttribute('aria-pressed') === 'true' ||
            /\b(active|selected|checked)\b/i.test(o.el.className || '')
          );
        }
        return false;
      });
      return checked ? checked.text : '';
    }
    if (meta.kind === 'checkbox' && meta.el) {
      const ynPair = findYesNoToggleButtonsForCheckbox(meta.el);
      if (ynPair) {
        return readYesNoToggleAnswer(ynPair, meta.el);
      }
      const isChecked =
        meta.el.tagName === 'INPUT'
          ? Boolean(meta.el.checked)
          : meta.el.getAttribute('aria-checked') === 'true';
      if (isChecked) return 'true';
      if (
        meta.el.dataset?.rolepilotAnswered === 'false' &&
        !isConsentOrAgreementQuestion(meta.label || '')
      ) {
        return 'answered_no';
      }
      return 'false';
    }
    if (meta.kind === 'listbox_button' && meta.el) {
      return getListboxButtonCurrentValue(meta.el);
    }
    if (meta.el) {
      if (meta.el.tagName === 'SELECT') {
        const idx = meta.el.selectedIndex;
        return idx >= 0 ? (meta.el.options[idx]?.text || meta.el.value || '').trim() : '';
      }
      return String(meta.el.value ?? meta.el.textContent ?? '').trim().slice(0, 140);
    }
    return '';
  }

  function snapshotPageForAi(root = document, beforeUrl = '', taggedFieldMap = null) {
    const isModalScope =
      root &&
      root !== document &&
      Boolean(
        root.matches?.(
          'dialog[open], dialog, [role="dialog"], [aria-modal="true"], .jobs-easy-apply-modal, .artdeco-modal, .modal, .modal-dialog, [data-automation-id="applyModal"]'
        )
      );
    const searchScope =
      root && root !== document ? (isModalScope ? [root] : [root, document]) : [document];
    const seenEls = new Set();
    const rawInteractive = [];

    const googleSsoEl = findGoogleSsoButtonOnPage(root) || findGoogleSsoButtonOnPage(document);

    for (const scope of searchScope) {
      const nodes = queryAllDeep(
        scope,
        'button, input[type="submit"], input[type="button"], a[href], [role="button"]'
      );
      for (const el of nodes) {
        if (seenEls.has(el)) continue;
        seenEls.add(el);
        if (!isElementVisible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') {
          continue;
        }
        if (el.closest?.('nav, [role="navigation"]')) {
          continue;
        }
        const footerEl = el.closest?.('footer, [role="contentinfo"]');
        if (
          footerEl &&
          !footerEl.closest?.(
            'dialog[open], dialog, [role="dialog"], [aria-modal="true"], .jobs-easy-apply-modal, .artdeco-modal, .modal, .modal-dialog, form'
          )
        ) {
          continue;
        }
        if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) {
          continue;
        }
        if (isCompetingSsoBtn(el)) {
          continue;
        }
        rawInteractive.push(el);
      }
    }

    const mainH1 = document.querySelector('h1');
    const h1Rect = mainH1?.getBoundingClientRect?.() || null;
    const h1DocTop = h1Rect ? h1Rect.top + window.scrollY : 200;

    // Prioritize high-signal Submit / Apply / Continue / Next / Review / Google SSO buttons ahead of "Edit" or generic links!
    const ctaPriorityRegex =
      /\b(submit|apply|continue|next|review|send|finish|complete|confirm|proceed|interested|start|begin|google)\b/i;
    const scoredInteractive = rawInteractive
      .map((el, idx) => {
        const text = (
          el.innerText ||
          el.value ||
          el.getAttribute?.('aria-label') ||
          el.textContent ||
          el.getAttribute?.('title') ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim();
        const rect = el.getBoundingClientRect();
        const docTopPx = Math.round(rect.top + window.scrollY);
        const nearMainHeading = mainH1 ? Math.abs(docTopPx - h1DocTop) <= 850 : docTopPx <= 950;
        let priority = 0;
        if (googleSsoEl && (el === googleSsoEl || el.contains?.(googleSsoEl))) priority += 180;
        if (ctaPriorityRegex.test(text)) priority += 100;
        if (nearMainHeading) priority += 45;
        if (el.tagName === 'BUTTON' || el.tagName === 'INPUT') priority += 30;
        if ((el.getAttribute?.('type') || '').toLowerCase() === 'submit') priority += 50;
        if (/^(edit|change|remove|delete|cancel|back|dismiss|save|share)$/i.test(text)) priority -= 40;
        return { el, text, priority, idx, docTopPx, nearMainHeading };
      })
      .filter(
        (item) =>
          item.text &&
          item.text.length <= 100 &&
          !/^(home|privacy policy|terms|cookie|about us|blog|investors|careers home)$/i.test(
            item.text
          )
      )
      .sort((a, b) => b.priority - a.priority || a.idx - b.idx);

    const buttonMap = new Map();
    const buttons = [];
    let bIdx = 0;

    for (const item of scoredInteractive) {
      bIdx += 1;
      const btnId = `btn_${bIdx}`;
      buttonMap.set(btnId, item.el);
      buttons.push({
        btnId,
        text: item.text,
        tag: item.el.tagName,
        type: item.el.getAttribute?.('type') || '',
        href: (item.el.getAttribute?.('href') || '').slice(0, 140),
        docTopPx: item.docTopPx,
        nearMainHeading: item.nearMainHeading,
      });
      if (buttons.length >= 36) break;
    }

    const modals = queryAllDeep(
      document,
      'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], .artdeco-modal, .modal, [class*="modal" i], [class*="popup" i]'
    ).filter((m) => isElementVisible(m));
    const modalText = modals
      .map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' | ')
      .slice(0, 1200);

    const pageSnippet = (root.innerText || document.body?.innerText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1800);

    const detectedEmails = Array.from(
      new Set(
        `${modalText} ${pageSnippet}`.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []
      )
    ).slice(0, 10);

    const fieldsForFix = [];
    if (taggedFieldMap) {
      for (const [fieldId, meta] of taggedFieldMap.entries()) {
        const refEl =
          meta.el || meta.optionMap?.[0]?.radio || meta.optionMap?.[0]?.el || meta.container;
        if (!refEl || !isControlOrLabelVisible(refEl)) continue;
        fieldsForFix.push({
          fieldId,
          type: meta.kind || refEl.type || 'text',
          required: Boolean(meta.required),
          label: meta.label,
          options: Array.isArray(meta.options) ? meta.options.slice(0, 300) : [],
          currentValue: getTaggedControlCurrentValue(meta),
          fieldError: extractNearestFieldError(refEl),
          validationMessage: refEl.validationMessage || '',
        });
      }
    }

    return {
      buttonMap,
      payload: {
        beforeUrl,
        currentUrl: window.location.href,
        atsAdapter: getActiveAdapter()?.id || 'generic',
        visibleFormInputsCount: countVisibleFormInputs(root),
        buttons,
        errors: collectVisibleFormErrors(root, { includeHtml5Invalid: true }),
        modalText,
        pageSnippet,
        detectedEmails,
        fieldsForFix,
      },
    };
  }

  // ============================================================================
  // 3. Field Helpers, Date Normalizer, Radio/Consent/Combobox/Listbox/Typeahead Drivers
  // ============================================================================
  function normalizeQuestionKey(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[^a-z0-9 ?/()-]/g, '')
      .trim();
  }

  function lookupSavedAnswer(labelText, customAnswers) {
    if (!customAnswers || typeof customAnswers !== 'object') return null;
    const targetNorm = normalizeQuestionKey(labelText);
    if (!targetNorm) return null;
    for (const [savedQ, savedA] of Object.entries(customAnswers)) {
      const savedNorm = normalizeQuestionKey(savedQ);
      if (!savedNorm || savedA === undefined || savedA === null || String(savedA).trim() === '') {
        continue;
      }
      if (savedNorm === targetNorm) {
        return String(savedA).trim();
      }
      const strippedLabel = String(labelText || '')
        .replace(/^\[[^\]]+\]\s*/, '')
        .replace(/\s*\([^)]{18,}\)\s*$/, '');
      if (strippedLabel !== labelText && savedNorm === normalizeQuestionKey(strippedLabel)) {
        return String(savedA).trim();
      }
    }
    return null;
  }

  const MONTH_NAME_MAP = {
    jan: '01',
    january: '01',
    feb: '02',
    february: '02',
    mar: '03',
    march: '03',
    apr: '04',
    april: '04',
    may: '05',
    jun: '06',
    june: '06',
    jul: '07',
    july: '07',
    aug: '08',
    august: '08',
    sep: '09',
    sept: '09',
    september: '09',
    oct: '10',
    october: '10',
    nov: '11',
    november: '11',
    dec: '12',
    december: '12',
  };

  function isPastStartDateField(labelOrQuestion = '') {
    const q = String(labelOrQuestion || '').toLowerCase();
    if (!q) return false;
    if (
      /\b(end\s*date|to\s*date|till|until|leave|left|reliev|earliest\s*joining|available\s*to\s*join|can\s*you\s*join|expected\s*joining)\b/i.test(
        q
      )
    ) {
      return false;
    }
    return /\b(when\s+did\s+you\s+(start|join|begin)|start\s*date|started|joining\s*date|date\s*of\s*joining|worked\s*from|working\s*since|employed\s*since|from\s*date)\b/i.test(
      q
    );
  }

  function valueLooksLikeTodayMonthYear(val = '', resumeText = '') {
    const s = String(val || '').replace(/\s+/g, ' ').trim();
    if (!s) return false;
    if (/^(present|current|now|till\s*date)$/i.test(s)) return true;

    const now = new Date();
    const curYear = String(now.getFullYear());
    const curMonthIdx = now.getMonth();
    const monthShorts = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const monthFulls = [
      'january',
      'february',
      'march',
      'april',
      'may',
      'june',
      'july',
      'august',
      'september',
      'october',
      'november',
      'december',
    ];
    const curShort = monthShorts[curMonthIdx];
    const curFull = monthFulls[curMonthIdx];
    const curNum = String(curMonthIdx + 1).padStart(2, '0');

    const lower = s.toLowerCase();
    const matchesCurrentMonthYear =
      (lower.includes(curYear) && (lower.includes(curShort) || lower.includes(curFull))) ||
      new RegExp(`^${curYear}[/-]0?${curMonthIdx + 1}(?:[/-]\\d{1,2})?$`).test(lower) ||
      new RegExp(`^(?:\\d{1,2}[/-])?0?${curMonthIdx + 1}[/-]${curYear}$`).test(lower);

    if (!matchesCurrentMonthYear) return false;

    const lowerResume = String(resumeText || '').toLowerCase();
    if (
      lowerResume &&
      (new RegExp(`\\b${curShort}[a-z]*[\\s,/-]+${curYear}\\b`, 'i').test(lowerResume) ||
        new RegExp(`\\b${curYear}[/-]${curNum}\\b`).test(lowerResume))
    ) {
      return false;
    }
    return true;
  }

  function normalizeDateOrMonthValue(rawVal, inputType, fieldLabel = '') {
    const s = String(rawVal || '').trim();
    if (!s) return s;
    if (/^(present|current|now|till\s*date)$/i.test(s)) {
      if (isPastStartDateField(fieldLabel)) {
        return '';
      }
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
    }

    const isoFull = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
    if (isoFull) {
      const yyyy = isoFull[1];
      const mm = isoFull[2].padStart(2, '0');
      const dd = (isoFull[3] || '01').padStart(2, '0');
      return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
    }

    const namedMonth = s.match(
      /^(?:(\d{1,2})[\s/-]+)?([a-zA-Z]{3,9})[\s,/-]+(\d{4})$/
    );
    if (namedMonth) {
      const mm = MONTH_NAME_MAP[namedMonth[2].toLowerCase()];
      if (mm) {
        const dd = (namedMonth[1] || '01').padStart(2, '0');
        const yyyy = namedMonth[3];
        return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
      }
    }

    const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})?[/-]?(\d{4})$/);
    if (slashMatch) {
      const yyyy = slashMatch[3];
      let mm = slashMatch[1];
      let dd = '01';
      if (slashMatch[2]) {
        if (Number(slashMatch[1]) > 12) {
          dd = slashMatch[1];
          mm = slashMatch[2];
        } else {
          mm = slashMatch[1];
          dd = slashMatch[2];
        }
      }
      mm = String(Math.min(12, Math.max(1, Number(mm) || 1))).padStart(2, '0');
      dd = String(Math.min(28, Math.max(1, Number(dd) || 1))).padStart(2, '0');
      return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
    }

    if (/^\d{4}$/.test(s)) {
      return inputType === 'month' ? `${s}-01` : `${s}-01-01`;
    }

    return s;
  }

  function normalizeOptionComparisonText(raw = '') {
    return String(raw || '')
      .replace(/[\u2018\u2019\u201B\u2032`]/g, "'")
      .replace(/[\u201C\u201D\u2033]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  const CITY_SYNONYM_VARIANTS = {
    bengaluru: ['bangalore', 'bengaluru'],
    bangalore: ['bengaluru', 'bangalore'],
    gurugram: ['gurgaon', 'gurugram'],
    gurgaon: ['gurugram', 'gurgaon'],
    mumbai: ['bombay', 'mumbai'],
    delhi: ['new delhi', 'delhi ncr', 'delhi'],
    'new delhi': ['delhi', 'delhi ncr', 'new delhi'],
    'delhi ncr': ['new delhi', 'delhi', 'gurugram', 'noida'],
    kochi: ['cochin', 'kochi'],
  };

  const BACHELOR_DEGREE_VARIANTS = [
    "bachelor's degree",
    'bachelors degree',
    "bachelor's",
    'bachelors',
    'bachelor of technology',
    'bachelor of engineering',
    'bachelor of science',
    'bachelor',
    'undergraduate',
    'b.tech',
    'b.e.',
  ];
  const MASTER_DEGREE_VARIANTS = [
    "master's degree",
    'masters degree',
    "master's",
    'masters',
    'master of technology',
    'master of science',
    'master',
    'postgraduate',
    'graduate degree',
    'm.tech',
    'm.s.',
    'mca',
    'mba',
  ];
  const DOCTORATE_DEGREE_VARIANTS = ['doctorate', 'doctoral', 'ph.d.', 'phd', 'doctor of philosophy'];

  function expandTargetWithCitySynonyms(rawTarget = '') {
    const trimmed = String(rawTarget || '').trim();
    if (!trimmed) return [];
    const normLower = normalizeOptionComparisonText(trimmed);
    const out = [trimmed];
    const pushUnique = (v) => {
      const nv = normalizeOptionComparisonText(v);
      if (nv && !out.some((x) => normalizeOptionComparisonText(x) === nv)) {
        out.push(v);
      }
    };
    if (normLower !== trimmed.toLowerCase()) {
      pushUnique(normLower);
    }
    const headCity = normLower.split(/[,•|/(-]/)[0].trim();
    if (headCity && headCity !== normLower) {
      pushUnique(headCity);
    }
    const variants = CITY_SYNONYM_VARIANTS[normLower] || CITY_SYNONYM_VARIANTS[headCity] || [];
    for (const v of variants) {
      pushUnique(v);
    }
    if (
      /^(b\.?\s*tech|b\.?\s*e\.?|b\.?\s*s\.?|b\.?\s*sc\.?|bca|bachelor('?s)?(\s+degree|\s+of\s+\w+)?|undergraduate)\b/i.test(
        normLower
      )
    ) {
      for (const dv of BACHELOR_DEGREE_VARIANTS) pushUnique(dv);
    } else if (
      /^(m\.?\s*tech|m\.?\s*e\.?|m\.?\s*s\.?|m\.?\s*sc\.?|mca|mba|master('?s)?(\s+degree|\s+of\s+\w+)?|post\s*graduate)\b/i.test(
        normLower
      )
    ) {
      for (const dv of MASTER_DEGREE_VARIANTS) pushUnique(dv);
    } else if (/^(ph\.?\s*d\.?|doctorate|doctoral|doctor\s+of\s+philosophy)\b/i.test(normLower)) {
      for (const dv of DOCTORATE_DEGREE_VARIANTS) pushUnique(dv);
    }
    return out;
  }

  function isUniversityOrCollegeField(labelOrDesc = '') {
    const t = String(labelOrDesc || '').toLowerCase();
    if (!t) return false;
    if (/\b(high\s*school\s*diploma|are\s*you\s*currently\s*enrolled)\b/.test(t)) return false;
    return /\b(university|universities|college|school|institution|institute|alma\s*mater|educational\s*institution|academic\s*institution)\b/i.test(
      t
    );
  }

  const OTHER_UNIVERSITY_OPTION_REGEX =
    /^(other|others|other\s*[\/(\-–:].*|other\s+(university|universities|college|school|institution|institute)s?|not\s+listed|school\s+not\s+listed|university\s+not\s+listed|college\s+not\s+listed|institution\s+not\s+listed|unlisted|my\s+(school|university|college)\s+is\s+not\s+listed|none\s+of\s+the\s+above)$/i;

  function clearReactSafeValue(input) {
    if (!input || input.tagName === 'SELECT') return false;
    try {
      input.focus?.();
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, '');
      else input.value = '';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('blur'));
      return (input.value || '') === '';
    } catch {
      return false;
    }
  }

  function setReactSafeValue(input, value, fieldLabel = '') {
    if (!input || value === undefined || value === null || String(value) === '') return false;
    try {
      input.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    } catch {
      // ignore
    }
    let strVal = String(value);
    if (input.type === 'date' || input.type === 'month') {
      strVal = normalizeDateOrMonthValue(strVal, input.type, fieldLabel);
      if (!strVal) return false;
    }
    if (input.isContentEditable) {
      input.focus();
      input.textContent = strVal;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: strVal }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (input.tagName === 'SELECT') {
      const opts = Array.from(input.options || []);
      const validOpts = opts.filter(
        (o) =>
          (o.value || o.text) &&
          !o.disabled &&
          !/^(select|choose|--|none|please select|select an option)/i.test(o.text.trim())
      );
      const candidateTargets = expandTargetWithCitySynonyms(strVal).map((x) =>
        normalizeOptionComparisonText(x)
      );

      let matchedOpt = null;
      for (const normTarget of candidateTargets) {
        if (!normTarget) continue;
        matchedOpt =
          validOpts.find((o) => normalizeOptionComparisonText(o.text) === normTarget) ||
          validOpts.find((o) => normalizeOptionComparisonText(o.value) === normTarget) ||
          validOpts.find((o) => {
            const ot = normalizeOptionComparisonText(o.text);
            return ot && (ot.includes(normTarget) || (ot.length >= 3 && normTarget.includes(ot)));
          });
        if (matchedOpt) break;
      }

      const combinedLabel = `${fieldLabel} ${getFieldDescriptor(input)}`;
      if (!matchedOpt && isUniversityOrCollegeField(combinedLabel)) {
        matchedOpt =
          validOpts.find((o) => OTHER_UNIVERSITY_OPTION_REGEX.test(o.text.trim())) ||
          validOpts.find((o) => /\b(other|not\s+listed|unlisted)\b/i.test(o.text.trim()));
      }

      if (!matchedOpt) return false;
      input.value = matchedOpt.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const proto =
      input.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    input.focus?.();
    if (nativeSetter) {
      nativeSetter.call(input, strVal);
    } else {
      input.value = strVal;
    }
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: strVal }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (!shouldCheckTypeahead(input, fieldLabel) && !isWorkdayMultiSelectInput(input)) {
      input.dispatchEvent(new Event('blur', { bubbles: true }));
      try {
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      } catch {
        // ignore
      }
      input.blur?.();
    }
    return Boolean(input.value || strVal);
  }

  function isConsentOrAgreementQuestion(questionText = '') {
    const q = String(questionText || '').toLowerCase();
    if (!q) return false;
    if (
      /\b(visa|sponsorship|relocat|disability|veteran|gender|race|ethnic|hispanic|relative|non-compete|convicted|felony|criminal|previously worked|former employee)\b/i.test(
        q
      )
    ) {
      return false;
    }
    return /\b(consent|privacy\s*policy|privacy\s*notice|data\s*privacy|data\s*protection|data\s*processing|data\s*transfer|process\s*my\s*(personal\s*)?data|store\s*my\s*(personal\s*)?data|retain\s*my\s*data|gdpr|terms\s*(and|&)\s*conditions|terms\s*of\s*(use|service)|acknowledg(e|ment|ement)|disclaimer|code\s*of\s*conduct|codeofconduct|candidate\s*conduct|attestation|i\s*agree|do\s*you\s*agree|hereby\s*(declare|certify|confirm|authorize)|information\s*(provided\s*)?is\s*(true|accurate|correct)|background\s*(verification|check)\s*consent|receive\s*(updates|communications)\s*about\s*(my|your)\s*application)\b/i.test(
      q
    );
  }

  function pickAffirmativeOption(options = []) {
    if (!Array.isArray(options) || options.length === 0) return null;
    const affirmativePatterns = [
      /^(yes|i agree|agree|i consent|consent|accept|i accept|acknowledge|acknowledged|i acknowledge|confirm|i confirm|true)$/i,
      /^(yes\b|i\s+(hereby\s+)?(agree|consent|accept|acknowledge|confirm|authorize)\b)/i,
      /\b(i agree|i consent|yes,\s*i|accept|acknowledg(e|ed|ment))\b/i,
    ];
    for (const pat of affirmativePatterns) {
      const hit = options.find(
        (opt) =>
          pat.test(String(opt || '').trim()) &&
          !/\b(do not|don't|disagree|decline|no\b|not consent|withdraw)\b/i.test(
            String(opt || '').trim()
          )
      );
      if (hit) return hit;
    }
    return null;
  }

  function selectRadioGroupOption(optionMap, targetValue) {
    if (!Array.isArray(optionMap) || optionMap.length === 0 || !targetValue) return false;
    const candidateTargets = expandTargetWithCitySynonyms(targetValue).map((x) =>
      normalizeOptionComparisonText(x)
    );
    let match = null;
    for (const normTarget of candidateTargets) {
      if (!normTarget) continue;
      match =
        optionMap.find((o) => normalizeOptionComparisonText(o.text) === normTarget) ||
        (normTarget === 'true' || normTarget === 'yes'
          ? optionMap.find((o) =>
              /^(yes|i agree|i consent|agree|accept|acknowledge)$/i.test(o.text.trim())
            )
          : null) ||
        (normTarget === 'false' || normTarget === 'no'
          ? optionMap.find((o) => /^(no|i do not|disagree|decline)$/i.test(o.text.trim()))
          : null) ||
        optionMap.find((o) => {
          const ot = normalizeOptionComparisonText(o.text);
          return ot && (ot.includes(normTarget) || normTarget.includes(ot));
        });
      if (match) break;
    }
    if (!match) return false;

    if (match.radio) {
      const lbl = findAssociatedLabelElement(match.radio);
      if (lbl && isElementVisible(lbl)) {
        dispatchHumanClick(lbl);
      }
      if (!match.radio.checked) {
        dispatchHumanClick(match.radio);
      }
      if (!match.radio.checked) {
        match.radio.checked = true;
      }
      match.radio.dispatchEvent(new Event('input', { bubbles: true }));
      match.radio.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    if (match.el) {
      dispatchHumanClick(match.el);
      return true;
    }
    return false;
  }

  // Ashby renders binary questions ("Are you based in...?", "Will you require sponsorship?") as two <button>Yes</button>
  // and <button>No</button> toggles paired with a hidden/backing <input type="checkbox">.
  function findYesNoToggleButtonsForCheckbox(cbEl) {
    if (!cbEl) return null;
    let cur = cbEl.parentElement;
    for (let depth = 0; cur && depth < 5; depth += 1, cur = cur.parentElement) {
      if (cur.tagName === 'FORM' || cur === document.body) break;
      if (cur.querySelectorAll('input[type="checkbox"]').length > 1) break;
      const btns = Array.from(cur.querySelectorAll('button, [role="button"]')).filter((b) =>
        isElementVisible(b)
      );
      if (btns.length >= 2 && btns.length <= 4) {
        const yesBtn = btns.find((b) => /^yes$/i.test((b.innerText || b.textContent || '').trim()));
        const noBtn = btns.find((b) => /^no$/i.test((b.innerText || b.textContent || '').trim()));
        if (yesBtn && noBtn) return { yesBtn, noBtn };
      }
    }
    return null;
  }

  function isYesNoButtonSelected(btn) {
    if (!btn) return false;
    if (
      btn.getAttribute('aria-pressed') === 'true' ||
      btn.getAttribute('aria-checked') === 'true' ||
      btn.getAttribute('data-selected') === 'true' ||
      btn.getAttribute('data-state') === 'on' ||
      btn.getAttribute('data-state') === 'checked'
    ) {
      return true;
    }
    const cls = String(btn.className || '');
    return /(^|[\s_-])(active|selected|checked|is-active|is-selected)([\s_-]|$)/i.test(cls);
  }

  function readYesNoToggleAnswer(pair, cbEl) {
    if (!pair) return '';
    if (isYesNoButtonSelected(pair.yesBtn)) return 'true';
    if (isYesNoButtonSelected(pair.noBtn)) return 'answered_no';
    if (cbEl?.dataset?.rolepilotAnswered === 'true') return 'true';
    if (cbEl?.dataset?.rolepilotAnswered === 'false') return 'answered_no';
    if (cbEl?.tagName === 'INPUT' && cbEl.checked) return 'true';
    return '';
  }

  function setCheckboxControlState(cbEl, shouldCheck = true) {
    if (!cbEl) return false;
    const ynPair = findYesNoToggleButtonsForCheckbox(cbEl);
    if (ynPair) {
      const targetBtn = shouldCheck ? ynPair.yesBtn : ynPair.noBtn;
      if (!isYesNoButtonSelected(targetBtn)) {
        dispatchHumanClick(targetBtn);
      }
      if (cbEl.dataset) cbEl.dataset.rolepilotAnswered = shouldCheck ? 'true' : 'false';
      return true;
    }

    if (cbEl.dataset) cbEl.dataset.rolepilotAnswered = shouldCheck ? 'true' : 'false';
    const currentlyChecked =
      cbEl.tagName === 'INPUT'
        ? Boolean(cbEl.checked)
        : cbEl.getAttribute('aria-checked') === 'true';
    if (currentlyChecked === shouldCheck) return true;

    if (cbEl.tagName === 'INPUT') {
      const lbl = findAssociatedLabelElement(cbEl);
      if (lbl && isElementVisible(lbl) && !isElementVisible(cbEl)) {
        dispatchHumanClick(lbl);
      } else {
        dispatchHumanClick(cbEl);
      }
      if (Boolean(cbEl.checked) !== shouldCheck) {
        cbEl.checked = shouldCheck;
      }
      cbEl.dispatchEvent(new Event('input', { bubbles: true }));
      cbEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    dispatchHumanClick(cbEl);
    return true;
  }

  async function applyCheckboxOrYesNoAnswer(cbEl, shouldCheck = true, labelHint = '') {
    if (!cbEl) return false;
    const ynPair = findYesNoToggleButtonsForCheckbox(cbEl);
    if (ynPair) {
      const targetBtn = shouldCheck ? ynPair.yesBtn : ynPair.noBtn;
      if (!isYesNoButtonSelected(targetBtn)) {
        await dispatchTrustedOrHumanClick(
          targetBtn,
          `yesno_${shouldCheck ? 'yes' : 'no'}:${String(labelHint || '').slice(0, 28)}`
        );
      }
      if (cbEl.dataset) cbEl.dataset.rolepilotAnswered = shouldCheck ? 'true' : 'false';
      return true;
    }
    return setCheckboxControlState(cbEl, shouldCheck);
  }

  function isSelectPlaceholderText(raw = '') {
    const t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) return true;
    return /^[-–—.\s]*(select(\s+(one|an?\s+option|value|item|country|state|type|source))?|choose(\s+(one|an?\s+option))?|please\s+(select|choose)|type\s+to\s+(search|add.*)|search|none|not\s+selected)[-–—.\s]*$/i.test(
      t
    );
  }

  function normalizeLinkedInUrlClient(raw = '') {
    let u = String(raw || '').trim().replace(/[\u2010-\u2015\u2212]/g, '-');
    if (!u || !/linkedin\.com/i.test(u)) return u;
    if (!/^https?:\/\//i.test(u)) u = `https://${u.replace(/^\/+/, '')}`;
    u = u.replace(/^http:\/\//i, 'https://');
    u = u.replace(/^https:\/\/linkedin\.com(\b|\/)/i, 'https://www.linkedin.com$1');
    return u;
  }

  function isWorkdayMultiSelectInput(el) {
    return Boolean(el?.closest?.('[data-automation-id="multiSelectContainer"]'));
  }

  function readWorkdayMultiSelectDisplayValue(el) {
    const box = el?.closest?.('[data-automation-id="multiSelectContainer"]');
    if (!box) return '';
    const pills = Array.from(
      box.querySelectorAll('[data-automation-id="selectedItem"] [data-automation-id="promptOption"], [data-automation-id="selectedItem"]')
    )
      .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (pills.length > 0) return Array.from(new Set(pills)).join(', ').slice(0, 140);
    const ariaInst = (
      box.querySelector('[data-automation-id="promptAriaInstruction"]')?.textContent || ''
    ).trim();
    const m = ariaInst.match(/^([1-9]\d*)\s+items?\s+selected(?:,\s*(.+))?$/i);
    if (m) return (m[2] || `${m[1]} selected`).trim().slice(0, 140);
    return '';
  }

  function getVisiblePopupOptions() {
    const nodes = queryAllDeep(
      document,
      '[role="listbox"] [role="option"], [role="option"], .ant-select-item-option, .rc-select-item-option, [class*="select-item-option" i], [role="listbox"] li, .basic-typeahead__selectable, [class*="basic-typeahead" i] [role="option"], [class*="typeahead-result" i], .select2-results__option, .MuiMenuItem-root, [data-automation-id="promptOption"], [id*="react-select" i][id*="-option-"], .select__option, [class*="select__option" i], ul[role="menu"] li[role="menuitem"]'
    ).filter((n) => {
      if (!isElementVisible(n)) return false;
      if (n.getAttribute?.('aria-disabled') === 'true') return false;
      // Exclude Workday already-selected chips (<ul role="listbox" data-automation-id="selectedItemList">)
      if (
        n.getAttribute?.('data-automation-id') === 'selectedItem' ||
        n.closest?.('[data-automation-id="selectedItemList"], [data-automation-id="selectedItem"], ul[aria-label="items selected"]')
      ) {
        return false;
      }
      const t = (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim();
      if (
        !t ||
        /^(no\s+options|no\s+results|no\s+matches|loading|searching|type\s+to\s+search)/i.test(t)
      ) {
        return false;
      }
      return true;
    });
    return nodes;
  }

  function findBestPopupOptionMatch(optNodes, targetValue, combinedDesc = '') {
    if (!Array.isArray(optNodes) || optNodes.length === 0) return null;
    const candidateTargets = expandTargetWithCitySynonyms(targetValue);

    for (const cand of candidateTargets) {
      const q = normalizeOptionComparisonText(cand);
      if (!q) continue;
      const exact = optNodes.find(
        (n) => normalizeOptionComparisonText(n.innerText || n.textContent || '') === q
      );
      if (exact) return exact;
      const prefix = optNodes.find((n) =>
        normalizeOptionComparisonText(n.innerText || n.textContent || '').startsWith(q)
      );
      if (prefix) return prefix;
      const partial = optNodes.find((n) => {
        const t = normalizeOptionComparisonText(n.innerText || n.textContent || '');
        return t && (t.includes(q) || (t.length >= 3 && q.includes(t)));
      });
      if (partial) return partial;
    }

    if (isUniversityOrCollegeField(combinedDesc)) {
      const otherHit =
        optNodes.find((n) =>
          OTHER_UNIVERSITY_OPTION_REGEX.test(
            (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim()
          )
        ) ||
        optNodes.find((n) =>
          /\b(other|not\s+listed|unlisted)\b/i.test(
            (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim()
          )
        );
      if (otherHit) return otherHit;
    }

    return null;
  }

  function shouldCheckTypeahead(el, fieldLabel = '') {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.type || 'text').toLowerCase();
    if (type !== 'text' && type !== 'search') return false;
    const ariaAuto = (el.getAttribute('aria-autocomplete') || '').toLowerCase();
    if (ariaAuto === 'list' || ariaAuto === 'both') return true;
    if (
      el.getAttribute('role') === 'combobox' ||
      el.getAttribute('aria-controls') ||
      el.getAttribute('aria-owns') ||
      el.getAttribute('list')
    ) {
      return true;
    }
    const clsAndAttr = `${el.className || ''} ${el.id || ''} ${el.getAttribute('data-automation-id') || ''}`;
    if (/\b(typeahead|autocomplete|autosuggest|location-typeahead|searchBox|prompt)\b/i.test(clsAndAttr)) {
      return true;
    }
    const adapter = getActiveAdapter();
    if (
      adapter?.requiresTypeaheadClick &&
      /\b(location|city|town|country|university|college|school|institution|employer|company)\b/i.test(
        `${fieldLabel} ${getFieldDescriptor(el)}`
      )
    ) {
      return true;
    }
    return false;
  }

  async function tryClickTypeaheadSuggestion(inputEl, typedValue, fieldLabel = '') {
    if (!inputEl || !typedValue) return false;
    try {
      inputEl.focus?.();
      inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(typedValue) }));
      inputEl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })
      );
    } catch {
      // ignore
    }

    let optNodes = [];
    for (const waitMs of [240, 360]) {
      await sleep(waitMs);
      optNodes = getVisiblePopupOptions();
      if (optNodes.length > 0) break;
    }

    // If no dropdown menu appeared, this is a regular plain-text input — blur cleanly and keep typed value
    if (optNodes.length === 0) {
      inputEl.dispatchEvent(new Event('blur', { bubbles: true }));
      return true;
    }

    const combinedDesc = `${fieldLabel} ${getFieldDescriptor(inputEl)}`;
    let pickNode = findBestPopupOptionMatch(optNodes, typedValue, combinedDesc);

    // If user typed "Bengaluru, Karnataka" and dropdown queried full string without match, retry typing just head token ("Bengaluru")
    if (!pickNode && String(typedValue).includes(',')) {
      const headToken = String(typedValue).split(',')[0].trim();
      if (headToken.length >= 2) {
        await typeIntoComboboxInput(inputEl, headToken);
        await sleep(380);
        optNodes = getVisiblePopupOptions();
        pickNode = findBestPopupOptionMatch(optNodes, headToken, combinedDesc);
      }
    }

    // If still no match on a University/College typeahead, type "Other" and click the "Other" suggestion
    if (!pickNode && isUniversityOrCollegeField(combinedDesc)) {
      await typeIntoComboboxInput(inputEl, 'Other');
      await sleep(380);
      optNodes = getVisiblePopupOptions();
      pickNode = findBestPopupOptionMatch(optNodes, 'Other', combinedDesc);
    }

    if (pickNode) {
      await dispatchTrustedOrHumanClick(pickNode, `typeahead_opt:${fieldLabel.slice(0, 30)}`);
      await sleep(160);
      return true;
    }

    inputEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    inputEl.dispatchEvent(new Event('blur', { bubbles: true }));
    return false;
  }

  function getListboxButtonCurrentValue(lbEl) {
    if (!lbEl) return '';
    if (lbEl.classList?.contains('select2-container')) {
      const rendered = lbEl.querySelector(
        '.select2-selection__rendered, .select2-chosen'
      );
      return (rendered?.textContent || '').replace(/^[×x]\s*/i, '').replace(/\s+/g, ' ').trim();
    }
    return (lbEl.innerText || lbEl.textContent || lbEl.getAttribute('value') || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
  }

  // Dropdown popups are often virtualized / scroll-limited (only the first ~10-40 options are in the DOM).
  // Scroll the popup's own scroll container to gather the FULL option list for Gemini + Human Input.
  async function collectPopupOptionTextsExhaustive(initialNodes = null, maxItems = 300) {
    const textOf = (n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim();
    const seen = new Set();
    const out = [];
    const addAll = (nodes) => {
      for (const n of nodes) {
        const t = textOf(n);
        if (!t || t.length > 140) continue;
        const k = t.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(t);
      }
    };
    let nodes = initialNodes || getVisiblePopupOptions();
    addAll(nodes);
    if (nodes.length === 0) return out;
    let scroller = null;
    let cur = nodes[0].parentElement;
    for (let depth = 0; cur && depth < 8; depth += 1, cur = cur.parentElement) {
      const st = window.getComputedStyle(cur);
      if (/(auto|scroll)/.test(st.overflowY) && cur.scrollHeight > cur.clientHeight + 8) {
        scroller = cur;
        break;
      }
    }
    if (!scroller) return out.slice(0, maxItems);
    const startTop = scroller.scrollTop;
    let idle = 0;
    for (let step = 0; step < 40 && out.length < maxItems && idle < 3; step += 1) {
      const before = out.length;
      const prevTop = scroller.scrollTop;
      scroller.scrollTop = prevTop + Math.max(120, scroller.clientHeight * 0.9);
      scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
      await sleep(90);
      addAll(getVisiblePopupOptions());
      if (out.length === before && scroller.scrollTop === prevTop) idle += 2;
      else if (out.length === before) idle += 1;
      else idle = 0;
    }
    scroller.scrollTop = startTop;
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
    return out.slice(0, maxItems);
  }

  async function readListboxButtonOptions(lbEl) {
    if (!lbEl) return [];
    if (lbEl.classList?.contains('select2-container')) {
      const prevSel =
        lbEl.previousElementSibling?.tagName === 'SELECT'
          ? lbEl.previousElementSibling
          : lbEl.parentElement?.querySelector('select');
      if (prevSel && prevSel.options?.length > 1) {
        return Array.from(prevSel.options)
          .map((o) => o.text.trim())
          .filter((t) => t && !/^(select|choose|--|please select|none)$/i.test(t))
          .slice(0, 300);
      }
    }

    const openTarget =
      lbEl.querySelector?.('.select2-selection, .select2-choice') || lbEl;
    dispatchHumanClick(openTarget);
    await sleep(220);

    let optNodes = getVisiblePopupOptions();
    if (optNodes.length === 0) {
      await dispatchTrustedOrHumanClick(openTarget, 'listbox_preview_open');
      await sleep(240);
      optNodes = getVisiblePopupOptions();
    }
    const texts = await collectPopupOptionTextsExhaustive(optNodes, 300);

    openTarget.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    document.body?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    await sleep(60);
    // Toggle-style listboxes (e.g. Amazon Stencil) ignore synthetic Escape and stay open unless toggled closed!
    if (optNodes.length > 0 && getVisiblePopupOptions().length > 0) {
      dispatchHumanClick(openTarget);
      await sleep(60);
    }
    return texts;
  }

  async function scrollPopupToFindOption(targetValue, combinedDesc = '') {
    const nodes = getVisiblePopupOptions();
    if (nodes.length === 0) return null;
    let scroller = null;
    let cur = nodes[0].parentElement;
    for (let depth = 0; cur && depth < 8; depth += 1, cur = cur.parentElement) {
      const st = window.getComputedStyle(cur);
      if (/(auto|scroll)/.test(st.overflowY) && cur.scrollHeight > cur.clientHeight + 8) {
        scroller = cur;
        break;
      }
    }
    if (!scroller) return null;
    scroller.scrollTop = 0;
    for (let step = 0; step < 45; step += 1) {
      const hit = findBestPopupOptionMatch(getVisiblePopupOptions(), targetValue, combinedDesc);
      if (hit) {
        try {
          hit.scrollIntoView({ block: 'nearest' });
        } catch {
          // ignore
        }
        await sleep(60);
        return findBestPopupOptionMatch(getVisiblePopupOptions(), targetValue, combinedDesc) || hit;
      }
      const prevTop = scroller.scrollTop;
      scroller.scrollTop = prevTop + Math.max(120, scroller.clientHeight * 0.9);
      scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
      await sleep(90);
      if (scroller.scrollTop === prevTop) break;
    }
    return null;
  }

  async function selectListboxButtonOption(lbEl, targetValue, fieldLabel = '') {
    if (!lbEl || !targetValue) return false;
    try {
      lbEl.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    } catch {
      // ignore
    }

    // If Select2 wraps an underlying <select>, try updating the native <select> first AND/OR clicking the Select2 option!
    if (lbEl.classList?.contains('select2-container')) {
      const prevSel =
        lbEl.previousElementSibling?.tagName === 'SELECT'
          ? lbEl.previousElementSibling
          : lbEl.parentElement?.querySelector('select');
      if (prevSel && setReactSafeValue(prevSel, targetValue, fieldLabel)) {
        const afterTxt = getListboxButtonCurrentValue(lbEl);
        if (afterTxt && !isSelectPlaceholderText(afterTxt)) {
          return true;
        }
      }
    }

    const openTarget =
      lbEl.querySelector?.('.select2-selection, .select2-choice') || lbEl;
    await dispatchTrustedOrHumanClick(openTarget, `listbox_open:${fieldLabel.slice(0, 30)}`);
    await sleep(240);

    let optNodes = getVisiblePopupOptions();
    if (optNodes.length === 0) {
      // If the toggle listbox was already open before our click and just toggled closed, re-open it once!
      await dispatchTrustedOrHumanClick(openTarget, `listbox_reopen:${fieldLabel.slice(0, 28)}`);
      await sleep(260);
      optNodes = getVisiblePopupOptions();
    }
    const combinedDesc = `${fieldLabel} ${getFieldDescriptor(lbEl)}`;
    let pickNode = findBestPopupOptionMatch(optNodes, targetValue, combinedDesc);

    // If Select2 or Workday listbox opened a search input inside the popup, type into it to filter options
    if (!pickNode) {
      const popupSearchInput = queryAllDeep(
        document,
        '.select2-container--open input.select2-search__field, .select2-drop-active input.select2-input, [role="listbox"] input[type="text"], [data-automation-id="searchBox"]'
      ).find((inp) => isElementVisible(inp));

      if (popupSearchInput) {
        for (const cand of expandTargetWithCitySynonyms(targetValue)) {
          await typeIntoComboboxInput(popupSearchInput, cand);
          await sleep(340);
          optNodes = getVisiblePopupOptions();
          pickNode = findBestPopupOptionMatch(optNodes, cand, combinedDesc);
          if (pickNode) break;
        }
      }
    }

    // Virtualized / scroll-limited popups: scroll the option list to find the target (e.g. "India" far down a country list)
    if (!pickNode) {
      pickNode = await scrollPopupToFindOption(targetValue, combinedDesc);
    }

    if (pickNode) {
      await dispatchTrustedOrHumanClick(pickNode, `listbox_opt:${fieldLabel.slice(0, 30)}`);
      await sleep(160);
      return true;
    }

    openTarget.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    document.body?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    return false;
  }

  function resolveComboboxSearchInput(comboEl) {
    if (!comboEl) return null;
    if (comboEl.tagName === 'INPUT') return comboEl;
    const inner = comboEl.querySelector?.(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([disabled])'
    );
    return inner || null;
  }

  function resolveComboboxClickTarget(comboEl) {
    if (!comboEl) return null;
    // Never include [role="combobox"] in comboEl.closest(...) directly because React-Select v5 puts role="combobox"
    // on the 2px-wide <input class="select__input"> itself, causing closest() to self-match instead of walking up
    // to .select__control!
    const wrapper =
      comboEl.closest?.(
        '.ant-select-selector, .rc-select-selector, [class*="select-selector" i], .select__control, [class*="select__control" i], [class*="select-module" i], [class*="select-wrapper" i]'
      ) ||
      (comboEl.getAttribute?.('role') === 'combobox'
        ? comboEl.parentElement?.closest?.('[role="combobox"]')
        : comboEl.closest?.('[role="combobox"]')) ||
      comboEl;
    const rect = wrapper.getBoundingClientRect?.();
    if (rect && rect.width < 16) {
      let p = wrapper.parentElement;
      for (let d = 0; p && d < 5; d += 1, p = p.parentElement) {
        if (p.tagName === 'FORM' || p === document.body) break;
        const pr = p.getBoundingClientRect();
        if (pr.width >= 36 && pr.height >= 20 && pr.height <= 120) return p;
      }
    }
    return wrapper;
  }

  async function readComboboxOptionsPreview(comboEl) {
    if (!comboEl || isWorkdayMultiSelectInput(comboEl)) return [];
    const searchInput = resolveComboboxSearchInput(comboEl);
    const ctrlId =
      comboEl.getAttribute('aria-controls') ||
      comboEl.getAttribute('aria-owns') ||
      searchInput?.getAttribute?.('aria-controls') ||
      searchInput?.getAttribute?.('aria-owns');
    if (ctrlId) {
      const localRoot = queryRootForElement(comboEl);
      const listbox =
        (typeof localRoot.getElementById === 'function' ? localRoot.getElementById(ctrlId) : null) ||
        document.getElementById(ctrlId);
      if (listbox) {
        const existing = queryAllDeep(
          listbox,
          '[role="option"], .ant-select-item-option, .rc-select-item-option, [class*="select-item-option" i], li'
        )
          .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
          .filter((t) => t && !/^(no\s+options|no\s+results|loading)/i.test(t));
        if (existing.length > 0) return Array.from(new Set(existing)).slice(0, 300);
      }
    }

    const clickTarget = resolveComboboxClickTarget(comboEl);
    dispatchHumanClick(clickTarget);
    (searchInput || comboEl).focus?.();
    (searchInput || comboEl).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })
    );
    await sleep(200);

    let optNodes = getVisiblePopupOptions();
    if (optNodes.length === 0) {
      await dispatchTrustedOrHumanClick(clickTarget, 'combobox_preview');
      await sleep(220);
      optNodes = getVisiblePopupOptions();
    }

    const texts = await collectPopupOptionTextsExhaustive(optNodes, 300);

    (searchInput || comboEl).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    clickTarget.dispatchEvent?.(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    (searchInput || comboEl).blur?.();
    await sleep(60);
    return texts;
  }

  async function typeIntoComboboxInput(comboEl, text) {
    const targetInp = resolveComboboxSearchInput(comboEl);
    if (!targetInp) return;
    const strVal = String(text ?? '');
    if (strVal === '') {
      const proto = window.HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) nativeSetter.call(targetInp, '');
      else targetInp.value = '';
      targetInp.dispatchEvent(new InputEvent('input', { bubbles: true, data: '' }));
      targetInp.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // For 3px-wide React-Select inputs (e.g. Greenhouse input.select__input, width=3px) and Octuple comboboxes:
    // focus via parent .select__control click first if needed, then send CDP hardware text insertion directly to activeElement!
    if (true) {
      try {
        const wrapperTarget = resolveComboboxClickTarget(comboEl) || targetInp;
        targetInp.focus?.();
        if (document.activeElement !== targetInp && isElementVisible(wrapperTarget)) {
          await dispatchTrustedOrHumanClick(wrapperTarget, 'combobox_focus');
          targetInp.focus?.();
        }
        const cdpResp = await chrome.runtime
          .sendMessage({
            type: 'CONTENT_CDP_TRUSTED_TYPE',
            x: null,
            y: null,
            text: strVal,
            clearExisting: true,
          })
          .catch(() => null);
        if (cdpResp?.ok && (targetInp.value || '').trim().length > 0) {
          recordFlightEvent('input', 'type_cdp_trusted', {
            field: 'Combobox Search',
            stuck: true,
          });
          return;
        }
      } catch {
        // fallback below
      }
    }

    await setTrustedInputValue(targetInp, strVal, 'Combobox Search', true);
  }

  async function waitForComboboxPopupOptions(pollDelays = [260, 340, 460]) {
    let nodes = getVisiblePopupOptions();
    if (nodes.length > 0) return nodes;
    for (const ms of pollDelays) {
      await sleep(ms);
      nodes = getVisiblePopupOptions();
      if (nodes.length > 0) return nodes;
    }
    return nodes;
  }

  async function selectWorkdayMultiSelectOption(comboEl, targetValue, fieldLabel = '') {
    const box = comboEl?.closest?.('[data-automation-id="multiSelectContainer"]');
    const inp = resolveComboboxSearchInput(comboEl) || box?.querySelector('input');
    if (!box || !inp || !targetValue) return false;

    const beforeSelected = readWorkdayMultiSelectDisplayValue(inp);
    const isReferral = /\b(how\s+did\s+you\s+hear|referral\s+source|source)\b/i.test(
      `${fieldLabel} ${inp.id || ''}`
    );
    const queries = [];
    const pushQ = (q) => {
      const clean = String(q || '').trim();
      if (clean && !queries.some((x) => x.toLowerCase() === clean.toLowerCase())) queries.push(clean);
    };
    for (const part of String(targetValue).split(/[,;/]/)) pushQ(part);
    if (isReferral) {
      for (const fb of ['LinkedIn', 'Job Board', 'Website', 'Online']) pushQ(fb);
    }

    const pressEnterOnInput = async (term) => {
      try {
        inp.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      } catch {
        // ignore
      }
      await sleep(40);
      const rect = inp.getBoundingClientRect();
      let cdpOk = false;
      if (rect.width >= 6 && rect.height >= 6) {
        const resp = await chrome.runtime
          .sendMessage({
            type: 'CONTENT_CDP_TRUSTED_TYPE',
            x: Math.round(rect.left + Math.min(rect.width / 2, 50)),
            y: Math.round(rect.top + rect.height / 2),
            text: term,
            clearExisting: true,
            pressEnter: true,
          })
          .catch(() => null);
        cdpOk = Boolean(resp?.ok);
      }
      if (!cdpOk) {
        await typeIntoComboboxInput(inp, term);
        for (const evType of ['keydown', 'keypress', 'keyup']) {
          inp.dispatchEvent(
            new KeyboardEvent(evType, {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              bubbles: true,
            })
          );
        }
      }
      await sleep(520);
    };

    const combinedDesc = `${fieldLabel} ${getFieldDescriptor(inp)}`;
    for (const q of queries.slice(0, 4)) {
      await pressEnterOnInput(q);
      for (let depth = 0; depth < 3; depth += 1) {
        const opts = getVisiblePopupOptions();
        if (opts.length === 0) break;
        const pick =
          findBestPopupOptionMatch(opts, q, combinedDesc) ||
          findBestPopupOptionMatch(opts, targetValue, combinedDesc) ||
          opts[0];
        if (!pick) break;
        const clickNode = pick.closest?.('[data-automation-id="menuItem"], [role="option"]') || pick;
        await dispatchTrustedOrHumanClick(clickNode, `wd_multiselect_opt:${fieldLabel.slice(0, 24)}`);
        await sleep(420);
        const nowVal = readWorkdayMultiSelectDisplayValue(inp);
        if (nowVal && nowVal !== beforeSelected) {
          document.body?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
          return true;
        }
      }
    }

    // Fallback: click promptIcon to browse top-level categories (e.g. "Job Board" -> "LinkedIn")
    const promptIcon = box.querySelector('[data-automation-id="promptIcon"]');
    if (promptIcon && isElementVisible(promptIcon)) {
      await typeIntoComboboxInput(inp, '');
      await dispatchTrustedOrHumanClick(promptIcon, `wd_prompt_icon:${fieldLabel.slice(0, 22)}`);
      await sleep(450);
      for (let depth = 0; depth < 3; depth += 1) {
        const opts = getVisiblePopupOptions();
        if (opts.length === 0) break;
        const pick =
          findBestPopupOptionMatch(opts, targetValue, combinedDesc) ||
          (isReferral ? findBestPopupOptionMatch(opts, 'LinkedIn', combinedDesc) || findBestPopupOptionMatch(opts, 'Job Board', combinedDesc) : null) ||
          opts[0];
        if (!pick) break;
        const clickNode = pick.closest?.('[data-automation-id="menuItem"], [role="option"]') || pick;
        await dispatchTrustedOrHumanClick(clickNode, `wd_browse_opt:${fieldLabel.slice(0, 24)}`);
        await sleep(420);
        const nowVal = readWorkdayMultiSelectDisplayValue(inp);
        if (nowVal && nowVal !== beforeSelected) return true;
      }
    }
    return Boolean(readWorkdayMultiSelectDisplayValue(inp));
  }

  async function selectCustomComboboxOption(comboEl, targetValue, fieldLabel = '') {
    if (!comboEl || !targetValue) return false;
    if (isWorkdayMultiSelectInput(comboEl)) {
      return selectWorkdayMultiSelectOption(comboEl, targetValue, fieldLabel);
    }
    try {
      comboEl.scrollIntoView?.({ block: 'center', behavior: 'instant' });
    } catch {
      // ignore
    }
    const searchInput = resolveComboboxSearchInput(comboEl);
    const canTypeSearch = Boolean(searchInput && !searchInput.readOnly);
    const clickTarget = resolveComboboxClickTarget(comboEl);

    await dispatchTrustedOrHumanClick(clickTarget, `combobox_open:${fieldLabel.slice(0, 30)}`);
    (searchInput || comboEl).focus?.();
    (searchInput || comboEl).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })
    );
    await sleep(220);

    let optNodes = getVisiblePopupOptions();
    const combinedDesc = `${fieldLabel} ${getFieldDescriptor(comboEl)}`;

    // 1. Check already-opened options FIRST before typing (prevents multi-city strings like "Bengaluru, Remote" from filtering out "Bangalore, Karnataka, India"!)
    let pickNode = findBestPopupOptionMatch(optNodes, targetValue, combinedDesc);

    if (!pickNode) {
      const rawCandidates = expandTargetWithCitySynonyms(targetValue);
      const searchTokens = [];
      const seenTokens = new Set();
      const pushToken = (tok) => {
        const clean = String(tok || '').trim();
        if (!clean || seenTokens.has(clean.toLowerCase())) return;
        seenTokens.add(clean.toLowerCase());
        searchTokens.push(clean);
      };
      for (const c of rawCandidates) {
        if (!String(c).includes(',')) {
          pushToken(c);
        }
      }
      for (const c of rawCandidates) {
        if (String(c).includes(',')) {
          for (const part of String(c).split(',')) {
            pushToken(part);
          }
        }
      }

      for (const tok of searchTokens) {
        pickNode = findBestPopupOptionMatch(optNodes, tok, combinedDesc);
        if (pickNode) break;
        if (canTypeSearch) {
          await typeIntoComboboxInput(comboEl, tok);
          optNodes = await waitForComboboxPopupOptions([260, 340, 460]);
          pickNode = findBestPopupOptionMatch(optNodes, tok, combinedDesc);
          if (pickNode) break;
        }
      }
    }

    // 2. University / College "Other" fallback
    if (!pickNode && isUniversityOrCollegeField(combinedDesc)) {
      pickNode = findBestPopupOptionMatch(optNodes, targetValue, combinedDesc);
      if (!pickNode && canTypeSearch) {
        for (const fallbackTerm of ['Other', 'Not Listed', 'Others']) {
          await typeIntoComboboxInput(comboEl, fallbackTerm);
          optNodes = await waitForComboboxPopupOptions([240, 320]);
          pickNode = findBestPopupOptionMatch(optNodes, fallbackTerm, combinedDesc);
          if (pickNode) break;
        }
      }
    }

    // 3. Job Application Location(s) fallback (e.g. Microsoft Eightfold "Where would you like to apply for ...")
    if (
      !pickNode &&
      /\b(where\s+would\s+you\s+like\s+to\s+apply|application\s+locations?|select\s+locations?)\b/i.test(
        combinedDesc
      )
    ) {
      if (canTypeSearch && searchInput.value) {
        await typeIntoComboboxInput(comboEl, '');
        await sleep(220);
      }
      optNodes = getVisiblePopupOptions();
      if (optNodes.length === 0) {
        await dispatchTrustedOrHumanClick(clickTarget, `combobox_reopen_loc:${fieldLabel.slice(0, 24)}`);
        await sleep(220);
        optNodes = getVisiblePopupOptions();
      }
      pickNode =
        optNodes.find((n) =>
          /\b(bengaluru|bangalore|remote|hyderabad|pune|mumbai|delhi|noida|gurgaon|gurugram|chennai|india)\b/i.test(
            n.textContent || ''
          )
        ) ||
        optNodes[0] ||
        null;
    }

    // 4. Saved Resume Selector dropdown fallback (e.g. "Upload your resume" / "Select resume" combobox)
    if (
      !pickNode &&
      /\b(upload\s+your\s+resume|select\s+(a\s+)?resume|choose\s+(a\s+)?resume)\b/i.test(combinedDesc)
    ) {
      if (canTypeSearch && searchInput.value) {
        await typeIntoComboboxInput(comboEl, '');
        await sleep(200);
      }
      optNodes = getVisiblePopupOptions();
      pickNode =
        optNodes.find((n) => /\.(pdf|docx?|rtf)\b/i.test(n.textContent || '')) ||
        optNodes[0] ||
        null;
    }

    if (pickNode) {
      const pickedLabel = (pickNode.innerText || pickNode.textContent || String(targetValue))
        .replace(/^[×✕✖]\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140);
      await dispatchTrustedOrHumanClick(pickNode, `combobox_opt:${fieldLabel.slice(0, 30)}`);
      await sleep(160);
      try {
        if (pickedLabel) {
          comboEl.dataset.rolepilotComboSelectedValue = pickedLabel;
          if (searchInput && searchInput !== comboEl) {
            searchInput.dataset.rolepilotComboSelectedValue = pickedLabel;
          }
        }
      } catch {
        // ignore dataset write errors
      }
      // Close multi-select / Eightfold Octuple dropdown popup cleanly so it doesn't stay open over fields below
      (searchInput || comboEl).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
      );
      clickTarget.dispatchEvent?.(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
      );
      (searchInput || comboEl).blur?.();
      comboEl.blur?.();
      await sleep(60);
      return true;
    }

    if (canTypeSearch && searchInput.value) {
      await typeIntoComboboxInput(searchInput, '');
    }
    (searchInput || comboEl).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    (searchInput || comboEl).blur?.();
    comboEl.blur?.();
    return false;
  }

  function countDistinctQuestionControls(box) {
    if (!box || typeof box.querySelectorAll !== 'function') return 0;
    let count = 0;
    const radioGroups = new Set();
    const nodes = box.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea, [role="combobox"], [role="radiogroup"], button[aria-haspopup="listbox"], [role="button"][aria-haspopup="listbox"], .select2-container'
    );
    for (const n of nodes) {
      if (n.tagName === 'INPUT' && (n.type || '').toLowerCase() === 'radio') {
        radioGroups.add(n.name || n.closest?.('[role="radiogroup"]') || '__unnamed_radio__');
        continue;
      }
      if (n.getAttribute?.('role') === 'radiogroup') {
        radioGroups.add(n);
        continue;
      }
      if (
        n.tagName === 'INPUT' &&
        n.closest?.('[role="combobox"], button[aria-haspopup="listbox"], .select2-container')
      ) {
        continue;
      }
      if (
        n.tagName === 'SELECT' &&
        n.nextElementSibling?.classList?.contains('select2-container')
      ) {
        continue;
      }
      if (n.tagName === 'BUTTON' && n.closest?.('[role="combobox"]')) {
        continue;
      }
      count += 1;
    }
    return count + radioGroups.size;
  }

  function extractNodeTextExcludingControl(rootNode, controlEl) {
    if (!rootNode) return '';
    if (!controlEl || rootNode === controlEl || !rootNode.contains?.(controlEl)) {
      return (rootNode.textContent || '').replace(/\s+/g, ' ').trim();
    }
    const collect = (node) => {
      if (!node || node === controlEl) return '';
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName;
      if (
        tag === 'SELECT' ||
        tag === 'DATALIST' ||
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'SVG'
      ) {
        return '';
      }
      const role = (node.getAttribute?.('role') || '').toLowerCase();
      if (role === 'listbox' || role === 'option' || role === 'menu' || role === 'alert') {
        return '';
      }
      let acc = '';
      for (const child of node.childNodes) {
        const part = collect(child);
        if (part) acc += (acc ? ' ' : '') + part;
      }
      return acc;
    };
    return collect(rootNode).replace(/\s+/g, ' ').trim();
  }

  function extractSingleControlWrapperPrompt(anc, controlEl) {
    if (!anc || !controlEl) return '';
    const collect = (node) => {
      if (!node || node === controlEl || controlEl.contains?.(node)) return '';
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName;
      if (
        tag === 'BUTTON' ||
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        tag === 'UL' ||
        tag === 'OL' ||
        tag === 'DATALIST' ||
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'SVG'
      ) {
        return '';
      }
      const role = (node.getAttribute?.('role') || '').toLowerCase();
      if (
        role === 'listbox' ||
        role === 'option' ||
        role === 'menu' ||
        role === 'menuitem' ||
        role === 'alert' ||
        role === 'tooltip' ||
        role === 'progressbar'
      ) {
        return '';
      }
      if (!isElementVisible(node)) return '';
      let acc = '';
      for (const child of node.childNodes) {
        const part = collect(child);
        if (part) acc += (acc ? ' ' : '') + part;
      }
      return acc;
    };
    const cleaned = collect(anc).replace(/\s+/g, ' ').trim();
    return cleaned.length >= 3 && cleaned.length <= 240 ? cleaned : '';
  }

  function getRepeatablePanelContext(el) {
    if (!el) return null;
    const localRoot = queryRootForElement(el);
    let panelEl = null;
    let cur = el.parentElement;
    for (let d = 0; d < 12 && cur && cur !== document.body; d += 1, cur = cur.parentElement) {
      const ariaLblBy = cur.getAttribute?.('aria-labelledby') || '';
      const autoId = cur.getAttribute?.('data-automation-id') || '';
      if (
        /(work[-_\s]*experience|education)[-_\s]*\d+[-_\s]*panel/i.test(ariaLblBy) ||
        /^(workExperience|education)[-\d]*$/i.test(autoId)
      ) {
        panelEl = cur;
        break;
      }
      const h = cur.querySelector?.(':scope > h4, :scope > h5, :scope > div > h4, :scope > div > h5');
      const ht = (h?.textContent || '').replace(/\s+/g, ' ').trim();
      if (/^(work\s+experience|experience|education)\s+\d+\b/i.test(ht)) {
        panelEl = cur;
        break;
      }
    }

    const idMatch = String(el.id || '').match(/^(workExperience|education)-(\d+)--/i);
    if (!panelEl && !idMatch) return null;

    const scope = panelEl || el.closest?.('[role="group"], section, fieldset') || el.parentElement;
    const headingNode =
      (panelEl?.getAttribute?.('aria-labelledby')
        ? (typeof localRoot.getElementById === 'function'
            ? localRoot.getElementById(panelEl.getAttribute('aria-labelledby'))
            : null) || document.getElementById(panelEl.getAttribute('aria-labelledby'))
        : null) || scope?.querySelector?.('h4, h5');
    const heading = (headingNode?.textContent || '').replace(/\s+/g, ' ').trim();
    const kind =
      /^education/i.test(heading) || /^education/i.test(idMatch?.[1] || '') ? 'education' : 'work';
    const idxFromHeading = Number(heading.match(/(\d+)/)?.[1] || 0);
    let index = idxFromHeading;
    if (!index && panelEl?.parentElement) {
      const sibPanels = Array.from(
        panelEl.parentElement.querySelectorAll(':scope > [role="group"][aria-labelledby*="-panel" i]')
      );
      const pos = sibPanels.indexOf(panelEl);
      if (pos >= 0) index = pos + 1;
    }
    if (!index) index = 1;

    const readVal = (sel) => {
      const inp = scope?.querySelector?.(sel);
      return (inp?.value || '').replace(/\s+/g, ' ').trim();
    };
    const readYear = (token) => {
      const disp = scope?.querySelector?.(
        `[id*="${token}" i][data-automation-id="dateSectionYear-display"], [data-automation-id*="${token}" i] [data-automation-id="dateSectionYear-display"]`
      );
      const dt = (disp?.textContent || '').trim();
      if (/^(19|20)\d{2}$/.test(dt)) return dt;
      const inp = scope?.querySelector?.(
        `input[id*="${token}" i][data-automation-id="dateSectionYear-input"], [data-automation-id*="${token}" i] input[data-automation-id="dateSectionYear-input"]`
      );
      const iv = (inp?.value || '').trim();
      return /^(19|20)\d{2}$/.test(iv) ? iv : '';
    };

    const company = readVal('input[name="companyName"], input[id*="companyName" i], input[name*="company" i]');
    const jobTitle = readVal('input[name="jobTitle"], input[id*="jobTitle" i], input[name*="title" i]');
    const school = readVal('input[name="schoolName"], input[id*="school" i], [data-automation-id="formField-schoolItem"] input');
    const degreeBtn = scope?.querySelector?.('[data-automation-id="formField-degree"] button');
    const degree = degreeBtn && !isSelectPlaceholderText(degreeBtn.textContent || '')
      ? (degreeBtn.textContent || '').replace(/\s+/g, ' ').trim()
      : readVal('input[name*="degree" i]');
    const startYear = readYear(kind === 'education' ? 'firstYearAttended' : 'startDate');
    const endYear = readYear(kind === 'education' ? 'lastYearAttended' : 'endDate');

    let prefix = heading || (kind === 'education' ? `Education ${index}` : `Work Experience ${index}`);
    if (kind === 'work' && (company || jobTitle)) {
      prefix = `${prefix}: ${[jobTitle, company ? `at ${company}` : ''].filter(Boolean).join(' ')}`;
    } else if (kind === 'education' && (school || degree)) {
      prefix = `${prefix}: ${[degree, school ? `at ${school}` : ''].filter(Boolean).join(' ')}`;
    }

    return {
      kind,
      index,
      heading,
      prefix: prefix.slice(0, 120),
      company,
      jobTitle,
      school,
      degree,
      startYear,
      endYear,
      panelEl: scope,
    };
  }

  function extractCurrentEmployerFromResumeClient(profile = {}) {
    const raw = String(profile?.resumeText || '');
    if (!raw) return '';
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const stopSectionRe = /^(projects?|technical\s+skills?|skills?|education|achievements?|certifications?|publications?|awards?|extracurricular)/i;
    const expHeaderIdx = lines.findIndex((l) =>
      /^(work\s+experience|professional\s+experience|experience|employment\s+history)$/i.test(l)
    );

    const cleanCompanyLine = (line) => {
      // Examples: "Google Software Engineer - II | |", "Software Engineer 2 | PhonePe | Bengaluru", "Google | May 2025 - Present"
      const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
      const roleWordsRe = /\b(software|senior|staff|principal|lead|junior|associate|backend|frontend|full[\s-]*stack|data|ml|ai|cloud|devops|platform|systems?|member\s+of\s+technical\s+staff|sde|swe|mts|engineer(ing)?|developer|architect|analyst|consultant|scientist|manager|intern(ship)?)[-\s0-9ivx]*\b/gi;
      if (parts.length >= 2) {
        for (const part of parts.slice(0, 2)) {
          if (!/^(software|senior|staff|lead|backend|frontend|full|member|sde|swe|mts|engineer|developer|intern)\b/i.test(part) && !/\b(19|20)\d{2}\b/.test(part)) {
            const stripped = part.replace(roleWordsRe, ' ').replace(/[-–—,:]+/g, ' ').replace(/\s+/g, ' ').trim();
            if (stripped.length >= 2 && stripped.length <= 45) return stripped;
          }
        }
      }
      const firstSeg = (parts[0] || line).replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+20\d{2}.*$/i, '').trim();
      const stripped = firstSeg.replace(roleWordsRe, ' ').replace(/[-–—,:()]+/g, ' ').replace(/\s+/g, ' ').trim();
      return stripped.length >= 2 && stripped.length <= 45 ? stripped : '';
    };

    // 1. Explicit "Present" / "Current" / "Till Date" line inside Experience section
    const startIdx = expHeaderIdx >= 0 ? expHeaderIdx + 1 : 0;
    for (let i = startIdx; i < Math.min(lines.length, startIdx + 45); i += 1) {
      if (expHeaderIdx >= 0 && stopSectionRe.test(lines[i])) break;
      if (/\b(present|current|till\s*date)\b/i.test(lines[i]) && !/^[•*\-]/.test(lines[i])) {
        const c = cleanCompanyLine(lines[i]) || (i > startIdx ? cleanCompanyLine(lines[i - 1]) : '');
        if (c) return c;
      }
    }

    // 2. First non-bullet entry line immediately after "Experience" heading (reverse-chronological resume standard, including LaTeX PDFs where dates stripped)
    if (expHeaderIdx >= 0 && expHeaderIdx + 1 < lines.length) {
      for (let i = expHeaderIdx + 1; i < Math.min(lines.length, expHeaderIdx + 5); i += 1) {
        const line = lines[i];
        if (stopSectionRe.test(line)) break;
        if (/^[•*\-]/.test(line)) continue;
        const c = cleanCompanyLine(line);
        if (c) return c;
      }
    }
    return '';
  }

  function getCleanFieldLabel(el) {
    if (!el) return '';
    const localRoot = queryRootForElement(el);
    const candidates = [];
    const isPlaceholderNoise = (txt) => isSelectPlaceholderText(txt);
    const isGenericDatePart = (txt) =>
      /^(year|month|day|yyyy|mm|dd)\s*\*?$/i.test(String(txt || '').trim());

    if (el.id) {
      try {
        const sel = `label[for="${CSS.escape(el.id)}"]`;
        const lbl = localRoot.querySelector(sel) || queryOneDeep(document, sel);
        if (lbl) {
          const t = extractNodeTextExcludingControl(lbl, el);
          if (t) candidates.push(t);
        }
      } catch {
        // ignore
      }
    }
    const ariaLabelledBy = el.getAttribute?.('aria-labelledby');
    if (ariaLabelledBy) {
      const refText = ariaLabelledBy
        .split(/\s+/)
        .map((id) => {
          const n =
            (typeof localRoot.getElementById === 'function' ? localRoot.getElementById(id) : null) ||
            document.getElementById(id);
          return n ? extractNodeTextExcludingControl(n, el) : '';
        })
        .filter(Boolean)
        .join(' ');
      if (refText.trim()) candidates.push(refText);
    }
    const ariaLbl = el.getAttribute?.('aria-label');
    const dateSubPart = ariaLbl && isGenericDatePart(ariaLbl) ? ariaLbl.trim() : '';
    if (ariaLbl && !isPlaceholderNoise(ariaLbl.trim()) && !dateSubPart) {
      candidates.push(ariaLbl);
    }
    // Workday segmented date spinbuttons live inside <div data-automation-id="formField-firstYearAttended"><fieldset><legend><label>From</label></legend>
    if (dateSubPart) {
      const dateFieldBox = el.closest?.('[data-automation-id*="formField-" i], fieldset');
      const legendLbl = dateFieldBox?.querySelector?.('legend, label')?.textContent?.replace(/\s+/g, ' ').trim() || '';
      const idToken = `${el.id || ''} ${dateFieldBox?.getAttribute?.('data-automation-id') || ''}`;
      let semantic = '';
      if (/firstYearAttended/i.test(idToken)) semantic = 'Start Year / First Year Attended';
      else if (/lastYearAttended/i.test(idToken)) semantic = 'End or Graduation Year / Last Year Attended';
      else if (/startDate/i.test(idToken)) semantic = 'Start Date';
      else if (/endDate/i.test(idToken)) semantic = 'End Date';
      const combinedDateLbl = [
        legendLbl || semantic,
        legendLbl && semantic && !legendLbl.toLowerCase().includes(semantic.split(' ')[0].toLowerCase())
          ? `(${semantic})`
          : '',
        `— ${dateSubPart}`,
      ]
        .filter(Boolean)
        .join(' ');
      if (combinedDateLbl.trim()) candidates.unshift(combinedDateLbl);
      else candidates.push(dateSubPart);
    }
    const parentLabel = el.closest?.('label');
    if (parentLabel && el.type !== 'radio') {
      const t = extractNodeTextExcludingControl(parentLabel, el);
      if (t) candidates.push(t);
    }

    const container = el.closest?.(
      '.field, .application-field, .form-group, fieldset, [role="radiogroup"], [role="group"], [data-qa], [data-automation-id*="formField"], .fb-dash-form-element, [class*="field" i], [class*="question" i], [class*="form-item" i]'
    );
    if (container) {
      const maxAllowedCtrls = el.type === 'tel' ? 2 : 1;
      const containerCtrls = countDistinctQuestionControls(container);
      if (containerCtrls <= maxAllowedCtrls) {
        const heading = container.querySelector(
          'legend, label:not([for]), .label, .application-label, [class*="label" i], [class*="question-title" i], [class*="prompt" i], p'
        );
        if (heading && heading !== el && !el.contains?.(heading)) {
          const ht = extractNodeTextExcludingControl(heading, el);
          if (ht) candidates.push(ht);
        }
        if (el.type !== 'radio') {
          const firstLabel = container.querySelector('label');
          if (firstLabel) {
            const lt = extractNodeTextExcludingControl(firstLabel, el);
            if (lt) candidates.push(lt);
          }
        }
      } else if (container.tagName === 'FIELDSET' && el.type === 'radio') {
        const directLegend = Array.from(container.children || []).find((c) => c.tagName === 'LEGEND');
        if (directLegend?.textContent) candidates.push(directLegend.textContent);
      }
    }

    // CSS-Module / Emotion / Stencil / Eightfold Octuple ancestor walk when classes are hashed (e.g. Amazon A-to-Z div.css-*)
    let anc = el.parentElement;
    const maxAncCtrls = el.type === 'tel' ? 2 : 1;
    for (let depth = 0; depth < 6 && anc && anc !== document.body; depth += 1) {
      const ctrlCount = countDistinctQuestionControls(anc);
      if (ctrlCount > maxAncCtrls) break;
      const lblNode = anc.querySelector(
        'legend, label, [class*="label" i], [class*="title" i], [class*="question" i], p, h3, h4'
      );
      if (lblNode && lblNode !== el && !el.contains?.(lblNode)) {
        const t = extractNodeTextExcludingControl(lblNode, el);
        if (t.length >= 2 && !isPlaceholderNoise(t)) {
          candidates.push(t);
          break;
        }
      }
      if (ctrlCount === 1) {
        const ownPrompt = extractSingleControlWrapperPrompt(anc, el);
        if (ownPrompt && !isPlaceholderNoise(ownPrompt)) {
          candidates.push(ownPrompt);
          break;
        }
      }
      anc = anc.parentElement;
    }

    if (el.placeholder && !isPlaceholderNoise(el.placeholder.trim())) {
      candidates.push(el.placeholder);
    }
    if (el.name) candidates.push(el.name.replace(/[_-]+/g, ' '));

    let chosen = '';
    for (const raw of candidates) {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 2 && !isPlaceholderNoise(cleaned)) {
        chosen = cleaned;
        break;
      }
    }
    if (!chosen) return '';

    // Append short field helper instructions (e.g. Greenhouse '#question_...-description': 'If you do not live in the United States or Australia, please select "N/A"')
    let helperTxt = '';
    if (el.id) {
      const descEl =
        (typeof localRoot.getElementById === 'function'
          ? localRoot.getElementById(`${el.id}-description`)
          : null) || document.getElementById(`${el.id}-description`);
      if (descEl && isElementVisible(descEl)) {
        helperTxt = (descEl.innerText || descEl.textContent || '').replace(/\s+/g, ' ').trim();
      }
    }
    if (!helperTxt) {
      const fw = el.closest?.('.field-wrapper, .field, .application-field');
      const qd = fw?.querySelector?.('.question-description');
      if (qd && isElementVisible(qd) && countDistinctQuestionControls(fw) <= 1) {
        helperTxt = (qd.innerText || qd.textContent || '').replace(/\s+/g, ' ').trim();
      }
    }
    if (
      helperTxt &&
      helperTxt.length >= 6 &&
      helperTxt.length <= 170 &&
      !/^(error|invalid|required|this field is required)/i.test(helperTxt) &&
      !chosen.toLowerCase().includes(helperTxt.toLowerCase().slice(0, 20))
    ) {
      chosen = `${chosen} (${helperTxt})`;
    }

    // Prefix repeatable Work Experience / Education panel context so multi-job / multi-school fields never collide
    const panelCtx = getRepeatablePanelContext(el);
    if (panelCtx?.prefix && !chosen.startsWith('[')) {
      chosen = `[${panelCtx.prefix}] ${chosen}`;
    }

    return chosen.slice(0, 260);
  }

  function getFieldDescriptor(el) {
    return [
      getCleanFieldLabel(el),
      el.name || '',
      el.id || '',
      el.placeholder || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('data-automation-id') || '',
    ]
      .join(' ')
      .toLowerCase();
  }

  function isFieldRequired(el, container = null) {
    if (!el && !container) return false;
    if (el && (el.required || el.getAttribute('aria-required') === 'true')) return true;
    if (
      container &&
      countDistinctQuestionControls(container) <= 1 &&
      container.getAttribute('aria-required') === 'true'
    ) {
      return true;
    }
    const labelText = el ? getCleanFieldLabel(el) : '';
    if (labelText.includes('*')) return true;
    const rawBox =
      container ||
      el?.closest(
        '.field, .application-field, .form-group, fieldset, [role="radiogroup"], [role="group"], [class*="field" i], [class*="question" i], [class*="form-item" i]'
      );
    const box =
      rawBox && countDistinctQuestionControls(rawBox) <= (el?.type === 'tel' ? 2 : 1)
        ? rawBox
        : null;
    if (box) {
      if (
        box.getAttribute('aria-required') === 'true' ||
        box.querySelector(
          '[required], [aria-required="true"], .required, .asterisk, [aria-label*="required" i], [class*="required" i], [class*="asterisk" i]'
        )
      ) {
        return true;
      }
      const lbl = box.querySelector('legend, label, [class*="label" i]');
      if (lbl?.textContent?.includes('*') || /\brequired\b/i.test(lbl?.textContent || '')) {
        return true;
      }
    }

    // CSS-Module / Emotion / Eightfold Octuple ancestor walk (single-question boundary only)
    let anc = el?.parentElement;
    const maxAncCtrls = el?.type === 'tel' ? 2 : 1;
    for (let depth = 0; depth < 6 && anc && anc !== document.body; depth += 1) {
      const ctrlCount = countDistinctQuestionControls(anc);
      if (ctrlCount > maxAncCtrls) break;
      if (
        anc.getAttribute('aria-required') === 'true' ||
        anc.querySelector(
          '[required], [aria-required="true"], .required, .asterisk, [aria-label*="required" i], [class*="required" i], [class*="asterisk" i]'
        )
      ) {
        return true;
      }
      const ancText = ctrlCount === 1 ? extractSingleControlWrapperPrompt(anc, el) : '';
      if (ancText.includes('*') || /\brequired\b/i.test(ancText)) {
        return true;
      }
      anc = anc.parentElement;
    }
    return false;
  }

  const NON_APP_WIDGET_HEADING_OR_BTN_REGEX =
    /\b(job\s*alerts?|create\s*(an?\s*)?alert|set\s*(up\s*)?(an?\s*)?alert|get\s*(job\s*)?alerts?|email\s*alerts?|search\s*alerts?|notify\s*me|get\s*notified|alert\s*me|keep\s*me\s*(informed|posted|updated)|stay\s*(connected|in\s*touch|updated)|join\s*(our\s*)?talent\s*(community|network|pool)|talent\s*(community|network)\s*sign\s*up|subscribe|subscription|newsletter|mailing\s*list|sign\s*up\s*for\s*(job\s*)?(updates|alerts|emails|notifications)|never\s*miss\s*a\s*(job|role|opportunity)|be\s*the\s*first\s*to\s*know)\b/i;

  const SECONDARY_JOBS_SECTION_REGEX =
    /\b(similar[\s_-]*(jobs|roles|positions|openings)|related[\s_-]*(jobs|roles|positions|openings)|other[\s_-]*(jobs|roles|positions|openings|opportunities)|recommended[\s_-]*(jobs|roles|positions)|more[\s_-]*(jobs|roles|openings)|jobs[\s_-]*you[\s_-]*(may|might)[\s_-]*like|recent[\s_-]*jobs|featured[\s_-]*jobs|also[\s_-]*hiring|explore[\s_-]*other)\b/i;

  function isInsideNonApplicationSection(el) {
    if (!el || el === document || el === document.body) return false;
    const mainH1 = document.querySelector('h1');
    let cur = el.parentElement;
    let depth = 0;

    while (cur && cur !== document.body && cur !== document.documentElement && depth < 7) {
      const tag = cur.tagName;
      if (tag === 'MAIN' || tag === 'BODY') break;

      // Never treat a whole-page wrapper containing the main job <h1> or an explicit Resume upload as a widget
      const wrapsMainH1 = Boolean(mainH1 && cur.contains(mainH1));
      const hasResumeFile = Boolean(
        cur.querySelector(
          'input[type="file"][name*="resume" i], input[type="file"][id*="resume" i], input[type="file"][name*="cv" i], input[type="file"][id*="cv" i]'
        )
      );
      if (!wrapsMainH1 && !hasResumeFile) {
        const attrText = [
          cur.id || '',
          typeof cur.className === 'string' ? cur.className : '',
          cur.getAttribute?.('action') || '',
          cur.getAttribute?.('aria-label') || '',
          cur.getAttribute?.('data-testid') || '',
        ].join(' ');

        if (
          /\b(job[-_]?alert|jobalert|talent[-_]?community|talent[-_]?network|newsletter|subscribe[-_]?form|notify[-_]?me|alert[-_]?signup|email[-_]?alert)\b/i.test(
            attrText
          )
        ) {
          return true;
        }

        const ctrlCount = cur.querySelectorAll('input:not([type="hidden"]), select, textarea').length;
        if (
          (tag === 'FORM' || tag === 'SECTION' || tag === 'ASIDE' || ctrlCount <= 8) &&
          ctrlCount <= 8
        ) {
          const headingsText = Array.from(
            cur.querySelectorAll(
              'h1, h2, h3, h4, h5, legend, [class*="title" i], [class*="heading" i]'
            )
          )
            .slice(0, 4)
            .map((h) => (h.textContent || '').replace(/\s+/g, ' ').trim())
            .join(' | ');
          const submitBtnsText = Array.from(
            cur.querySelectorAll('button[type="submit"], input[type="submit"], button')
          )
            .slice(0, 4)
            .map((b) => (b.innerText || b.value || b.textContent || '').replace(/\s+/g, ' ').trim())
            .join(' | ');

          if (
            NON_APP_WIDGET_HEADING_OR_BTN_REGEX.test(headingsText) ||
            NON_APP_WIDGET_HEADING_OR_BTN_REGEX.test(submitBtnsText)
          ) {
            return true;
          }
        }
      }
      cur = cur.parentElement;
      depth += 1;
    }
    return false;
  }

  function extractUrlJobIdentifierToken(rawUrl = '') {
    try {
      const u = new URL(rawUrl, window.location.href);
      const qId =
        u.searchParams.get('jk') ||
        u.searchParams.get('gh_jid') ||
        u.searchParams.get('jobId') ||
        u.searchParams.get('jid') ||
        u.searchParams.get('requisitionId') ||
        u.searchParams.get('currentJobId') ||
        '';
      if (qId) return qId.toLowerCase();
      const numMatch = u.pathname.match(/(\d{5,})/);
      if (numMatch) return numMatch[1];
      return '';
    } catch {
      return '';
    }
  }

  function isInsideSecondaryJobListOrCard(el) {
    if (!el || el === document || el === document.body) return false;
    const mainH1 = document.querySelector('h1');

    // 1. If it's a link pointing to a DIFFERENT job ID on the same career host -> secondary job card!
    if (el.tagName === 'A' && el.getAttribute('href')) {
      const curToken = extractUrlJobIdentifierToken(window.location.href);
      const linkToken = extractUrlJobIdentifierToken(el.href);
      if (curToken && linkToken && curToken !== linkToken) {
        try {
          const linkHost = new URL(el.href, window.location.href).hostname.toLowerCase();
          if (linkHost === window.location.hostname.toLowerCase()) {
            return true;
          }
        } catch {
          // ignore
        }
      }
    }

    let cur = el.parentElement;
    let depth = 0;
    while (cur && cur !== document.body && cur !== document.documentElement && depth < 7) {
      if (mainH1 && cur.contains(mainH1)) break;

      const attrAndHeading = [
        cur.id || '',
        typeof cur.className === 'string' ? cur.className : '',
        cur.getAttribute?.('aria-label') || '',
        cur.getAttribute?.('data-testid') || '',
        cur.querySelector?.(':scope > h2, :scope > h3, :scope > h4, :scope > header h2, :scope > header h3')
          ?.textContent || '',
      ].join(' ');

      if (SECONDARY_JOBS_SECTION_REGEX.test(attrAndHeading)) {
        return true;
      }

      // 2. Repeating sibling job-card grid detector: if `cur` is an <li>/<article>/card whose parent has >= 2 OTHER sibling cards that EACH also have their own "Apply" button!
      const parent = cur.parentElement;
      if (
        parent &&
        parent !== document.body &&
        (!mainH1 || !cur.contains(mainH1)) &&
        /^(LI|ARTICLE|TR|DIV)$/.test(cur.tagName)
      ) {
        const siblings = Array.from(parent.children).filter(
          (ch) => ch !== cur && ch.tagName === cur.tagName
        );
        if (siblings.length >= 1 && siblings.length <= 25) {
          let siblingApplyCards = 0;
          for (const sib of siblings) {
            if (mainH1 && sib.contains(mainH1)) continue;
            const sibBtns = sib.querySelectorAll('a, button, [role="button"]');
            const hasOwnApply = Array.from(sibBtns).some((b) =>
              /^(apply|apply now|quick apply|easy apply|view & apply|apply online)$/i.test(
                (b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim()
              )
            );
            if (hasOwnApply) siblingApplyCards += 1;
            if (siblingApplyCards >= 2) return true;
          }
        }
      }

      cur = cur.parentElement;
      depth += 1;
    }
    return false;
  }

  function isInsideExplicitApplyContainer(el) {
    if (!el) return false;
    if (
      el.closest?.(
        'dialog[open], .jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], .artdeco-modal[role="dialog"], [data-automation-id="applyModal"], [data-automation-id="applyFlowPage"], [class*="apply-modal" i], [class*="applyModal" i], [class*="ia-SmartApply" i], [class*="ia-BasePage" i], form[action*="apply" i], form[id*="apply" i], form[id*="application" i], #application_form, #application-form, form[data-ui="application-form"], oc-application-form, .chatbot_DrawerContentWrapper'
      )
    ) {
      return true;
    }
    const rootNode = el.getRootNode?.();
    if (rootNode && rootNode !== document && rootNode.host) {
      if (
        rootNode.host.id === 'interop-outlet' &&
        el.closest?.('dialog[open], dialog, [role="dialog"], .artdeco-modal')
      ) {
        return true;
      }
      if (/^(oc-application-form)$/i.test(rootNode.host.tagName || '')) {
        return true;
      }
    }
    return false;
  }

  function isNonApplicationChromeControl(el) {
    if (!el) return true;
    const insideExplicitApplyForm = isInsideExplicitApplyContainer(el);

    // Always exclude LinkedIn messaging chat overlay & cookie consent banners even if mounted at document level
    if (
      el.closest?.(
        '.msg-overlay-list-bubble, .msg-overlay-conversation-bubble, [class*="msg-overlay" i], #onetrust-banner-sdk, #CybotCookiebotDialog, [class*="cookie-banner" i]'
      )
    ) {
      return true;
    }

    if (!insideExplicitApplyForm) {
      if (
        el.id === 'text-input-what' ||
        el.id === 'text-input-where' ||
        el.closest?.(
          'header, nav, [role="navigation"], [role="search"], [role="banner"], .global-nav, #global-nav, #jobsearch, .yosegi-InlineWhatWhere, .jobs-search-box, [class*="jobs-search-box" i], [class*="global-search" i], [id*="keywordsearch" i], .search-reusables__filters-bar, [class*="filters-bar" i]'
        )
      ) {
        return true;
      }
      const footerEl = el.closest?.('footer, [role="contentinfo"]');
      if (
        footerEl &&
        !footerEl.closest?.(
          'dialog[open], dialog, [role="dialog"], [aria-modal="true"], .artdeco-modal, .modal, form'
        )
      ) {
        return true;
      }
      if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) {
        return true;
      }
    }

    // Only exclude unmistakable global job-board header search bars & job-alert widgets — NEVER exclude form searchable dropdowns ("Search city/school"), "Write a message", or "Cookie/Privacy Policy" checkboxes!
    if (!insideExplicitApplyForm) {
      const desc = getFieldDescriptor(el);
      if (
        /\b(job\s*title,\s*keywords|search\s+jobs\s+by|city,\s*state,\s*or\s*zip\s*code|job\s*alert|set\s*alert|create\s*alert|notify\s*me\s*of\s*new\s*jobs|join\s*our\s*talent\s*community|subscribe\s*to\s*(our\s*)?newsletter)\b/i.test(
          desc
        )
      ) {
        return true;
      }
    }
    return false;
  }

  function classifyFileInputPurpose(input) {
    const accept = (input.getAttribute('accept') || '').toLowerCase().trim();
    const ownLabel = getCleanFieldLabel(input).toLowerCase();
    const autoId = (
      input.getAttribute('data-automation-id') ||
      input.getAttribute('data-testid') ||
      ''
    ).toLowerCase();
    const box = input.closest(
      '.rcmFormSection, .field, .application-field, .form-group, fieldset, section, [class*="upload" i], [class*="attachment" i], [class*="document" i], [class*="photo" i], [class*="image" i], [class*="avatar" i]'
    );
    const boxHeading = (
      box?.querySelector(
        'legend, label, h2, h3, h4, .rcmFormSectionHeader, [class*="title" i], [class*="header" i], [class*="label" i]'
      )?.textContent || ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const modalBox = input.closest(
      '[role="dialog"], [aria-modal="true"], .modal, [class*="modal" i], [data-automation-id*="Modal" i], [data-automation-id*="autofill" i]'
    );
    const modalHeading = (
      modalBox?.querySelector(
        'h1, h2, h3, [data-automation-id*="header" i], [class*="modal-title" i], [class*="title" i]'
      )?.textContent || ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const localRoot = queryRootForElement(input);
    const groupTexts = [];
    let gAnc = input.parentElement;
    for (let d = 0; d < 7 && gAnc && gAnc !== document.body; d += 1, gAnc = gAnc.parentElement) {
      const gAuto = gAnc.getAttribute?.('data-automation-id') || '';
      if (gAuto) groupTexts.push(gAuto);
      const gAriaBy = gAnc.getAttribute?.('aria-labelledby') || '';
      if (gAriaBy) {
        groupTexts.push(gAriaBy);
        for (const idPart of gAriaBy.split(/\s+/)) {
          const refN =
            (typeof localRoot.getElementById === 'function' ? localRoot.getElementById(idPart) : null) ||
            document.getElementById(idPart);
          if (refN?.textContent) groupTexts.push(refN.textContent);
        }
      }
      if (gAnc.matches?.('[role="group"], .file-upload, .field-wrapper')) {
        const sibBtn = gAnc.querySelector?.('button[id*="resume" i], button[data-testid*="resume" i]');
        if (sibBtn) groupTexts.push(sibBtn.id || sibBtn.getAttribute('data-testid') || 'resume');
      }
    }
    const groupContext = groupTexts.join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const combined = `${getFieldDescriptor(input)} ${autoId} ${ownLabel} ${boxHeading} ${modalHeading} ${groupContext}`;

    const isExplicitResume = /\b(resume|cv|curriculum\s*vitae|autofill)|resumeattachments/i.test(
      `${ownLabel} ${input.name || ''} ${input.id || ''} ${autoId} ${boxHeading} ${modalHeading} ${groupContext}`
    );

    // 1. Check strict MIME / extension compatibility from accept="" (never upload Resume.pdf into image/* inputs!)
    if (accept) {
      const tokens = accept
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const allowsPdf = tokens.some(
        (t) =>
          t === '*/*' ||
          t === 'application/*' ||
          t === 'application/pdf' ||
          t === '.pdf' ||
          t.endsWith('/pdf')
      );
      if (!allowsPdf) {
        return 'incompatible_non_pdf';
      }
    }

    // 2. Check nearby helper text & labels for Profile Photo / Candidate Image / Video / Audio (even when accept="" is omitted, e.g. SAP!)
    const nearText = (
      input.closest('.field, .form-group, tr, li, [class*="upload" i], div')?.textContent || ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 380)
      .toLowerCase();

    if (
      !isExplicitResume &&
      (/\b(photo|photograph|profile\s*pic|picture|image|avatar|headshot|portrait|selfie|logo|banner|video|audio|voice\s*note)\b/i.test(
        combined
      ) ||
        (/\b(jpg|jpeg|png|gif|bmp|webp|heic)\b/.test(nearText) &&
          !/\b(pdf|doc|docx|rtf)\b/.test(nearText)))
    ) {
      return 'image_or_media';
    }

    // 3. Exclude non-resume document slots (Cover Letter, Certificates, Transcripts, IDs, Payslips, Additional Attachments)
    if (
      !isExplicitResume &&
      /\b(cover\s*letter|motivational?\s*letter|letter\s*of\s*motivation|transcript|marksheet|grade\s*sheet|certificate|certification|diploma|degree\s*copy|id\s*proof|identity|passport|visa|pan\s*card|aadhaar|driving\s*licen[cs]e|payslip|salary\s*slip|relieving|offer\s*letter|portfolio|work\s*sample|writing\s*sample|reference\s*letter|recommendation|additional\s*(file|document|attachment)s?|supporting\s*(file|document|attachment)s?|other\s*(file|document|attachment)s?|supplemental)\b/i.test(
        combined
      )
    ) {
      return 'other_document';
    }

    if (isExplicitResume) {
      return 'resume';
    }
    return 'generic_pdf_ok';
  }

  function attachResumePdfToFileInputs(profile, root = document, options = {}) {
    if (!profile?.resumeBase64) return { attachedCount: 0, requiredNonResumeLabel: '' };

    // On Naukri.com, the user's CV is already stored on their Naukri profile; hidden <input type="file"> nodes on the page/drawer must NEVER be auto-triggered unless Naukri's chatbot explicitly asks to upload a Resume/CV!
    if (
      window.location.hostname.toLowerCase().includes('naukri.com') &&
      !options.allowNaukriChatbotUpload
    ) {
      return { attachedCount: 0, requiredNonResumeLabel: '' };
    }

    // On LinkedIn Easy Apply, if a saved Resume card is already selected on the modal step, don't re-upload a duplicate file (prevents LinkedIn's 5-saved-resumes limit error!)
    if (window.location.hostname.toLowerCase().includes('linkedin.com')) {
      const preselectedLiResume = queryOneDeep(
        root,
        '.jobs-document-upload-redesign-card--selected, .jobs-document-upload-redesign-card__container input[type="radio"]:checked, [class*="jobs-document-upload" i] input[type="radio"]:checked'
      );
      if (preselectedLiResume) {
        return { attachedCount: 1, requiredNonResumeLabel: '' };
      }
    }

    const cleanB64 = profile.resumeBase64.includes(',')
      ? profile.resumeBase64.split(',')[1]
      : profile.resumeBase64;
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const file = new File([bytes], profile.resumeFileName || 'Resume.pdf', {
      type: 'application/pdf',
    });

    const allFileInputs = queryAllDeep(root, 'input[type="file"]:not([disabled])').filter(
      (inp) => !isNonApplicationChromeControl(inp)
    );

    let attachedCount = 0;
    let explicitResumeSlotSeen = false;
    let requiredNonResumeLabel = '';
    const genericCandidates = [];

    const attachToInput = (input) => {
      if (input.dataset.rolepilotAttached === '1' || (input.files && input.files.length > 0)) {
        attachedCount += 1;
        return true;
      }
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dataset.rolepilotAttached = '1';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        attachedCount += 1;
        return true;
      } catch {
        return false;
      }
    };

    for (const input of allFileInputs) {
      const purpose = classifyFileInputPurpose(input);
      if (purpose === 'resume') {
        explicitResumeSlotSeen = true;
        attachToInput(input);
      } else if (purpose === 'generic_pdf_ok') {
        genericCandidates.push(input);
      } else {
        // Never upload Resume.pdf into an image/photo/cover-letter/extra-document input!
        if (
          isFieldRequired(input) &&
          (!input.files || input.files.length === 0) &&
          !requiredNonResumeLabel
        ) {
          requiredNonResumeLabel =
            getCleanFieldLabel(input) ||
            (purpose === 'image_or_media' ? 'Mandatory Candidate Photo/Image' : 'Mandatory Document');
        }
      }
    }

    if (!explicitResumeSlotSeen && attachedCount === 0 && genericCandidates.length > 0) {
      const targetGeneric =
        genericCandidates.find((inp) => isFieldRequired(inp)) ||
        (allFileInputs.length === 1 ? genericCandidates[0] : null);
      if (targetGeneric) {
        attachToInput(targetGeneric);
      }
    }

    return { attachedCount, requiredNonResumeLabel };
  }

  function isModalContainerElement(el) {
    if (!el || el === document || el === document.body) return false;
    return Boolean(
      el.matches?.(
        'dialog[open], dialog, [role="dialog"], [aria-modal="true"], .jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], .artdeco-modal, .modal-dialog, .modal, [data-automation-id="applyModal"], .chatbot_DrawerContentWrapper, .ReactModal__Content'
      )
    );
  }

  function getActiveFormRoot() {
    const adapter = getActiveAdapter();

    // 1. Adapter-specific & explicit ATS application modals (including HTML5 <dialog open> and LinkedIn #interop-outlet.shadowRoot!)
    const modalSelectorList = [
      adapter?.modalSelectors || '',
      '.jobs-easy-apply-modal',
      '[data-test-modal-id="easy-apply-modal"]',
      '[data-automation-id="applyModal"]',
      '[class*="apply-modal" i]',
      '[class*="applyModal" i]',
      'dialog[open][aria-label*="apply" i]',
      '[role="dialog"][aria-label*="apply" i]',
      '[role="dialog"][aria-labelledby*="apply" i]',
      '[role="dialog"][aria-label*="resume" i]',
    ]
      .filter(Boolean)
      .join(', ');

    const explicitModals = queryAllDeep(document, modalSelectorList);
    for (const m of explicitModals) {
      if (!isElementVisible(m)) continue;
      if (typeof adapter?.isGenuineModal === 'function' && adapter.modalSelectors) {
        try {
          if (m.matches?.(adapter.modalSelectors) && !adapter.isGenuineModal(m)) {
            continue;
          }
        } catch {
          // ignore
        }
      }
      return m;
    }

    // 2. Generic dialog (HTML5 <dialog open>, Light DOM, or Shadow DOM) if it looks like an application step, Resume Upload modal, or multi-step wizard dialog
    const genericDialogs = queryAllDeep(
      document,
      'dialog[open], [role="dialog"], [aria-modal="true"], .modal-dialog, .modal'
    );
    for (const d of genericDialogs) {
      if (!isElementVisible(d) || isInsideNonApplicationSection(d)) continue;
      const hasFileUpload = queryAllDeep(d, 'input[type="file"]:not([disabled])').length > 0;
      const hasStepBtn =
        Boolean(
          queryOneDeep(
            d,
            '[data-easy-apply-next-button], button[aria-label*="Submit application" i], button[aria-label*="Review your application" i], button[aria-label*="Continue to next step" i]'
          )
        ) ||
        queryAllDeep(d, 'button').some((b) =>
          isElementVisible(b) &&
          /^(next|review|continue|submit\s+application)$/i.test(
            (b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim()
          )
        );
      if (countVisibleFormInputs(d) >= 2 || hasFileUpload || hasStepBtn) {
        return d;
      }
    }

    // 3. Dedicated ATS form root container (Greenhouse #application_form, Lever form#application-form, Workday applyFlowPage, SmartRecruiters oc-application-form, Workable)
    if (adapter?.formRootSelectors) {
      const roots = queryAllDeep(document, adapter.formRootSelectors);
      for (const r of roots) {
        if (!isElementVisible(r)) continue;
        if (countVisibleFormInputs(r) >= Math.max(1, adapter.minInputsForForm ?? 2)) {
          return r;
        }
      }
    }

    return document;
  }

  function countVisibleFormInputs(root = document) {
    const els = queryAllDeep(
      root,
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), textarea, select, [role="radiogroup"], [role="combobox"], [role="checkbox"], button[aria-haspopup="listbox"], [role="button"][aria-haspopup="listbox"], .select2-container'
    );
    let count = 0;
    for (const el of els) {
      if (isNonApplicationChromeControl(el)) continue;
      if (el.type === 'file' || isControlOrLabelVisible(el)) {
        count += 1;
      }
    }
    return count;
  }

  // ============================================================================
  // 4. Intelligent CTA Button Selection (14 ATS Form Skills + Shadow DOM + AI)
  // ============================================================================
  function isButtonDisabled(el) {
    if (!el) return true;
    if (el.disabled) return true;
    if (el.getAttribute('aria-disabled') === 'true') return true;
    if (/\b(disabled|is-disabled|artdeco-button--disabled)\b/i.test(el.className || '')) {
      return true;
    }
    return false;
  }

  function extractCleanButtonTexts(el) {
    if (!el) return [];
    const rawList = [
      el.innerText || '',
      el.value || '',
      el.getAttribute?.('aria-label') || '',
      el.textContent || '',
      el.getAttribute?.('title') || '',
    ];
    const out = [];
    for (const raw of rawList) {
      const cleaned = String(raw || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/^[→›»•\s]+|[→›»•\s]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned && !out.includes(cleaned)) {
        out.push(cleaned);
      }
    }
    return out;
  }

  function findDedicatedPortalApplyButton() {
    const host = window.location.hostname.toLowerCase();
    const path = window.location.pathname.toLowerCase();

    // 1. Naukri dedicated Apply & Company-Site Redirect buttons
    if (host.includes('naukri.com')) {
      const directApply = queryAllDeep(
        document,
        '#apply-button, .apply-button, button[id*="apply-button"]:not(#company-site-button)'
      ).find((el) => {
        if (!isElementVisible(el) || isButtonDisabled(el)) return false;
        const t = extractCleanButtonTexts(el).join(' ').toLowerCase();
        return !/\bcompany\s+(site|website)\b/.test(t);
      });
      if (directApply) return { el: directApply, kind: 'naukri_direct' };

      const companySiteBtn =
        queryAllDeep(
          document,
          '#company-site-button, .company-site-button, button[id*="company-site" i], button[class*="company-site" i], a[id*="company-site" i], a[class*="company-site" i]'
        ).find((el) => isElementVisible(el) && !isButtonDisabled(el)) ||
        queryAllDeep(document, 'button, a[href], [role="button"]').find((el) => {
          if (!isElementVisible(el) || isButtonDisabled(el)) return false;
          if (isInsideSecondaryJobListOrCard(el)) return false;
          return extractCleanButtonTexts(el).some((t) =>
            /^(apply\s+on\s+company\s+(site|website)|go\s+to\s+company\s+(site|website)|visit\s+company\s+(site|website))$/i.test(
              t.trim()
            )
          );
        });
      if (companySiteBtn) return { el: companySiteBtn, kind: 'external_redirect' };
    }

    // 2. Indeed job view page Apply buttons (do NOT run when already inside smartapply.indeed.com form!)
    if (
      host.includes('indeed.com') &&
      !host.startsWith('smartapply.') &&
      !host.includes('.apply.indeed.') &&
      !path.includes('/indeedapply/')
    ) {
      const indeedCandidates = queryAllDeep(
        document,
        '#indeedApplyButton, [data-testid="indeedApplyButton-testId"], button[id*="indeedApply" i], a[id*="indeedApply" i], .jobsearch-IndeedApplyButton-newDesign button, .jobsearch-IndeedApplyButton-newDesign a, span.indeed-apply-widget button, span.indeed-apply-widget a, button[aria-label*="Apply now" i], a[aria-label*="Apply on company site" i]'
      ).filter((el) => isElementVisible(el) && !isButtonDisabled(el));

      const picked =
        indeedCandidates[0] ||
        queryAllDeep(document, 'button, a[href], [role="button"]').find((el) => {
          if (!isElementVisible(el) || isButtonDisabled(el)) return false;
          if (isInsideSecondaryJobListOrCard(el)) return false;
          return extractCleanButtonTexts(el).some((t) =>
            /^(apply\s+now|apply\s+on\s+company\s+(site|website)|apply\s+externally)$/i.test(
              t.trim()
            )
          );
        });

      if (picked) {
        const txt = extractCleanButtonTexts(picked).join(' ').toLowerCase();
        const isExternal = txt.includes('company site') || picked.tagName === 'A';
        return { el: picked, kind: isExternal ? 'external_redirect' : 'indeed_apply' };
      }
    }

    // 3. LinkedIn Easy Apply or External Apply button (uses queryAllDeep -> first VISIBLE match across Light + Shadow DOM!)
    if (host.includes('linkedin.com')) {
      const liCandidates = queryAllDeep(
        document,
        'button.jobs-apply-button, a.jobs-apply-button, #jobs-apply-button-id, [data-view-name="job-apply-button"], [data-live-test-job-apply-button], .jobs-s-apply button, .jobs-s-apply a, .jobs-unified-top-card button.artdeco-button--primary, .jobs-unified-top-card a.artdeco-button--primary, .job-details-jobs-unified-top-card__container--two-pane button.artdeco-button--primary, .job-details-jobs-unified-top-card__container--two-pane a.artdeco-button--primary, button[aria-label*="Easy Apply" i], button[aria-label*="Apply to" i], a[aria-label*="Apply to" i]'
      ).filter((el) => {
        if (!isElementVisible(el) || isButtonDisabled(el)) return false;
        if (isModalContainerElement(el.closest?.('[role="dialog"], .artdeco-modal'))) return false;
        const t = extractCleanButtonTexts(el).join(' ').toLowerCase();
        return /\bapply\b/.test(t) && !/\b(applied|save|saved|filter)\b/.test(t);
      });

      if (liCandidates.length > 0) {
        const picked = liCandidates[0];
        const t = extractCleanButtonTexts(picked).join(' ').toLowerCase();
        const isEasyApply = t.includes('easy apply');
        return {
          el: picked,
          kind: isEasyApply ? 'linkedin_easy_apply' : 'external_redirect',
        };
      }
    }

    // 4. SAP Career Site Builder / SuccessFactors job description "Apply now" button
    if (
      (host.includes('sap.com') || host.includes('successfactors')) &&
      countVisibleFormInputs() < 3
    ) {
      const sapManualOpt = queryAllDeep(
        document,
        '#applyOption-top-manual, a[href*="/talentcommunity/apply/"], .applyDialogApplyButton, button[class*="applyButton" i], a[class*="applyButton" i]'
      ).find((el) => isElementVisible(el) && !isButtonDisabled(el));
      if (sapManualOpt) {
        return { el: sapManualOpt, kind: 'sap_apply' };
      }
    }

    return null;
  }

  function hasGenuineApplicationFormOnScreen() {
    const host = window.location.hostname.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    const adapter = getActiveAdapter();

    // 0. Open dedicated ATS application modal (including LinkedIn Easy Apply modal inside #interop-outlet.shadowRoot even on 0-input Resume/Review steps!)
    const activeRoot = getActiveFormRoot();
    if (activeRoot !== document && isModalContainerElement(activeRoot)) {
      return true;
    }

    // 1. Explicit ATS apply container with >= minInputs
    const inExplicitApplyContainer = Boolean(
      queryOneDeep(
        document,
        '[class*="ia-SmartApply" i], [class*="ia-BasePage" i], #application_form, #application-form, form[action*="apply" i], form[id*="apply" i], form[id*="application" i], form[data-ui="application-form"], oc-application-form, [data-automation-id="applyFlowPage"]'
      )
    );
    const genuineInputs = countVisibleFormInputs();
    const minRequired = Math.max(1, adapter?.minInputsForForm ?? 2);
    if (inExplicitApplyContainer && genuineInputs >= minRequired) {
      return true;
    }

    // 2. Explicit apply URL path (e.g. Ashby /application, Lever /apply, SmartApply, SAP /talentcommunity/apply/)
    if (
      (host.startsWith('smartapply.') ||
        /\/(apply|application|indeedapply)\b/i.test(path)) &&
      genuineInputs >= minRequired
    ) {
      return true;
    }

    // 3. Active Resume/CV file upload input outside any non-application widget
    const hasResumeUpload = queryAllDeep(document, 'input[type="file"]:not([disabled])').some(
      (inp) => {
        if (isNonApplicationChromeControl(inp)) return false;
        const purpose = classifyFileInputPurpose(inp);
        return purpose === 'resume' || (purpose === 'generic_pdf_ok' && genuineInputs >= 3);
      }
    );
    if (hasResumeUpload && genuineInputs >= 2) {
      return true;
    }

    // 4. Multi-field application form (>= 4 genuine non-alert fields)
    return genuineInputs >= 4;
  }

  const APPLY_WITH_RESUME_ACTION_REGEX =
    /\b(apply\s+(with|using)\s+(your\s+|my\s+|a\s+)?(resume|cv)|auto[\s-]*fill\s+(application\s+)?(with|from|using)?\s*(your\s+|my\s+)?(resume|cv)|prefill\s+(with|from)\s+(your\s+)?(resume|cv)|upload\s+(your\s+|my\s+|a\s+)?(resume|cv)(\s+to\s+apply|\s*(&|and)\s*apply|\s+first)?|parse\s+(my\s+|your\s+)?(resume|cv)|quick\s+apply\s+with\s+(resume|cv)|easy\s+apply\s+with\s+(resume|cv)|fast[\s-]*track\s+with\s+(resume|cv)|start\s+(application\s+)?with\s+(your\s+)?(resume|cv)|import\s+(profile\s+)?(from\s+)?(resume|cv)|fill\s+(form\s+|application\s+)?with\s+(resume|cv)|use\s+(my\s+|your\s+)?(resume|cv))\b/i;

  const APPLY_MANUALLY_FALLBACK_REGEX =
    /\b(apply\s+manually|fill\s+(out\s+|in\s+)?(form\s+)?manually|enter\s+(details\s+|info\s+)?manually|manual\s+application|continue\s+without\s+(resume|cv)|continue\s+to\s+application|proceed\s+to\s+application|start\s+manual\s+application)\b/i;

  const APPLY_POPUP_IGNORE_SOCIAL_REGEX =
    /\b(linkedin|seek|xing|facebook|google|apple|twitter|glassdoor|monster|dice|sign\s*in\s*with|log\s*in\s*with|cancel|close|dismiss|back|not\s*now|job\s*alert|create\s*alert|set\s*alert|notify\s*me|subscribe|refer|share|save\s*job)\b/i;

  function findApplyMethodChoiceAction(excludeEls = new Set(), scopeOnlyPopups = false) {
    const popupSelector =
      '[data-automation-id="applyModal"], [data-automation-id*="apply" i][role="dialog"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], ul.dropdown-menu, [class*="dropdown-menu" i], [class*="apply-options" i], [class*="applyOptions" i], [class*="apply-modal" i], [class*="applyModal" i], [class*="apply-popup" i], [class*="applyPopup" i], [class*="applyDialog" i], .artdeco-modal, .modal, [class*="modal" i], [class*="popup" i], [class*="popover" i], [class*="drawer" i]';

    const popupContainers = queryAllDeep(document, popupSelector).filter((c) => {
      if (!isElementVisible(c) || isInsideNonApplicationSection(c)) return false;
      if (c.matches?.('.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"]')) {
        return false;
      }
      const adapter = getActiveAdapter();
      if (
        adapter?.id === 'linkedin_easy_apply' &&
        typeof adapter.isGenuineModal === 'function' &&
        adapter.isGenuineModal(c)
      ) {
        return false;
      }
      return true;
    });

    // Don't treat a full multi-field application form (>= 3 text/select controls) as an "Apply Method Choice" popup
    const choicePopups = popupContainers.filter((c) => countVisibleFormInputs(c) <= 2);

    const scopes = [];
    for (const p of choicePopups) {
      scopes.push({ node: p, isPopup: true });
    }
    if (!scopeOnlyPopups && !hasGenuineApplicationFormOnScreen()) {
      scopes.push({ node: document, isPopup: false });
    }

    const candidates = [];
    const seen = new Set();

    for (const { node, isPopup } of scopes) {
      // Never treat a login / Google SSO popup as an "Apply Manually" apply-method popup!
      if (isPopup && findGoogleSsoButtonOnPage(node)) continue;

      const els = queryAllDeep(
        node,
        '[data-automation-id="autofillWithResume"], [data-automation-id="applyManually"], #applyOption-top-manual, #applyOption-bottom-manual, a[href*="/talentcommunity/apply/"], button, a[href], a[role="button"], [role="button"], [role="menuitem"], input[type="button"], label[for], label'
      );
      for (const el of els) {
        if (seen.has(el) || excludeEls.has(el)) continue;
        seen.add(el);
        if (el.tagName === 'LABEL') {
          const hasFileTarget =
            Boolean(el.querySelector('input[type="file"]')) ||
            Boolean(
              el.getAttribute('for') &&
                document.getElementById(el.getAttribute('for'))?.type === 'file'
            );
          if (!isPopup && !hasFileTarget) continue;
        }
        if (!isElementVisible(el) || isButtonDisabled(el)) continue;
        if (el.closest?.('nav, [role="navigation"]')) continue;
        if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) continue;
        if (isCompetingSsoBtn(el)) continue;

        const autoId = [
          el.getAttribute('data-automation-id') || '',
          el.getAttribute('data-testid') || '',
          el.id || '',
        ]
          .join(' ')
          .toLowerCase();

        const texts = extractCleanButtonTexts(el).filter((t) => t.length > 0 && t.length <= 95);
        const joined = texts.join(' ');
        if (!joined && !autoId) continue;
        if (APPLY_POPUP_IGNORE_SOCIAL_REGEX.test(joined)) continue;

        const isExplicitResumeAttr =
          /\b(autofillwithresume|applywithresume|apply[-_]?with[-_]?resume|autofill[-_]?resume)\b/i.test(
            autoId
          );
        const isResumeTextMatch = texts.some((t) => APPLY_WITH_RESUME_ACTION_REGEX.test(t));

        const isBareUploadPhraseOutsidePopup =
          !isPopup &&
          !isExplicitResumeAttr &&
          texts.every(
            (t) =>
              /^(upload\s+(your\s+|my\s+|a\s+)?(resume|cv))$/i.test(t) &&
              !queryOneDeep(document, '[data-automation-id="applyManually"]') &&
              !APPLY_MANUALLY_FALLBACK_REGEX.test((document.body?.innerText || '').slice(0, 4000))
          );

        if ((isExplicitResumeAttr || isResumeTextMatch) && !isBareUploadPhraseOutsidePopup) {
          candidates.push({
            el,
            kind: 'apply_with_resume',
            score: (isPopup ? 400 : 340) + (isExplicitResumeAttr ? 40 : 0),
            label: (texts[0] || 'Apply with Resume').slice(0, 48),
          });
          continue;
        }

        const isExplicitManualAttr =
          /\b(applymanually|applyoption-top-manual|applyoption-bottom-manual)\b/i.test(autoId) ||
          Boolean(el.matches?.('a[href*="/talentcommunity/apply/"]'));
        const isManualTextMatch = texts.some((t) => APPLY_MANUALLY_FALLBACK_REGEX.test(t));
        const isPopupGenericContinue =
          isPopup &&
          texts.some((t) =>
            /^(apply\s+now|continue\s+to\s+application|continue\s+applying|start\s+application|begin\s+application|continue|apply)$/i.test(
              t
            )
          );

        if (isExplicitManualAttr || isManualTextMatch || isPopupGenericContinue) {
          candidates.push({
            el,
            kind: 'apply_manually_fallback',
            score: isPopup ? (isExplicitManualAttr || isManualTextMatch ? 190 : 140) : 160,
            label: (texts[0] || 'Apply Manually').slice(0, 48),
          });
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  }

  function findInitialApplyTrigger(application = null) {
    // 0. If an "Apply with Resume" / "Autofill with Resume" popup or entry screen is already open, prioritize it FIRST!
    const resumeChoice = findApplyMethodChoiceAction(new Set(), false);
    if (resumeChoice?.kind === 'apply_with_resume') {
      return resumeChoice;
    }

    const dedicated = findDedicatedPortalApplyButton();
    if (dedicated) return dedicated;

    // Spatial + Semantic Main-Job Apply Scorer (picks the MAIN job's Apply button even when "Similar / Other Jobs" Apply buttons or bottom Job Alert forms exist!)
    const candidates = queryAllDeep(
      document,
      'a[href*="/apply"], a[href*="/application"], button, input[type="button"], a[role="button"], [role="button"], a[class*="btn" i], a[class*="button" i], a[class*="apply" i]'
    );
    const ignorePattern =
      /\b(sign in with|log in with|apply with linkedin|start apply with linkedin|refer a friend|share job|save job|saved|job alert|create alert|set alert|notify me|talent community|subscribe|newsletter|apply filters|clear filters|cancel|close|cookie)\b/i;
    const exactPrimaryApplyPattern =
      /^(apply|apply now|apply with resume|autofill with resume|apply manually|apply with indeed|continue applying|quick apply|1-click apply|one-click apply|easy apply|apply for this job|apply for this role|apply for this position|apply to this job|apply on company site|apply on company website|go to company site|go to company website|visit company site|visit company website|apply online|i'm interested|im interested|start application|begin application|submit resume|register and apply|login to apply)$/i;

    const genuineFormAlreadyOpen = hasGenuineApplicationFormOnScreen();
    const mainH1 = document.querySelector('h1');
    const h1Rect = mainH1?.getBoundingClientRect?.() || null;
    const h1DocTop = h1Rect ? h1Rect.top + window.scrollY : 200;
    const currentJobToken = extractUrlJobIdentifierToken(window.location.href);
    const targetRoleLower = String(application?.roleTitle || '').toLowerCase().trim();

    const scoredCandidates = [];

    for (const el of candidates) {
      if (!isElementVisible(el) || isButtonDisabled(el)) continue;
      if (el.closest?.('nav, footer, [role="navigation"], [role="contentinfo"]')) continue;
      if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) continue;
      if (isCompetingSsoBtn(el)) continue;
      if (el.tagName === 'BUTTON' && el.type === 'submit' && genuineFormAlreadyOpen) {
        continue;
      }

      const texts = extractCleanButtonTexts(el);
      let matchedText = '';
      let isExactMatch = false;

      for (const txt of texts) {
        if (!txt || txt.length > 75 || ignorePattern.test(txt)) continue;
        if (exactPrimaryApplyPattern.test(txt)) {
          matchedText = txt;
          isExactMatch = true;
          break;
        }
        if (
          /^(apply|easy apply|quick apply|continue applying|autofill with resume|go to company site)\b/i.test(
            txt
          ) &&
          txt.split(/\s+/).length <= 8
        ) {
          matchedText = txt;
          break;
        }
      }
      if (!matchedText) continue;

      const rect = el.getBoundingClientRect();
      const docTop = rect.top + window.scrollY;
      let score = isExactMatch ? 100 : 65;

      if (APPLY_WITH_RESUME_ACTION_REGEX.test(matchedText)) {
        score += 140;
      } else if (APPLY_MANUALLY_FALLBACK_REGEX.test(matchedText)) {
        score -= 25;
      }

      if (mainH1) {
        const heroBox = mainH1.closest(
          'header, section, article, [class*="header" i], [class*="hero" i], [class*="top-card" i], [class*="banner" i], [class*="title" i]'
        );
        if (heroBox && heroBox.contains(el)) {
          score += 95;
        }
        const distFromH1 = Math.abs(docTop - h1DocTop);
        if (distFromH1 <= 550) score += 75;
        else if (distFromH1 <= 1100) score += 35;
      }

      if (docTop < 850) score += 55;
      else if (docTop < 1600) score += 25;
      else if (docTop > 2800) score -= 45;

      if (el.tagName === 'A' && el.getAttribute('href')) {
        const rawHref = el.getAttribute('href') || '';
        const linkToken = extractUrlJobIdentifierToken(el.href);
        if (currentJobToken && linkToken && currentJobToken === linkToken) {
          score += 110;
        } else if (
          rawHref.startsWith('#app') ||
          el.href.startsWith(window.location.href.split('?')[0].replace(/\/+$/, '') + '/')
        ) {
          score += 85;
        }
      }

      if (
        targetRoleLower &&
        texts.some((t) => t.toLowerCase().includes(targetRoleLower.slice(0, 24)))
      ) {
        score += 60;
      }

      const cls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
      if (/\b(primary|cta|apply[-_]?btn|applyButton|hero)\b/i.test(cls)) {
        score += 30;
      }

      scoredCandidates.push({ el, score, docTop, matchedText });
    }

    if (scoredCandidates.length === 0) return null;

    scoredCandidates.sort((a, b) => b.score - a.score || a.docTop - b.docTop);
    const best = scoredCandidates[0];
    const isExtRedirect = /\bcompany\s+(site|website)\b/i.test(best.matchedText || '');
    return { el: best.el, kind: isExtRedirect ? 'external_redirect' : 'generic_apply' };
  }

  function findFormActionButtons(root = document, options = {}) {
    const { hasFormControls = true } = options;
    const adapter = getActiveAdapter();
    const isModalRoot = root && root !== document && isModalContainerElement(root);

    // STRICT MODAL SCOPING: When an application modal is open (e.g. LinkedIn Easy Apply), NEVER fall back to `document` behind the modal!
    const scopes =
      root && root !== document ? (isModalRoot ? [root] : [root, document]) : [document];

    const submitExactBaseRegex =
      /^(submit|submit now|submit form|submit details|submit application|submit my application|submit candidacy|submit your application|submit resume|submit cv|submit profile|send application|send my application|send your application|send resume|finish|finish application|complete application|confirm and submit|confirm & submit|confirm application|apply with indeed)$/i;
    const bareApplySubmitRegex = /^(apply|apply now|quick apply)$/i;
    const submitPhraseRegex =
      /\b(submit\s+(my\s+|your\s+)?(application|candidacy|resume|cv|profile)|send\s+(my\s+|your\s+)?(application|candidacy|resume|cv)|complete\s+(my\s+|your\s+)?application|confirm\s+(&|and)\s+submit|finish\s+(&|and)\s+submit|apply\s+with\s+indeed)\b/i;

    const nextExactRegex =
      /^(next|next step|continue|continue applying|continue to next step|continue to application|proceed to application|start application|begin application|upload & continue|upload and continue|parse & continue|confirm & continue|review|review your application|review my application|review application|save and continue|save & continue|save and next|proceed|proceed to review)$/i;
    const nextPhraseRegex =
      /\b(continue\s+to\s+(next|review|application)|proceed\s+to\s+(next|review|application)|upload\s+(&|and)\s+continue|parse\s+(&|and)\s+continue|review\s+(your\s+|my\s+)?application|save\s+(&|and)\s+continue|next\s+step)\b/i;

    const ignoreRegex =
      /\b(cancel|back|previous|discard|dismiss|close|refer|share|save job|saved|job alert|create alert|set alert|notify me|subscribe|newsletter|apply filters|clear|search|cookie|sign in with|continue with google|sign in|log in|apply with linkedin|edit\b)\b/i;

    const allowBareApplyAsSubmit =
      Boolean(hasFormControls) &&
      !isModalRoot &&
      adapter?.id !== 'linkedin_easy_apply' &&
      !window.location.hostname.toLowerCase().includes('linkedin.com');

    const matchesSubmitText = (texts) =>
      texts.some(
        (t) =>
          submitExactBaseRegex.test(t) ||
          submitPhraseRegex.test(t) ||
          (allowBareApplyAsSubmit && bareApplySubmitRegex.test(t))
      );

    const matchesNextText = (texts) =>
      texts.some((t) => nextExactRegex.test(t) || nextPhraseRegex.test(t));

    let disabledSubmitBtn = null;

    for (const scope of scopes) {
      let submitBtn = null;
      let nextBtn = null;

      // 1. Check dedicated ATS Adapter Submit & Next selectors first (via Shadow-DOM-aware queryAllDeep!)
      const explicitSelector = [
        adapter?.submitButtonSelectors || '',
        adapter?.nextButtonSelectors || '',
        'button[data-testid*="submit" i]',
        'button.ia-continueButton',
        'button[data-testid="continue-button"]',
        'button[aria-label*="Submit application" i]',
        'button[aria-label*="Continue to next step" i]',
        'button[aria-label*="Review your application" i]',
        'button[data-easy-apply-next-button]',
        'button[data-live-test-easy-apply-next-button]',
        'button[data-live-test-easy-apply-review-button]',
        'button[data-live-test-easy-apply-submit-button]',
        'button[data-automation-id="bottom-navigation-next-button"]',
        'button#anchor_apply',
        'input#anchor_apply',
        'a.rcmSaveButton',
      ]
        .filter(Boolean)
        .join(', ');

      const explicitButtons = queryAllDeep(scope, explicitSelector).filter(
        (b) =>
          isElementVisible(b) &&
          !isInsideNonApplicationSection(b) &&
          !isInsideSecondaryJobListOrCard(b) &&
          !isCompetingSsoBtn(b)
      );

      for (const btn of explicitButtons) {
        const texts = extractCleanButtonTexts(btn);
        const joined = texts.join(' ');
        if (ignoreRegex.test(joined)) continue;

        // Classify dual-purpose primary buttons (LinkedIn footer primary button, Workday bottom-navigation-next-button) by text/aria-label first!
        const textSaysNext = matchesNextText(texts);
        const textSaysSubmit = matchesSubmitText(texts);
        const isUnambiguousSubmitSelector = Boolean(
          btn.matches?.(
            'button[aria-label*="Submit application" i], button[data-live-test-easy-apply-submit-button], button[data-testid*="submit" i], #submit_app, button#btn-submit, button[data-test="footer-submit"], button[data-ui="application-form-submit"], button#anchor_apply, input#anchor_apply, a.rcmSaveButton'
          )
        );
        const isUnambiguousNextSelector = Boolean(
          btn.matches?.(
            '.ia-continueButton, [data-testid="continue-button"], [data-easy-apply-next-button], [data-live-test-easy-apply-next-button], [data-live-test-easy-apply-review-button], button[aria-label*="Continue to next step" i], button[aria-label*="Review your application" i], button[data-test="footer-next"]'
          )
        );

        const looksLikeSubmit =
          textSaysSubmit || (!textSaysNext && isUnambiguousSubmitSelector);
        const looksLikeNext =
          textSaysNext ||
          (!textSaysSubmit &&
            (isUnambiguousNextSelector ||
              Boolean(btn.matches?.('[data-automation-id="bottom-navigation-next-button"]'))));

        if (isButtonDisabled(btn)) {
          if (looksLikeSubmit && !disabledSubmitBtn) disabledSubmitBtn = btn;
          continue;
        }
        if (looksLikeSubmit && !submitBtn) {
          submitBtn = btn;
        } else if (looksLikeNext && !nextBtn) {
          nextBtn = btn;
        }
      }

      // 2. Scan all interactive buttons/links in scope (allowing modal/form <footer> action bars while excluding site-wide page footers!)
      const buttons = queryAllDeep(
        scope,
        'button, input[type="submit"], input[type="button"], a[role="button"], [role="button"], a.btn, a[class*="button" i]'
      ).filter(
        (b) =>
          isElementVisible(b) &&
          !isInsideNonApplicationSection(b) &&
          !isInsideSecondaryJobListOrCard(b) &&
          !isCompetingSsoBtn(b)
      );

      for (const btn of buttons) {
        if (btn.closest?.('nav, [role="navigation"]')) continue;
        const footerAncestor = btn.closest?.('footer, [role="contentinfo"]');
        if (
          footerAncestor &&
          !footerAncestor.closest?.(
            'dialog[open], dialog, [role="dialog"], [aria-modal="true"], .jobs-easy-apply-modal, .artdeco-modal, .modal, .modal-dialog, form'
          )
        ) {
          continue;
        }

        const texts = extractCleanButtonTexts(btn).filter((t) => t.length <= 110);
        if (texts.length === 0) continue;
        if (texts.some((t) => ignoreRegex.test(t))) continue;

        const isSubmitMatch = matchesSubmitText(texts);
        const isNextMatch =
          matchesNextText(texts) ||
          Boolean(
            btn.matches?.(
              'button[aria-label*="Continue to next step" i], button[aria-label*="Review your application" i], button[data-automation-id*="bottom-navigation-next"]'
            )
          );

        if (isButtonDisabled(btn)) {
          if (isSubmitMatch && !disabledSubmitBtn) disabledSubmitBtn = btn;
          continue;
        }

        if (!submitBtn && isSubmitMatch) {
          submitBtn = btn;
        } else if (!nextBtn && isNextMatch) {
          nextBtn = btn;
        }
      }

      // 3. Fallback to enabled button[type="submit"] / input[type="submit"] ONLY when genuine form controls exist
      if (!submitBtn && hasFormControls) {
        const fallbackSubmits = queryAllDeep(
          scope,
          'button[type="submit"], input[type="submit"]'
        ).filter(
          (b) => isElementVisible(b) && !isNonApplicationChromeControl(b) && !isCompetingSsoBtn(b)
        );

        for (const fb of fallbackSubmits) {
          const texts = extractCleanButtonTexts(fb);
          if (texts.some((t) => ignoreRegex.test(t))) continue;
          if (!allowBareApplyAsSubmit && texts.some((t) => bareApplySubmitRegex.test(t))) {
            continue;
          }
          if (isButtonDisabled(fb)) {
            if (!disabledSubmitBtn) disabledSubmitBtn = fb;
            continue;
          }
          if (matchesNextText(texts)) {
            nextBtn = nextBtn || fb;
          } else {
            submitBtn = fb;
            break;
          }
        }
      }

      if (submitBtn || nextBtn) {
        return { submitBtn, nextBtn, disabledSubmitBtn };
      }
    }

    return { submitBtn: null, nextBtn: null, disabledSubmitBtn };
  }

  async function askAiForActionOrVerification(
    mode,
    application,
    root = document,
    beforeUrl = '',
    taggedFieldMap = null
  ) {
    try {
      const snap = snapshotPageForAi(root, beforeUrl, taggedFieldMap);
      const resp = await chrome.runtime.sendMessage({
        type: 'CONTENT_ANALYZE_PAGE_STATE',
        payload: {
          mode,
          company: application?.company || '',
          roleTitle: application?.roleTitle || '',
          ...snap.payload,
        },
      });
      if (!resp?.ok || !resp?.analysis) return null;
      return {
        analysis: resp.analysis,
        buttonMap: snap.buttonMap,
      };
    } catch {
      return null;
    }
  }

  async function convertJobToEmailOutreach(application, recruiterEmail, emailInstructions = '') {
    showBanner(
      `Portal requested email apply (${recruiterEmail}) — drafting tailored email + Resume PDF in RolePilot Outreach...`,
      'green'
    );
    const resp = await chrome.runtime.sendMessage({
      type: 'CONTENT_CONVERT_TO_EMAIL',
      payload: {
        applicationId: application?.id || '',
        recruiterEmail,
        emailInstructions,
        company: application?.company || '',
        roleTitle: application?.roleTitle || '',
        jobUrl: window.location.href,
      },
    });
    const note =
      resp?.data?.notes ||
      `Portal requested email apply (${recruiterEmail}) — tailored email + Resume PDF ready in Outreach tab.`;
    showBanner(note, 'green');
    return {
      status: 'email_draft_ready',
      notes: note,
      closeTab: true,
    };
  }

  // ============================================================================
  // 5. Form Filling (Deterministic + All Radio/Consent/Combobox + Gemini PDF Resolver)
  // ============================================================================
  function inferIndianStateFromCity(rawCity = '') {
    const c = String(rawCity || '').toLowerCase();
    if (!c) return '';
    const table = [
      [/bengaluru|bangalore|mysuru|mysore|mangalore|mangaluru/, 'Karnataka'],
      [/hyderabad|secunderabad|warangal/, 'Telangana'],
      [/pune|mumbai|bombay|nagpur|thane|navi mumbai|nashik/, 'Maharashtra'],
      [/chennai|madras|coimbatore|madurai/, 'Tamil Nadu'],
      [/gurugram|gurgaon|faridabad|panchkula/, 'Haryana'],
      [/noida|ghaziabad|lucknow|kanpur|greater noida/, 'Uttar Pradesh'],
      [/new delhi|\bdelhi\b/, 'Delhi'],
      [/kolkata|calcutta/, 'West Bengal'],
      [/ahmedabad|gandhinagar|surat|vadodara/, 'Gujarat'],
      [/jaipur|udaipur|jodhpur/, 'Rajasthan'],
      [/kochi|cochin|thiruvananthapuram|trivandrum|kozhikode/, 'Kerala'],
      [/bhubaneswar|cuttack/, 'Odisha'],
      [/indore|bhopal/, 'Madhya Pradesh'],
      [/chandigarh/, 'Chandigarh'],
      [/visakhapatnam|vizag|vijayawada/, 'Andhra Pradesh'],
      [/patna/, 'Bihar'],
    ];
    for (const [re, state] of table) {
      if (re.test(c)) return state;
    }
    return '';
  }

  function isCountryOfResidenceLabel(label = '') {
    const l = String(label || '').toLowerCase();
    if (/citizenship|nationality|passport|birth|born|visa|authori[sz]ed|sponsor/.test(l)) return false;
    return /\b(country\s+of\s+(current\s+)?residen(ce|cy)|current(ly)?\s+(residing\s+)?country|country\s+(you\s+)?(currently\s+)?(live|reside|residing|based)|residing\s+country|country\s+of\s+living|home\s+country|country\s*\/\s*region|^country\s*\*?$|^country\s+\(|^select\s+(your\s+)?country\b|location\s*[-–:]?\s*country)\b/.test(
      l.trim()
    );
  }

  function inferHomeCountryClient(profile = {}) {
    const city = extractCurrentLocationFromResumeClient(profile);
    const blob = `${city} ${String(profile?.resumeText || '').slice(0, 1800)}`;
    if (
      inferIndianStateFromCity(city) ||
      /\b(bengaluru|bangalore|hyderabad|pune|mumbai|gurugram|gurgaon|noida|delhi|chennai|kolkata|ahmedabad|kochi|cochin|jaipur|indore|chandigarh|coimbatore|india)\b/i.test(blob) ||
      /^\+?91\b/.test(String(profile?.phone || '').trim())
    ) {
      return 'India';
    }
    return '';
  }

  function detectEmployerApplicationCap() {
    const capRe =
      /(reached\s+the\s+maximum\s+number\s+of\s+(job\s+)?applications|limit\s+of\s+\d+\s+active\s+(job\s+)?applications|maximum\s+(number\s+of\s+)?active\s+applications|application\s+limit\s+(has\s+been\s+)?reached|you\s+can\s+only\s+have\s+\d+\s+active\s+applications)/i;
    const probes = [];
    for (const d of Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')).slice(0, 6)) {
      if (isElementVisible(d)) probes.push(d.innerText || d.textContent || '');
    }
    probes.push((document.body?.innerText || '').slice(0, 6000));
    for (const raw of probes) {
      const text = String(raw || '').replace(/\s+/g, ' ').trim();
      const m = text.match(capRe);
      if (m) {
        const start = Math.max(0, m.index - 60);
        const host = window.location.hostname.toLowerCase().replace(/^www\./, '');
        const hostParts = host.split('.');
        const token =
          /amazon/.test(host) ? 'amazon' : (hostParts.length >= 2 ? hostParts[hostParts.length - 2] : host);
        return { message: text.slice(start, start + 220), token };
      }
    }
    return null;
  }

  function buildEmployerCapResult(cap) {
    const note = `Skipped (employer application limit reached — withdraw older applications on this portal): ${cap.message}`.slice(0, 500);
    try {
      recordFlightEvent('phase_b', 'employer_application_cap', { token: cap.token });
    } catch {
      // ignore
    }
    showBanner(note, 'amber');
    return {
      status: 'skipped_portal_limit',
      notes: note,
      closeTab: true,
      capEmployerToken: cap.token,
    };
  }

  function extractCurrentLocationFromResumeClient(profile) {
    const cityRegex =
      /\b(Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Gurugram|Gurgaon|Noida|New\s+Delhi|Delhi\s+NCR|Delhi|Chennai|Kolkata|Ahmedabad|Kochi|Cochin|Jaipur|Indore|Chandigarh|Coimbatore|Thiruvananthapuram|Bhubaneswar|Mysuru|Mysore|Nagpur|Vadodara|Surat|Lucknow|San\s+Francisco|New\s+York|Seattle|Austin|Boston|Chicago|Los\s+Angeles|London|Singapore|Dubai|Toronto|Vancouver|Berlin|Amsterdam|Dublin|Sydney|Melbourne)\b/i;
    const rawText = String(profile?.resumeText || '').trim();
    if (rawText) {
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const headerText = lines.slice(0, 16).join(' • ');
      const headerHit = headerText.match(cityRegex);
      if (headerHit) return headerHit[1].replace(/\s+/g, ' ').trim();

      for (let i = 0; i < Math.min(lines.length, 90); i += 1) {
        if (/\b(present|current|till\s*date|now)\b/i.test(lines[i])) {
          const block = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(' ');
          const expHit = block.match(cityRegex);
          if (expHit) return expHit[1].replace(/\s+/g, ' ').trim();
        }
      }
    }
    const allowed = Array.isArray(profile?.allowedLocations) ? profile.allowedLocations : [];
    const firstNonRemote = allowed
      .map((x) => String(x || '').trim())
      .find((x) => x && !/^remote$/i.test(x));
    return firstNonRemote || '';
  }

  function deterministicExactValue(el, desc, profile) {
    const customAnswers = profile.customAnswers || {};
    const rawLabel = getCleanFieldLabel(el);
    const savedDirect = lookupSavedAnswer(rawLabel, customAnswers);
    if (savedDirect !== null) return savedDirect;

    // Never shortcut open-ended textareas with a canned 1-liner — let Gemini write a tailored resume pitch!
    if (el.tagName === 'TEXTAREA') return null;

    const cleanLabel = rawLabel
      .toLowerCase()
      .replace(/\*/g, '')
      .replace(/\([^)]*required[^)]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const fullName = String(profile.fullName || '').trim();
    const nameParts = fullName ? fullName.split(/\s+/) : [];
    const firstName = nameParts[0] || '';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : firstName;
    const isNumericInput =
      el.type === 'number' ||
      /\b(in lakhs|in lacs|in years|in days|numeric|digits only|number only)\b/.test(desc);

    if (/\b(first[\s_-]*name|given[\s_-]*name|forename)\b/.test(desc) && firstName) {
      return firstName;
    }
    if (/\b(last[\s_-]*name|surname|family[\s_-]*name)\b/.test(desc) && lastName) {
      return lastName;
    }
    if (
      fullName &&
      !/\b(company|employer|organization|organisation|school|college|university|institute|reference|referee|manager|supervisor|emergency|father|mother|spouse|middle|preferred|nick)\b/.test(
        cleanLabel || desc
      ) &&
      (/\b(full[\s_-]*name|your name|candidate name|applicant name|legal name|complete name)\b/.test(
        desc
      ) ||
        /^(name|full name|legal name|candidate name|applicant name|your name)$/.test(cleanLabel))
    ) {
      return fullName;
    }
    if (/\bemail\b/.test(desc) && profile.email) return profile.email;
    if (
      /\b(phone|mobile|contact number|telephone)\b/.test(desc) &&
      !/\b(extension|ext\.?|device\s*type|phone\s*type|country\s*(phone\s*)?code|dial\s*code)\b/i.test(
        `${cleanLabel} ${el.name || ''} ${el.id || ''}`
      ) &&
      profile.phone
    ) {
      return profile.phone;
    }
    if (/\blinkedin\b/.test(desc) && profile.linkedinUrl) {
      return normalizeLinkedInUrlClient(profile.linkedinUrl);
    }
    if (/\bgithub\b/.test(desc) && profile.githubUrl) return profile.githubUrl;
    if (/\b(portfolio|personal website|website url|personal site|blog url)\b/.test(desc)) {
      const site = profile.portfolioUrl || profile.githubUrl || '';
      if (site) return site;
    }
    if (
      /\b(current ctc|current salary|present ctc|current annual compensation)\b/.test(desc) &&
      profile.currentCtcLpa !== undefined &&
      profile.currentCtcLpa !== null &&
      String(profile.currentCtcLpa) !== ''
    ) {
      return isNumericInput ? String(profile.currentCtcLpa) : `${profile.currentCtcLpa} LPA`;
    }
    if (
      /\b(expected ctc|expected salary|desired salary|desired compensation)\b/.test(desc) &&
      profile.minExpectedCtcLpa !== undefined &&
      profile.minExpectedCtcLpa !== null &&
      String(profile.minExpectedCtcLpa) !== ''
    ) {
      return isNumericInput
        ? String(profile.minExpectedCtcLpa)
        : `${profile.minExpectedCtcLpa} LPA`;
    }
    if (
      /\bnotice[\s_-]*period\b/.test(desc) &&
      profile.noticePeriodDays !== undefined &&
      profile.noticePeriodDays !== null
    ) {
      return isNumericInput
        ? String(profile.noticePeriodDays)
        : `${profile.noticePeriodDays} days`;
    }
    if (
      /\b(years of experience|total experience|overall experience)\b/.test(desc) &&
      !/\b(with|in)\s+[a-z0-9+#.]{2,}/i.test(cleanLabel) &&
      profile.yearsOfExperience !== undefined &&
      profile.yearsOfExperience !== null
    ) {
      return String(profile.yearsOfExperience);
    }

    // Location preference: give priority to Current Resume Location + Remote when available
    const resumeCity = extractCurrentLocationFromResumeClient(profile);
    const locProbe = `${cleanLabel} ${desc}`;
    if (
      !/\b(country|state|province|zip|postal|pin\s*code|street|address\s*line|office\s*address|employer|company|college|university|school)\b/i.test(
        locProbe
      )
    ) {
      if (
        /\b(preferred\s*(work\s*)?(location|city|cities)|desired\s*(work\s*)?(location|city|cities)|location\s*preference|work\s*location\s*preference)\b/i.test(
          locProbe
        )
      ) {
        return resumeCity ? `${resumeCity}, Remote` : 'Remote';
      }
      if (
        /\b(current\s*(location|city|residence)|present\s*(location|city)|city\s*of\s*residence|residing\s*city)\b/i.test(
          locProbe
        ) ||
        /^(location|city|city\s*\/\s*location|work\s*location)$/i.test(cleanLabel)
      ) {
        if (resumeCity) {
          const isCityLookupInput = Boolean(
            el.getAttribute('aria-autocomplete') ||
              el.getAttribute('list') ||
              /\b(current|present|residing|city)\b/i.test(cleanLabel) ||
              /\b(city,\s*state|search\s*city|enter\s*city)\b/i.test(el.placeholder || '')
          );
          return isCityLookupInput ? resumeCity : `${resumeCity}, Remote`;
        }
      }
    }

    return null;
  }

  function extractRadioGroupQuestionLabel(container, optionTexts = [], fallbackEl = null) {
    const optSet = new Set(optionTexts.map((t) => t.toLowerCase().trim()));
    if (container) {
      const ariaLabelledBy = container.getAttribute('aria-labelledby');
      if (ariaLabelledBy) {
        const txt = ariaLabelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent || '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (txt && !optSet.has(txt.toLowerCase())) return txt.slice(0, 240);
      }
      const ariaLabel = (container.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      if (ariaLabel && !optSet.has(ariaLabel.toLowerCase())) return ariaLabel.slice(0, 240);

      const candidates = container.querySelectorAll(
        'legend, [class*="question" i], [class*="prompt" i], .application-label, .label, label:not(:has(input)), p, h3, h4, span[class*="label" i]'
      );
      for (const node of candidates) {
        if (node.querySelector('input[type="radio"], [role="radio"]')) continue;
        const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 3 && !optSet.has(txt.toLowerCase())) {
          return txt.slice(0, 240);
        }
      }

      // Check immediate preceding sibling heading/label if container only wraps the options
      const prev = container.previousElementSibling;
      if (prev && /^(LABEL|LEGEND|P|DIV|SPAN|H3|H4)$/.test(prev.tagName)) {
        const prevTxt = (prev.textContent || '').replace(/\s+/g, ' ').trim();
        if (prevTxt.length >= 3 && prevTxt.length <= 240 && !optSet.has(prevTxt.toLowerCase())) {
          return prevTxt;
        }
      }
    }
    const fb = fallbackEl ? getCleanFieldLabel(fallbackEl) : '';
    if (fb && !optSet.has(fb.toLowerCase())) return fb;
    return optionTexts.join(' / ').slice(0, 200);
  }

  async function applyTaggedControlFix(entry, fixedValue) {
    if (!entry || fixedValue === undefined || fixedValue === null || String(fixedValue).trim() === '') {
      return false;
    }
    recordFlightEvent('repair', 'applying_field_fix', {
      label: String(entry.label || '').slice(0, 70),
      kind: entry.kind || 'text',
    });
    if (entry.kind === 'radio' && Array.isArray(entry.optionMap)) {
      return selectRadioGroupOption(entry.optionMap, fixedValue);
    }
    if (entry.kind === 'checkbox' && entry.el) {
      const shouldCheck = !/^(false|no|0|unchecked)$/i.test(String(fixedValue).trim());
      return applyCheckboxOrYesNoAnswer(entry.el, shouldCheck, entry.label || '');
    }
    if (entry.kind === 'combobox' && entry.el) {
      return selectCustomComboboxOption(entry.el, fixedValue, entry.label || '');
    }
    if (entry.kind === 'listbox_button' && entry.el) {
      return selectListboxButtonOption(entry.el, fixedValue, entry.label || '');
    }
    if (entry.el) {
      const ok = await setTrustedInputValue(entry.el, fixedValue, entry.label || '', true);
      if (ok && shouldCheckTypeahead(entry.el, entry.label || '')) {
        await tryClickTypeaheadSuggestion(entry.el, fixedValue, entry.label || '');
      }
      return ok;
    }
    return false;
  }

  async function resolveFieldsWithGeminiRetry(payload) {
    let lastResp = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const resp = await chrome.runtime.sendMessage(payload);
        lastResp = resp;
        if (resp?.ok && Array.isArray(resp.resolved)) {
          return { ok: true, resolved: resp.resolved };
        }
      } catch (err) {
        lastResp = { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
      if (attempt === 0) {
        await sleep(1200);
      }
    }
    return {
      ok: false,
      resolved: [],
      error: lastResp?.error || 'Gemini field resolver unavailable',
    };
  }

  async function fillAndValidateVisibleForm(
    profile,
    application,
    passDepth = 0,
    alreadyFilledSet = null
  ) {
    const root = getActiveFormRoot();
    const sessionFilledEls = alreadyFilledSet || new Set();
    const { attachedCount, requiredNonResumeLabel } =
      passDepth === 0
        ? attachResumePdfToFileInputs(profile, root)
        : { attachedCount: 0, requiredNonResumeLabel: '' };
    let filledCount = 0;
    let changedDropdownOrRadio = false;
    const hostLower = window.location.hostname.toLowerCase();

    // On Indeed SmartApply or LinkedIn Easy Apply resume step, if a saved resume card/radio exists and none is selected yet, select it
    if (hostLower.includes('indeed.com') || hostLower.includes('linkedin.com')) {
      const resumeRadios = queryAllDeep(
        root,
        'input[type="radio"][name*="resume" i]:not([disabled]), [data-testid*="ResumeSelection" i] input[type="radio"]:not([disabled]), .jobs-document-upload-redesign-card__container input[type="radio"]:not([disabled])'
      );
      if (resumeRadios.length > 0 && !resumeRadios.some((r) => r.checked)) {
        const lbl = findAssociatedLabelElement(resumeRadios[0]);
        dispatchHumanClick(lbl && isElementVisible(lbl) ? lbl : resumeRadios[0]);
        filledCount += 1;
        await humanPause(140, 280);
      }
    }

    const taggedFieldMap = new Map();
    const unresolvedItems = [];
    const handledElements = new Set();
    let fieldSeq = 0;

    // ------------------------------------------------------------------------
    // A. Custom Comboboxes / React-Select / Eightfold Octuple / AntD Dropdowns
    // ------------------------------------------------------------------------
    const comboboxEls = queryAllDeep(
      root,
      'input[role="combobox"]:not([disabled]), [role="combobox"]:not(input):not([aria-disabled="true"]), .ant-select input:not([type="hidden"]):not([disabled]), .rc-select input:not([type="hidden"]):not([disabled]), input[class*="selection-search-input" i]:not([disabled]), [data-automation-id="multiSelectContainer"] input:not([type="hidden"]):not([disabled])'
    ).filter(
      (el) =>
        !isNonApplicationChromeControl(el) &&
        (isElementVisible(el) ||
          isElementVisible(
            el.closest?.(
              '.ant-select, .rc-select, .select__control, [data-automation-id="multiSelectContainer"], [class*="select" i]'
            )
          ))
    );

    for (const combo of comboboxEls) {
      if (handledElements.has(combo)) continue;
      handledElements.add(combo);
      for (const innerInput of queryAllDeep(combo, 'input')) {
        handledElements.add(innerInput);
      }
      const comboWrapper = combo.closest?.(
        '[role="combobox"], .ant-select, .rc-select, .select__control, [data-automation-id="multiSelectContainer"], [class*="select-selector" i]'
      );
      if (comboWrapper) {
        handledElements.add(comboWrapper);
        for (const sibInput of queryAllDeep(comboWrapper, 'input')) {
          handledElements.add(sibInput);
        }
      }

      const existingComboVal = readComboboxCurrentDisplayValue(combo);

      fieldSeq += 1;
      const fieldId = `combo_${fieldSeq}`;
      const label = getCleanFieldLabel(combo) || fieldId;
      const required = isFieldRequired(combo);

      // Never re-open or toggle a multi-select combobox already filled in an earlier passDepth of the same step!
      if (
        sessionFilledEls.has(combo) ||
        (comboWrapper && sessionFilledEls.has(comboWrapper)) ||
        (existingComboVal && !isSelectPlaceholderText(existingComboVal)) ||
        (isWorkdayMultiSelectInput(combo) && !required && /\bskills\b/i.test(`${combo.id || ''} ${label}`))
      ) {
        taggedFieldMap.set(fieldId, {
          el: combo,
          kind: 'combobox',
          label,
          required,
          options: [],
        });
        continue;
      }

      const savedCombo = lookupSavedAnswer(label, profile.customAnswers);
      if (savedCombo !== null && (await selectCustomComboboxOption(combo, savedCombo, label))) {
        sessionFilledEls.add(combo);
        if (comboWrapper) sessionFilledEls.add(comboWrapper);
        filledCount += 1;
        changedDropdownOrRadio = true;
        taggedFieldMap.set(fieldId, { el: combo, kind: 'combobox', label, required, options: [] });
        await humanPause(140, 300);
        continue;
      }

      const options = comboboxEls.length <= 40 ? await readComboboxOptionsPreview(combo) : [];
      taggedFieldMap.set(fieldId, {
        el: combo,
        kind: 'combobox',
        label,
        required,
        options,
      });

      if (isConsentOrAgreementQuestion(label)) {
        const affirm = pickAffirmativeOption(options) || 'Yes';
        if (await selectCustomComboboxOption(combo, affirm, label)) {
          sessionFilledEls.add(combo);
          if (comboWrapper) sessionFilledEls.add(comboWrapper);
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(140, 300);
          continue;
        }
      }

      // Deterministic combobox shortcuts: Workday referral source, Country of Residence, State (N/A or Indian state)
      let detComboTarget = '';
      if (isWorkdayMultiSelectInput(combo) && /\b(how\s+did\s+you\s+hear|referral\s+source|source--source)\b/i.test(`${label} ${combo.id || ''}`)) {
        detComboTarget = 'LinkedIn';
      } else if (isCountryOfResidenceLabel(label)) {
        detComboTarget = inferHomeCountryClient(profile);
      } else if (/\bstate\b/i.test(label) && /do\s+not\s+live\s+in.*select\s*["']?n\/a/i.test(label) && inferHomeCountryClient(profile) === 'India') {
        detComboTarget = 'N/A';
      }
      if (detComboTarget && (await selectCustomComboboxOption(combo, detComboTarget, label))) {
        sessionFilledEls.add(combo);
        if (comboWrapper) sessionFilledEls.add(comboWrapper);
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(140, 280);
        continue;
      }

      unresolvedItems.push({
        fieldId,
        kind: 'combobox',
        label,
        required,
        options,
        el: combo,
        wrapperEl: comboWrapper || null,
      });
    }

    // ------------------------------------------------------------------------
    // A2. Custom Listbox Trigger Buttons, Workday selectWidget, MUI Select & Select2 Dropdowns
    // ------------------------------------------------------------------------
    const listboxTriggers = queryAllDeep(
      root,
      'button[aria-haspopup="listbox"]:not([disabled]), [role="button"][aria-haspopup="listbox"]:not([aria-disabled="true"]), [data-automation-id*="selectWidget" i] button:not([disabled]), [class*="MuiSelect-select" i][role="button"]:not([aria-disabled="true"]), .select2-container:not(.select2-container-disabled)'
    ).filter(
      (el) =>
        !handledElements.has(el) &&
        !el.closest?.('[role="combobox"]') &&
        !isNonApplicationChromeControl(el) &&
        isElementVisible(el)
    );

    for (const lbEl of listboxTriggers) {
      handledElements.add(lbEl);
      for (const inner of queryAllDeep(lbEl, 'input, select, button')) {
        handledElements.add(inner);
      }
      // If Select2 wraps an adjacent hidden <select>, mark it handled so we don't double-process
      if (lbEl.classList?.contains('select2-container')) {
        const prevSel =
          lbEl.previousElementSibling?.tagName === 'SELECT'
            ? lbEl.previousElementSibling
            : lbEl.parentElement?.querySelector('select');
        if (prevSel) handledElements.add(prevSel);
      }

      fieldSeq += 1;
      const fieldId = `listbox_${fieldSeq}`;
      const rawWrapperBox = lbEl.closest?.(
        '.field, .application-field, .form-group, [data-automation-id*="formField" i], [class*="field" i], [class*="question" i]'
      );
      const wrapperBox =
        rawWrapperBox && countDistinctQuestionControls(rawWrapperBox) <= 1
          ? rawWrapperBox
          : null;
      const currentVal = getListboxButtonCurrentValue(lbEl);
      let label =
        getCleanFieldLabel(lbEl) ||
        (wrapperBox ? getCleanFieldLabel(wrapperBox) : '') ||
        fieldId;
      // When a <label> wraps the <button> (e.g. Amazon A-to-Z Stencil: "Question* Select an option"), strip the button's trailing currentVal!
      if (currentVal && label.length > currentVal.length + 4 && label.endsWith(currentVal)) {
        label = label.slice(0, label.length - currentVal.length).trim();
      }
      const required = isFieldRequired(lbEl, wrapperBox);

      if (
        sessionFilledEls.has(lbEl) ||
        (currentVal &&
          !isSelectPlaceholderText(currentVal) &&
          currentVal.toLowerCase() !== label.toLowerCase())
      ) {
        taggedFieldMap.set(fieldId, {
          el: lbEl,
          kind: 'listbox_button',
          label,
          required,
          options: [],
        });
        continue;
      }

      const savedLb = lookupSavedAnswer(label, profile.customAnswers);
      if (savedLb !== null && (await selectListboxButtonOption(lbEl, savedLb, label))) {
        sessionFilledEls.add(lbEl);
        filledCount += 1;
        changedDropdownOrRadio = true;
        taggedFieldMap.set(fieldId, {
          el: lbEl,
          kind: 'listbox_button',
          label,
          required,
          options: [],
        });
        await humanPause(140, 280);
        continue;
      }

      const options = listboxTriggers.length <= 40 ? await readListboxButtonOptions(lbEl) : [];
      taggedFieldMap.set(fieldId, {
        el: lbEl,
        kind: 'listbox_button',
        label,
        required,
        options,
      });

      if (isConsentOrAgreementQuestion(label)) {
        const affirm = pickAffirmativeOption(options) || 'Yes';
        if (await selectListboxButtonOption(lbEl, affirm, label)) {
          sessionFilledEls.add(lbEl);
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(140, 280);
          continue;
        }
      }

      let detLbTarget = '';
      const lbProbe = `${label} ${lbEl.id || ''} ${lbEl.name || ''}`;
      if (/\b(phone\s*(device\s*)?type|device\s*type)\b/i.test(lbProbe)) {
        detLbTarget = options.find((o) => /\b(mobile|cell|cellular)\b/i.test(o)) || 'Mobile';
      } else if (isCountryOfResidenceLabel(label)) {
        detLbTarget = inferHomeCountryClient(profile);
      } else if (/^(state|state\s*\*|province|state\/province)$/i.test(label.replace(/^\[[^\]]+\]\s*/, '').trim())) {
        detLbTarget = inferIndianStateFromCity(extractCurrentLocationFromResumeClient(profile));
      }
      if (detLbTarget && (await selectListboxButtonOption(lbEl, detLbTarget, label))) {
        sessionFilledEls.add(lbEl);
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(140, 280);
        continue;
      }

      unresolvedItems.push({
        fieldId,
        kind: 'listbox_button',
        label,
        required,
        options,
        el: lbEl,
      });
    }

    // ------------------------------------------------------------------------
    // B. Standard Text / Search / Number / Date / Email / URL Inputs, Textareas & Native <select>
    // ------------------------------------------------------------------------
    // Standalone Phone Extension self-heal (independent of handledElements / earlier sections):
    // a previous run (or Workday autofill-from-resume) may have put the full phone number into "Phone Extension".
    try {
      const phDigitsAll = String(profile?.phone || '').replace(/\D/g, '');
      if (phDigitsAll.length >= 7) {
        for (const extEl of queryAllDeep(root, 'input[type="text"], input[type="tel"], input:not([type])')) {
          const extProbe = `${extEl.id || ''} ${extEl.name || ''} ${extEl.getAttribute('data-automation-id') || ''} ${getCleanFieldLabel(extEl) || ''}`;
          if (!/\b(phone\s*extension|extension)\b|--extension\b/i.test(extProbe)) continue;
          const extDigits = (extEl.value || '').replace(/\D/g, '');
          if (extDigits.length >= 7 && (extDigits === phDigitsAll || phDigitsAll.endsWith(extDigits) || extDigits.endsWith(phDigitsAll.slice(-10)))) {
            clearReactSafeValue(extEl);
            sessionFilledEls.add(extEl);
            handledElements.add(extEl);
          }
        }
      }
    } catch (_) {
      // best-effort
    }

    const controls = queryAllDeep(
      root,
      'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), textarea, select'
    ).filter(
      (el) =>
        !handledElements.has(el) &&
        !el.disabled &&
        !el.readOnly &&
        !isNonApplicationChromeControl(el) &&
        (el.tagName === 'SELECT' ? isControlOrLabelVisible(el) : isElementVisible(el))
    );

    for (const el of controls) {
      handledElements.add(el);
      const desc = getFieldDescriptor(el);

      fieldSeq += 1;
      const fieldId = `ctrl_${fieldSeq}`;
      const label = getCleanFieldLabel(el) || el.name || fieldId;
      const required = isFieldRequired(el);
      const kind =
        el.tagName === 'SELECT'
          ? 'select'
          : el.tagName === 'TEXTAREA'
            ? 'textarea'
            : el.type || 'text';
      const options =
        el.tagName === 'SELECT'
          ? Array.from(el.options || [])
              .map((o) => o.text.trim())
              .filter((t) => t && !/^(select|choose|--|please select|none)$/i.test(t))
          : [];

      taggedFieldMap.set(fieldId, { el, kind, label, required, options });

      const isDateSpinbutton =
        el.getAttribute?.('role') === 'spinbutton' &&
        /dateSection/i.test(`${el.id || ''} ${el.getAttribute?.('data-automation-id') || ''}`);
      let spinDisplayText = '';
      if (isDateSpinbutton) {
        const sibDisp = el.parentElement?.querySelector?.('[data-automation-id$="-display"]');
        spinDisplayText = (sibDisp?.textContent || el.value || '').trim();
      }

      // Clean up Phone Extension if a previous run filled the 10-digit phone number into it
      if (
        /\b(phone\s*extension|\bextension\b)/i.test(`${label} ${el.name || ''} ${el.id || ''}`) &&
        profile?.phone &&
        (() => {
          const extDigits = (el.value || '').replace(/\D/g, '');
          const phDigits = String(profile.phone).replace(/\D/g, '');
          return (
            extDigits.length >= 7 &&
            phDigits.length >= 7 &&
            (extDigits === phDigits || phDigits.endsWith(extDigits) || extDigits.endsWith(phDigits.slice(-10)))
          );
        })()
      ) {
        clearReactSafeValue(el);
      }

      let alreadyHasValue =
        sessionFilledEls.has(el) ||
        (el.tagName === 'SELECT'
          ? Boolean(
              el.value &&
                el.selectedIndex >= 0 &&
                !isSelectPlaceholderText((el.options[el.selectedIndex]?.text || '').trim())
            )
          : isDateSpinbutton
            ? Boolean(spinDisplayText && !/^(yyyy|mm|dd)$/i.test(spinDisplayText))
            : Boolean(el.value && el.value.trim().length > 0));

      // Self-heal broken Education From == To (e.g. both "2023" on a 4-year B.Tech degree)
      if (
        alreadyHasValue &&
        !sessionFilledEls.has(el) &&
        isDateSpinbutton &&
        /firstYearAttended/i.test(el.id || '')
      ) {
        const pCtx = getRepeatablePanelContext(el);
        if (pCtx?.kind === 'education' && pCtx.startYear && pCtx.startYear === pCtx.endYear) {
          alreadyHasValue = false;
        }
      }

      // Self-heal non-normalized LinkedIn URLs (e.g. https://linkedin.com/in/... missing www., rejected by Workday)
      if (
        alreadyHasValue &&
        !sessionFilledEls.has(el) &&
        /\blinkedin\b/i.test(desc) &&
        el.tagName === 'INPUT'
      ) {
        const curLi = (el.value || '').trim();
        const normLi = normalizeLinkedInUrlClient(curLi || profile?.linkedinUrl || '');
        if ((normLi && curLi !== normLi) || extractNearestFieldError(el)) {
          alreadyHasValue = false;
        }
      }

      // Override portal pre-filled today's date/month ("Dec 2026" / "2026-12" / "Present") on past Start Date / Joining Date fields!
      if (alreadyHasValue && !sessionFilledEls.has(el) && isPastStartDateField(`${label} ${desc}`)) {
        const curRaw =
          el.tagName === 'SELECT'
            ? (el.options[el.selectedIndex]?.text || el.value || '').trim()
            : (el.value || '').trim();
        if (valueLooksLikeTodayMonthYear(curRaw, profile?.resumeText || '')) {
          alreadyHasValue = false;
        }
      }

      if (alreadyHasValue) continue;

      if (el.tagName === 'SELECT') {
        const savedSel = lookupSavedAnswer(label, profile.customAnswers);
        if (savedSel !== null && setReactSafeValue(el, savedSel, label)) {
          sessionFilledEls.add(el);
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(120, 260);
          continue;
        }
        if (isConsentOrAgreementQuestion(label)) {
          const affirm = pickAffirmativeOption(options) || 'Yes';
          if (setReactSafeValue(el, affirm, label)) {
            sessionFilledEls.add(el);
            filledCount += 1;
            changedDropdownOrRadio = true;
            await humanPause(120, 260);
            continue;
          }
        }
      } else {
        const exactVal = deterministicExactValue(el, desc, profile);
        if (exactVal !== null && setReactSafeValue(el, exactVal, label)) {
          if (shouldCheckTypeahead(el, label)) {
            await tryClickTypeaheadSuggestion(el, exactVal, label);
          }
          sessionFilledEls.add(el);
          filledCount += 1;
          await humanPause(110, 240);
          continue;
        }
      }

      unresolvedItems.push({
        fieldId,
        kind,
        label,
        required,
        options,
        el,
      });
    }

    // ------------------------------------------------------------------------
    // C. Radio Groups (Native <input type="radio">, ARIA [role="radiogroup"], and Yes/No Pill Buttons)
    // ------------------------------------------------------------------------
    const radioGroups = new Map();
    const radios = queryAllDeep(root, 'input[type="radio"]:not([disabled])').filter(
      (r) => !isNonApplicationChromeControl(r)
    );
    for (const r of radios) {
      const containerKey =
        r.closest(
          'fieldset, [role="radiogroup"], [role="group"], .field, .application-field, .form-group, .fb-dash-form-element, [class*="question" i], [class*="field" i]'
        ) || r.parentElement;
      const groupKey = r.name ? `name:${r.name}` : containerKey;
      if (!groupKey) continue;
      if (!radioGroups.has(groupKey)) {
        radioGroups.set(groupKey, []);
      }
      radioGroups.get(groupKey).push(r);
    }

    for (const [, groupRadios] of radioGroups.entries()) {
      const visibleGroup = groupRadios.some((r) => isControlOrLabelVisible(r));
      if (!visibleGroup) continue;

      const container =
        groupRadios[0].closest(
          'fieldset, [role="radiogroup"], [role="group"], .field, .application-field, .form-group, .fb-dash-form-element, [class*="question" i], [class*="field" i]'
        ) || groupRadios[0].parentElement;

      const optionMap = [];
      for (const r of groupRadios) {
        const lblNode = findAssociatedLabelElement(r);
        const rawOpt = lblNode?.textContent || r.getAttribute('aria-label') || r.value || '';
        const cleanOpt = rawOpt.replace(/\s+/g, ' ').trim();
        if (cleanOpt) optionMap.push({ text: cleanOpt, radio: r });
      }
      if (optionMap.length === 0) continue;

      const optionTexts = optionMap.map((o) => o.text);
      const questionLabel = extractRadioGroupQuestionLabel(container, optionTexts, groupRadios[0]);
      if (!questionLabel) continue;

      fieldSeq += 1;
      const fieldId = `radio_${fieldSeq}`;
      const required =
        isFieldRequired(groupRadios[0], container) || isConsentOrAgreementQuestion(questionLabel);

      taggedFieldMap.set(fieldId, {
        kind: 'radio',
        label: questionLabel,
        required,
        options: optionTexts,
        optionMap,
        container,
      });

      if (groupRadios.some((r) => r.checked || sessionFilledEls.has(r))) continue;

      const savedRadio = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedRadio !== null && selectRadioGroupOption(optionMap, savedRadio)) {
        groupRadios.forEach((r) => sessionFilledEls.add(r));
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(120, 260);
        continue;
      }

      if (
        isConsentOrAgreementQuestion(questionLabel) ||
        isConsentOrAgreementQuestion(optionTexts.join(' '))
      ) {
        const affirm = pickAffirmativeOption(optionTexts) || 'Yes';
        if (selectRadioGroupOption(optionMap, affirm)) {
          groupRadios.forEach((r) => sessionFilledEls.add(r));
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(120, 260);
          continue;
        }
      }

      unresolvedItems.push({
        fieldId,
        kind: 'radio',
        label: questionLabel,
        required,
        options: optionTexts,
        optionMap,
      });
    }

    // C2. Custom ARIA [role="radiogroup"] / [role="radio"] (without native <input type="radio">)
    const ariaRadioGroups = queryAllDeep(root, '[role="radiogroup"]').filter(
      (rg) => !isNonApplicationChromeControl(rg) && isElementVisible(rg)
    );
    for (const rg of ariaRadioGroups) {
      if (queryAllDeep(rg, 'input[type="radio"]').length > 0) continue;
      const ariaRadios = queryAllDeep(rg, '[role="radio"]:not([aria-disabled="true"])').filter(
        (r) => isElementVisible(r)
      );
      if (ariaRadios.length === 0) continue;

      const optionMap = ariaRadios
        .map((el) => ({
          text: (el.innerText || el.textContent || el.getAttribute('aria-label') || '')
            .replace(/\s+/g, ' ')
            .trim(),
          el,
        }))
        .filter((o) => o.text.length > 0);
      if (optionMap.length === 0) continue;

      const optionTexts = optionMap.map((o) => o.text);
      const container =
        rg.closest?.(
          '.field, .application-field, .form-group, fieldset, [class*="question" i], [class*="field" i]'
        ) || rg;
      const questionLabel = extractRadioGroupQuestionLabel(container, optionTexts, rg);
      if (!questionLabel) continue;

      fieldSeq += 1;
      const fieldId = `ariaradio_${fieldSeq}`;
      const required =
        isFieldRequired(rg, container) || isConsentOrAgreementQuestion(questionLabel);

      taggedFieldMap.set(fieldId, {
        kind: 'radio',
        label: questionLabel,
        required,
        options: optionTexts,
        optionMap,
        container,
      });

      if (sessionFilledEls.has(rg) || ariaRadios.some((r) => r.getAttribute('aria-checked') === 'true')) {
        continue;
      }

      const savedVal = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedVal !== null && selectRadioGroupOption(optionMap, savedVal)) {
        sessionFilledEls.add(rg);
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(120, 260);
        continue;
      }

      if (
        isConsentOrAgreementQuestion(questionLabel) ||
        isConsentOrAgreementQuestion(optionTexts.join(' '))
      ) {
        const affirm = pickAffirmativeOption(optionTexts) || 'Yes';
        if (selectRadioGroupOption(optionMap, affirm)) {
          sessionFilledEls.add(rg);
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(120, 260);
          continue;
        }
      }

      unresolvedItems.push({
        fieldId,
        kind: 'radio',
        label: questionLabel,
        required,
        options: optionTexts,
        optionMap,
      });
    }

    // C3. Yes / No Toggle Pill <button> Pairs (e.g. Ashby boolean screening & consent toggles)
    const questionBoxes = queryAllDeep(
      root,
      '.field, .application-field, .form-group, fieldset, [class*="question" i], [class*="fieldEntry" i], [class*="formField" i]'
    ).filter((box) => !isNonApplicationChromeControl(box) && isElementVisible(box));

    const seenPillButtons = new Set();
    for (const box of questionBoxes) {
      if (
        queryAllDeep(
          box,
          'input, select, textarea, [role="radiogroup"], [role="combobox"], [aria-haspopup="listbox"]'
        ).length > 0
      ) {
        continue;
      }
      const btns = queryAllDeep(box, 'button:not([type="submit"]):not([disabled])').filter(
        (b) => isElementVisible(b) && !seenPillButtons.has(b)
      );
      if (btns.length < 2 || btns.length > 4) continue;

      const texts = btns.map((b) => (b.innerText || b.textContent || '').replace(/\s+/g, ' ').trim());
      const hasYesNo =
        texts.some((t) => /^(yes|i agree|agree|i consent)$/i.test(t)) &&
        texts.some((t) => /^(no|i do not agree|disagree|decline)$/i.test(t));
      if (!hasYesNo) continue;

      btns.forEach((b) => seenPillButtons.add(b));
      const optionMap = btns.map((b, idx) => ({ text: texts[idx], el: b }));
      const questionLabel = extractRadioGroupQuestionLabel(box, texts, box);
      if (!questionLabel) continue;

      fieldSeq += 1;
      const fieldId = `pillradio_${fieldSeq}`;
      const required = isFieldRequired(box, box) || isConsentOrAgreementQuestion(questionLabel);

      taggedFieldMap.set(fieldId, {
        kind: 'radio',
        label: questionLabel,
        required,
        options: texts,
        optionMap,
        container: box,
      });

      const alreadySelected =
        sessionFilledEls.has(box) ||
        btns.some(
          (b) =>
            b.getAttribute('aria-pressed') === 'true' ||
            b.getAttribute('aria-checked') === 'true' ||
            /\b(active|selected|checked)\b/i.test(b.className || '')
        );
      if (alreadySelected) continue;

      const savedPill = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedPill !== null && selectRadioGroupOption(optionMap, savedPill)) {
        sessionFilledEls.add(box);
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(120, 260);
        continue;
      }

      if (isConsentOrAgreementQuestion(questionLabel)) {
        const affirm = pickAffirmativeOption(texts) || 'Yes';
        if (selectRadioGroupOption(optionMap, affirm)) {
          sessionFilledEls.add(box);
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(120, 260);
          continue;
        }
      }

      unresolvedItems.push({
        fieldId,
        kind: 'radio',
        label: questionLabel,
        required,
        options: texts,
        optionMap,
      });
    }

    // ------------------------------------------------------------------------
    // D. Checkboxes (Native <input type="checkbox"> + ARIA [role="checkbox"], including Multi-Checkbox Groups)
    // ------------------------------------------------------------------------
    const allCheckboxes = [
      ...queryAllDeep(root, 'input[type="checkbox"]:not([disabled])'),
      ...queryAllDeep(root, '[role="checkbox"]:not([aria-disabled="true"])'),
    ].filter((cb) => !isNonApplicationChromeControl(cb) && isControlOrLabelVisible(cb));

    const cbGroupMetaCache = new Map();
    const getCheckboxGroupInfo = (cb) => {
      const groupBox = cb.closest?.(
        'fieldset, [role="group"], .field, .application-field, .form-group, .fb-dash-form-element, [class*="question" i], [class*="fieldEntry" i]'
      );
      if (!groupBox) return { groupBox: null, isMultiGroup: false, groupHeading: '', groupRequired: false };
      if (cbGroupMetaCache.has(groupBox)) return cbGroupMetaCache.get(groupBox);

      const groupCbs = allCheckboxes.filter((other) => groupBox.contains(other));
      const isMultiGroup = groupCbs.length >= 2 && groupCbs.length <= 18;
      let groupHeading = '';
      if (isMultiGroup) {
        const optLabels = groupCbs.map((x) => getCleanFieldLabel(x)).filter(Boolean);
        groupHeading = extractRadioGroupQuestionLabel(groupBox, optLabels, null) || '';
      }
      const groupRequired = isMultiGroup ? isFieldRequired(groupCbs[0], groupBox) : false;
      const info = { groupBox, isMultiGroup, groupHeading, groupRequired };
      cbGroupMetaCache.set(groupBox, info);
      return info;
    };

    const extractSingleCheckboxQuestionContext = (cb, immediateLbl) => {
      let anc = cb.parentElement;
      for (let d = 0; d < 6 && anc && anc !== document.body; d += 1) {
        const ctrlCnt = anc.querySelectorAll(
          'input:not([type="hidden"]), select, textarea, [role="checkbox"], [role="combobox"]'
        ).length;
        if (ctrlCnt > 2) break;
        const promptNodes = anc.querySelectorAll(
          'legend, h2, h3, h4, p, [class*="label" i], [class*="title" i], [class*="question" i], [class*="prompt" i]'
        );
        for (const n of promptNodes) {
          if (n.contains(cb)) continue;
          const t = (n.textContent || '').replace(/\s+/g, ' ').trim();
          if (t.length >= 5 && t.toLowerCase() !== immediateLbl.toLowerCase()) {
            return t.slice(0, 220);
          }
        }
        const rawBlock = (anc.innerText || anc.textContent || '').replace(/\s+/g, ' ').trim();
        if (rawBlock.length >= 8 && rawBlock.length <= 360 && rawBlock.toLowerCase() !== immediateLbl.toLowerCase()) {
          const stripped = rawBlock.replace(new RegExp(`\\b${immediateLbl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '').trim();
          if (stripped.length >= 5) return stripped.slice(0, 220);
        }
        anc = anc.parentElement;
      }
      const humanizedName = `${cb.name || ''} ${cb.id || ''}`
        .replace(/-\d+(?:-\d+)*$/g, '')
        .replace(/\bq_cust_/gi, ' ')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return humanizedName.slice(0, 160);
    };

    for (const cb of allCheckboxes) {
      const isChecked =
        cb.tagName === 'INPUT'
          ? Boolean(cb.checked)
          : cb.getAttribute('aria-checked') === 'true';
      const lbl = getCleanFieldLabel(cb);
      if (!lbl) continue;

      // Skip LinkedIn optional "Follow <Company> to stay up to date" checkbox so we don't spam-follow companies
      if (
        cb.id === 'follow-company-checkbox' ||
        /^follow\s+.+\s+to\s+stay\s+up\s+to\s+date/i.test(lbl)
      ) {
        continue;
      }

      // Deterministic "I currently work here" per repeatable Work Experience panel:
      // Check ONLY on the candidate's actual current employer (e.g. Google), and UNCHECK on all past jobs (e.g. Morgan Stanley)!
      const strippedCbLbl = lbl.replace(/^\[[^\]]+\]\s*/, '').trim();
      const isCurrentlyWorkHere =
        cb.name === 'currentlyWorkHere' ||
        /currentlyWorkHere/i.test(cb.id || '') ||
        /^(i\s+currently\s+work\s+here|currently\s+(working|employed)\s+here)\s*\*?$/i.test(strippedCbLbl);
      if (isCurrentlyWorkHere) {
        const pCtx = getRepeatablePanelContext(cb);
        const curEmployer = extractCurrentEmployerFromResumeClient(profile);
        let desiredCurrent = null;
        if (pCtx?.kind === 'work') {
          const panelCo = (pCtx.company || '').toLowerCase().trim();
          const curCo = (curEmployer || '').toLowerCase().trim();
          const isInternRole = /\bintern(ship)?\b/i.test(pCtx.jobTitle || '');
          if (pCtx.endYear) {
            desiredCurrent = false;
          } else if (panelCo && curCo) {
            const matchesCurrentCo =
              panelCo === curCo ||
              (curCo.length >= 4 && panelCo.includes(curCo)) ||
              (panelCo.length >= 4 && curCo.includes(panelCo));
            desiredCurrent = Boolean(matchesCurrentCo && pCtx.index === 1 && !isInternRole);
          } else if (pCtx.index > 1) {
            desiredCurrent = false;
          }
        }
        if (desiredCurrent !== null) {
          if (isChecked !== desiredCurrent) {
            const assocLbl = findAssociatedLabelElement(cb);
            await dispatchTrustedOrHumanClick(
              assocLbl && isElementVisible(assocLbl) ? assocLbl : cb,
              `currently_work_here:${desiredCurrent}`
            );
            await sleep(120);
            const afterChecked =
              cb.tagName === 'INPUT' ? Boolean(cb.checked) : cb.getAttribute('aria-checked') === 'true';
            if (afterChecked !== desiredCurrent) {
              setCheckboxControlState(cb, desiredCurrent);
            }
            changedDropdownOrRadio = true;
            filledCount += 1;
            await humanPause(120, 240);
          }
          sessionFilledEls.add(cb);
          continue;
        }
      }

      const { groupBox, isMultiGroup, groupHeading, groupRequired } = getCheckboxGroupInfo(cb);
      let effectiveLabel =
        isMultiGroup &&
        groupHeading &&
        !lbl.toLowerCase().includes(groupHeading.toLowerCase().slice(0, 20))
          ? `${groupHeading} — Option: ${lbl}`
          : lbl;

      // When a single checkbox's immediate <label> is just "Yes" / "I agree" / "Accept" (e.g. Microsoft Eightfold Acknowledgment_q_cust_disclaimer & Candidatecodeofconduct), include the enclosing question or name!
      if (
        !isMultiGroup &&
        /^(yes|i\s*agree|agree|i\s*accept|accept|i\s*acknowledge|acknowledge|acknowledged|i\s*confirm|confirm|i\s*consent|consent)\s*\*?$/i.test(
          lbl.trim()
        )
      ) {
        const extraCtx = extractSingleCheckboxQuestionContext(cb, lbl.trim());
        if (extraCtx) {
          effectiveLabel = `${extraCtx} — ${lbl.trim()}`;
        }
      }

      const consentProbe = `${effectiveLabel} ${(cb.name || '').replace(/[_-]+/g, ' ')} ${(cb.id || '').replace(/[_-]+/g, ' ')}`;
      const isOptionalMarketing =
        /\b(marketing|promotional|newsletter|send\s+me\s+job\s+alerts|email\s+me\s+similar\s+jobs)\b/i.test(
          consentProbe
        ) && !isFieldRequired(cb);
      if (isOptionalMarketing) continue;

      const isCoreConsent =
        isConsentOrAgreementQuestion(consentProbe) &&
        !/\b(marketing|promotional|newsletter)\b/i.test(consentProbe);
      const required = isFieldRequired(cb) || isCoreConsent || groupRequired;

      fieldSeq += 1;
      const fieldId = `cb_${fieldSeq}`;
      taggedFieldMap.set(fieldId, {
        el: cb,
        kind: 'checkbox',
        label: effectiveLabel,
        required,
        options: ['true', 'false'],
      });

      if (isChecked || sessionFilledEls.has(cb)) continue;

      const savedCb =
        lookupSavedAnswer(effectiveLabel, profile.customAnswers) ??
        lookupSavedAnswer(lbl, profile.customAnswers);
      if (savedCb !== null) {
        const shouldCheck = /^(yes|true|checked|1|i agree|agree|i consent)$/i.test(savedCb);
        await applyCheckboxOrYesNoAnswer(cb, shouldCheck, effectiveLabel);
        sessionFilledEls.add(cb);
        filledCount += 1;
        await humanPause(110, 230);
        continue;
      }

      // Always check mandatory consent / privacy / data-processing / disclaimer / code-of-conduct / terms checkboxes
      if (isCoreConsent) {
        if (setCheckboxControlState(cb, true)) {
          sessionFilledEls.add(cb);
          filledCount += 1;
          await humanPause(110, 230);
          continue;
        }
      }

      // Send all remaining application checkboxes to Gemini so JS-validated declarations & multi-checkbox skills/locations are answered!
      unresolvedItems.push({
        fieldId,
        kind: 'checkbox',
        label: effectiveLabel,
        required: Boolean(required),
        options: ['Yes / Checked', 'No / Unchecked'],
        el: cb,
        groupBox: isMultiGroup ? groupBox : null,
        groupQuestion: isMultiGroup && groupHeading ? groupHeading : '',
      });
    }

    // ------------------------------------------------------------------------
    // E. Resolve All Remaining Fields via Multimodal Resume PDF + Gemini Flash (with 1x Retry)
    // ------------------------------------------------------------------------
    let aiSucceeded = true;
    let aiError = '';

    const applyAiDecisionsToItems = async (itemsToResolve) => {
      if (itemsToResolve.length === 0) return;
      const aiResp = await resolveFieldsWithGeminiRetry({
        type: 'CONTENT_RESOLVE_FIELDS',
        company: application?.company || '',
        roleTitle: application?.roleTitle || '',
        sourcePortal: application?.sourcePortal || detectPortalLabel(),
        jobLocation: application?.location || '',
        pageUrl: window.location.href.split('?')[0],
        fields: itemsToResolve.map((item) => ({
          fieldId: item.fieldId,
          label: item.label,
          type: item.kind,
          required: item.required,
          options: item.options,
        })),
      });

      aiSucceeded = aiResp.ok;
      aiError = aiResp.error || '';
      const resolvedMap = new Map((aiResp.resolved || []).map((r) => [r.fieldId, r]));

      for (const item of itemsToResolve) {
        let decision = resolvedMap.get(item.fieldId);
        if ((!decision?.known || !decision.value) && isCountryOfResidenceLabel(item.label)) {
          const homeCountry = inferHomeCountryClient(profile);
          if (homeCountry) decision = { known: true, value: homeCountry };
        }
        if (!decision?.known || !decision.value) continue;
        // Never put the full phone number (or any 7+ digit number) into a "Phone Extension" box.
        if (
          /\b(phone\s*)?ext(ension)?\b|--extension\b/i.test(
            `${item.label || ''} ${item.el?.id || ''} ${item.el?.name || ''}`
          ) &&
          !/\b(browser|chrome)\s*extension\b/i.test(item.label || '') &&
          String(decision.value).replace(/\D/g, '').length >= 7
        ) {
          continue;
        }
        if (
          isPastStartDateField(item.label) &&
          valueLooksLikeTodayMonthYear(decision.value, profile?.resumeText || '')
        ) {
          continue;
        }

        if (item.kind === 'radio' && item.optionMap) {
          if (selectRadioGroupOption(item.optionMap, decision.value)) {
            item.optionMap.forEach((o) => {
              if (o.radio) sessionFilledEls.add(o.radio);
              if (o.el) sessionFilledEls.add(o.el);
            });
            filledCount += 1;
            changedDropdownOrRadio = true;
            item.filled = true;
            await humanPause(130, 280);
          }
        } else if (item.kind === 'checkbox' && item.el) {
          const valLower = decision.value.toLowerCase().trim();
          const shouldCheck =
            valLower === 'true' ||
            valLower.startsWith('yes') ||
            valLower.includes('agree') ||
            valLower.includes('checked');
          const hadYnToggle = Boolean(findYesNoToggleButtonsForCheckbox(item.el));
          if (await applyCheckboxOrYesNoAnswer(item.el, shouldCheck, item.label)) {
            sessionFilledEls.add(item.el);
            if (shouldCheck || hadYnToggle) filledCount += 1;
            item.filled = true;
            await humanPause(110, 230);
          }
        } else if (item.kind === 'combobox' && item.el) {
          if (await selectCustomComboboxOption(item.el, decision.value, item.label)) {
            sessionFilledEls.add(item.el);
            if (item.wrapperEl) sessionFilledEls.add(item.wrapperEl);
            filledCount += 1;
            changedDropdownOrRadio = true;
            item.filled = true;
            await humanPause(150, 320);
          }
        } else if (item.kind === 'listbox_button' && item.el) {
          if (await selectListboxButtonOption(item.el, decision.value, item.label)) {
            sessionFilledEls.add(item.el);
            filledCount += 1;
            changedDropdownOrRadio = true;
            item.filled = true;
            await humanPause(150, 320);
          }
        } else if (item.el) {
          const isTypeahead = shouldCheckTypeahead(item.el, item.label);
          const isSpin =
            item.el.getAttribute?.('role') === 'spinbutton' &&
            /dateSection/i.test(`${item.el.id || ''} ${item.el.getAttribute?.('data-automation-id') || ''}`);
          let targetSpinVal = decision.value;
          if (isSpin && /Year/i.test(item.el.id || '')) {
            const ym = String(decision.value).match(/\b(19|20)\d{2}\b/);
            if (ym) targetSpinVal = ym[0];
          } else if (isSpin && /Month/i.test(item.el.id || '')) {
            const rawM = String(decision.value).trim().toLowerCase();
            if (MONTH_NAME_MAP[rawM]) targetSpinVal = MONTH_NAME_MAP[rawM];
            else if (/^\d{1,2}$/.test(rawM)) targetSpinVal = rawM.padStart(2, '0');
          }
          if (await setTrustedInputValue(item.el, targetSpinVal, item.label, isTypeahead, isSpin)) {
            if (isTypeahead) {
              await tryClickTypeaheadSuggestion(item.el, decision.value, item.label);
            }
            sessionFilledEls.add(item.el);
            filledCount += 1;
            if (item.kind === 'select') changedDropdownOrRadio = true;
            item.filled = true;
            await humanPause(120, 260);
          }
        }
      }
    };

    if (unresolvedItems.length > 0) {
      await applyAiDecisionsToItems(unresolvedItems);
    }

    // E2. Follow-up pass when selecting a dropdown/radio (e.g. Microsoft "Application location(s)" or University -> "Other") dynamically reveals conditional comboboxes, radios, checkboxes, or inputs!
    if (aiSucceeded && changedDropdownOrRadio && passDepth < 2) {
      await sleep(1050);
      const hasNewlyMountedControls =
        queryAllDeep(
          root,
          'input[role="combobox"]:not([disabled]), [role="combobox"]:not(input):not([aria-disabled="true"]), button[aria-haspopup="listbox"]:not([disabled]), [role="button"][aria-haspopup="listbox"]:not([aria-disabled="true"]), input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [role="radiogroup"], [role="checkbox"]:not([aria-disabled="true"])'
        ).some(
          (el) =>
            !handledElements.has(el) &&
            !sessionFilledEls.has(el) &&
            !isNonApplicationChromeControl(el) &&
            (isElementVisible(el) ||
              isControlOrLabelVisible(el) ||
              isElementVisible(
                el.closest?.(
                  '.ant-select, .rc-select, .select__control, [class*="select" i]'
                )
              ))
        );

      if (hasNewlyMountedControls) {
        const subPass = await fillAndValidateVisibleForm(
          profile,
          application,
          passDepth + 1,
          sessionFilledEls
        );
        filledCount += subPass.filledCount;
        if (!subPass.aiSucceeded) {
          aiSucceeded = false;
          aiError = subPass.aiError || aiError;
        }
        if (subPass.taggedFieldMap?.size) {
          let subIdx = 0;
          for (const [, meta] of subPass.taggedFieldMap.entries()) {
            subIdx += 1;
            taggedFieldMap.set(`sub${passDepth + 1}_${subIdx}`, meta);
          }
        }
        const subMissing = Array.isArray(subPass.missingQuestions) ? subPass.missingQuestions : [];
        const missingQuestions = [];
        const seenMissingLabels = new Set();
        for (const item of unresolvedItems) {
          if (item.filled || !item.required) continue;
          if (item.groupBox) {
            const anyGroupChecked = queryAllDeep(
              item.groupBox,
              'input[type="checkbox"], [role="checkbox"]'
            ).some((c) =>
              c.tagName === 'INPUT' ? Boolean(c.checked) : c.getAttribute('aria-checked') === 'true'
            );
            if (anyGroupChecked) continue;
          }
          const rawQ = item.groupQuestion || item.label;
          const cleanQ = rawQ.replace(/\s*\*\s*$/, '').trim();
          if (
            !cleanQ ||
            /\b(verification|security|authentication|otp|one[\s-]?time)\s+code(\s+digit)?\b/i.test(
              cleanQ
            ) ||
            seenMissingLabels.has(cleanQ.toLowerCase())
          ) {
            continue;
          }
          seenMissingLabels.add(cleanQ.toLowerCase());
          missingQuestions.push({
            question: cleanQ,
            fieldType: item.options?.length > 0 && !item.groupQuestion ? 'select' : item.kind,
            options: item.groupQuestion ? [] : item.options || [],
          });
        }
        for (const mq of subMissing) {
          const cleanQ = String(mq.question || '').replace(/\s*\*\s*$/, '').trim();
          if (!cleanQ || seenMissingLabels.has(cleanQ.toLowerCase())) continue;
          seenMissingLabels.add(cleanQ.toLowerCase());
          missingQuestions.push(mq);
        }

        recordFlightEvent('form_fill', 'conditional_followup_pass', {
          passDepth: passDepth + 1,
          filledNow: filledCount,
          missingCount: missingQuestions.length,
        });

        return {
          filledCount,
          attachedCount: attachedCount + (subPass.attachedCount || 0),
          requiredNonResumeLabel: requiredNonResumeLabel || subPass.requiredNonResumeLabel,
          missingQuestions,
          aiSucceeded,
          aiError,
          taggedFieldMap,
          totalControlsCount: taggedFieldMap.size,
        };
      }
    }

    const missingQuestions = [];
    const seenMissingLabels = new Set();
    // Only ask the human for missing details when Gemini actually evaluated the resume and returned known:false!
    if (aiSucceeded) {
      for (const item of unresolvedItems) {
        if (item.filled || !item.required) continue;
        // For multi-checkbox groups (e.g. Preferred Locations), once at least 1 option in the group is checked, unchecked sibling boxes are satisfied!
        if (item.groupBox) {
          const anyGroupChecked = queryAllDeep(
            item.groupBox,
            'input[type="checkbox"], [role="checkbox"]'
          ).some((c) =>
            c.tagName === 'INPUT' ? Boolean(c.checked) : c.getAttribute('aria-checked') === 'true'
          );
          if (anyGroupChecked) continue;
        }
        const rawQ = item.groupQuestion || item.label;
        const cleanQ = rawQ.replace(/\s*\*\s*$/, '').trim();
        if (
          !cleanQ ||
          /\b(verification|security|authentication|otp|one[\s-]?time)\s+code(\s+digit)?\b/i.test(
            cleanQ
          ) ||
          seenMissingLabels.has(cleanQ.toLowerCase())
        ) {
          continue;
        }
        seenMissingLabels.add(cleanQ.toLowerCase());
        missingQuestions.push({
          question: cleanQ,
          fieldType: item.options?.length > 0 && !item.groupQuestion ? 'select' : item.kind,
          options: item.groupQuestion ? [] : item.options || [],
        });
      }
    }

    recordFlightEvent('form_fill', 'form_scan_summary', {
      totalControls: taggedFieldMap.size,
      filledNow: filledCount,
      attachedResume: attachedCount,
      sentToGemini: unresolvedItems.length,
      aiSucceeded,
      missingRequired: missingQuestions.map((q) => q.question.slice(0, 70)),
    });

    return {
      filledCount,
      attachedCount,
      requiredNonResumeLabel,
      missingQuestions,
      aiSucceeded,
      aiError,
      taggedFieldMap,
      totalControlsCount: taggedFieldMap.size,
    };
  }

  const FULL_MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  const SHORT_MONTH_NAMES = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  function parseStructuredMonthYearDate(rawAnswer = '') {
    const s = String(rawAnswer || '').replace(/\s+/g, ' ').trim();
    if (!s || /^(present|current|now|till\s*date)$/i.test(s)) return null;

    let year = '';
    let monthIdx0 = -1;
    let day = '1';

    const iso = s.match(/^(\d{4})[/-](\d{1,2})(?:[/-](\d{1,2}))?$/);
    if (iso) {
      year = iso[1];
      monthIdx0 = Number(iso[2]) - 1;
      if (iso[3]) day = String(Number(iso[3]) || 1);
    }

    if (monthIdx0 < 0 || monthIdx0 > 11) {
      const named = s.match(
        /(?:(\d{1,2})[\s,/-]+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s,/-]+(\d{4})/i
      );
      if (named) {
        if (named[1]) day = String(Number(named[1]) || 1);
        const mmStr = MONTH_NAME_MAP[named[2].toLowerCase()];
        if (mmStr) monthIdx0 = Number(mmStr) - 1;
        year = named[3];
      }
    }

    if (monthIdx0 < 0 || monthIdx0 > 11) {
      const slash = s.match(/^(\d{1,2})[/-](?:(\d{1,2})[/-])?(\d{4})$/);
      if (slash) {
        year = slash[3];
        if (slash[2]) {
          if (Number(slash[1]) > 12) {
            day = String(Number(slash[1]) || 1);
            monthIdx0 = Number(slash[2]) - 1;
          } else {
            monthIdx0 = Number(slash[1]) - 1;
            day = String(Number(slash[2]) || 1);
          }
        } else {
          monthIdx0 = Number(slash[1]) - 1;
        }
      }
    }

    if (!year) {
      const yrOnly = s.match(/\b(19\d{2}|20\d{2})\b/);
      if (yrOnly) {
        year = yrOnly[1];
        monthIdx0 = 0;
      }
    }

    if (!year || monthIdx0 < 0 || monthIdx0 > 11) return null;
    return {
      year,
      monthIdx0,
      monthFull: FULL_MONTH_NAMES[monthIdx0],
      monthShort: SHORT_MONTH_NAMES[monthIdx0],
      monthNum: String(monthIdx0 + 1).padStart(2, '0'),
      monthNumUnpadded: String(monthIdx0 + 1),
      day,
    };
  }

  function isDateOrMonthYearQuestion(questionText = '') {
    const q = String(questionText || '').toLowerCase();
    return /\b(when\s+did\s+you\s+(start|join|begin|leave|graduate|complete)|start\s*date|joining\s*date|date\s*of\s*joining|worked\s*from|working\s*since|employed\s*since|date\s*of\s*birth|\bdob\b|month\s*(and|&|\/)\s*year)\b/i.test(
      q
    );
  }

  function isActiveChatbotControl(el, drawer, lastBotMsg) {
    if (!el || !drawer || !drawer.contains(el)) return false;
    // Controls in the bottom input/widget footer outside the chat scrollback list are always active
    const msgList = drawer.querySelector('.chatbot_MessageContainer, ul.list, [class*="MessageContainer" i]');
    if (!msgList || !msgList.contains(el)) return true;
    if (!lastBotMsg) return true;
    const activeBotItem = lastBotMsg.closest('.botItem, li, [class*="botItem" i]');
    if (activeBotItem && activeBotItem.contains(el)) return true;
    return Boolean(lastBotMsg.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  async function expandNaukriLoadMoreChips(drawer) {
    if (!drawer) return 0;
    let clicks = 0;
    for (let i = 0; i < 12; i += 1) {
      const more = queryAllDeep(
        drawer,
        '.chipsContainer ._link, .chatbot_Chips ._link, [class*="chip" i] ~ ._link, ._link, [class*="loadMore" i]:not(.chatbot_loadMore), [class*="load-more" i]'
      ).find(
        (el) =>
          isElementVisible(el) &&
          /^(load|show|view)\s+more\b/i.test((el.innerText || el.textContent || '').trim())
      );
      if (!more) break;
      dispatchHumanClick(more);
      clicks += 1;
      await sleep(260);
    }
    if (clicks > 0) recordFlightEvent('naukri_chatbot', 'load_more_chips', { clicks });
    return clicks;
  }

  function collectActiveNaukriRadioOptions(drawer, lastBotMsg) {
    const entries = [];
    const seenTexts = new Set();

    const addEntry = (text, radio, labelEl) => {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length > 140) return;
      if (/^(send|save|submit|skip|cancel|close)$/i.test(clean)) return;
      const key = clean.toLowerCase();
      if (seenTexts.has(key)) return;
      seenTexts.add(key);
      entries.push({ text: clean, radio: radio || null, labelEl: labelEl || null });
    };

    // 1. Native <input type="radio"> inside active chatbot turn (works even when radio input has opacity: 0!)
    const nativeRadios = queryAllDeep(drawer, 'input[type="radio"]:not([disabled])').filter((r) =>
      isActiveChatbotControl(r, drawer, lastBotMsg)
    );
    for (const r of nativeRadios) {
      if (!isControlOrLabelVisible(r)) continue;
      const lbl =
        findAssociatedLabelElement(r) ||
        r.closest('label, .ssrc__radio-btn-container, [class*="radio" i]');
      const rawTxt = lbl?.textContent || r.getAttribute('aria-label') || r.value || '';
      addEntry(rawTxt, r, lbl && isElementVisible(lbl) ? lbl : null);
    }

    // 2. Custom styled Naukri radio labels & single-select chips
    const customChips = queryAllDeep(
      drawer,
      '.ssrc__radio-btn-container label, [class*="ssrc" i] label, [class*="spc__radio" i] label, [class*="radio-btn" i] label, [class*="radioBtn" i] label, [role="radio"], .chips-container [class*="chip" i], .chatbot_Chip, button[class*="chip" i], li[class*="chip" i], .SingleSelectRadioButton label'
    ).filter((el) => {
      if (!isElementVisible(el) || !isActiveChatbotControl(el, drawer, lastBotMsg)) return false;
      if (el.closest('.multicheckboxes-container')) return false;
      if (el.querySelector('input[type="checkbox"]')) return false;
      return true;
    });

    for (const chip of customChips) {
      let pairedRadio = chip.querySelector?.('input[type="radio"]') || null;
      if (!pairedRadio && chip.tagName === 'LABEL' && chip.getAttribute('for')) {
        pairedRadio = document.getElementById(chip.getAttribute('for'));
      }
      if (!pairedRadio) {
        pairedRadio = chip.parentElement?.querySelector?.('input[type="radio"]') || null;
      }
      addEntry(chip.innerText || chip.textContent || '', pairedRadio, chip);
    }

    return entries;
  }

  function findMatchingNaukriRadioOption(entries, rawTarget, questionText = '', profile = {}) {
    if (!Array.isArray(entries) || entries.length === 0) return null;
    const trimmedTarget = String(rawTarget || '').trim();
    const candidates = expandTargetWithCitySynonyms(trimmedTarget).map((c) => c.toLowerCase().trim());

    // 1. Exact case-insensitive match
    for (const cand of candidates) {
      if (!cand) continue;
      const exact = entries.find((e) => e.text.toLowerCase() === cand);
      if (exact) return exact;
    }

    // 2. Yes / No affirmative-negative synonyms
    const lowerTarget = trimmedTarget.toLowerCase();
    if (/^(yes|true|i agree|agree|i consent)$/.test(lowerTarget)) {
      const yesHit = entries.find((e) =>
        /^(yes|yes\b|i agree|agree|sure|willing|immediate)/i.test(e.text)
      );
      if (yesHit) return yesHit;
    }
    if (/^(no|false|disagree|decline)$/.test(lowerTarget)) {
      const noHit = entries.find((e) => /^(no|no\b|not\b|i do not)/i.test(e.text));
      if (noHit) return noHit;
    }

    // 3. Non-numeric phrase containment (avoid matching single digit "3" inside "13")
    if (trimmedTarget && !/^\d+(\.\d+)?(\s*(years?|yrs?|months?|lpa|days?))?$/i.test(trimmedTarget)) {
      for (const cand of candidates) {
        if (cand.length < 2) continue;
        const sub = entries.find((e) => {
          const et = e.text.toLowerCase();
          return et.includes(cand) || (et.length >= 3 && cand.includes(et));
        });
        if (sub) return sub;
      }
    }

    // 4. Smart Numeric & Experience Range Bucket Matcher ("3.5" -> "3 - 5 Years", "5+" -> "5+ Years", "< 1 Year")
    const numMatch = trimmedTarget.match(/(\d+(?:\.\d+)?)/);
    let numVal = numMatch ? Number(numMatch[1]) : NaN;
    if (
      !Number.isFinite(numVal) &&
      /\b(total\s+experience|overall\s+experience|years\s+of\s+experience)\b/i.test(questionText) &&
      !/\b(in|with)\s+[a-z0-9+#.]{2,}/i.test(questionText) &&
      Number.isFinite(Number(profile?.yearsOfExperience))
    ) {
      numVal = Number(profile.yearsOfExperience);
    }

    if (Number.isFinite(numVal)) {
      // 4a. Exact numeric value option (e.g. "3", "3 Years", "3 Yrs")
      const exactNum = entries.find((e) => {
        const m = e.text.trim().match(/^(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|days?|lpa)?$/i);
        return m && Math.abs(Number(m[1]) - numVal) < 0.05;
      });
      if (exactNum) return exactNum;

      // 4b. Closed range "A - B", "A to B"
      for (const e of entries) {
        const range = e.text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/i);
        if (range) {
          const lo = Number(range[1]);
          const hi = Number(range[2]);
          if (numVal >= lo && numVal <= hi) return e;
        }
      }

      // 4c. Lower-bounded "A+", "More than A", "Above A", "> A", ">= A"
      const plusMatches = [];
      for (const e of entries) {
        const plus =
          e.text.match(/(\d+(?:\.\d+)?)\s*\+/i) ||
          e.text.match(/\b(?:more\s+than|above|greater\s+than|over|at\s+least|minimum)\s+(\d+(?:\.\d+)?)/i) ||
          e.text.match(/>=?\s*(\d+(?:\.\d+)?)/);
        if (plus) {
          const thresh = Number(plus[1]);
          if (numVal >= thresh) plusMatches.push({ entry: e, thresh });
        }
      }
      if (plusMatches.length > 0) {
        plusMatches.sort((a, b) => b.thresh - a.thresh);
        return plusMatches[0].entry;
      }

      // 4d. Upper-bounded "Less than A", "Below A", "< A", "Up to A", "Fresher"
      for (const e of entries) {
        if (numVal < 1 && /\bfresher\b/i.test(e.text)) return e;
        const under =
          e.text.match(/\b(?:less\s+than|below|under|up\s*to)\s+(\d+(?:\.\d+)?)/i) ||
          e.text.match(/<=?\s*(\d+(?:\.\d+)?)/);
        if (under && numVal <= Number(under[1])) return e;
      }

      // 4e. Nearest discrete integer option (e.g. 3.5 -> "3 Years" or "4 Years")
      let bestDist = Infinity;
      let bestDiscrete = null;
      for (const e of entries) {
        const m = e.text.trim().match(/^(\d+(?:\.\d+)?)\s*(years?|yrs?)?$/i);
        if (m) {
          const dist = Math.abs(Number(m[1]) - numVal);
          if (dist <= 1.0 && dist < bestDist) {
            bestDist = dist;
            bestDiscrete = e;
          }
        }
      }
      if (bestDiscrete) return bestDiscrete;
    }

    return null;
  }

  async function clickNaukriRadioEntry(entry) {
    if (!entry) return false;
    if (entry.labelEl && isElementVisible(entry.labelEl)) {
      await dispatchTrustedOrHumanClick(entry.labelEl, `naukri_radio:${entry.text.slice(0, 40)}`);
    }
    if (entry.radio) {
      if (!entry.radio.checked) {
        await dispatchTrustedOrHumanClick(entry.radio, `naukri_radio_inp:${entry.text.slice(0, 40)}`);
      }
      if (!entry.radio.checked) {
        entry.radio.checked = true;
      }
      entry.radio.dispatchEvent(new Event('input', { bubbles: true }));
      entry.radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }

  async function tryFillNaukriDateOrDropdownWidget(
    drawer,
    lastBotMsg,
    rawQuestion,
    profile,
    application
  ) {
    // 1. Check active <select>, combobox, or listbox dropdowns (e.g. Month + Year selects OR Years + Months experience selects)
    const activeSelects = queryAllDeep(
      drawer,
      'select:not([disabled]), [role="combobox"]:not([aria-disabled="true"]), button[aria-haspopup="listbox"]:not([disabled]), [role="button"][aria-haspopup="listbox"]:not([aria-disabled="true"])'
    ).filter((el) => isActiveChatbotControl(el, drawer, lastBotMsg) && isControlOrLabelVisible(el));

    if (activeSelects.length > 0) {
      const fieldsPayload = [];
      const controlRefs = [];
      for (let idx = 0; idx < activeSelects.length; idx += 1) {
        const ctrl = activeSelects[idx];
        const subLbl = getCleanFieldLabel(ctrl) || ctrl.getAttribute('placeholder') || `Part ${idx + 1}`;
        let opts = [];
        let kind = 'select';
        if (ctrl.tagName === 'SELECT') {
          opts = Array.from(ctrl.options || [])
            .map((o) => o.text.trim())
            .filter((t) => t && !/^(select|choose|--|month|year|dd|mm|yyyy|none)$/i.test(t));
        } else if (ctrl.getAttribute('role') === 'combobox') {
          kind = 'combobox';
          opts = await readComboboxOptionsPreview(ctrl);
        } else {
          kind = 'listbox_button';
          opts = await readListboxButtonOptions(ctrl);
        }
        const fieldId = `nk_sel_${idx}`;
        fieldsPayload.push({
          fieldId,
          label: `${rawQuestion} (${subLbl})`,
          type: kind,
          required: true,
          options: opts,
        });
        controlRefs.push({ fieldId, ctrl, kind, label: `${rawQuestion} (${subLbl})` });
      }

      const aiResp = await resolveFieldsWithGeminiRetry({
        type: 'CONTENT_RESOLVE_FIELDS',
        company: application?.company || 'Naukri Employer',
        roleTitle: application?.roleTitle || '',
        sourcePortal: 'Naukri',
        fields: fieldsPayload,
      });
      if (!aiResp.ok) return { handled: true, filled: false, aiFailed: true };

      const map = new Map((aiResp.resolved || []).map((r) => [r.fieldId, r]));
      let filledParts = 0;
      for (const ref of controlRefs) {
        const dec = map.get(ref.fieldId);
        if (!dec?.known || !dec.value) continue;
        // Reject untouched current month/year hallucination on past start-date questions
        if (
          isPastStartDateField(rawQuestion) &&
          valueLooksLikeTodayMonthYear(dec.value, profile?.resumeText || '')
        ) {
          continue;
        }
        let ok = false;
        if (ref.kind === 'combobox') {
          ok = await selectCustomComboboxOption(ref.ctrl, dec.value, ref.label);
        } else if (ref.kind === 'listbox_button') {
          ok = await selectListboxButtonOption(ref.ctrl, dec.value, ref.label);
        } else {
          ok = setReactSafeValue(ref.ctrl, dec.value, ref.label);
        }
        if (ok) {
          filledParts += 1;
          await sleep(180);
        }
      }
      return { handled: true, filled: filledParts > 0 };
    }

    // 2. Check custom Naukri Date / Month-Year Picker (calendar, readonly date input, or Month/Year list widgets that default to "Dec 2026"!)
    const dateWidgetNodes = queryAllDeep(
      drawer,
      'input[type="date"], input[type="month"], input[readonly], [class*="datepicker" i], [class*="date-picker" i], [class*="calendar" i], [class*="dob" i], [class*="month-picker" i], [class*="year-picker" i]'
    ).filter((el) => isActiveChatbotControl(el, drawer, lastBotMsg) && isElementVisible(el));

    if (!isDateOrMonthYearQuestion(rawQuestion) && dateWidgetNodes.length === 0) {
      return { handled: false, filled: false };
    }

    // If there is just a normal editable text box (not readonly) and no custom datepicker container, let the text handler or structured date handler process it cleanly
    const plainEditableText = queryAllDeep(
      drawer,
      'input[type="text"]:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled]), [contenteditable="true"].textArea'
    ).filter((el) => isActiveChatbotControl(el, drawer, lastBotMsg) && isElementVisible(el));

    if (dateWidgetNodes.length === 0 && plainEditableText.length > 0 && !isDateOrMonthYearQuestion(rawQuestion)) {
      return { handled: false, filled: false };
    }

    let rawDateAns = lookupSavedAnswer(rawQuestion, profile?.customAnswers);
    let aiOk = true;
    if (!rawDateAns) {
      const aiDateResp = await resolveFieldsWithGeminiRetry({
        type: 'CONTENT_RESOLVE_FIELDS',
        company: application?.company || 'Naukri Employer',
        roleTitle: application?.roleTitle || '',
        sourcePortal: 'Naukri',
        fields: [
          {
            fieldId: 'nk_date_q',
            label: `${rawQuestion} (Format as "Month YYYY", e.g. "July 2023" — read exact start/joining month & year from Resume; NEVER return "Present" or current month/year!)`,
            type: 'text',
            required: true,
            options: [],
          },
        ],
      });
      aiOk = aiDateResp.ok;
      const hit = aiDateResp.resolved?.[0];
      if (hit?.known && hit.value) {
        rawDateAns = hit.value;
      }
    }

    if (!rawDateAns) {
      return { handled: true, filled: false, aiFailed: !aiOk, missingQuestion: rawQuestion };
    }

    if (
      isPastStartDateField(rawQuestion) &&
      valueLooksLikeTodayMonthYear(rawDateAns, profile?.resumeText || '')
    ) {
      return { handled: true, filled: false, missingQuestion: rawQuestion };
    }

    const parsedDate = parseStructuredMonthYearDate(rawDateAns);

    // 2a. Native input[type="date"] or input[type="month"]
    const nativeDateInp = dateWidgetNodes.find(
      (n) => n.tagName === 'INPUT' && (n.type === 'date' || n.type === 'month')
    );
    if (nativeDateInp && parsedDate) {
      const formatted =
        nativeDateInp.type === 'month'
          ? `${parsedDate.year}-${parsedDate.monthNum}`
          : `${parsedDate.year}-${parsedDate.monthNum}-${String(parsedDate.day).padStart(2, '0')}`;
      if (setReactSafeValue(nativeDateInp, formatted, rawQuestion)) {
        return { handled: true, filled: true };
      }
    }

    // 2b. Custom Month + Year dropdowns / scrollable lists / calendar popup inside Naukri drawer
    if (parsedDate) {
      // Open readonly input or date trigger if closed
      const readonlyTrigger = dateWidgetNodes.find(
        (n) => n.tagName === 'INPUT' && n.readOnly
      );
      if (readonlyTrigger) {
        dispatchHumanClick(readonlyTrigger);
        await sleep(320);
      }

      let clickedYear = false;
      let clickedMonth = false;

      const findVisibleClickableByText = (scope, regex) =>
        queryAllDeep(scope, 'li, button, span, div, a, option').find((node) => {
          if (!isElementVisible(node) || !isActiveChatbotControl(node, drawer, lastBotMsg)) {
            return false;
          }
          if (node.children && node.children.length > 2) return false;
          const t = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
          return regex.test(t);
        });

      // If a separate Year dropdown trigger (currently showing e.g. "2026" or "Year") exists, click to open it
      const curYearStr = String(new Date().getFullYear());
      let yearOption = findVisibleClickableByText(drawer, new RegExp(`^${parsedDate.year}$`));
      if (!yearOption) {
        const yearTrigger = findVisibleClickableByText(
          drawer,
          new RegExp(`^(year|select\\s*year|${curYearStr})$`, 'i')
        );
        if (yearTrigger) {
          dispatchHumanClick(yearTrigger);
          await sleep(280);
          yearOption = findVisibleClickableByText(drawer, new RegExp(`^${parsedDate.year}$`));
        }
      }

      // If calendar header has a year-stepper ("«" / prev year button with header showing "2026"), step back to target year
      if (!yearOption) {
        const yrDiff = Number(curYearStr) - Number(parsedDate.year);
        if (yrDiff > 0 && yrDiff <= 15) {
          const prevYearBtn = queryAllDeep(
            drawer,
            'button[aria-label*="previous year" i], [class*="prev-year" i], [class*="prevYear" i]'
          ).find((b) => isElementVisible(b));
          if (prevYearBtn) {
            for (let k = 0; k < yrDiff; k += 1) {
              dispatchHumanClick(prevYearBtn);
              await sleep(90);
            }
            clickedYear = true;
          }
        }
      }

      if (yearOption) {
        dispatchHumanClick(yearOption);
        clickedYear = true;
        await sleep(260);
      }

      // Now select Month ("July" / "Jul" / "07")
      const monthRegex = new RegExp(
        `^(${parsedDate.monthFull}|${parsedDate.monthShort}|${parsedDate.monthNum})$`,
        'i'
      );
      let monthOption = findVisibleClickableByText(drawer, monthRegex);
      if (!monthOption) {
        const curMonthShort = SHORT_MONTH_NAMES[new Date().getMonth()];
        const curMonthFull = FULL_MONTH_NAMES[new Date().getMonth()];
        const monthTrigger = findVisibleClickableByText(
          drawer,
          new RegExp(`^(month|select\\s*month|${curMonthShort}|${curMonthFull})$`, 'i')
        );
        if (monthTrigger) {
          dispatchHumanClick(monthTrigger);
          await sleep(280);
          monthOption = findVisibleClickableByText(drawer, monthRegex);
        }
      }

      if (monthOption) {
        dispatchHumanClick(monthOption);
        clickedMonth = true;
        await sleep(240);
      }

      // Optional Day tile if a full day-of-month grid (1..28) is visible
      if (clickedYear || clickedMonth) {
        const hasDayGrid = Boolean(findVisibleClickableByText(drawer, /^15$/));
        if (hasDayGrid) {
          const dayNode = findVisibleClickableByText(
            drawer,
            new RegExp(`^0?${Number(parsedDate.day) || 1}$`)
          );
          if (dayNode) {
            dispatchHumanClick(dayNode);
            await sleep(180);
          }
        }
        return { handled: true, filled: true };
      }
    }

    // 2c. Fallback if there IS a genuinely visible editable text box for the date question
    if (plainEditableText.length > 0) {
      const formattedText = parsedDate
        ? `${parsedDate.monthFull} ${parsedDate.year}`
        : rawDateAns;
      if (await setNaukriChatTextInput(plainEditableText[0], formattedText)) {
        return { handled: true, filled: true };
      }
    }

    return { handled: true, filled: false };
  }

  async function setNaukriChatTextInput(chatInput, value) {
    if (!chatInput || !isElementVisible(chatInput)) return false;
    const strVal = String(value || '').trim();
    if (!strVal) return false;
    return setTrustedInputValue(chatInput, strVal, 'Naukri Chat Input', true);
  }

  async function waitForNaukriChatbotTurn(prevBotCount = 0, prevLastQuestion = '', maxWaitMs = 5800) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      if (detectPositiveSubmissionConfirmation()) return;
      const drawer = queryOneDeep(
        document,
        '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"], .chatbot_MessageContainer'
      );
      if (!drawer || !isElementVisible(drawer)) {
        if (Date.now() - start >= 1200) return;
        await sleep(300);
        continue;
      }
      const typing = queryOneDeep(
        drawer,
        '.typing, [class*="typing" i], [class*="loader" i], .bot-typing'
      );
      if (typing && isElementVisible(typing)) {
        await sleep(320);
        continue;
      }
      const botMsgs = queryAllDeep(drawer, '.botItem .botMsg, .botMsg, [class*="botMsg"]');
      const lastText = (botMsgs[botMsgs.length - 1]?.textContent || '').replace(/\s+/g, ' ').trim();
      if (
        botMsgs.length > 0 &&
        lastText &&
        (prevBotCount === 0 || botMsgs.length > prevBotCount || lastText !== prevLastQuestion)
      ) {
        // Give 380ms for bottom radio/date/input widgets to finish mounting after bot text renders
        await sleep(380);
        return;
      }
      await sleep(320);
    }
  }

  async function handleNaukriChatbotFlow(profile, application) {
    let answeredCount = 0;
    let lastBotCount = 0;
    let lastQuestionText = '';
    let sameQuestionRepeats = 0;

    for (let step = 0; step < 14; step += 1) {
      await waitForNaukriChatbotTurn(lastBotCount, lastQuestionText, step === 0 ? 5200 : 5800);

      if (await checkPopupTabTransferred(application)) {
        return {
          done: true,
          status: 'awaiting_popup_tab',
          notes: 'Redirected from Naukri to external company career tab.',
        };
      }
      if (!window.location.hostname.toLowerCase().includes('naukri.com')) {
        return { done: true, status: 'redirected_same_tab' };
      }
      if (detectPositiveSubmissionConfirmation()) {
        return {
          done: true,
          status: 'applied_form',
          notes: `Applied & verified on Naukri (${answeredCount} chatbot answer(s)).`,
        };
      }

      const drawer = queryOneDeep(
        document,
        '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"], .chatbot_MessageContainer'
      );
      if (!drawer || !isElementVisible(drawer)) {
        break;
      }

      const botMsgs = queryAllDeep(drawer, '.botItem .botMsg, .botMsg, [class*="botMsg"]');
      const lastBotMsg = botMsgs[botMsgs.length - 1] || null;
      const rawQuestion = (lastBotMsg?.textContent || '').replace(/\s+/g, ' ').trim();
      if (!rawQuestion) break;

      // Check if final bot message itself confirms application or offers external company redirect
      if (
        /\b(thank\s+you\s+for\s+(your\s+)?(responses?|applying)|successfully\s+applied|application\s+(has\s+been\s+)?(submitted|sent)|your\s+profile\s+has\s+been\s+(sent|shared))\b/i.test(
          rawQuestion
        )
      ) {
        const extRedirectLink = queryAllDeep(drawer, 'a[href], button').find((b) => {
          if (!isElementVisible(b)) return false;
          const bt = extractCleanButtonTexts(b).join(' ');
          return /\b(company\s+site|company\s+website|continue\s+to\s+apply|complete\s+application)\b/i.test(
            bt
          );
        });
        if (extRedirectLink) {
          await notifyBackgroundExpectingNavigation(application);
          dispatchHumanClick(extRedirectLink);
          await sleep(1400);
          return {
            done: true,
            status: (await checkPopupTabTransferred(application))
              ? 'awaiting_popup_tab'
              : 'navigating_to_form',
            notes: 'Following Naukri chatbot redirect to company career site.',
          };
        }
        return {
          done: true,
          status: 'applied_form',
          notes: `Applied & verified on Naukri (${answeredCount} chatbot answer(s)).`,
        };
      }

      if (rawQuestion === lastQuestionText && botMsgs.length === lastBotCount) {
        sameQuestionRepeats += 1;
        if (sameQuestionRepeats >= 2) {
          return {
            done: true,
            status: 'needs_human_click',
            notes: `Naukri chatbot question did not advance ("${rawQuestion.slice(0, 100)}") — left tab open.`,
          };
        }
      } else {
        sameQuestionRepeats = 0;
      }
      lastBotCount = botMsgs.length;
      lastQuestionText = rawQuestion;

      let stepAnswered = false;

      // ----------------------------------------------------------------------
      // Priority 1: Active Radio Buttons & Single-Select Experience/Option Chips
      // ----------------------------------------------------------------------
      // Naukri chip lists (e.g. "which state in India?") show 8 chips + a "Load more" link — expand fully first.
      await expandNaukriLoadMoreChips(drawer);
      const radioEntries = collectActiveNaukriRadioOptions(drawer, lastBotMsg);
      if (radioEntries.length > 0) {
        const options = radioEntries.map((e) => e.text);
        let pickedEntry = null;

        const savedVal = lookupSavedAnswer(rawQuestion, profile.customAnswers);
        if (savedVal) {
          pickedEntry = findMatchingNaukriRadioOption(radioEntries, savedVal, rawQuestion, profile);
        }
        if (!pickedEntry && isConsentOrAgreementQuestion(rawQuestion)) {
          const affirm = pickAffirmativeOption(options) || 'Yes';
          pickedEntry = findMatchingNaukriRadioOption(radioEntries, affirm, rawQuestion, profile);
        }
        if (!pickedEntry && /\b(which|your|current|select)\b[^?]{0,30}\bstate\b|\bstate\s+in\s+india\b/i.test(rawQuestion)) {
          const inferredState = inferIndianStateFromCity(extractCurrentLocationFromResumeClient(profile));
          if (inferredState) {
            pickedEntry =
              radioEntries.find((e) => e.text.toLowerCase() === inferredState.toLowerCase()) ||
              findMatchingNaukriRadioOption(radioEntries, inferredState, rawQuestion, profile);
          }
        }

        let aiOk = true;
        if (!pickedEntry) {
          const aiResp = await resolveFieldsWithGeminiRetry({
            type: 'CONTENT_RESOLVE_FIELDS',
            company: application?.company || 'Naukri Employer',
            roleTitle: application?.roleTitle || '',
            sourcePortal: 'Naukri',
            fields: [
              {
                fieldId: 'naukri_radio_q',
                label: rawQuestion,
                type: 'radio',
                required: true,
                options,
              },
            ],
          });
          aiOk = aiResp.ok;
          const hit = aiResp.resolved?.[0];
          if (hit?.known && hit.value) {
            pickedEntry = findMatchingNaukriRadioOption(
              radioEntries,
              hit.value,
              rawQuestion,
              profile
            );
          }
        }

        if (!pickedEntry) {
          if (!aiOk) {
            return {
              done: true,
              status: 'needs_human_click',
              notes: 'Gemini field resolver timed out on Naukri chatbot — left tab open.',
            };
          }
          const missing = [{ question: rawQuestion, fieldType: 'select', options }];
          renderMissingDetailsOverlay(application, missing);
          return {
            done: true,
            status: 'needs_human_click',
            notes: `Missing Naukri chatbot choice: "${rawQuestion.slice(0, 110)}"`,
            missingQuestions: missing,
          };
        }

        await clickNaukriRadioEntry(pickedEntry);
        recordFlightEvent('naukri_chatbot', 'selected_radio', {
          question: rawQuestion.slice(0, 100),
          option: pickedEntry.text.slice(0, 80),
        });
        stepAnswered = true;
        answeredCount += 1;
      }

      // ----------------------------------------------------------------------
      // Priority 2: Multi-Select Checkboxes inside Naukri Chatbot
      // ----------------------------------------------------------------------
      if (!stepAnswered) {
        const activeCheckboxes = queryAllDeep(
          drawer,
          '.multicheckboxes-container input[type="checkbox"]:not([disabled]), input[type="checkbox"]:not([disabled])'
        ).filter(
          (cb) => isActiveChatbotControl(cb, drawer, lastBotMsg) && isControlOrLabelVisible(cb)
        );

        if (activeCheckboxes.length > 0) {
          const cbItems = activeCheckboxes
            .map((cb, idx) => {
              const lbl =
                findAssociatedLabelElement(cb) ||
                cb.closest('label, [class*="checkbox" i]');
              const txt = (lbl?.textContent || cb.value || '').replace(/\s+/g, ' ').trim();
              return { fieldId: `nk_cb_${idx}`, cb, lbl, text: txt };
            })
            .filter((x) => x.text);

          if (cbItems.length > 0) {
            const aiCbResp = await resolveFieldsWithGeminiRetry({
              type: 'CONTENT_RESOLVE_FIELDS',
              company: application?.company || 'Naukri Employer',
              roleTitle: application?.roleTitle || '',
              sourcePortal: 'Naukri',
              fields: cbItems.map((it) => ({
                fieldId: it.fieldId,
                label: `${rawQuestion} — Option: ${it.text}`,
                type: 'checkbox',
                required: false,
                options: ['true', 'false'],
              })),
            });
            const resolvedMap = new Map((aiCbResp.resolved || []).map((r) => [r.fieldId, r]));
            let checkedAny = false;
            for (const it of cbItems) {
              const dec = resolvedMap.get(it.fieldId);
              if (dec?.known && /^(true|yes|checked|1)/i.test(String(dec.value).trim())) {
                setCheckboxControlState(it.cb, true);
                checkedAny = true;
              }
            }
            if (!checkedAny && cbItems.length > 0) {
              const noneOpt = cbItems.find((it) => /\b(none|not applicable|n\/a)\b/i.test(it.text));
              if (noneOpt) {
                setCheckboxControlState(noneOpt.cb, true);
                checkedAny = true;
              }
            }
            if (checkedAny) {
              stepAnswered = true;
              answeredCount += 1;
            }
          }
        }
      }

      // ----------------------------------------------------------------------
      // Priority 3: Date / Month-Year Start-Date Picker & Dropdown Selects
      // ----------------------------------------------------------------------
      if (!stepAnswered) {
        const dateOrSelRes = await tryFillNaukriDateOrDropdownWidget(
          drawer,
          lastBotMsg,
          rawQuestion,
          profile,
          application
        );
        if (dateOrSelRes.handled) {
          if (dateOrSelRes.filled) {
            stepAnswered = true;
            answeredCount += 1;
          } else {
            if (dateOrSelRes.missingQuestion) {
              const missing = [
                { question: dateOrSelRes.missingQuestion, fieldType: 'text', options: [] },
              ];
              renderMissingDetailsOverlay(application, missing);
              return {
                done: true,
                status: 'needs_human_click',
                notes: `Missing Naukri date detail: "${rawQuestion.slice(0, 110)}"`,
                missingQuestions: missing,
              };
            }
            return {
              done: true,
              status: 'needs_human_click',
              notes: `Paused on Naukri date/dropdown widget ("${rawQuestion.slice(0, 100)}") — left tab open rather than submitting default date.`,
            };
          }
        }
      }

      // ----------------------------------------------------------------------
      // Priority 4: Explicit Resume Upload Prompt (ONLY when bot explicitly asks to upload Resume/CV!)
      // ----------------------------------------------------------------------
      if (!stepAnswered) {
        const hasActiveFileInp = queryAllDeep(drawer, 'input[type="file"]:not([disabled])').some(
          (inp) => isActiveChatbotControl(inp, drawer, lastBotMsg)
        );
        if (hasActiveFileInp && /\b(upload|attach|share|submit)\b.*\b(resume|cv)\b/i.test(rawQuestion)) {
          const up = attachResumePdfToFileInputs(profile, drawer, {
            allowNaukriChatbotUpload: true,
          });
          if (up.attachedCount > 0) {
            stepAnswered = true;
            answeredCount += 1;
          }
        }
      }

      // ----------------------------------------------------------------------
      // Priority 5: Genuinely Visible & Editable Text / Number / Contenteditable Chat Input
      // ----------------------------------------------------------------------
      if (!stepAnswered) {
        const visibleChatInputs = queryAllDeep(
          drawer,
          '[contenteditable="true"].textArea, [contenteditable="true"], input[type="text"]:not([readonly]):not([disabled]), input[type="number"]:not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])'
        ).filter((el) => isElementVisible(el) && isActiveChatbotControl(el, drawer, lastBotMsg));

        const chatInput = visibleChatInputs[0] || null;
        if (chatInput) {
          let resolvedValue = lookupSavedAnswer(rawQuestion, profile.customAnswers);

          // Only use fast deterministic shortcut for unambiguous contact/CTC/notice prompts — always send experience/date/skill/open prompts to Gemini!
          if (
            !resolvedValue &&
            /\b(current\s*ctc|expected\s*ctc|notice\s*period|email\s*id|mobile\s*number|phone\s*number)\b/i.test(
              rawQuestion
            )
          ) {
            resolvedValue = deterministicExactValue(chatInput, rawQuestion.toLowerCase(), profile);
          }

          let aiOk = true;
          if (!resolvedValue) {
            const aiResp = await resolveFieldsWithGeminiRetry({
              type: 'CONTENT_RESOLVE_FIELDS',
              company: application?.company || 'Naukri Employer',
              roleTitle: application?.roleTitle || '',
              sourcePortal: 'Naukri',
              fields: [
                {
                  fieldId: 'naukri_chat_q',
                  label: rawQuestion,
                  type: chatInput.type === 'number' ? 'number' : 'text',
                  required: true,
                  options: [],
                },
              ],
            });
            aiOk = aiResp.ok;
            const hit = aiResp.resolved?.[0];
            if (hit?.known && hit.value) {
              resolvedValue = hit.value;
            }
          }

          if (
            resolvedValue &&
            isPastStartDateField(rawQuestion) &&
            valueLooksLikeTodayMonthYear(resolvedValue, profile?.resumeText || '')
          ) {
            resolvedValue = '';
          }

          if (!resolvedValue) {
            if (!aiOk) {
              return {
                done: true,
                status: 'needs_human_click',
                notes: 'Gemini field resolver timed out on Naukri chatbot — left tab open.',
              };
            }
            const missing = [{ question: rawQuestion, fieldType: 'text', options: [] }];
            renderMissingDetailsOverlay(application, missing);
            return {
              done: true,
              status: 'needs_human_click',
              notes: `Missing Naukri chatbot detail: "${rawQuestion.slice(0, 120)}"`,
              missingQuestions: missing,
            };
          }

          if (await setNaukriChatTextInput(chatInput, resolvedValue)) {
            stepAnswered = true;
            answeredCount += 1;
            recordFlightEvent('naukri_chatbot', 'typed_text_answer', {
              question: rawQuestion.slice(0, 110),
              valueLen: String(resolvedValue).length,
            });
          }
        }
      }

      // NEVER click Send/Save if we couldn't answer the current chatbot widget (prevents submitting default "Dec 2026" or looping!)
      if (!stepAnswered) {
        recordFlightEvent('naukri_chatbot', 'widget_unanswered_paused', {
          question: rawQuestion.slice(0, 110),
        });
        return {
          done: true,
          status: 'needs_human_click',
          notes: `Naukri chatbot requires custom interaction ("${rawQuestion.slice(0, 110)}") — left tab open.`,
        };
      }

      await sleep(380);
      const sendBtn = queryAllDeep(
        drawer,
        '.sendMsg, .chatbot_SendButton, button[class*="send" i], .send-button, button[class*="save" i], button[type="submit"]'
      ).find((b) => isElementVisible(b) && !isButtonDisabled(b));

      if (sendBtn) {
        await notifyBackgroundExpectingNavigation(application);
        await dispatchTrustedOrHumanClick(sendBtn, 'naukri_send');
      }
      await sleep(1100);
    }

    if (await checkPopupTabTransferred(application)) {
      return {
        done: true,
        status: 'awaiting_popup_tab',
        notes: 'Redirected from Naukri to external company career tab.',
      };
    }
    if (detectPositiveSubmissionConfirmation()) {
      return {
        done: true,
        status: 'applied_form',
        notes: `Applied & verified on Naukri (${answeredCount} chatbot answer(s)).`,
      };
    }

    const stillOpenDrawer = queryOneDeep(
      document,
      '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"]'
    );
    if (stillOpenDrawer && isElementVisible(stillOpenDrawer)) {
      return {
        done: true,
        status: 'needs_human_click',
        notes: 'Naukri chatbot still awaiting final response — left tab open.',
      };
    }
    return { done: false };
  }

  // ============================================================================
  // 6. Strict Post-Submit Verifier (Cross-Site Redirect Follow + 2-Round Error Repair)
  // ============================================================================
  async function notifyBackgroundExpectingNavigation(application) {
    try {
      await chrome.runtime.sendMessage({
        type: 'CONTENT_EXPECTING_NAVIGATION_OR_POPUP',
        applicationId: application?.id || '',
        sourceUrl: window.location.href,
      });
    } catch {
      // ignore
    }
  }

  function extractRootDomain(rawUrl = '') {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
      const parts = host.split('.');
      return parts.length >= 2 ? parts.slice(-2).join('.') : host;
    } catch {
      return '';
    }
  }

  async function handleRedirectInterstitialIfPresent(application) {
    if (hasOpenApplicationModal() || countVisibleFormInputs(document) >= 2) {
      return { handled: false };
    }
    const text = (document.body?.innerText || '').slice(0, 2600);
    const isInterstitial =
      /\b(redirecting\s+(you\s+)?to|taking\s+you\s+to|forwarding\s+(you\s+)?to|you\s+are\s+being\s+redirected|please\s+wait\s+while\s+we\s+redirect|leaving\s+\S+\s+and\s+going\s+to|click\s+here\s+if\s+you\s+are\s+not\s+redirected)\b/i.test(
        text
      );
    if (!isInterstitial) return { handled: false };

    showBanner('Portal redirecting to company career site — following redirect...', 'green');
    const startUrl = window.location.href;
    const waitStart = Date.now();
    while (Date.now() - waitStart < 3600) {
      await sleep(450);
      if (await checkPopupTabTransferred(application)) {
        return { handled: true, status: 'awaiting_popup_tab' };
      }
      if (window.location.href !== startUrl) {
        return { handled: false }; // Already navigated in-place; continue normal apply flow!
      }
    }

    const manualRedirectLink = queryAllDeep(document, 'a[href], button, [role="button"]').find(
      (el) => {
        if (!isElementVisible(el) || isButtonDisabled(el)) return false;
        const bt = extractCleanButtonTexts(el).join(' ');
        return /\b(click\s+here|continue|proceed|go\s+to\s+company|apply\s+on\s+company|open\s+link)\b/i.test(
          bt
        );
      }
    );
    if (manualRedirectLink) {
      await notifyBackgroundExpectingNavigation(application);
      await dispatchTrustedOrHumanClick(manualRedirectLink, 'redirect_interstitial');
      await sleep(1200);
      if (await checkPopupTabTransferred(application)) {
        return { handled: true, status: 'awaiting_popup_tab' };
      }
      return { handled: true, status: 'navigating_to_form' };
    }

    return { handled: true, status: 'navigating_to_form' };
  }

  async function verifySubmissionOutcome({
    profile,
    application,
    submitBtn,
    beforeUrl,
    beforeInputCount,
    taggedFieldMap,
    totalFilled,
    totalAttached,
    repairAttempt = 0,
    redirectDepth = 0,
  }) {
    await waitForSubmissionSettle(6200);

    // 0a. Did clicking Submit / Apply open a new company career tab (even with rel="noopener")?
    if (await checkPopupTabTransferred(application)) {
      showBanner('Followed external redirect to company career tab — applying there...', 'green');
      return { status: 'awaiting_popup_tab' };
    }

    // 0b. Did clicking Submit land on a "Redirecting you to company site..." interstitial?
    const redirInterstitial = await handleRedirectInterstitialIfPresent(application);
    if (redirInterstitial.handled) {
      return { status: redirInterstitial.status };
    }

    // 1. Did an Email-Apply popup open ("Send your resume to xyz@company.com")?
    const emailPopup = detectRecruiterEmailPopup();
    if (emailPopup) {
      return convertJobToEmailOutreach(
        application,
        emailPopup.recruiterEmail,
        emailPopup.instructions
      );
    }

    // 2. Did an OTP / CAPTCHA gate appear after clicking Submit?
    const postGate = detectCaptchaOrOtpGate();
    if (postGate && postGate !== 'PORTAL_LIMIT') {
      showBanner(`Almost done — ${postGate}`, 'amber');
      return {
        status: 'needs_human_click',
        notes: postGate,
        closeTab: false,
      };
    }

    const root = getActiveFormRoot();
    const visibleErrors = collectVisibleFormErrors(root, { includeHtml5Invalid: true });

    // 3. Deterministic positive confirmation ONLY when zero form errors are visible
    if (
      visibleErrors.length === 0 &&
      detectPositiveSubmissionConfirmation(beforeUrl, beforeInputCount)
    ) {
      recordFlightEvent('verify_submit', 'confirmed_deterministic', {
        afterUrl: window.location.href.split('?')[0],
      });
      showBanner('Verified: application submitted successfully!', 'green');
      return {
        status: 'applied_form',
        notes: `Verified submitted (${totalFilled} fields + Resume PDF).`,
        filledCount: totalFilled,
        attachedCount: totalAttached,
        closeTab: true,
      };
    }

    // 3b. Did clicking Submit redirect the SAME TAB to an external company career site (or new ATS domain) that still needs applying?
    const beforeDomain = extractRootDomain(beforeUrl);
    const nowDomain = extractRootDomain(window.location.href);
    if (
      redirectDepth < 2 &&
      beforeDomain &&
      nowDomain &&
      beforeDomain !== nowDomain &&
      visibleErrors.length === 0 &&
      (findInitialApplyTrigger(application) ||
        hasGenuineApplicationFormOnScreen() ||
        findEmbeddedAtsIframe() ||
        detectPortalLoginGate(document).isLoginGate)
    ) {
      showBanner(
        `Redirected to ${nowDomain} — continuing application automatically on company site...`,
        'green'
      );
      return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
    }

    // 4. Ask Gemini Page-State Verifier to inspect actual DOM errors, per-field errors, missed radios/checkboxes, popups, or confirmation
    const aiCheck = await askAiForActionOrVerification(
      'verify_submit',
      application,
      root,
      beforeUrl,
      taggedFieldMap
    );
    const analysis = aiCheck?.analysis;
    recordFlightEvent('verify_submit', 'ai_verification_result', {
      repairAttempt,
      state: analysis?.state || '',
      visibleErrorsCount: visibleErrors.length,
      fixesCount: analysis?.fieldFixes?.length || 0,
    });

    if (analysis?.state === 'recruiter_email_popup' && analysis.recruiterEmail) {
      return convertJobToEmailOutreach(
        application,
        analysis.recruiterEmail,
        analysis.emailInstructions
      );
    }

    if (analysis?.state === 'human_gate') {
      const reason = analysis.humanGateReason || 'Human verification required on portal';
      showBanner(`Paused: ${reason}`, 'amber');
      return {
        status: 'needs_human_click',
        notes: reason,
        closeTab: false,
      };
    }

    if (analysis?.state === 'confirmed_submitted' && visibleErrors.length === 0) {
      showBanner('Verified: application submitted successfully!', 'green');
      return {
        status: 'applied_form',
        notes: `Verified submitted (${totalFilled} fields + Resume PDF).`,
        filledCount: totalFilled,
        attachedCount: totalAttached,
        closeTab: true,
      };
    }

    const deferredAiMissing =
      Array.isArray(analysis?.missingQuestions) && analysis.missingQuestions.length > 0
        ? analysis.missingQuestions
        : null;
    // Try the profile / Q&A vault / AI repair fill first; only pause when no repair rounds remain.
    if (deferredAiMissing && repairAttempt >= 2) {
      const qSummary = analysis.missingQuestions
        .slice(0, 3)
        .map((q) => q.question)
        .join('; ');
      renderMissingDetailsOverlay(application, analysis.missingQuestions);
      showBanner(`Missing mandatory detail: ${qSummary.slice(0, 90)}`, 'amber');
      return {
        status: 'needs_human_click',
        notes: `Missing required detail(s): ${qSummary}`.slice(0, 500),
        missingQuestions: analysis.missingQuestions,
        closeTab: false,
      };
    }

    // 5. Up to 2 rounds of closed-loop validation / format / typeahead / missed-radio / missed-consent auto-repair!
    if (repairAttempt < 2) {
      let fixedAny = false;

      if (
        Array.isArray(analysis?.fieldFixes) &&
        analysis.fieldFixes.length > 0 &&
        taggedFieldMap
      ) {
        for (const fix of analysis.fieldFixes) {
          const entry = taggedFieldMap.get(fix.fieldId);
          if (entry && (await applyTaggedControlFix(entry, fix.fixedValue))) {
            fixedAny = true;
          }
        }
      }

      // Re-scan active form in case clicking Submit revealed conditional required fields or unselected controls
      const postFill = await fillAndValidateVisibleForm(profile, application);
      if (postFill.filledCount > 0) {
        fixedAny = true;
      }

      if (postFill.missingQuestions.length > 0) {
        const qSummary = postFill.missingQuestions
          .slice(0, 3)
          .map((q) => q.question)
          .join('; ');
        renderMissingDetailsOverlay(application, postFill.missingQuestions);
        showBanner(`Missing mandatory detail: ${qSummary.slice(0, 90)}`, 'amber');
        return {
          status: 'needs_human_click',
          notes: `Missing required detail(s): ${qSummary}`.slice(0, 500),
          missingQuestions: postFill.missingQuestions,
          closeTab: false,
        };
      }

      if (!fixedAny && deferredAiMissing) {
        const qSummary = deferredAiMissing
          .slice(0, 3)
          .map((q) => q.question)
          .join('; ');
        renderMissingDetailsOverlay(application, deferredAiMissing);
        showBanner(`Missing mandatory detail: ${qSummary.slice(0, 90)}`, 'amber');
        return {
          status: 'needs_human_click',
          notes: `Missing required detail(s): ${qSummary}`.slice(0, 500),
          missingQuestions: deferredAiMissing,
          closeTab: false,
        };
      }

      if (fixedAny) {
        showBanner(
          `Auto-fixed form validation error (round ${repairAttempt + 1}/2) — retrying Submit...`,
          'green'
        );
        await sleep(600);
        const activeRoot = getActiveFormRoot();
        scrollFormToRevealActions(activeRoot);
        const retryButtons = findFormActionButtons(activeRoot, { hasFormControls: true });
        const btnToClick = retryButtons.submitBtn || submitBtn;
        if (btnToClick && isElementVisible(btnToClick) && !isButtonDisabled(btnToClick)) {
          await humanPause(550, 950);
          await notifyBackgroundExpectingNavigation(application);
          await dispatchTrustedOrHumanClick(btnToClick, 'retry_submit');
          return verifySubmissionOutcome({
            profile,
            application,
            submitBtn: btnToClick,
            beforeUrl,
            beforeInputCount,
            taggedFieldMap: postFill.taggedFieldMap?.size ? postFill.taggedFieldMap : taggedFieldMap,
            totalFilled: totalFilled + postFill.filledCount,
            totalAttached: Math.max(totalAttached, postFill.attachedCount),
            repairAttempt: repairAttempt + 1,
            redirectDepth,
          });
        }
      }

      // 6. If clicking Submit opened a secondary "Confirm & Send" or "Continue to Company Site" dialog button, click it once and verify
      if (
        analysis?.state === 'click_action' &&
        analysis.targetButtonId &&
        aiCheck?.buttonMap?.has(analysis.targetButtonId)
      ) {
        const confirmBtn = aiCheck.buttonMap.get(analysis.targetButtonId);
        if (confirmBtn && confirmBtn !== submitBtn && isElementVisible(confirmBtn)) {
          await notifyBackgroundExpectingNavigation(application);
          await dispatchTrustedOrHumanClick(confirmBtn, 'confirm_dialog_submit');
          return verifySubmissionOutcome({
            profile,
            application,
            submitBtn: confirmBtn,
            beforeUrl,
            beforeInputCount,
            taggedFieldMap,
            totalFilled,
            totalAttached,
            repairAttempt: repairAttempt + 1,
            redirectDepth,
          });
        }
      }
    }

    // NEVER falsely mark applied_form or close the tab when an error occurred or confirmation wasn't shown!
    const errDetail =
      analysis?.errorSummary ||
      visibleErrors[0] ||
      'Portal did not confirm submission (form still open — left tab open for inspection).';
    if (
      /\blocation\s+alert\b[\s\S]{0,90}\bonly\s+candidates\s+who\s+currently\s+reside\s+in\b/i.test(
        `${errDetail} ${visibleErrors.join(' ')}`
      )
    ) {
      const skipLocNote = `Skipped (employer hard residency filter): ${errDetail}`.slice(0, 500);
      showBanner(skipLocNote, 'amber');
      return {
        status: 'skipped_portal_limit',
        notes: skipLocNote,
        closeTab: true,
      };
    }
    showBanner(`Not confirmed submitted: ${errDetail}`, 'red');
    return {
      status: 'needs_human_click',
      notes: `Form error / unconfirmed submit: ${errDetail}`.slice(0, 500),
      closeTab: false,
    };
  }

  // ============================================================================
  // 7. End-to-End Autonomous Apply Orchestrator (14 ATS Skills + Auto Google SSO + Cross-Site Redirects)
  // ============================================================================
  function findAnyCandidateFormIframe() {
    if (window !== window.top) return null;
    const allFrames = queryAllDeep(document, 'iframe');
    return (
      allFrames.find((f) => {
        if (!isElementVisible(f)) return false;
        const rect = f.getBoundingClientRect();
        if (rect.width < 260 || rect.height < 180) return false;
        const sig = `${f.src || ''} ${f.id || ''} ${f.name || ''} ${f.className || ''}`.toLowerCase();
        if (
          /(recaptcha|hcaptcha|turnstile|cloudflare|googletagmanager|doubleclick|googlesyndication|youtube\.com|vimeo\.com|facebook\.com|analytics|hotjar|intercom)/i.test(
            sig
          )
        ) {
          return false;
        }
        return true;
      }) || null
    );
  }

  function findEmbeddedAtsIframe() {
    if (window !== window.top) return null;
    const iframes = queryAllDeep(
      document,
      'iframe[src*="smartapply.indeed"], iframe[src*="apply.indeed"], iframe[src*="indeedapply"], iframe[name*="indeedapply" i], iframe[id*="indeedapply" i], iframe[src*="greenhouse.io"], iframe#grnhse_iframe, iframe[src*="lever.co"], iframe[src*="ashbyhq.com"], iframe[src*="myworkdayjobs.com"], iframe[src*="smartrecruiters.com"], iframe[src*="icims.com"], iframe[src*="workable.com"], iframe[src*="bamboohr.com"], iframe[src*="recruitee.com"], iframe[src*="applytojob.com"], iframe[src*="darwinbox"], iframe[src*="taleo.net"], iframe[src*="successfactors"], iframe[src*="personio"], iframe[src*="zohorecruit"], iframe[src*="freshteam"]'
    );
    return (
      iframes.find((f) => {
        if (!isElementVisible(f)) return false;
        const r = f.getBoundingClientRect();
        return r.width >= 220 && r.height >= 140;
      }) || null
    );
  }

  function hasOpenApplicationModal() {
    const adapter = getActiveAdapter();
    const selectors = [
      adapter?.modalSelectors || '',
      'dialog[open]',
      '.jobs-easy-apply-modal',
      '[data-test-modal-id="easy-apply-modal"]',
      '.chatbot_DrawerContentWrapper',
      '[data-automation-id="applyModal"]',
    ]
      .filter(Boolean)
      .join(', ');
    const modals = queryAllDeep(document, selectors);
    return modals.some((m) => {
      if (!isElementVisible(m)) return false;
      if (typeof adapter?.isGenuineModal === 'function' && adapter.modalSelectors) {
        try {
          if (m.matches?.(adapter.modalSelectors)) return adapter.isGenuineModal(m);
        } catch {
          // ignore
        }
      }
      if (m.tagName === 'DIALOG') {
        const sample = (m.innerText || m.textContent || '').slice(0, 700);
        return (
          countVisibleFormInputs(m) >= 1 ||
          /\b(apply\s+to\s+\S|\d+\s*\/\s*\d+\s*pages?|contact\s+info|resume|review\s+your\s+application|submit\s+application)\b/i.test(
            sample
          )
        );
      }
      return true;
    });
  }

  function getActiveStepHeading(root = document) {
    const scope = root && root !== document ? root : document;
    const headingNodes = queryAllDeep(
      scope,
      'h1, h2, h3, h4, [role="heading"], [id*="jobs-apply-header" i], [data-automation-id="progressBar"], .artdeco-completeness-meter-linear__progress-element, [aria-label*="progress" i], [class*="step-title" i], [class*="stepHeader" i]'
    );
    const parts = [];
    const seen = new Set();
    for (const h of headingNodes) {
      if (!isElementVisible(h)) continue;
      const t = (
        h.innerText ||
        h.textContent ||
        h.getAttribute('aria-valuenow') ||
        h.getAttribute('aria-label') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        parts.push(t.slice(0, 70));
        if (parts.length >= 3) break;
      }
    }
    if (scope !== document) {
      const topText = (scope.innerText || scope.textContent || '').slice(0, 700);
      const progressMatch = topText.match(
        /\b(\d+\s*\/\s*\d+\s*pages?|step\s+\d+\s+of\s+\d+|\d{1,3}%)\b/i
      );
      if (progressMatch && !seen.has(progressMatch[1].toLowerCase())) {
        parts.push(progressMatch[1]);
      }
    }
    return parts.join(' | ').slice(0, 180);
  }

  function buildQuickControlSignature(root = document) {
    const nodes = queryAllDeep(
      root,
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea, [role="combobox"], [role="radiogroup"]'
    )
      .filter((el) => !isNonApplicationChromeControl(el) && isControlOrLabelVisible(el))
      .slice(0, 10);
    return nodes
      .map((el) => `${el.tagName}:${el.id || el.name || getCleanFieldLabel(el).slice(0, 24)}`)
      .join('|');
  }

  function detectPortalLoginGate(scope = document) {
    const host = window.location.hostname.toLowerCase();
    const pathAndQuery = `${window.location.pathname}${window.location.search}`.toLowerCase();

    const visiblePasswords = queryAllDeep(scope, 'input[type="password"]').filter((p) =>
      isElementVisible(p)
    );
    const inputCount = countVisibleFormInputs(scope);

    if (
      host.includes('linkedin.com') &&
      (pathAndQuery.includes('/authwall') ||
        pathAndQuery.includes('/login') ||
        pathAndQuery.includes('/uas/login') ||
        (!findInitialApplyTrigger() &&
          !hasOpenApplicationModal() &&
          Boolean(
            queryOneDeep(
              document,
              'a.nav__button-secondary[href*="login"], form.login__form, .sign-in-form, [data-id="sign-in-form"]'
            )
          )))
    ) {
      return { isLoginGate: true, reason: 'LinkedIn sign-in gate' };
    }

    if (visiblePasswords.length > 0 && inputCount <= 5) {
      return { isLoginGate: true, reason: 'Portal sign-in / password gate' };
    }

    // Universal Google-first & Social SSO gate detection (catches Eightfold AI / Microsoft Careers / modern password-less social SSO popups & pages!)
    const googleBtn = findGoogleSsoButtonOnPage(scope);
    const hasCompetingSso = queryAllDeep(scope, 'button, a[href], [role="button"]').some(
      (b) => isElementVisible(b) && isCompetingSsoBtn(b)
    );

    if (googleBtn && !hasOpenApplicationModal()) {
      const insideAuthOrPopupContainer = Boolean(
        googleBtn.closest?.(
          'dialog[open], [role="dialog"], [aria-modal="true"], .modal, [class*="modal" i], [class*="popup" i], [class*="dialog" i], [class*="drawer" i], [class*="login" i], [class*="signin" i], [class*="sign-in" i], [class*="auth" i], [class*="sso" i], [class*="social" i]'
        )
      );
      if (
        insideAuthOrPopupContainer ||
        (!hasGenuineApplicationFormOnScreen() &&
          (hasCompetingSso || !findInitialApplyTrigger() || visiblePasswords.length > 0))
      ) {
        return { isLoginGate: true, reason: 'Google SSO sign-in prompt' };
      }
    }

    if (!hasGenuineApplicationFormOnScreen() && !findInitialApplyTrigger()) {
      if (hasCompetingSso) {
        return { isLoginGate: true, reason: 'Portal social SSO sign-in gate' };
      }
      if (
        /\b(\/login|\/signin|\/sign-in|\/authwall|\/uas\/login|\/account\/login|\/users\/sign_in|\/candidate\/login)\b/i.test(
          pathAndQuery
        )
      ) {
        return { isLoginGate: true, reason: 'Portal sign-in URL gate' };
      }
      if (inputCount <= 3) {
        const pageHeadings = queryAllDeep(
          scope,
          'h1, h2, h3, [class*="title" i], [class*="heading" i]'
        ).filter((h) => isElementVisible(h));
        for (const h of pageHeadings) {
          const hTxt = (h.textContent || '').replace(/\s+/g, ' ').trim();
          if (
            /^(sign\s*in|log\s*in|sign\s*in\s+to\s+(continue|apply|your\s+account)|choose\s+how\s+to\s+sign\s+in|log\s*in\s+to\s+apply|continue\s+to\s+apply|sign\s*up\s+to\s+apply|create\s+an?\s+account\s+to\s+apply)$/i.test(
              hTxt
            )
          ) {
            return { isLoginGate: true, reason: `Portal login screen (${hTxt.slice(0, 40)})` };
          }
        }
      }
    }

    const dialogs = queryAllDeep(
      document,
      'dialog[open], [role="dialog"], [aria-modal="true"], .modal, [class*="login-modal" i], [class*="auth-modal" i], [class*="signin" i]'
    ).filter((d) => isElementVisible(d) && countVisibleFormInputs(d) <= 4);

    for (const dlg of dialogs) {
      if (hasOpenApplicationModal() && dlg.matches?.('.jobs-easy-apply-modal, dialog[open]')) {
        continue;
      }
      const dlgHeading = (
        dlg.querySelector('h1, h2, h3, [class*="title" i], [class*="header" i]')?.textContent || ''
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (
        /\b(sign\s*in|log\s*in|login|welcome\s+back|continue\s+to\s+apply|sign\s*up\s+to\s+apply|create\s+an?\s+account\s+to\s+apply|choose\s+how\s+to\s+sign\s+in)\b/i.test(
          dlgHeading
        )
      ) {
        return { isLoginGate: true, reason: `Portal login modal (${dlgHeading.slice(0, 40)})` };
      }
    }

    return { isLoginGate: false, reason: '' };
  }

  function isGoogleSignInElement(el) {
    if (!el || isCompetingSsoBtn(el)) return false;
    const matched = findGoogleSsoButtonOnPage(document);
    if (matched && (el === matched || el.contains?.(matched) || matched.contains?.(el))) {
      return true;
    }
    const probe = [
      ...extractCleanButtonTexts(el),
      el.getAttribute?.('aria-label') || '',
      el.getAttribute?.('title') || '',
      el.getAttribute?.('href') || '',
      el.getAttribute?.('data-provider') || '',
      el.getAttribute?.('data-idp') || '',
      el.getAttribute?.('data-test-id') || '',
      el.getAttribute?.('data-testid') || '',
    ]
      .join(' ')
      .toLowerCase();
    return (
      /\b(google|google_auth|google_login|accounts\.google\.com)\b/.test(probe) &&
      !/\b(google\s+maps|google\s+play|play\s+store|google\s+drive|google\s+docs|google\s+scholar|google\s+cloud|translate|recaptcha)\b/.test(
        probe
      )
    );
  }

  async function attemptAutomaticGoogleSsoLogin(application, explicitBtn = null) {
    const hostKey = `rp_google_sso_ts::${application?.id || 'manual'}::${window.location.hostname.toLowerCase()}`;
    try {
      const prevTs = Number(sessionStorage.getItem(hostKey) || '0');
      if (prevTs && Date.now() - prevTs < 60000) {
        return { attempted: false };
      }
    } catch {
      // ignore storage errors
    }

    let ssoBtn = explicitBtn || findGoogleSsoButtonOnPage(document);
    if (!ssoBtn) return { attempted: false };

    if (ssoBtn.tagName === 'IFRAME') {
      const clickableWrapper = ssoBtn.closest('button, a[href], [role="button"]');
      if (clickableWrapper && isElementVisible(clickableWrapper)) {
        ssoBtn = clickableWrapper;
      } else {
        return { attempted: false };
      }
    }

    try {
      sessionStorage.setItem(hostKey, String(Date.now()));
    } catch {
      // ignore
    }

    // Do not count the Google SSO login step against the 3-attempt document cap if SSO uses a child tab or popup!
    try {
      const attemptKey = `${application?.id || 'manual'}::${window.location.href.split('#')[0]}`;
      if (window.__ROLEPILOT_DOC_ATTEMPTS_MAP__?.[attemptKey] > 0) {
        window.__ROLEPILOT_DOC_ATTEMPTS_MAP__[attemptKey] -= 1;
      }
    } catch {
      // ignore
    }

    try {
      await chrome.runtime.sendMessage({
        type: 'CONTENT_STARTING_GOOGLE_SSO',
        applicationId: application?.id || '',
      });
    } catch {
      // ignore
    }

    const btnLabel = (extractCleanButtonTexts(ssoBtn)[0] || 'Continue with Google').slice(0, 44);
    showBanner(
      `Login required — automatically clicking "${btnLabel}" (keeping this job tab open)...`,
      'green'
    );
    await humanPause(650, 1250);
    recordFlightEvent('auth', 'clicking_google_sso', {
      label: btnLabel,
      host: window.location.hostname.toLowerCase(),
    });
    await dispatchTrustedOrHumanClick(ssoBtn, `google_sso:${btnLabel}`);
    await sleep(1200);

    return { attempted: true, status: 'awaiting_google_sso' };
  }

  // Returns the absolute http(s) URL an external "Apply on company site" anchor points to, or '' if the control
  // is script-driven (button, javascript:, '#').
  function resolveExternalApplyHref(el) {
    try {
      const a = el?.closest?.('a[href]') || el?.querySelector?.('a[href]') || null;
      if (!a) return '';
      const raw = String(a.getAttribute('href') || '').trim();
      if (!raw || raw.startsWith('#') || /^javascript:/i.test(raw) || /^mailto:/i.test(raw)) return '';
      const abs = new URL(raw, window.location.href).href;
      if (!/^https?:/i.test(abs)) return '';
      if (abs.split('#')[0] === window.location.href.split('#')[0]) return '';
      return abs;
    } catch {
      return '';
    }
  }

  async function checkPopupTabTransferred(application) {
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CONTENT_CHECK_POPUP_TRANSFERRED',
        applicationId: application?.id || '',
      });
      return Boolean(resp?.transferred);
    } catch {
      return false;
    }
  }

  function findScrollableModalChildren(root) {
    if (!root || root === document) return [];
    return Array.from(root.querySelectorAll('div, section, form'))
      .filter((el) => {
        if (!isElementVisible(el) || el.scrollHeight <= el.clientHeight + 40) return false;
        const oy = window.getComputedStyle(el).overflowY;
        return oy === 'auto' || oy === 'scroll';
      })
      .slice(0, 6);
  }

  async function preScrollFormToMountFields(root = document) {
    try {
      const explicit = queryAllDeep(
        root !== document ? root : document,
        '.jobs-easy-apply-content, .artdeco-modal__content, [class*="ia-BasePage" i], [class*="modal-body" i]'
      ).filter((c) => isElementVisible(c));
      const containers = Array.from(new Set([...explicit, ...findScrollableModalChildren(root)]));

      for (const c of containers) {
        if (c.scrollHeight > c.clientHeight + 60 && typeof c.scrollTo === 'function') {
          c.scrollTo({ top: c.scrollHeight, behavior: 'instant' });
          await sleep(140);
          c.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    } catch {
      // ignore
    }
  }

  function scrollFormToRevealActions(root = document) {
    try {
      if (root && root !== document && typeof root.scrollTo === 'function') {
        root.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
      }
      const explicit = queryAllDeep(
        root !== document ? root : document,
        '.jobs-easy-apply-content, .artdeco-modal__content, [class*="ia-BasePage" i], [class*="modal-body" i]'
      );
      const scrollableBodies = Array.from(
        new Set([...explicit, ...findScrollableModalChildren(root)])
      );
      for (const bodyEl of scrollableBodies) {
        if (bodyEl && typeof bodyEl.scrollTo === 'function') {
          bodyEl.scrollTo({
            top: bodyEl.scrollHeight,
            behavior: 'instant',
          });
        }
      }
      if (root === document) {
        window.scrollTo({
          top: Math.max(
            document.body?.scrollHeight || 0,
            document.documentElement?.scrollHeight || 0
          ),
          behavior: 'instant',
        });
      }
    } catch {
      // ignore scroll restrictions
    }
  }

  async function waitForStepContentSettle(maxWaitMs = 3600) {
    const start = Date.now();
    let sawHeavyTransitionLoader = false;
    while (Date.now() - start < (sawHeavyTransitionLoader ? Math.max(maxWaitMs, 12000) : maxWaitMs)) {
      const heavyLoader = queryOneDeep(
        document,
        '[data-automation-id="applyFlowLoadingPage"], [data-testid="loading-indicator"], .ia-BasePage-component [role="progressbar"]'
      );
      if (heavyLoader && isElementVisible(heavyLoader)) {
        sawHeavyTransitionLoader = true;
        await sleep(380);
        continue;
      }
      const busy = queryOneDeep(
        document,
        '[aria-busy="true"], .artdeco-loader, [class*="ia-Loading" i], [class*="skeleton" i], [data-testid*="loading" i], [data-automation-id*="loadingSpinner" i]'
      );
      if (!busy || !isElementVisible(busy)) {
        if (sawHeavyTransitionLoader) await sleep(420);
        return;
      }
      await sleep(350);
    }
  }

  async function waitForPortalPageHydration(maxWaitMs = 6000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      if (
        detectPositiveSubmissionConfirmation() ||
        detectRecruiterEmailPopup() ||
        detectCaptchaOrOtpGate() ||
        findEmbeddedAtsIframe() ||
        hasOpenApplicationModal() ||
        findInitialApplyTrigger() ||
        countVisibleFormInputs() >= 2
      ) {
        return;
      }
      const activeRoot = getActiveFormRoot();
      const { submitBtn, nextBtn } = findFormActionButtons(activeRoot, {
        hasFormControls: activeRoot !== document || countVisibleFormInputs(activeRoot) > 0,
      });
      if (submitBtn || nextBtn) return;

      const bodyLower = (document.body?.innerText || '').slice(0, 4000).toLowerCase();
      if (
        bodyLower.includes('no longer accepting applications') ||
        bodyLower.includes("page you are looking for doesn't exist") ||
        bodyLower.includes("page you're looking for doesn't exist") ||
        bodyLower.includes('this job is no longer available') ||
        bodyLower.includes('this job has expired') ||
        bodyLower.includes('position has been filled') ||
        /\b(redirecting\s+(you\s+)?to|please\s+wait\s+while\s+we\s+redirect)\b/.test(bodyLower)
      ) {
        return;
      }

      if (detectPortalLoginGate().isLoginGate) return;

      await sleep(420);
    }
  }

  async function waitForActionButtonsReady(maxWaitMs = 5600, options = {}) {
    const start = Date.now();
    let latest = { submitBtn: null, nextBtn: null, disabledSubmitBtn: null };

    while (Date.now() - start < maxWaitMs) {
      const root = getActiveFormRoot();
      latest = findFormActionButtons(root, options);
      if (latest.submitBtn || latest.nextBtn) {
        return latest;
      }
      if (detectPositiveSubmissionConfirmation() || detectCaptchaOrOtpGate()) {
        return latest;
      }
      scrollFormToRevealActions(root);
      await sleep(450);
    }
    return latest;
  }

  function detectRateLimitOr429Page() {
    if (countVisibleFormInputs() > 0 || findInitialApplyTrigger() || hasOpenApplicationModal()) {
      return false;
    }
    const title = (document.title || '').toLowerCase();
    const text = (document.body?.innerText || '').slice(0, 3200).toLowerCase();
    return /\b(429\s*too\s*many\s*requests|too\s*many\s*requests|rate\s*limit\s*exceeded|error\s*1015|you\s*are\s*being\s*rate\s*limited|unusual\s*traffic\s*from\s*your\s*computer|access\s*temporarily\s*blocked)\b/i.test(
      `${title} ${text}`
    );
  }

  function detectClosedOrDeadJobPage() {
    const rawText = `${document.title || ''} ${(document.body?.innerText || '').slice(0, 5000)}`
      .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
      .replace(/\s+/g, ' ')
      .toLowerCase();

    // Unconditional closed-job phrases (safe even if job header/nav inputs exist)
    if (
      rawText.includes('no longer accepting applications') ||
      rawText.includes('this job has expired') ||
      rawText.includes('job posting has expired') ||
      rawText.includes('position has been filled')
    ) {
      return true;
    }

    // Dead / 404 / unavailable job pages ONLY when 0 application inputs, 0 open modals, and 0 apply triggers exist!
    if (
      !hasOpenApplicationModal() &&
      countVisibleFormInputs() === 0 &&
      !findInitialApplyTrigger() &&
      !findEmbeddedAtsIframe()
    ) {
      return /\b(the\s+page\s+you(\s+are|'re)\s+looking\s+for\s+doesn't\s+exist|this\s+job\s+(posting\s+)?is\s+no\s+longer\s+(available|open|active)|job\s+you\s+are\s+trying\s+to\s+view\s+is\s+no\s+longer|requisition\s+is\s+(closed|no\s+longer\s+available)|sorry,\s+this\s+(job|position)\s+(is\s+closed|has\s+been\s+closed|no\s+longer\s+exists)|404\s*[-–:]?\s*page\s+not\s+found|job\s+not\s+found)\b/i.test(
        rawText
      );
    }
    return false;
  }

  async function executeAutonomousApplySteps(profile, application, redirectDepth = 0) {
    // If worker tab navigated directly onto accounts.google.com during a redirect-based Google SSO flow, select user's Gmail automatically!
    if (window.location.hostname.includes('accounts.google.com')) {
      const assistRes = await handleGoogleAccountChooserAssist(profile?.email || '');
      if (assistRes?.reason === 'human_verification_needed') {
        return {
          status: 'needs_human_click',
          notes: 'Google Sign-In verification required once in Chrome — tab kept open.',
          closeTab: false,
        };
      }
      return { status: 'awaiting_google_sso' };
    }

    // If an external portal redirected directly to Microsoft account login (with zero Google Sign-In option), pause cleanly on attempt 1 instead of retrying 3 times
    if (
      window.location.hostname.includes('login.microsoftonline.com') ||
      window.location.hostname.includes('login.live.com')
    ) {
      recordFlightEvent('auth', 'microsoft_login_wall_detected', {
        host: window.location.hostname.toLowerCase(),
      });
      const msNote =
        'Portal redirected directly to Microsoft account sign-in (no Google login option on this screen) — tab kept open.';
      showBanner(msNote, 'amber');
      return {
        status: 'needs_human_click',
        notes: msNote,
        closeTab: false,
      };
    }

    // Wait for SPA job details / Apply button / SmartApply step to finish hydrating in background tabs
    await waitForPortalPageHydration(6000);

    // Follow "Redirecting you to company site..." interstitial pages automatically!
    const upfrontRedirect = await handleRedirectInterstitialIfPresent(application);
    if (upfrontRedirect.handled) {
      return { status: upfrontRedirect.status };
    }

    // 0. Portal HTTP 429 / Too Many Requests rate-limit shield
    if (detectRateLimitOr429Page()) {
      showBanner(
        'Portal rate limit (Too Many Requests) detected — pausing this portal for today & keeping job queued for tomorrow.',
        'amber'
      );
      return {
        status: 'rate_limited_cooldown',
        notes: 'Portal rate limit (Too Many Requests) detected — paused portal for today.',
        closeTab: true,
        skipServerUpdate: true,
      };
    }

    // 0b. Strict 3-attempt bound per job on the same document URL
    const attemptKey = `${application?.id || 'manual'}::${window.location.href.split('#')[0]}`;
    window.__ROLEPILOT_DOC_ATTEMPTS_MAP__ = window.__ROLEPILOT_DOC_ATTEMPTS_MAP__ || {};
    window.__ROLEPILOT_DOC_ATTEMPTS_MAP__[attemptKey] =
      (window.__ROLEPILOT_DOC_ATTEMPTS_MAP__[attemptKey] || 0) + 1;
    if (window.__ROLEPILOT_DOC_ATTEMPTS_MAP__[attemptKey] > 3) {
      const boundMsg =
        'Stopped after 3 attempts on this page — kept this 1 tab open for your action & moving on.';
      showBanner(boundMsg, 'amber');
      return {
        status: 'needs_human_click',
        notes: boundMsg,
        closeTab: false,
      };
    }

    // 1. Already applied confirmation?
    if (detectPositiveSubmissionConfirmation()) {
      showBanner('Application confirmed on portal!', 'green');
      return {
        status: 'applied_form',
        notes: 'Application confirmed on portal.',
        closeTab: true,
      };
    }

    const host = window.location.hostname.toLowerCase();

    // Check closed / expired / dead 404 job pages (e.g. LinkedIn, Indeed, Workday "The page you are looking for doesn't exist.")
    if (detectClosedOrDeadJobPage()) {
      recordFlightEvent('init', 'closed_or_dead_job_skipped', {
        host,
        url: window.location.href.split('?')[0],
      });
      showBanner('Job posting expired or no longer exists on portal — skipped cleanly.', 'amber');
      return {
        status: 'skipped_portal_limit',
        notes: 'Job posting expired or no longer exists on portal — skipped cleanly.',
        closeTab: true,
      };
    }

    // Dismiss floating Cookie Consent overlays (e.g. Amazon A-to-Z "Cookie consent") before interacting with buttons/forms
    await dismissObstructingCookieBannerIfPresent();

    // 2. Embedded cross-origin ATS iframe already open on page (e.g. Indeed SmartApply or Greenhouse embed)?
    if (findEmbeddedAtsIframe()) {
      return { status: 'delegate_to_iframe' };
    }

    // 3. Email-only application notice or popup already visible?
    const upfrontEmailPopup = detectRecruiterEmailPopup();
    if (upfrontEmailPopup) {
      return convertJobToEmailOutreach(
        application,
        upfrontEmailPopup.recruiterEmail,
        upfrontEmailPopup.instructions
      );
    }

    // 4. Upfront CAPTCHA / OTP / Portal limit check
    const initialGate = detectCaptchaOrOtpGate();
    if (initialGate === 'PORTAL_LIMIT') {
      showBanner('Company portal application limit active — skipped cleanly.', 'amber');
      return {
        status: 'skipped_portal_limit',
        notes: 'Company portal application limit reached.',
        closeTab: true,
      };
    }
    if (initialGate) {
      await fillAndValidateVisibleForm(profile, application);
      showBanner(`RolePilot paused: ${initialGate}`, 'amber');
      return {
        status: 'needs_human_click',
        notes: initialGate,
        closeTab: false,
      };
    }

    // 5. Upfront Login Gate -> Automatically attempt "Continue with Google" / "Sign in with Google"!
    const upfrontLogin = detectPortalLoginGate(document);
    if (upfrontLogin.isLoginGate) {
      const ssoAttempt = await attemptAutomaticGoogleSsoLogin(application);
      if (ssoAttempt.attempted) {
        return { status: ssoAttempt.status };
      }
      showBanner(`${upfrontLogin.reason} — sign in once in this open tab.`, 'amber');
      return {
        status: 'needs_human_click',
        notes: `${upfrontLogin.reason} (no automatic Google sign-in button available).`,
        closeTab: false,
      };
    }

    // 5b. If Naukri chatbot drawer is ALREADY open on the page right now, handle it directly!
    if (host.includes('naukri.com')) {
      const existingDrawer = queryOneDeep(
        document,
        '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"]'
      );
      if (existingDrawer && isElementVisible(existingDrawer)) {
        const naukriRes = await handleNaukriChatbotFlow(profile, application);
        if (naukriRes.status === 'redirected_same_tab' && redirectDepth < 2) {
          return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
        }
        if (naukriRes.done) {
          if (naukriRes.notes) {
            showBanner(naukriRes.notes, naukriRes.status === 'applied_form' ? 'green' : 'amber');
          }
          return {
            status: naukriRes.status,
            notes: naukriRes.notes || '',
            missingQuestions: naukriRes.missingQuestions,
            closeTab: naukriRes.status === 'applied_form',
          };
        }
      }
    }

    // 6. Phase A: Click Main-Job Initial Apply Button (and smartly handle post-Apply "Apply with Resume" / "Autofill with Resume" vs "Apply Manually" popups & external redirects!)
    const waitForResumeParseSettle = async (maxMs = 7000) => {
      await sleep(1350);
      const start = Date.now();
      while (Date.now() - start < maxMs) {
        const r = getActiveFormRoot();
        const snippet = (r.innerText || '').slice(0, 2600);
        const isParsingBusy =
          /\b(uploading|parsing|analyzing|extracting|reading\s+your\s+resume|processing\s+(your\s+)?resume|autofilling|please\s+wait)\b/i.test(
            snippet
          ) ||
          Boolean(
            queryOneDeep(
              r,
              '[aria-busy="true"], [data-automation-id*="loading" i], [class*="loading-spinner" i], [class*="progressBar" i]'
            )
          );
        if (!isParsingBusy) {
          const { nextBtn } = findFormActionButtons(r, { hasFormControls: true });
          if (hasGenuineApplicationFormOnScreen() || nextBtn) {
            return;
          }
        }
        await sleep(450);
      }
    };

    const executeApplyMethodChoiceAndStartForm = async (choice) => {
      if (!choice?.el) return { handled: false };

      if (choice.kind !== 'apply_with_resume') {
        showBanner(`RolePilot clicking "${choice.label}" to start application...`, 'green');
        await humanPause(650, 1200);
        await notifyBackgroundExpectingNavigation(application);
        recordFlightEvent('phase_a', 'click_apply_choice', {
          kind: choice.kind,
          label: choice.label,
        });
        await dispatchTrustedOrHumanClick(choice.el, `choice:${choice.label}`);
        await sleep(1500);
        if (await checkPopupTabTransferred(application)) {
          return { handled: true, earlyStatus: 'awaiting_popup_tab' };
        }
        if (findEmbeddedAtsIframe()) {
          return { handled: true, earlyStatus: 'delegate_to_iframe' };
        }
        return { handled: true, resumeUploaded: false };
      }

      // Priority path: "Apply with Resume" / "Autofill with Resume"
      showBanner(
        `RolePilot selecting "${choice.label}" & uploading Resume PDF to start application...`,
        'green'
      );

      let directFileInp = null;
      if (choice.el.tagName === 'LABEL') {
        const forId = choice.el.getAttribute('for');
        const rootNode = choice.el.getRootNode?.() || document;
        const linked =
          forId && typeof rootNode.getElementById === 'function'
            ? rootNode.getElementById(forId)
            : forId
              ? document.getElementById(forId)
              : null;
        directFileInp =
          (linked && linked.type === 'file' ? linked : null) ||
          choice.el.querySelector('input[type="file"]:not([disabled])');
      } else {
        directFileInp = choice.el.querySelector?.('input[type="file"]:not([disabled])') || null;
      }

      let resumeUploadedInPopup = false;
      if (directFileInp) {
        const directAttach = attachResumePdfToFileInputs(
          profile,
          directFileInp.parentElement || document
        );
        resumeUploadedInPopup = directAttach.attachedCount > 0;
      } else {
        await humanPause(650, 1200);
        await notifyBackgroundExpectingNavigation(application);
        recordFlightEvent('phase_a', 'click_apply_with_resume', { label: choice.label });
        await dispatchTrustedOrHumanClick(choice.el, `apply_with_resume:${choice.label}`);
      }

      const uploadPollStart = Date.now();
      while (Date.now() - uploadPollStart < 5600) {
        if (!resumeUploadedInPopup) {
          await sleep(500);
        }

        if (await checkPopupTabTransferred(application)) {
          return { handled: true, earlyStatus: 'awaiting_popup_tab' };
        }
        if (findEmbeddedAtsIframe()) {
          return { handled: true, earlyStatus: 'delegate_to_iframe' };
        }

        if (!resumeUploadedInPopup) {
          const activeRoot = getActiveFormRoot();
          let upRes = attachResumePdfToFileInputs(profile, activeRoot);
          if (upRes.attachedCount === 0 && activeRoot !== document) {
            upRes = attachResumePdfToFileInputs(profile, document);
          }
          if (upRes.attachedCount > 0) {
            resumeUploadedInPopup = true;
          }
        }

        if (resumeUploadedInPopup) {
          showBanner(
            'Uploaded Resume PDF — waiting for portal to autofill & start application...',
            'green'
          );
          await waitForResumeParseSettle(7000);

          if (await checkPopupTabTransferred(application)) {
            return { handled: true, earlyStatus: 'awaiting_popup_tab' };
          }

          const uploadRoot = getActiveFormRoot();
          if (countVisibleFormInputs(uploadRoot) <= 2) {
            const { nextBtn } = findFormActionButtons(uploadRoot, { hasFormControls: true });
            const confirmUploadBtn =
              nextBtn ||
              queryAllDeep(
                uploadRoot,
                'button[data-automation-id="bottom-navigation-next-button"], button, input[type="submit"], input[type="button"], [role="button"]'
              ).find((b) => {
                if (!isElementVisible(b) || isButtonDisabled(b)) return false;
                if (isInsideNonApplicationSection(b)) return false;
                const bt = extractCleanButtonTexts(b).join(' ');
                return /^(continue|next|next\s+step|proceed|start\s+application|begin\s+application|continue\s+to\s+application|save\s+(&|and)\s+continue|upload\s+(&|and)\s+continue|parse\s+(&|and)\s+continue|confirm\s+(&|and)\s+continue|confirm|done)$/i.test(
                  bt
                );
              });

            if (confirmUploadBtn) {
              const cLabel = (extractCleanButtonTexts(confirmUploadBtn)[0] || 'Continue').slice(
                0,
                36
              );
              showBanner(
                `Resume parsed! Clicking "${cLabel}" to open pre-filled application...`,
                'green'
              );
              await humanPause(700, 1300);
              await notifyBackgroundExpectingNavigation(application);
              recordFlightEvent('phase_a', 'click_confirm_resume_upload', { label: cLabel });
              await dispatchTrustedOrHumanClick(confirmUploadBtn, `confirm_upload:${cLabel}`);
              await sleep(1600);
              await waitForStepContentSettle(4000);
            }
          }
          return { handled: true, resumeUploaded: true };
        }

        if (detectPortalLoginGate(document).isLoginGate) {
          break;
        }

        if (hasGenuineApplicationFormOnScreen()) {
          break;
        }
      }

      return { handled: true, resumeUploaded: resumeUploadedInPopup };
    };

    const hasOpenModal = hasOpenApplicationModal();
    const upfrontResumeChoice = !hasOpenModal ? findApplyMethodChoiceAction(new Set(), false) : null;
    const dedicatedPortalTrigger =
      !hasOpenModal && upfrontResumeChoice?.kind !== 'apply_with_resume'
        ? findDedicatedPortalApplyButton()
        : null;

    if (
      !hasOpenModal &&
      (upfrontResumeChoice?.kind === 'apply_with_resume' ||
        dedicatedPortalTrigger ||
        !hasGenuineApplicationFormOnScreen())
    ) {
      let trigger =
        (upfrontResumeChoice?.kind === 'apply_with_resume' ? upfrontResumeChoice : null) ||
        dedicatedPortalTrigger ||
        findInitialApplyTrigger(application);

      if (!trigger) {
        // Before asking AI, double-check if a Google SSO login prompt is visible on this page!
        if (findGoogleSsoButtonOnPage(document) && !hasGenuineApplicationFormOnScreen()) {
          const ssoBeforeAi = await attemptAutomaticGoogleSsoLogin(application);
          if (ssoBeforeAi.attempted) {
            return { status: ssoBeforeAi.status };
          }
        }
        recordFlightEvent('phase_a', 'no_deterministic_apply_trigger_asking_ai');
        const aiFind = await askAiForActionOrVerification('find_action', application, document);
        if (aiFind?.analysis?.state === 'recruiter_email_popup' && aiFind.analysis.recruiterEmail) {
          return convertJobToEmailOutreach(
            application,
            aiFind.analysis.recruiterEmail,
            aiFind.analysis.emailInstructions
          );
        }
        if (
          aiFind?.analysis?.state === 'click_action' &&
          aiFind.analysis.targetButtonId &&
          aiFind.buttonMap.has(aiFind.analysis.targetButtonId)
        ) {
          const pickedEl = aiFind.buttonMap.get(aiFind.analysis.targetButtonId);
          if (pickedEl && isGoogleSignInElement(pickedEl)) {
            const ssoAiA = await attemptAutomaticGoogleSsoLogin(application, pickedEl);
            if (ssoAiA.attempted) {
              return { status: ssoAiA.status };
            }
          } else if (pickedEl && isCompetingSsoBtn(pickedEl)) {
            const ssoOverride = await attemptAutomaticGoogleSsoLogin(application);
            if (ssoOverride.attempted) {
              return { status: ssoOverride.status };
            }
          } else if (pickedEl) {
            const pickedText = extractCleanButtonTexts(pickedEl).join(' ');
            trigger = {
              el: pickedEl,
              kind: APPLY_WITH_RESUME_ACTION_REGEX.test(pickedText)
                ? 'apply_with_resume'
                : /\bcompany\s+(site|website)\b/i.test(pickedText)
                  ? 'external_redirect'
                  : 'ai_detected_apply',
              label: (pickedText || 'Apply').slice(0, 48),
            };
          }
        }
      }

      if (trigger?.el) {
        const beforeClickUrl = window.location.href;
        const beforeClickDomain = extractRootDomain(beforeClickUrl);

        if (trigger.kind === 'apply_with_resume') {
          const directChoiceOutcome = await executeApplyMethodChoiceAndStartForm(trigger);
          if (directChoiceOutcome?.earlyStatus) {
            return { status: directChoiceOutcome.earlyStatus };
          }
        } else {
          const btnLabel = (extractCleanButtonTexts(trigger.el)[0] || 'Apply').slice(0, 40);
          showBanner(`RolePilot clicking main "${btnLabel}" button...`, 'green');

          await humanPause(950, 1850);
          await notifyBackgroundExpectingNavigation(application);
          recordFlightEvent('phase_a', 'clicking_initial_apply', {
            kind: trigger.kind || 'apply',
            label: btnLabel,
          });
          await dispatchTrustedOrHumanClick(trigger.el, `apply:${btnLabel}`);

          const clickedChoiceEls = new Set([trigger.el]);
          const waitStart = Date.now();
          while (Date.now() - waitStart < 5800) {
            await sleep(520);

            if (await checkPopupTabTransferred(application)) {
              return { status: 'awaiting_popup_tab' };
            }

            if (window.location.href !== beforeClickUrl && !hasGenuineApplicationFormOnScreen()) {
              await sleep(900);
            }

            if (findEmbeddedAtsIframe()) {
              return { status: 'delegate_to_iframe' };
            }

            if (hasOpenApplicationModal()) {
              await sleep(350);
              break;
            }

            // Check for login / Google SSO gate BEFORE popup apply-method choice so login modals never click generic "Continue" instead of "Sign in with Google"!
            if (detectPortalLoginGate(document).isLoginGate) {
              break;
            }

            const popupChoice = findApplyMethodChoiceAction(clickedChoiceEls, true);
            if (popupChoice?.el) {
              if (
                popupChoice.kind === 'apply_manually_fallback' &&
                Date.now() - waitStart < 950
              ) {
                await sleep(400);
                if (detectPortalLoginGate(document).isLoginGate) {
                  break;
                }
                const recheckChoice =
                  findApplyMethodChoiceAction(clickedChoiceEls, true) || popupChoice;
                clickedChoiceEls.add(recheckChoice.el);
                const choiceOutcome = await executeApplyMethodChoiceAndStartForm(recheckChoice);
                if (choiceOutcome?.earlyStatus) {
                  return { status: choiceOutcome.earlyStatus };
                }
                if (choiceOutcome?.resumeUploaded || hasGenuineApplicationFormOnScreen()) {
                  break;
                }
              } else {
                clickedChoiceEls.add(popupChoice.el);
                const choiceOutcome = await executeApplyMethodChoiceAndStartForm(popupChoice);
                if (choiceOutcome?.earlyStatus) {
                  return { status: choiceOutcome.earlyStatus };
                }
                if (choiceOutcome?.resumeUploaded || hasGenuineApplicationFormOnScreen()) {
                  break;
                }
              }
            }

            if (
              detectRecruiterEmailPopup() ||
              detectPositiveSubmissionConfirmation(beforeClickUrl) ||
              detectPortalLoginGate(document).isLoginGate ||
              hasGenuineApplicationFormOnScreen() ||
              (window.location.href !== beforeClickUrl && countVisibleFormInputs() >= 2)
            ) {
              break;
            }
          }
        }

        if (await checkPopupTabTransferred(application)) {
          return { status: 'awaiting_popup_tab' };
        }

        const postApplyInterstitial = await handleRedirectInterstitialIfPresent(application);
        if (postApplyInterstitial.handled) {
          return { status: postApplyInterstitial.status };
        }

        // If clicking Apply redirected the SAME TAB onto a brand-new external company domain (e.g. Naukri/Indeed/Instahyre -> Workday/Greenhouse/company careers), run full flow on the new domain!
        const afterClickDomain = extractRootDomain(window.location.href);
        if (
          redirectDepth < 2 &&
          beforeClickDomain &&
          afterClickDomain &&
          beforeClickDomain !== afterClickDomain
        ) {
          showBanner(
            `Redirected to ${afterClickDomain} — applying automatically on company career site...`,
            'green'
          );
          return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
        }

        const afterClickEmailPopup = detectRecruiterEmailPopup();
        if (afterClickEmailPopup) {
          return convertJobToEmailOutreach(
            application,
            afterClickEmailPopup.recruiterEmail,
            afterClickEmailPopup.instructions
          );
        }

        if (findEmbeddedAtsIframe()) {
          return { status: 'delegate_to_iframe' };
        }

        const postClickLogin = detectPortalLoginGate(document);
        if (postClickLogin.isLoginGate) {
          const ssoPostClick = await attemptAutomaticGoogleSsoLogin(application);
          if (ssoPostClick.attempted) {
            return { status: ssoPostClick.status };
          }
          showBanner('Portal account sign-in required — tab left open & moving on.', 'amber');
          return {
            status: 'needs_human_click',
            notes: 'Portal account sign-in required after clicking Apply.',
            closeTab: false,
          };
        }

        if (trigger.kind === 'external_redirect') {
          // Wait for the external company-site popup tab (background actively adopts it) or a same-tab redirect
          // across ALL portals (Indeed, Naukri, LinkedIn, Glassdoor). If nothing opened (popup blocked / click
          // missed), follow a plain <a href> in this same tab instead of waiting for the watchdog.
          const externalHref = resolveExternalApplyHref(trigger.el);
          for (let k = 0; k < 8; k += 1) {
            await sleep(650);
            if (await checkPopupTabTransferred(application)) {
              return { status: 'awaiting_popup_tab' };
            }
            const curDom = extractRootDomain(window.location.href);
            if (curDom && beforeClickDomain && curDom !== beforeClickDomain && redirectDepth < 2) {
              return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
            }
            if (window.location.href !== beforeClickUrl) continue;
            if (k === 2 && externalHref) {
              recordFlightEvent('phase_a', 'external_apply_same_tab_fallback', {
                href: externalHref.split('?')[0].slice(0, 160),
              });
              showBanner('Company-site tab did not open — continuing to the career site in this tab...', 'green');
              await notifyBackgroundExpectingNavigation(application);
              window.location.assign(externalHref);
              return { status: 'navigating_to_form' };
            }
            // LinkedIn's <button>Apply</button> fetches the external URL asynchronously (~1.5-2.5s) before calling
            // window.open(); wait until ~3.9s (k === 5) so we never fire a second click that opens duplicate tabs!
            if (k === 5 && !externalHref && trigger.el?.isConnected) {
              if (await checkPopupTabTransferred(application)) {
                return { status: 'awaiting_popup_tab' };
              }
              await notifyBackgroundExpectingNavigation(application);
              await dispatchTrustedOrHumanClick(trigger.el, 'apply_retry:company_site');
            }
          }
          return { status: 'awaiting_popup_tab', popupHref: externalHref || '' };
        }

        if (host.includes('naukri.com')) {
          const naukriRes = await handleNaukriChatbotFlow(profile, application);
          if (naukriRes.status === 'redirected_same_tab' && redirectDepth < 2) {
            return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
          }
          if (naukriRes.done) {
            if (naukriRes.notes) {
              showBanner(
                naukriRes.notes,
                naukriRes.status === 'applied_form' ? 'green' : 'amber'
              );
            }
            return {
              status: naukriRes.status,
              notes: naukriRes.notes || '',
              missingQuestions: naukriRes.missingQuestions,
              closeTab: naukriRes.status === 'applied_form',
            };
          }
          if (detectPositiveSubmissionConfirmation()) {
            showBanner('Verified: applied automatically on Naukri!', 'green');
            return {
              status: 'applied_form',
              notes: 'Verified applied on Naukri.',
              closeTab: true,
            };
          }
        }
      }
    }

    // 7. Phase B: Multi-Step Wizard (Read & Fill ALL Fields -> Click Next/Review/Submit -> Detect Errors -> Repair & Retry)
    let totalFilled = 0;
    let totalAttached = 0;
    let lastDisabledSubmitBtn = null;
    let lastStepFingerprint = '';
    let sameStepAttempts = 0;

    for (let wizardStep = 0; wizardStep < 16; wizardStep += 1) {
      await waitForStepContentSettle(3600);

      if (detectRateLimitOr429Page()) {
        showBanner(
          'Portal rate limit (Too Many Requests) detected — pausing portal for today & keeping job queued.',
          'amber'
        );
        return {
          status: 'rate_limited_cooldown',
          notes: 'Portal rate limit (Too Many Requests) detected — paused portal for today.',
          closeTab: true,
          skipServerUpdate: true,
        };
      }

      if (await checkPopupTabTransferred(application)) {
        return { status: 'awaiting_popup_tab' };
      }

      const stepRedirect = await handleRedirectInterstitialIfPresent(application);
      if (stepRedirect.handled) {
        return { status: stepRedirect.status };
      }

      if (detectPositiveSubmissionConfirmation()) {
        showBanner('Verified: application submitted!', 'green');
        return {
          status: 'applied_form',
          notes: `Verified submitted (${totalFilled} fields + Resume PDF).`,
          closeTab: true,
        };
      }

      const emailPopupMid = detectRecruiterEmailPopup();
      if (emailPopupMid) {
        return convertJobToEmailOutreach(
          application,
          emailPopupMid.recruiterEmail,
          emailPopupMid.instructions
        );
      }

      const stepGate = detectCaptchaOrOtpGate();
      if (stepGate === 'PORTAL_LIMIT') {
        return {
          status: 'skipped_portal_limit',
          notes: 'Company portal application limit reached.',
          closeTab: true,
        };
      }
      if (stepGate) {
        showBanner(`Paused for human verification: ${stepGate}`, 'amber');
        return {
          status: 'needs_human_click',
          notes: stepGate,
          closeTab: false,
        };
      }

      // If Naukri chatbot drawer opened asynchronously right as Phase B started, route strictly to Naukri chatbot driver (never generic attachResumePdfToFileInputs!)
      if (window.location.hostname.toLowerCase().includes('naukri.com')) {
        const lateDrawer = queryOneDeep(
          document,
          '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"]'
        );
        if (lateDrawer && isElementVisible(lateDrawer)) {
          const nkRes = await handleNaukriChatbotFlow(profile, application);
          if (nkRes.status === 'redirected_same_tab' && redirectDepth < 2) {
            return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
          }
          if (nkRes.done) {
            if (nkRes.notes) {
              showBanner(nkRes.notes, nkRes.status === 'applied_form' ? 'green' : 'amber');
            }
            return {
              status: nkRes.status,
              notes: nkRes.notes || '',
              missingQuestions: nkRes.missingQuestions,
              closeTab: nkRes.status === 'applied_form',
            };
          }
        }
      }

      if (wizardStep === 0 && !hasOpenApplicationModal() && !hasGenuineApplicationFormOnScreen()) {
        const latePopupChoice = findApplyMethodChoiceAction(new Set(), true);
        if (latePopupChoice?.el) {
          const lateOutcome = await executeApplyMethodChoiceAndStartForm(latePopupChoice);
          if (lateOutcome?.earlyStatus) {
            return { status: lateOutcome.earlyStatus };
          }
        }
      }

      const stepLoginGate = detectPortalLoginGate(getActiveFormRoot());
      if (stepLoginGate.isLoginGate) {
        const ssoMid = await attemptAutomaticGoogleSsoLogin(application);
        if (ssoMid.attempted) {
          return { status: ssoMid.status };
        }
        const pwdGateMsg =
          'Portal account sign-in / registration required — kept this 1 tab open for your sign-in.';
        showBanner(pwdGateMsg, 'amber');
        return {
          status: 'needs_human_click',
          notes: pwdGateMsg,
          closeTab: false,
        };
      }

      const mountPollStart = Date.now();
      while (
        Date.now() - mountPollStart < 1400 &&
        countVisibleFormInputs(getActiveFormRoot()) === 0
      ) {
        await sleep(280);
      }

      await preScrollFormToMountFields(getActiveFormRoot());

      const stepFill = await fillAndValidateVisibleForm(profile, application);
      totalFilled += stepFill.filledCount;
      totalAttached = Math.max(totalAttached, stepFill.attachedCount);

      const activeRootNow = getActiveFormRoot();
      const stepHeadingNow = getActiveStepHeading(activeRootNow);
      const currentFingerprint = `${window.location.href}|${stepHeadingNow}|${stepFill.totalControlsCount}|${Array.from(
        stepFill.taggedFieldMap.values()
      )
        .slice(0, 8)
        .map((m) => m.label)
        .join('|')}`;
      if (wizardStep > 0 && currentFingerprint === lastStepFingerprint) {
        sameStepAttempts += 1;
        if (sameStepAttempts >= 3) {
          const stallMsg =
            'Form step did not advance after 3 attempts — kept this 1 tab open for your action.';
          showBanner(stallMsg, 'amber');
          return {
            status: 'needs_human_click',
            notes: stallMsg,
            filledCount: totalFilled,
            attachedCount: totalAttached,
            closeTab: false,
          };
        }
      } else {
        lastStepFingerprint = currentFingerprint;
        sameStepAttempts = 1;
      }

      if (stepFill.requiredNonResumeLabel) {
        const fileNote = `Portal requires a mandatory non-resume file upload (${stepFill.requiredNonResumeLabel}) — tab kept open.`;
        showBanner(fileNote, 'amber');
        return {
          status: 'needs_human_click',
          notes: fileNote.slice(0, 500),
          filledCount: totalFilled,
          attachedCount: totalAttached,
          closeTab: false,
        };
      }

      if (!stepFill.aiSucceeded) {
        const msgTxt = `Gemini AI field resolver failed (${stepFill.aiError || 'check Gemini API key'}) — tab kept open.`;
        showBanner(msgTxt, 'amber');
        return {
          status: 'needs_human_click',
          notes: msgTxt.slice(0, 500),
          filledCount: totalFilled,
          attachedCount: totalAttached,
          closeTab: false,
        };
      }

      if (stepFill.missingQuestions.length > 0) {
        const qSummary = stepFill.missingQuestions
          .slice(0, 3)
          .map((q) => q.question)
          .join('; ');
        renderMissingDetailsOverlay(application, stepFill.missingQuestions);
        showBanner(
          `Paused: needs personal detail (${qSummary.slice(0, 85)}) — answer once in clean card.`,
          'amber'
        );
        return {
          status: 'needs_human_click',
          notes: `Missing personal/legal detail(s): ${qSummary}`.slice(0, 500),
          missingQuestions: stepFill.missingQuestions,
          filledCount: totalFilled,
          attachedCount: totalAttached,
          closeTab: false,
        };
      }

      const root = getActiveFormRoot();
      scrollFormToRevealActions(root);

      const hasFormControls =
        root !== document ||
        hasOpenApplicationModal() ||
        hasGenuineApplicationFormOnScreen() ||
        stepFill.totalControlsCount > 0 ||
        totalFilled > 0 ||
        totalAttached > 0;

      let { submitBtn, nextBtn, disabledSubmitBtn } = await waitForActionButtonsReady(5600, {
        hasFormControls,
      });
      if (disabledSubmitBtn) lastDisabledSubmitBtn = disabledSubmitBtn;

      const lateGate = detectCaptchaOrOtpGate();
      if (lateGate && lateGate !== 'PORTAL_LIMIT') {
        showBanner(`Paused for human verification: ${lateGate}`, 'amber');
        return {
          status: lateGate === 'PORTAL_LIMIT' ? 'skipped_portal_limit' : 'needs_human_click',
          notes: lateGate,
          closeTab: false,
        };
      }

      if (!submitBtn && !nextBtn) {
        if (detectPortalLoginGate(document).isLoginGate) {
          const ssoMidStep = await attemptAutomaticGoogleSsoLogin(application);
          if (ssoMidStep.attempted) {
            return { status: ssoMidStep.status };
          }
        }
        const aiBtn = await askAiForActionOrVerification('find_action', application, root);
        if (aiBtn?.analysis?.state === 'recruiter_email_popup' && aiBtn.analysis.recruiterEmail) {
          return convertJobToEmailOutreach(
            application,
            aiBtn.analysis.recruiterEmail,
            aiBtn.analysis.emailInstructions
          );
        }
        if (aiBtn?.analysis?.state === 'confirmed_submitted') {
          showBanner('Verified: application submitted!', 'green');
          return {
            status: 'applied_form',
            notes: 'Verified submitted on portal.',
            closeTab: true,
          };
        }
        if (aiBtn?.analysis?.state === 'human_gate') {
          const gateMsg = aiBtn.analysis.humanGateReason || 'Human verification required on page';
          showBanner(`Paused: ${gateMsg}`, 'amber');
          return {
            status: 'needs_human_click',
            notes: gateMsg,
            closeTab: false,
          };
        }
        if (
          aiBtn?.analysis?.state === 'click_action' &&
          aiBtn.analysis.targetButtonId &&
          aiBtn.buttonMap.has(aiBtn.analysis.targetButtonId)
        ) {
          const picked = aiBtn.buttonMap.get(aiBtn.analysis.targetButtonId);
          if (picked && isGoogleSignInElement(picked)) {
            const ssoAiB = await attemptAutomaticGoogleSsoLogin(application, picked);
            if (ssoAiB.attempted) {
              return { status: ssoAiB.status };
            }
          } else if (picked && !isCompetingSsoBtn(picked)) {
            const pickedText = extractCleanButtonTexts(picked).join(' ').toLowerCase();
            if (
              aiBtn.analysis.buttonIntent === 'submit' ||
              /\b(submit|send application|finish|complete application)\b/.test(pickedText)
            ) {
              submitBtn = picked;
            } else {
              nextBtn = picked;
            }
          }
        }
      }

      if (submitBtn) {
        // Pre-Submit Guard: Check if scrolling to reveal Submit mounted new controls or if any required field is still empty
        let activeSubmitMap = stepFill.taggedFieldMap;
        const hasEmptyRequiredBeforeSubmit = Array.from(activeSubmitMap?.values?.() || []).some(
          (m) => {
            if (!m?.required) return false;
            const v = getTaggedControlCurrentValue(m);
            if (m.kind === 'checkbox') return v !== 'true' && v !== 'answered_no';
            return !v || /^(select|choose|--|please\s+select|none)$/i.test(v.trim());
          }
        );
        if (
          hasEmptyRequiredBeforeSubmit ||
          countVisibleFormInputs(root) > stepFill.totalControlsCount
        ) {
          const preSubmitFill = await fillAndValidateVisibleForm(profile, application);
          totalFilled += preSubmitFill.filledCount;
          totalAttached += preSubmitFill.attachedCount;
          if (preSubmitFill.taggedFieldMap?.size) {
            activeSubmitMap = preSubmitFill.taggedFieldMap;
          }
          if (preSubmitFill.missingQuestions.length > 0) {
            const qSummary = preSubmitFill.missingQuestions
              .slice(0, 3)
              .map((q) => q.question)
              .join('; ');
            renderMissingDetailsOverlay(application, preSubmitFill.missingQuestions);
            showBanner(
              `Paused before Submit: required field(s) need input (${qSummary.slice(0, 85)})`,
              'amber'
            );
            return {
              status: 'needs_human_click',
              notes: `Missing required field(s) before Submit: ${qSummary}`.slice(0, 500),
              missingQuestions: preSubmitFill.missingQuestions,
              filledCount: totalFilled,
              attachedCount: totalAttached,
              closeTab: false,
            };
          }
          const stillEmptyReq = Array.from(activeSubmitMap?.values?.() || []).filter((m) => {
            if (!m?.required) return false;
            const v = getTaggedControlCurrentValue(m);
            if (m.kind === 'checkbox') return v !== 'true' && v !== 'answered_no';
            return !v || /^(select|choose|--|please\s+select|none)$/i.test(v.trim());
          });
          if (stillEmptyReq.length > 0) {
            const synthMissing = stillEmptyReq.slice(0, 6).map((m) => ({
              question: String(m.label || 'Required field').replace(/\s*\*\s*$/, '').trim(),
              fieldType: Array.isArray(m.options) && m.options.length > 0 ? 'select' : m.kind || 'text',
              options: Array.isArray(m.options) ? m.options : [],
            }));
            const qSummary = synthMissing
              .slice(0, 3)
              .map((q) => q.question)
              .join('; ');
            renderMissingDetailsOverlay(application, synthMissing);
            showBanner(
              `Paused before Submit: required field(s) still empty (${qSummary.slice(0, 85)})`,
              'amber'
            );
            return {
              status: 'needs_human_click',
              notes: `Required field(s) still empty before Submit: ${qSummary}`.slice(0, 500),
              missingQuestions: synthMissing,
              filledCount: totalFilled,
              attachedCount: totalAttached,
              closeTab: false,
            };
          }
        }

        const beforeUrl = window.location.href;
        const beforeInputCount = countVisibleFormInputs(root);
        const submitLabel = (extractCleanButtonTexts(submitBtn)[0] || 'Submit').slice(0, 42);
        showBanner(`Clicking "${submitLabel}" & verifying confirmation...`, 'green');
        await humanPause(850, 1650);
        await notifyBackgroundExpectingNavigation(application);
        recordFlightEvent('phase_b', 'clicking_submit', {
          step: wizardStep + 1,
          label: submitLabel,
          totalFilled,
        });
        await dispatchTrustedOrHumanClick(submitBtn, `submit:${submitLabel}`);

        return verifySubmissionOutcome({
          profile,
          application,
          submitBtn,
          beforeUrl,
          beforeInputCount,
          taggedFieldMap: activeSubmitMap,
          totalFilled,
          totalAttached,
          repairAttempt: 0,
          redirectDepth,
        });
      }

      if (nextBtn) {
        const beforeStepUrl = window.location.href;
        const beforeStepDomain = extractRootDomain(beforeStepUrl);
        const beforeHeading = getActiveStepHeading(root);
        const beforeCtrlSig = buildQuickControlSignature(root);
        const nextLabel = (extractCleanButtonTexts(nextBtn)[0] || 'Next').slice(0, 38);
        showBanner(`Filled step ${wizardStep + 1} — clicking "${nextLabel}"...`, 'green');

        await humanPause(750, 1450);
        await notifyBackgroundExpectingNavigation(application);
        recordFlightEvent('phase_b', 'clicking_next', {
          step: wizardStep + 1,
          label: nextLabel,
          heading: beforeHeading.slice(0, 70),
        });
        await dispatchTrustedOrHumanClick(nextBtn, `next:${nextLabel}`);
        await sleep(1850);
        await waitForStepContentSettle(3600);

        if (await checkPopupTabTransferred(application)) {
          return { status: 'awaiting_popup_tab' };
        }

        const nextRedirect = await handleRedirectInterstitialIfPresent(application);
        if (nextRedirect.handled) {
          return { status: nextRedirect.status };
        }

        const afterStepDomain = extractRootDomain(window.location.href);
        if (
          redirectDepth < 2 &&
          beforeStepDomain &&
          afterStepDomain &&
          beforeStepDomain !== afterStepDomain
        ) {
          showBanner(
            `Redirected to ${afterStepDomain} — continuing application on company site...`,
            'green'
          );
          return executeAutonomousApplySteps(profile, application, redirectDepth + 1);
        }

        if (detectPositiveSubmissionConfirmation(beforeStepUrl)) {
          showBanner('Verified: application submitted!', 'green');
          return {
            status: 'applied_form',
            notes: `Verified submitted (${totalFilled} fields + Resume PDF).`,
            filledCount: totalFilled,
            attachedCount: totalAttached,
            closeTab: true,
          };
        }

        let activeTaggedMap = stepFill.taggedFieldMap;
        let afterRoot = getActiveFormRoot();
        let afterStepErrors = collectVisibleFormErrors(afterRoot, { includeHtml5Invalid: true });
        let stepStalled =
          window.location.href === beforeStepUrl &&
          getActiveStepHeading(afterRoot) === beforeHeading &&
          buildQuickControlSignature(afterRoot) === beforeCtrlSig;

        if (afterStepErrors.length > 0 || stepStalled) {
          recordFlightEvent('phase_b', 'step_stalled_or_errors', {
            step: wizardStep + 1,
            stepStalled,
            errors: afterStepErrors.slice(0, 4).map((e) => redactSensitiveText(e).slice(0, 120)),
          });
        }

        for (
          let fixRound = 0;
          fixRound < 2 && (afterStepErrors.length > 0 || stepStalled);
          fixRound += 1
        ) {
          const stepCheck = await askAiForActionOrVerification(
            'verify_submit',
            application,
            afterRoot,
            beforeStepUrl,
            activeTaggedMap
          );

          // Questions that appeared only after clicking Next (e.g. LinkedIn "years with PostgreSQL", "expected CTC
          // in Lakhs", "notice period in days") are first answered from the profile / Q&A vault / AI via the repair
          // fill below. Only pause for human input if that pass could not fill anything.
          const aiMissingQuestions =
            Array.isArray(stepCheck?.analysis?.missingQuestions) &&
            stepCheck.analysis.missingQuestions.length > 0
              ? stepCheck.analysis.missingQuestions
              : null;

          let stepFixed = false;
          if (Array.isArray(stepCheck?.analysis?.fieldFixes)) {
            for (const fix of stepCheck.analysis.fieldFixes) {
              const entry = activeTaggedMap.get(fix.fieldId);
              if (entry && (await applyTaggedControlFix(entry, fix.fixedValue))) {
                stepFixed = true;
              }
            }
          }

          const repairFill = await fillAndValidateVisibleForm(profile, application);
          if (repairFill.filledCount > 0) {
            totalFilled += repairFill.filledCount;
            stepFixed = true;
          }
          if (repairFill.taggedFieldMap?.size) {
            activeTaggedMap = repairFill.taggedFieldMap;
          }
          if (repairFill.missingQuestions.length > 0) {
            const qSummary = repairFill.missingQuestions
              .slice(0, 3)
              .map((q) => q.question)
              .join('; ');
            renderMissingDetailsOverlay(application, repairFill.missingQuestions);
            showBanner(`Paused: needs personal detail (${qSummary.slice(0, 85)})`, 'amber');
            return {
              status: 'needs_human_click',
              notes: `Missing required detail(s): ${qSummary}`.slice(0, 500),
              missingQuestions: repairFill.missingQuestions,
              filledCount: totalFilled,
              attachedCount: totalAttached,
              closeTab: false,
            };
          }

          if (!stepFixed && aiMissingQuestions) {
            const qSummary = aiMissingQuestions
              .slice(0, 3)
              .map((q) => q.question)
              .join('; ');
            renderMissingDetailsOverlay(application, aiMissingQuestions);
            showBanner(`Paused: needs personal detail (${qSummary.slice(0, 85)})`, 'amber');
            return {
              status: 'needs_human_click',
              notes: `Missing required detail(s): ${qSummary}`.slice(0, 500),
              missingQuestions: aiMissingQuestions,
              filledCount: totalFilled,
              attachedCount: totalAttached,
              closeTab: false,
            };
          }

          if (!stepFixed) {
            if (afterStepErrors.length > 0) {
              const errMsg = stepCheck?.analysis?.errorSummary || afterStepErrors[0];
              showBanner(`Form step validation error: ${errMsg}`, 'red');
              return {
                status: 'needs_human_click',
                notes: `Form step validation error: ${errMsg}`.slice(0, 500),
                filledCount: totalFilled,
                attachedCount: totalAttached,
                closeTab: false,
              };
            }
            break;
          }

          scrollFormToRevealActions(getActiveFormRoot());
          const retryActions = findFormActionButtons(getActiveFormRoot(), {
            hasFormControls: true,
          });
          const retryNext = retryActions.nextBtn || nextBtn;
          if (!retryNext || !isElementVisible(retryNext) || isButtonDisabled(retryNext)) {
            break;
          }

          showBanner(
            `Auto-fixed step validation error (round ${fixRound + 1}/2) — continuing...`,
            'green'
          );
          await humanPause(550, 950);
          await notifyBackgroundExpectingNavigation(application);
          recordFlightEvent('phase_b', 'retry_next_after_repair', { round: fixRound + 1 });
          await dispatchTrustedOrHumanClick(retryNext, 'retry_next');
          await sleep(1900);
          await waitForStepContentSettle(3600);

          afterRoot = getActiveFormRoot();
          afterStepErrors = collectVisibleFormErrors(afterRoot, { includeHtml5Invalid: true });
          stepStalled =
            window.location.href === beforeStepUrl &&
            getActiveStepHeading(afterRoot) === beforeHeading &&
            buildQuickControlSignature(afterRoot) === beforeCtrlSig;
        }

        if (afterStepErrors.length > 0 && stepStalled) {
          const errMsg = afterStepErrors[0];
          showBanner(`Form step validation error: ${errMsg}`, 'red');
          return {
            status: 'needs_human_click',
            notes: `Form step validation error: ${errMsg}`.slice(0, 500),
            filledCount: totalFilled,
            attachedCount: totalAttached,
            closeTab: false,
          };
        }

        continue;
      }

      break;
    }

    if (await checkPopupTabTransferred(application)) {
      return { status: 'awaiting_popup_tab' };
    }

    const lateInterstitial = await handleRedirectInterstitialIfPresent(application);
    if (lateInterstitial.handled) {
      return { status: lateInterstitial.status };
    }

    if (detectPositiveSubmissionConfirmation()) {
      return {
        status: 'applied_form',
        notes: 'Verified submitted on portal.',
        closeTab: true,
      };
    }

    const capHit = detectEmployerApplicationCap();
    if (capHit) return buildEmployerCapResult(capHit);

    const lateLogin = detectPortalLoginGate(document);
    if (lateLogin.isLoginGate) {
      const ssoLate = await attemptAutomaticGoogleSsoLogin(application);
      if (ssoLate.attempted) {
        return { status: ssoLate.status };
      }
    }

    const finalErrors = collectVisibleFormErrors(getActiveFormRoot(), {
      includeHtml5Invalid: false,
    });
    if (finalErrors.length > 0) {
      if (
        /\blocation\s+alert\b[\s\S]{0,90}\bonly\s+candidates\s+who\s+currently\s+reside\s+in\b/i.test(
          finalErrors.join(' ')
        )
      ) {
        const skipLocNote = `Skipped (employer hard residency filter): ${finalErrors[0]}`.slice(
          0,
          500
        );
        showBanner(skipLocNote, 'amber');
        return {
          status: 'skipped_portal_limit',
          notes: skipLocNote,
          closeTab: true,
        };
      }
      const errNote = `Portal form validation error: ${finalErrors[0]}`;
      showBanner(errNote, 'red');
      return {
        status: 'needs_human_click',
        notes: errNote.slice(0, 500),
        filledCount: totalFilled,
        attachedCount: totalAttached,
        closeTab: false,
      };
    }

    if (
      window === window.top &&
      totalFilled === 0 &&
      countVisibleFormInputs(document) <= 1 &&
      !window.__RP_TRIED_IFRAME_DELEGATE__ &&
      findAnyCandidateFormIframe()
    ) {
      window.__RP_TRIED_IFRAME_DELEGATE__ = true;
      recordFlightEvent('phase_b', 'fallback_iframe_delegate', {
        reason: 'Top frame has <=1 inputs while visible candidate iframe exists',
      });
      return { status: 'delegate_to_iframe' };
    }

    if (lastDisabledSubmitBtn) {
      const btnTxt = extractCleanButtonTexts(lastDisabledSubmitBtn)[0] || 'Submit';
      const disNote = `"${btnTxt}" button remained disabled by portal (check required verification or attachment on tab).`;
      recordFlightEvent('phase_b', 'submit_remained_disabled', { button: btnTxt });
      showBanner(disNote, 'amber');
      return {
        status: 'needs_human_click',
        notes: disNote.slice(0, 500),
        filledCount: totalFilled,
        attachedCount: totalAttached,
        closeTab: false,
      };
    }

    const capAtEnd = detectEmployerApplicationCap();
    if (capAtEnd) return buildEmployerCapResult(capAtEnd);

    recordFlightEvent('phase_b', 'no_submit_button_found', {
      totalFilled,
      totalAttached,
      visibleInputs: countVisibleFormInputs(getActiveFormRoot()),
    });
    showBanner(
      'Could not verify an active Submit button — tab kept open & moving to next jobs.',
      'amber'
    );
    return {
      status: 'needs_human_click',
      notes:
        'No active Submit button or confirmation detected (portal may require login or external redirect).',
      filledCount: totalFilled,
      attachedCount: totalAttached,
      closeTab: false,
    };
  }

  function isOwnCompanionDashboardPage() {
    if (typeof document === 'undefined') return false;
    if (
      document.getElementById('active-step-workspace') ||
      document.getElementById('ai-key-prerequisite-panel')
    ) {
      return true;
    }
    try {
      if (Object.keys(window).some((k) => k.startsWith('__ROLEPILOT_BRIDGE_READY'))) {
        return true;
      }
    } catch {
      // ignore
    }
    const h = window.location.hostname.toLowerCase();
    if (
      (h.endsWith('.cloud.run') || h.endsWith('.run.app') || h === 'localhost') &&
      /\brolepilot\b/i.test(document.title || '')
    ) {
      return true;
    }
    return false;
  }

  async function runAutonomousApplyFlow(profile, application) {
    if (isOwnCompanionDashboardPage()) {
      return { status: 'ignored_subframe', notes: 'Skipped web app dashboard tab.' };
    }
    if (window !== window.top) {
      const subHost = window.location.hostname.toLowerCase();
      const isAtsFrame =
        /(indeed\.com|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|successfactors|sap\.com|icims\.com|taleo\.net|workable\.com|bamboohr\.com|recruitee\.com|applytojob\.com|darwinbox|personio|zohorecruit|freshteam)/i.test(
          subHost
        ) || countVisibleFormInputs() >= 2;
      if (!isAtsFrame) {
        return { status: 'ignored_subframe' };
      }
    }

    if (activeApplyRunInProgress) {
      return { status: 'in_progress' };
    }
    activeApplyRunInProgress = true;
    startFlightRecorder(application);

    try {
      const outcome = await executeAutonomousApplySteps(profile, application, 0);
      recordFlightEvent('done', 'flow_outcome', {
        status: outcome?.status || '',
        notes: String(outcome?.notes || '').slice(0, 160),
      });
      return outcome;
    } finally {
      activeApplyRunInProgress = false;
    }
  }

  // ============================================================================
  // 8. Multi-Portal Job List & Single Page Scrapers
  // ============================================================================
  function detectPortalLabel() {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('naukri.com')) return 'Naukri';
    if (host.includes('linkedin.com')) {
      return window.location.pathname.includes('/jobs') ? 'LinkedIn Jobs' : 'LinkedIn Post';
    }
    if (host.includes('instahyre.com')) return 'Instahyre';
    if (host.includes('wellfound.com')) return 'Wellfound';
    if (host.includes('indeed.com')) return 'Indeed';
    if (host.includes('greenhouse.io')) return 'Greenhouse';
    if (host.includes('lever.co')) return 'Lever';
    if (host.includes('ashbyhq.com')) return 'Ashby';
    if (host.includes('myworkdayjobs.com')) return 'Workday Career Portal';
    if (host.includes('smartrecruiters.com')) return 'SmartRecruiters';
    const cleanHost =
      host
        .replace(
          /^(?:(?:www|apply|careers|career|jobs|search|join|work|talent|recruiting|hire|hiring|boards|job-boards|global)\.)+/i,
          ''
        )
        .replace(/\.eightfold\.ai$/i, '')
        .split('.')[0] || 'Company';
    return `Target Career (${cleanHost.charAt(0).toUpperCase() + cleanHost.slice(1)})`;
  }

  function scrapeCurrentPage() {
    const portal = detectPortalLabel();
    const h1 = document.querySelector('h1')?.textContent?.trim() || document.title || '';
    const mainText = (document.querySelector('main')?.innerText || document.body?.innerText || '')
      .replace(/\s+/g, ' ')
      .slice(0, 4500);

    return {
      portal,
      roleTitle: h1.slice(0, 140),
      company: '',
      text: mainText,
    };
  }

  function canonicalizeScrapedJobUrl(rawUrl, card = null, titleLink = null) {
    let resolved = '';
    try {
      resolved = new URL(rawUrl, window.location.href).toString();
    } catch {
      return '';
    }
    try {
      const u = new URL(resolved);
      u.hash = '';
      const h = u.hostname.toLowerCase();

      // 1. LinkedIn Jobs: canonical /jobs/view/<id>/
      if (h.includes('linkedin.com')) {
        const liId =
          card?.getAttribute?.('data-occludable-job-id') ||
          card?.getAttribute?.('data-job-id') ||
          card?.closest?.('[data-occludable-job-id]')?.getAttribute?.('data-occludable-job-id') ||
          u.pathname.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d{6,})/)?.[1] ||
          u.searchParams.get('currentJobId') ||
          '';
        if (liId && /^\d{6,}$/.test(String(liId).trim())) {
          return `https://www.linkedin.com/jobs/view/${String(liId).trim()}/`;
        }
        const actId = `${u.pathname}${u.search}`.match(/activity[:\-](\d{10,})/)?.[1];
        if (actId) {
          return `https://www.linkedin.com/feed/update/urn:li:activity:${actId}/`;
        }
      }

      // 2. Indeed: canonical /viewjob?jk=<jk> (eliminates /pagead/clk?ad=... dynamic redirect tokens)
      if (h.includes('indeed.com')) {
        const jk =
          titleLink?.getAttribute?.('data-jk') ||
          card?.getAttribute?.('data-jk') ||
          card?.closest?.('[data-jk]')?.getAttribute?.('data-jk') ||
          card?.querySelector?.('[data-jk]')?.getAttribute?.('data-jk') ||
          u.searchParams.get('jk') ||
          u.searchParams.get('vjk') ||
          '';
        if (jk && /^[a-zA-Z0-9_-]{8,}$/.test(jk.trim())) {
          return `https://${u.hostname}/viewjob?jk=${encodeURIComponent(jk.trim())}`;
        }
      }

      // 3. Naukri: strip dynamic search tracking query params (?src=...&sid=...&xp=...&px=...)
      if (h.includes('naukri.com') && u.pathname.includes('/job-listings')) {
        return `https://www.naukri.com${u.pathname.replace(/\/+$/, '')}`;
      }

      // 4. Strip universal tracking parameters
      const trackingParams = [
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'utm_term',
        'utm_content',
        'gh_src',
        'ref',
        'refId',
        'trackingId',
        'trk',
        'trkInfo',
        'eBP',
        'lipi',
        'lici',
        'position',
        'pageNum',
        'sid',
        'src',
        'xp',
        'px',
        'qp',
        'tk',
        'vjs',
        'from',
        'fccid',
        'advn',
        'xpse',
        'xkcb',
        'fbclid',
        'gclid',
      ];
      for (const p of trackingParams) u.searchParams.delete(p);
      return u.toString();
    } catch {
      return resolved.split('#')[0];
    }
  }

  function scrapeJobListFromPage(scrapeOpts = {}) {
    const maxOutJobs = Math.max(10, Math.min(150, Number(scrapeOpts.maxOut || 26)));
    const maxCollectJobs = Math.max(45, maxOutJobs + 20);
    const targetRoleHints = Array.isArray(scrapeOpts.targetRoles)
      ? scrapeOpts.targetRoles.map((r) => String(r || '').trim()).filter((r) => r.length >= 3).slice(0, 12)
      : [];
    const host = window.location.hostname.toLowerCase();
    const portal = detectPortalLabel();
    const collected = [];
    const seenUrls = new Set();
    const seenRoleSignatures = new Set();
    const nowMs = Date.now();
    const MAX_CARD_AGE_DAYS = 7.5;

    const parseCardFreshness = (card = null, jobUrl = '', explicitHint = '') => {
      // 1. LinkedIn Activity URN Snowflake ID (exact publish epoch ms!)
      const actMatch = String(jobUrl || '').match(/activity[:-](\d{18,20})/);
      if (actMatch?.[1]) {
        try {
          const snowMs = Number(BigInt(actMatch[1]) >> 22n);
          if (snowMs > 1577836800000 && snowMs <= nowMs + 2 * 86400000) {
            const ageDays = Math.max(0, (nowMs - snowMs) / 86400000);
            return { postedAtMs: snowMs, ageDays, postedText: `${Math.round(ageDays)}d ago` };
          }
        } catch {
          // ignore
        }
      }

      // 2. <time datetime="..."> attribute on LinkedIn Jobs / career boards
      const timeEl = card?.querySelector?.('time[datetime]');
      const dtAttr = timeEl?.getAttribute('datetime') || '';
      if (dtAttr) {
        const parsedDt = Date.parse(dtAttr);
        if (Number.isFinite(parsedDt) && parsedDt > 1577836800000 && parsedDt <= nowMs + 2 * 86400000) {
          const ageDays = Math.max(0, (nowMs - parsedDt) / 86400000);
          return {
            postedAtMs: parsedDt,
            ageDays,
            postedText: (timeEl.textContent || dtAttr).replace(/\s+/g, ' ').trim().slice(0, 60),
          };
        }
      }

      // 3. Dedicated portal date badge selectors or card text
      const dateNode = card?.querySelector?.(
        '.job-post-day, span.fleft.postedDate, [class*="post-date" i], [class*="postedDate" i], time, .job-search-card__listdate, .job-search-card__listdate--new, [data-testid="myJobsStateDate"], span.date, [data-automation-id="postedOn"], .update-components-actor__sub-description'
      );
      const rawProbe = (
        explicitHint ||
        dateNode?.textContent ||
        (card?.innerText || '').slice(0, 500)
      )
        .replace(/\s+/g, ' ')
        .trim();
      const lower = rawProbe.toLowerCase();

      let relDays = null;
      let matchedBadge = '';

      if (/\b(just\s*now|just\s*posted|moments?\s*ago|few\s*seconds?\s*ago|few\s*mins?\s*ago)\b/.test(lower)) {
        relDays = 0.02;
        matchedBadge = 'Just now';
      } else if (/\b(few\s*hours?\s*ago)\b/.test(lower)) {
        relDays = 0.12;
        matchedBadge = 'Few hours ago';
      } else if (/\b(posted\s*today|active\s*today|today)\b/.test(lower)) {
        relDays = 0.2;
        matchedBadge = 'Today';
      } else if (/\b(posted\s*yesterday|yesterday)\b/.test(lower)) {
        relDays = 1;
        matchedBadge = '1 day ago';
      } else {
        const agoMatch =
          lower.match(/(\d+)\+?\s*(minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\s*ago\b/) ||
          lower.match(/\bposted\s+(\d+)\+?\s*(minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\b/) ||
          (dateNode
            ? lower.match(
                /(?:^|\b)(\d+)\+?\s*(m|min|mins|h|hr|hrs|d|day|days|w|wk|wks|week|weeks|mo|mos|month|months|y|yr|yrs)(?:\b|\s*[•·])/
              )
            : null);

        if (agoMatch) {
          const val = Number(agoMatch[1]);
          const unit = agoMatch[2];
          matchedBadge = agoMatch[0].trim();
          if (Number.isFinite(val)) {
            if (/^(m|min|mins|minute)$/.test(unit)) relDays = val / 1440;
            else if (/^(h|hr|hrs|hour)$/.test(unit)) relDays = val / 24;
            else if (/^(d|day|days)$/.test(unit)) relDays = val;
            else if (/^(w|wk|wks|week|weeks)$/.test(unit)) relDays = val * 7;
            else if (/^(mo|mos|month|months)$/.test(unit)) relDays = val * 30;
            else if (/^(y|yr|yrs|year)$/.test(unit)) relDays = val * 365;
          }
        }
      }

      if (relDays !== null) {
        return {
          postedAtMs: Math.round(nowMs - relDays * 86400000),
          ageDays: relDays,
          postedText: matchedBadge,
        };
      }
      return { postedAtMs: null, ageDays: null, postedText: '' };
    };

    const finalizeFreshSortedJobs = (maxOut = 26) => {
      // Sort freshest/latest first; dated fresh listings (< 7.5d) come ahead of undated ones, preserving DOM order on ties
      collected.sort((a, b) => {
        const tsA = a.postedAtMs || 0;
        const tsB = b.postedAtMs || 0;
        if (tsB !== tsA) return tsB - tsA;
        return a.domOrder - b.domOrder;
      });
      return collected.slice(0, maxOut).map(({ domOrder, ...rest }) => rest);
    };

    const pushUniqueJob = (item, card = null, titleLink = null) => {
      if (!item.roleTitle || !item.jobUrl) return;
      const resolvedUrl = canonicalizeScrapedJobUrl(item.jobUrl, card, titleLink);
      if (!resolvedUrl) return;

      const freshness = parseCardFreshness(card, resolvedUrl, item.postedText || '');
      // Enforce <= 1 week (7 days) time limit whenever card/post age is visible!
      if (freshness.ageDays !== null && freshness.ageDays > MAX_CARD_AGE_DAYS) {
        return;
      }

      const cleanRole = item.roleTitle.replace(/\s+/g, ' ').trim().slice(0, 180);
      const cleanComp = (item.company || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      const cleanLoc = (item.location || '').replace(/\s+/g, ' ').trim().slice(0, 140);

      const urlKey = resolvedUrl.split('#')[0].toLowerCase().replace(/\/+$/, '');
      if (seenUrls.has(urlKey)) return;

      const normComp = cleanComp.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const normRole = cleanRole.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const normCity = cleanLoc.split(/[,•|/]/)[0].toLowerCase().replace(/[^a-z0-9]+/g, '');
      const roleSig = normComp && normRole ? `${normComp}|${normRole}|${normCity}` : '';
      if (roleSig && seenRoleSignatures.has(roleSig)) return;

      seenUrls.add(urlKey);
      if (roleSig) seenRoleSignatures.add(roleSig);

      collected.push({
        domOrder: collected.length,
        roleTitle: cleanRole,
        company: cleanComp,
        location: cleanLoc,
        listedComp: (item.listedComp || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        jobUrl: resolvedUrl,
        recruiterEmail: (item.recruiterEmail || '').trim().slice(0, 200),
        sourcePortal: (item.sourcePortal || portal).slice(0, 60),
        postedAtMs: freshness.postedAtMs,
        postedText: freshness.postedText,
        description: (item.description || '').replace(/\s+/g, ' ').trim().slice(0, 1100),
      });
    };

    if (host.includes('naukri.com')) {
      const cards = document.querySelectorAll(
        '.srp-jobtuple-wrapper, .cust-job-tuple, article.jobTuple, [data-job-id]'
      );
      for (const card of cards) {
        if (collected.length >= maxCollectJobs) break;
        const titleLink =
          card.querySelector('a.title[href]') ||
          card.querySelector('a[href*="job-listings"]');
        if (!titleLink) continue;
        const compEl = card.querySelector('a.comp-name, .comp-name, .subTitle');
        const locEl = card.querySelector('.locWdth, .loc-wrap, .loc, li.location');
        const salEl = card.querySelector('.sal-wrap, .sal, li.salary');
        const expEl = card.querySelector('.expwdth, .exp-wrap, .exp, li.experience');
        const descEl = card.querySelector('.job-desc, .row4, .tags-gt');
        const tagsText = Array.from(card.querySelectorAll('.tag-li, .dot-gt'))
          .map((t) => t.textContent || '')
          .join(', ');
        pushUniqueJob(
          {
            roleTitle: titleLink.textContent || '',
            company: compEl?.textContent || '',
            location: locEl?.textContent || '',
            listedComp: salEl?.textContent || '',
            jobUrl: titleLink.getAttribute('href') || titleLink.href,
            description: [
              titleLink.textContent,
              expEl?.textContent ? `Experience: ${expEl.textContent}` : '',
              salEl?.textContent ? `Comp: ${salEl.textContent}` : '',
              descEl?.textContent || '',
              tagsText,
            ]
              .filter(Boolean)
              .join(' • '),
          },
          card,
          titleLink
        );
      }
      if (collected.length > 0) {
        return { portal, pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(maxOutJobs) };
      }
    }

    if (host.includes('linkedin.com')) {
      const liCards = document.querySelectorAll(
        '.job-card-container, .jobs-search-results__list-item, li[data-occludable-job-id]'
      );
      for (const card of liCards) {
        if (collected.length >= maxCollectJobs) break;
        const link = card.querySelector('a[href*="/jobs/view/"]');
        if (!link) continue;
        const comp = card.querySelector(
          '.artdeco-entity-lockup__subtitle, .job-card-container__primary-description'
        );
        const loc = card.querySelector(
          '.artdeco-entity-lockup__caption, .job-card-container__metadata-wrapper'
        );
        pushUniqueJob(
          {
            roleTitle: link.innerText?.split('\n')[0] || link.textContent || '',
            company: comp?.textContent || '',
            location: loc?.textContent || '',
            listedComp: '',
            jobUrl: link.href,
            sourcePortal: 'LinkedIn Jobs',
            description: card.innerText || '',
          },
          card,
          link
        );
      }
      if (collected.length > 0) {
        return {
          portal: 'LinkedIn Jobs',
          pageUrl: window.location.href,
          jobs: finalizeFreshSortedJobs(maxOutJobs),
        };
      }

      // LinkedIn hiring posts (content search / feed). Robust to old (data-urn) and new (data-view-name / role=article) DOMs.
      const rawPostNodes = Array.from(
        document.querySelectorAll(
          [
            'div[data-urn*="urn:li:activity:"]',
            'div[data-id*="urn:li:activity:"]',
            'div[data-chameleon-result-urn*="activity"]',
            '.feed-shared-update-v2',
            '[data-view-name="feed-full-update"]',
            '[data-view-name="search-entity-result-content-post"]',
            '.reusable-search__result-container',
            'li.artdeco-card',
            'div[role="article"]',
          ].join(', ')
        )
      );
      const rawPostSet = new Set(rawPostNodes);
      // Keep only the OUTERMOST post container so nested wrappers don't double count
      const postCards = rawPostNodes.filter((node) => {
        let p = node.parentElement;
        while (p) {
          if (rawPostSet.has(p)) return false;
          p = p.parentElement;
        }
        return true;
      });
      const deobfuscateEmails = (txt = '') =>
        String(txt)
          .replace(/\s*[\[\(\{]\s*at\s*[\]\)\}]\s*/gi, '@')
          .replace(/\s*[\[\(\{]\s*dot\s*[\]\)\}]\s*/gi, '.')
          .replace(/([a-z0-9._%+-]+)\s+at\s+([a-z0-9-]+)\s+dot\s+([a-z]{2,})/gi, '$1@$2.$3');
      const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      const junkEmailRe = /(noreply|no-reply|example\.com|privacy@|support@linkedin|\.png$|\.jpg$)/i;
      const hiringIntentRe =
        /\b(hiring|we'?re\s+hiring|is\s+hiring|looking\s+for|opening|openings|vacanc(y|ies)|join\s+(our|my)\s+team|send\s+(your\s+)?(resume|cv)|share\s+(your\s+)?(resume|cv|profile)|drop\s+(your\s+)?(resume|cv)|apply\s+(now|here)|referr?al|immediate\s+joiner|notice\s+period)\b/i;
      const techRoleRe =
        /\b((Senior|Sr\.?|Staff|Lead|Principal|Junior|Associate)\s+)?(Software|Backend|Back[\s-]?end|Frontend|Front[\s-]?end|Full[\s-]*Stack|Platform|ML|AI|Machine\s+Learning|Data|DevOps|Cloud|Java|Python|Node(\.js)?|Golang|Go|React|SRE|Site\s+Reliability|Infrastructure|Android|iOS|Mobile|QA|SDET|Product)\s*(Engineer|Developer|Architect|Scientist|SDE(\s*[-\s]?(I{1,3}|[123]))?)\b/i;
      for (const post of postCards) {
        if (collected.length >= maxCollectJobs) break;
        const visibleText = (post.innerText || '').replace(/\s+/g, ' ').trim();
        // Truncated posts often keep the full text in the DOM (CSS line-clamp / hidden span), so fall back to
        // textContent when it carries noticeably more than what is rendered.
        const domText = (post.textContent || '').replace(/\s+/g, ' ').trim();
        const rawText = domText.length > visibleText.length + 40 ? `${visibleText} ${domText}`.slice(0, 6000) : visibleText;
        if (rawText.length < 40) continue;
        const text = deobfuscateEmails(rawText);
        const mailtoEmails = Array.from(post.querySelectorAll('a[href^="mailto:"]'))
          .map((a) => (a.getAttribute('href') || '').replace(/^mailto:/i, '').split('?')[0].trim())
          .filter(Boolean);
        const foundEmails = [...mailtoEmails, ...(text.match(emailRe) || [])]
          .map((e) => e.replace(/[.,;:)]+$/, '').toLowerCase())
          .filter((e) => !junkEmailRe.test(e));
        const recruiterEmail = foundEmails[0] || '';
        if (!recruiterEmail && !hiringIntentRe.test(text)) continue;
        const jobViewLink = post.querySelector('a[href*="/jobs/view/"]');
        // External application links shared in the post (lnkd.in short links, company careers / ATS pages, forms)
        const extApplyLink = Array.from(post.querySelectorAll('a[href^="http"]')).find((a) => {
          const href = a.href || '';
          let h = '';
          try {
            h = new URL(href).hostname.toLowerCase();
          } catch {
            return false;
          }
          if (/(^|\.)licdn\.com$/.test(h) || (/(^|\.)linkedin\.com$/.test(h) && !/\/jobs\/view\//.test(href))) return false;
          const anchorText = (a.innerText || a.textContent || '').toLowerCase();
          return (
            h === 'lnkd.in' ||
            /(greenhouse\.io|lever\.co|myworkdayjobs|workday|ashbyhq|smartrecruiters|icims|taleo|oraclecloud|successfactors|bamboohr|freshteam|zohorecruit|keka|darwinbox|naukri|instahyre|wellfound|forms\.gle|docs\.google\.com\/forms)/.test(href) ||
            /\b(careers?|jobs?|apply|hiring|opening)\b/.test(h + ' ' + new URL(href).pathname.toLowerCase() + ' ' + anchorText)
          );
        });
        // Only actionable posts: a recruiter email (email outreach), a linked LinkedIn job, or an external apply link
        if (!recruiterEmail && !jobViewLink && !extApplyLink) continue;

        const jobLink = post.querySelector(
          'a[href*="/jobs/view/"], a[href*="/feed/update/"], a[href*="/posts/"], a[href*="activity-"], a[href*="urn:li:activity"]'
        );
        const urn =
          post.getAttribute('data-urn') ||
          post.getAttribute('data-id') ||
          post.getAttribute('data-chameleon-result-urn') ||
          post.querySelector('[data-urn*="activity:"]')?.getAttribute('data-urn') ||
          post.querySelector('[data-id*="activity:"]')?.getAttribute('data-id') ||
          (jobLink?.href || '').match(/urn:li:activity:\d+/)?.[0] ||
          '';
        const urnId =
          urn.match(/activity:(\d+)/)?.[1] || (jobLink?.href || '').match(/activity[-:](\d{16,20})/)?.[1] || '';

        const authorEl = post.querySelector(
          '.update-components-actor__title, .update-components-actor__name, .update-components-actor__single-line-truncate, .entity-result__title-text, [data-view-name="feed-actor-name"], a[href*="/in/"] span[aria-hidden="true"], a[href*="/company/"] span[aria-hidden="true"]'
        );
        const authorName = (authorEl?.innerText || authorEl?.textContent || '')
          .split('\n')[0]
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 90);
        const actorDescEl = post.querySelector(
          '.update-components-actor__description, .update-components-actor__subtitle, .entity-result__primary-subtitle'
        );
        const actorDesc = (actorDescEl?.innerText || '').replace(/\s+/g, ' ').trim();

        // Employer: "X is hiring", "hiring at X", "@X", or author headline "Recruiter at X"
        const employerGuess = (
          text.match(/\b([A-Z][A-Za-z0-9&.\-]{1,30}(?:\s+[A-Z][A-Za-z0-9&.\-]{1,30}){0,2})\s+is\s+hiring\b/)?.[1] ||
          text.match(/\b(?:hiring|openings?|opportunit(?:y|ies)|join\s+us)\s+(?:at|@)\s+([A-Z][A-Za-z0-9&.\-]{1,30}(?:\s+[A-Z][A-Za-z0-9&.\-]{1,30}){0,2})/)?.[1] ||
          actorDesc.match(/\b(?:at|@)\s+([A-Z][A-Za-z0-9&.\-]{1,30}(?:\s+[A-Z][A-Za-z0-9&.\-]{1,30}){0,2})/)?.[1] ||
          (recruiterEmail && !/@(gmail|yahoo|outlook|hotmail|icloud|proton)\./i.test(recruiterEmail)
            ? recruiterEmail.split('@')[1].split('.')[0].replace(/^./, (c) => c.toUpperCase())
            : '') ||
          ''
        )
          .trim()
          .split(/\s+/)
          .filter((w, i, arr) => i === 0 || w.toLowerCase() !== arr[i - 1].toLowerCase())
          .join(' ');

        // Role: prefer a saved target title mentioned in the post, then a tech-role regex
        const lowerText = text.toLowerCase();
        const targetHit = targetRoleHints.find((r) => lowerText.includes(r.toLowerCase()));
        const regexRole = text.match(techRoleRe)?.[0]?.replace(/\s+/g, ' ').trim() || '';
        const roleGuess = (targetHit || regexRole || 'Software Engineer').slice(0, 120);

        const postSlug = `${authorName || 'post'}-${recruiterEmail || text.slice(0, 80)}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 90);
        const postUrl =
          (!recruiterEmail && jobViewLink?.href ? jobViewLink.href : '') ||
          (!recruiterEmail && extApplyLink?.href ? extApplyLink.href : '') ||
          (jobLink?.href && !/\/jobs\/view\//.test(jobLink.href) ? jobLink.href : '') ||
          (urnId ? `https://www.linkedin.com/feed/update/urn:li:activity:${urnId}/` : '') ||
          jobLink?.href ||
          `https://www.linkedin.com/search/results/content/?postKey=${encodeURIComponent(postSlug)}`;

        // Use a per-post company label so distinct posts never collapse into one via company|role dedupe
        const companyLabel = employerGuess || authorName || `LinkedIn Post ${urnId ? urnId.slice(-6) : postSlug.slice(0, 18)}`;
        pushUniqueJob(
          {
            roleTitle: roleGuess,
            company: companyLabel,
            location: '',
            listedComp: '',
            jobUrl: postUrl,
            recruiterEmail,
            sourcePortal: 'LinkedIn Post',
            description: `${authorName ? `Posted by ${authorName}${actorDesc ? ` (${actorDesc.slice(0, 120)})` : ''}. ` : ''}${text}`.slice(0, 2600),
          },
          post,
          null
        );
      }
      if (collected.length > 0) {
        return {
          portal: 'LinkedIn Post',
          pageUrl: window.location.href,
          jobs: finalizeFreshSortedJobs(maxOutJobs),
        };
      }
    }

    if (host.includes('indeed.com')) {
      const indeedCards = document.querySelectorAll(
        '.job_seen_beacon, [data-jk], .resultContent, .tapItem'
      );
      for (const card of indeedCards) {
        if (collected.length >= maxCollectJobs) break;
        const titleLink =
          card.querySelector('h2.jobTitle a[href], a.jcs-JobTitle[href], a[data-jk][href]') ||
          (card.matches?.('a[data-jk][href], a.jcs-JobTitle[href]') ? card : null) ||
          card.closest('a[href]');
        if (!titleLink) continue;
        const containerCard =
          card.closest('.job_seen_beacon, .tapItem, li') || card;
        const compEl = containerCard.querySelector('[data-testid="company-name"], .companyName');
        const locEl = containerCard.querySelector('[data-testid="text-location"], .companyLocation');
        const salEl = containerCard.querySelector(
          '.salary-snippet-container, .metadata.salary-snippet-container, [data-testid="attribute_snippet_testid"]'
        );
        pushUniqueJob(
          {
            roleTitle: titleLink.textContent || '',
            company: compEl?.textContent || '',
            location: locEl?.textContent || '',
            listedComp: salEl?.textContent || '',
            jobUrl: titleLink.href,
            sourcePortal: 'Indeed',
            description: containerCard.innerText || '',
          },
          containerCard,
          titleLink
        );
      }
      if (collected.length > 0) {
        return { portal: 'Indeed', pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(maxOutJobs) };
      }
    }

    if (host.includes('instahyre.com')) {
      const ihCards = document.querySelectorAll(
        '.employer-row, .opportunity-box, [ng-repeat*="opp"], .job-card'
      );
      for (const card of ihCards) {
        if (collected.length >= maxCollectJobs) break;
        const link =
          card.querySelector('a[href*="/job-"], a[href*="/candidate/opportunities"]') ||
          card.querySelector('a[href]');
        const titleEl = card.querySelector(
          '.employer-job-name, h4, h3, [class*="job-title"], [class*="profile"]'
        );
        const compEl = card.querySelector('.company-name, [class*="company"]');
        const locEl = card.querySelector('.info, .location, [class*="location"]');
        const rawTitle = titleEl?.textContent || link?.textContent || '';
        if (!rawTitle.trim()) continue;
        const compText = (compEl?.textContent || 'instahyre').trim();
        const ihSlug = `${compText}-${rawTitle}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 80);
        pushUniqueJob(
          {
            roleTitle: rawTitle,
            company: compText,
            location: locEl?.textContent || '',
            listedComp: '',
            jobUrl:
              link?.href && !/\/search-jobs\/?$/i.test(link.href)
                ? link.href
                : `https://www.instahyre.com/search-jobs/?roleKey=${encodeURIComponent(ihSlug)}`,
            sourcePortal: 'Instahyre',
            description: card.innerText || rawTitle,
          },
          card,
          link
        );
      }
      if (collected.length > 0) {
        return {
          portal: 'Instahyre',
          pageUrl: window.location.href,
          jobs: finalizeFreshSortedJobs(maxOutJobs),
        };
      }
    }

    if (host.includes('myworkdayjobs.com')) {
      const wdLinks = document.querySelectorAll('a[data-automation-id="jobTitle"][href]');
      for (const link of wdLinks) {
        if (collected.length >= maxCollectJobs) break;
        const card = link.closest('li') || link.parentElement;
        const loc = card?.querySelector('[data-automation-id="locations"]');
        pushUniqueJob(
          {
            roleTitle: link.textContent || '',
            company: '',
            location: loc?.textContent || '',
            listedComp: '',
            jobUrl: link.href,
            description: card?.innerText || link.textContent || '',
          },
          card,
          link
        );
      }
      if (collected.length > 0) {
        return { portal, pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(maxOutJobs) };
      }
    }

    const anchors = Array.from(document.querySelectorAll('a[href]'));
    const navIgnore =
      /^(home|about|about us|sign in|log in|login|register|privacy|terms|cookie|contact|blog|press|investors|saved jobs|job alerts|benefits|culture|teams|locations|skip to|learn more|read more|apply now|view all)$/i;

    for (const a of anchors) {
      if (collected.length >= maxCollectJobs) break;
      const href = a.getAttribute('href') || '';
      if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href)) continue;

      let fullUrl = '';
      try {
        fullUrl = new URL(href, window.location.href).toString();
      } catch {
        continue;
      }
      if (fullUrl === window.location.href) continue;

      const card =
        a.closest(
          'li, article, tr, [role="listitem"], [class*="job"], [class*="card"], [class*="opening"], [class*="position"]'
        ) || a.parentElement;
      const headingEl = a.querySelector('h1, h2, h3, h4, [class*="title"], [class*="role"]');
      const rawTitle = (
        headingEl?.textContent ||
        a.innerText?.split('\n')[0] ||
        a.textContent ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim();

      if (rawTitle.length < 6 || rawTitle.length > 150 || navIgnore.test(rawTitle)) continue;

      const urlLooksLikeJob =
        /\/(jobs?|careers?|positions?|openings?|roles?|requisition|job-listings|results|details|o)\b/i.test(
          fullUrl
        ) &&
        (/[0-9]{3,}/.test(fullUrl) ||
          /[a-f0-9-]{10,}/i.test(fullUrl) ||
          /gh_jid=|jobId=|jid=/i.test(fullUrl) ||
          fullUrl.split('/').filter(Boolean).length >= 3);

      const titleLooksLikeRole =
        /\b(engineer|developer|sde|swe|backend|frontend|full[\s-]*stack|platform|architect|scientist|machine learning|ai|ml|devops|sre|cloud|data|systems|software|security|infrastructure|staff|principal|senior|lead|manager|analyst)\b/i.test(
          rawTitle
        );

      if (urlLooksLikeJob && titleLooksLikeRole) {
        const cardText = (card?.innerText || rawTitle).replace(/\s+/g, ' ').trim();
        pushUniqueJob(
          {
            roleTitle: rawTitle,
            company: '',
            location: '',
            listedComp: '',
            jobUrl: fullUrl,
            description: cardText.slice(0, 700),
          },
          card,
          a
        );
      }
    }

    const jobs = finalizeFreshSortedJobs(maxOutJobs);
    const loginRequired =
      jobs.length === 0 &&
      (/\b(login|signin|sign-in|authwall|uas\/login|checkpoint)\b/i.test(
        `${window.location.pathname}${window.location.search}`
      ) ||
        Boolean(document.querySelector('input[type="password"]')));
    const captchaBlocked = jobs.length === 0 && Boolean(detectCaptchaOrOtpGate());
    const portalErrorPage = jobs.length === 0 && isNaukriOopsErrorPage();

    return {
      portal,
      pageUrl: window.location.href,
      jobs,
      loginRequired,
      captchaBlocked,
      portalErrorPage,
    };
  }

  // Bounded human-paced deep scroll: scrolls the page AND any inner scrollable job-list pane (LinkedIn Jobs left rail),
  // expands "…more" on hiring posts, clicks "Show more results"/"Load more" buttons, and merges cards across steps
  // (LinkedIn virtualizes long lists). Stops early once 2 consecutive steps add no new cards.
  // LinkedIn truncates long posts behind a "…more" / "…see more" toggle. Old DOMs use stable classes; the 2025+
  // DOM uses obfuscated classes, so also match the toggle by its visible text / aria-label inside each post card.
  const POST_MORE_TEXT_RE = /^(\u2026|\.{2,3})?\s*(see\s+)?more$/i;
  function isPostMoreToggle(el) {
    if (!el || el.dataset?.rpExpanded === '1') return false;
    if (el.getAttribute('aria-expanded') === 'true') return false;
    const label = (el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
    const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (t.length > 14 && !/see more|more text/i.test(label)) return false;
    if (/\bless\b/i.test(t) && !/more/i.test(t)) return false;
    return POST_MORE_TEXT_RE.test(t) || /(see more|more text|show more text|expand)/i.test(label);
  }

  function expandTruncatedPostTexts(limit = 40) {
    let clicked = 0;
    const found = new Set(
      document.querySelectorAll(
        'button.feed-shared-inline-show-more-text__see-more-less-toggle, button.see-more, .feed-shared-inline-show-more-text button, [data-testid*="expandable-text-button" i], button[aria-label*="see more" i], button[aria-label*="more text" i]'
      )
    );
    const cards = Array.from(
      document.querySelectorAll(
        'div[data-urn*="urn:li:activity:"], div[data-id*="urn:li:activity:"], div[data-chameleon-result-urn*="activity"], .feed-shared-update-v2, [data-view-name="feed-full-update"], [data-view-name="search-entity-result-content-post"], .reusable-search__result-container, div[role="article"], div[role="listitem"]'
      )
    ).slice(0, 160);
    for (const card of cards) {
      for (const el of card.querySelectorAll('button, [role="button"], span[tabindex], a[href="#"]')) {
        if (isPostMoreToggle(el)) found.add(el);
      }
    }
    for (const btn of found) {
      if (clicked >= limit) break;
      if (!isPostMoreToggle(btn) || !isElementVisible(btn)) continue;
      try {
        btn.dataset.rpExpanded = '1';
        dispatchHumanClick(btn);
        clicked += 1;
      } catch {
        // ignore
      }
    }
    return clicked;
  }

  function clickLoadMoreResultsButton() {
    const re = /^(show\s+more\s+results|see\s+more\s+results|load\s+more(\s+jobs|\s+results|\s+posts)?|show\s+more\s+(jobs|posts)|see\s+more\s+(jobs|posts)|view\s+more\s+jobs|more\s+jobs)$/i;
    const candidates = Array.from(document.querySelectorAll('button, a[role="button"], [role="button"]')).slice(0, 400);
    for (const el of candidates) {
      if (!isElementVisible(el) || el.disabled) continue;
      const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t.length <= 40 && re.test(t)) {
        try {
          el.click();
          return true;
        } catch {
          return false;
        }
      }
    }
    return false;
  }

  const RESULT_CARD_SELECTOR = [
    'div[data-urn*="urn:li:activity:"]',
    'div[data-id*="urn:li:activity:"]',
    'div[data-chameleon-result-urn]',
    '.feed-shared-update-v2',
    '[data-view-name="feed-full-update"]',
    '[data-view-name="search-entity-result-content-post"]',
    '.reusable-search__result-container',
    'div[role="article"]',
    'li[data-occludable-job-id]',
    '.job-card-container',
    '.srp-jobtuple-wrapper',
    '.job_seen_beacon',
  ].join(', ');

  function findLastResultCard() {
    const cards = Array.from(document.querySelectorAll(RESULT_CARD_SELECTOR)).filter((c) => {
      const r = c.getBoundingClientRect();
      return r.height > 20 && r.width > 100;
    });
    return cards.length ? cards[cards.length - 1] : null;
  }

  function isScrollableElement(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.clientHeight < 200 || el.scrollHeight <= el.clientHeight + 120) return false;
    let oy = '';
    try {
      oy = window.getComputedStyle(el).overflowY;
    } catch {
      return false;
    }
    return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
  }

  // Walk up from real result cards to find the element that actually scrolls (LinkedIn's 2026 search layout
  // scrolls inside <main>/a workspace wrapper instead of window, so window.scrollBy() alone does nothing).
  function findResultCardScrollAncestors() {
    const out = [];
    const cards = Array.from(document.querySelectorAll(RESULT_CARD_SELECTOR)).slice(-6);
    for (const card of cards) {
      let p = card.parentElement;
      for (let d = 0; p && d < 25; d += 1, p = p.parentElement) {
        if (isScrollableElement(p)) {
          if (!out.includes(p)) out.push(p);
          break;
        }
      }
      if (out.length >= 2) break;
    }
    return out;
  }

  function scrollElementBy(el, dy) {
    try {
      el.scrollBy({ top: dy, behavior: 'instant' });
    } catch {
      el.scrollTop += dy;
    }
  }

  function findScrollableJobPanes() {
    const panes = findResultCardScrollAncestors();
    const preferred = document.querySelectorAll(
      '.jobs-search-results-list, .scaffold-layout__list, .scaffold-layout__list > div, [class*="jobs-search-results"], #mosaic-jobResults, .srp-jobtuple-list, [class*="results-list"]'
    );
    const consider = [
      ...preferred,
      ...Array.from(document.querySelectorAll('main, #workspace, [role="main"]')),
      ...Array.from(document.querySelectorAll('main div, section div, aside div, body > div div')).slice(0, 900),
    ];
    const seen = new Set(panes);
    for (const el of consider) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.clientHeight < 250 || el.scrollHeight <= el.clientHeight + 200) continue;
      let oy = '';
      try {
        oy = window.getComputedStyle(el).overflowY;
      } catch {
        continue;
      }
      if (oy !== 'auto' && oy !== 'scroll') continue;
      if (el.querySelectorAll('a[href]').length < 4) continue;
      panes.push(el);
      if (panes.length >= 3) break;
    }
    return panes;
  }

  async function deepScrollAndScrapeJobList(opts = {}) {
    const maxSteps = Math.max(1, Math.min(36, Number(opts.maxScrollSteps || 5)));
    const maxOut = Math.max(10, Math.min(150, Number(opts.maxOut || 40)));
    const idleStepLimit = Math.max(2, Math.min(6, Number(opts.idleStepLimit || 2)));
    // Never give up before this many steps (LinkedIn posts: many early posts have no email/link, so "no new
    // actionable job" is NOT a reason to stop scrolling).
    const minSteps = Math.max(0, Math.min(maxSteps, Number(opts.minSteps || 0)));
    const scrollFactor = Math.max(0.6, Math.min(2.5, Number(opts.scrollFactor || 1)));
    const scrapeOpts = { maxOut: 150, targetRoles: opts.targetRoles || [] };
    // Progress = new result cards appeared or the feed grew — measured on ALL cards, not only actionable ones.
    const seenCardKeys = new Set();
    const noteNewCards = () => {
      let fresh = 0;
      for (const c of document.querySelectorAll(RESULT_CARD_SELECTOR)) {
        const key =
          c.getAttribute('data-urn') ||
          c.getAttribute('data-id') ||
          c.getAttribute('data-chameleon-result-urn') ||
          c.getAttribute('data-occludable-job-id') ||
          c.querySelector('a[href*="/jobs/view/"], a[href*="activity"], a[href*="/posts/"]')?.getAttribute('href') ||
          (c.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!key || seenCardKeys.has(key)) continue;
        seenCardKeys.add(key);
        fresh += 1;
      }
      return fresh;
    };
    const feedHeight = (panes = []) =>
      Math.max(
        document.documentElement.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        ...panes.map((p) => p.scrollHeight || 0)
      );
    const merged = new Map();
    let lastResult = null;
    let idleSteps = 0;
    let stepsRun = 0;
    let loadMoreClicks = 0;

    const mergeJobs = (res) => {
      let added = 0;
      for (const job of res?.jobs || []) {
        const key = String(job.jobUrl || '').split('#')[0].toLowerCase().replace(/\/+$/, '');
        if (!key) continue;
        const prev = merged.get(key);
        if (!prev) {
          merged.set(key, job);
          added += 1;
        } else if ((job.description || '').length > (prev.description || '').length || (!prev.recruiterEmail && job.recruiterEmail)) {
          merged.set(key, { ...prev, ...job });
        }
      }
      return added;
    };

    let expandedPosts = expandTruncatedPostTexts(40);
    if (expandedPosts) await sleep(450);
    await sleep(350);
    lastResult = scrapeJobListFromPage(scrapeOpts);
    mergeJobs(lastResult);
    noteNewCards();
    let lastFeedHeight = feedHeight(findScrollableJobPanes());
    if (lastResult?.loginRequired || lastResult?.captchaBlocked || lastResult?.portalErrorPage) {
      return { ...lastResult, scrollSteps: 0 };
    }

    for (let step = 0; step < maxSteps; step += 1) {
      stepsRun += 1;
      const panes = findScrollableJobPanes();
      const subSteps = 2 + Math.floor(Math.random() * 2);
      // 'instant' (not 'smooth'): smooth scrolling is driven by animation frames, which are paused in
      // background tabs — the old smooth scroll silently never moved LinkedIn post results.
      for (let k = 0; k < subSteps; k += 1) {
        const dy = Math.round(window.innerHeight * (0.45 + Math.random() * 0.25) * scrollFactor);
        try {
          window.scrollBy({ top: dy, behavior: 'instant' });
        } catch {
          window.scrollBy(0, dy);
        }
        if (document.scrollingElement && document.scrollingElement !== document.documentElement) {
          scrollElementBy(document.scrollingElement, dy);
        }
        for (const pane of panes) {
          scrollElementBy(pane, Math.round(pane.clientHeight * 0.55 * scrollFactor));
        }
        // Background tabs skip the rendering loop, so the browser never fires 'scroll' events and LinkedIn's
        // infinite loader never hears about the new position. Fire them explicitly.
        try {
          window.dispatchEvent(new Event('scroll'));
          document.dispatchEvent(new Event('scroll'));
          for (const pane of panes) pane.dispatchEvent(new Event('scroll'));
        } catch {
          // ignore
        }
        await sleep(260 + Math.floor(Math.random() * 260));
      }
      // Bring the last loaded card fully into view so IntersectionObserver-based infinite loaders fire
      const lastCard = findLastResultCard();
      if (lastCard) {
        try {
          lastCard.scrollIntoView({ block: 'end', behavior: 'instant' });
        } catch {
          // ignore
        }
      }
      await sleep(1000 + Math.floor(Math.random() * 900));

      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40 &&
        panes.every((pane) => pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 40);
      if ((atBottom || step >= 1) && loadMoreClicks < 6 && clickLoadMoreResultsButton()) {
        loadMoreClicks += 1;
        await sleep(1500 + Math.floor(Math.random() * 900));
      }

      const expandedNow = expandTruncatedPostTexts(40);
      expandedPosts += expandedNow;
      await sleep(expandedNow ? 650 : 300);
      const res = scrapeJobListFromPage(scrapeOpts);
      if (res?.jobs?.length) lastResult = res;
      const added = mergeJobs(res);
      const newCards = noteNewCards();
      const h = feedHeight(panes);
      const grew = h > lastFeedHeight + 80;
      lastFeedHeight = Math.max(lastFeedHeight, h);
      idleSteps = added === 0 && newCards === 0 && !grew ? idleSteps + 1 : 0;
      if (merged.size >= maxOut + 20) break;
      if (idleSteps >= idleStepLimit && stepsRun >= minSteps) break;
    }

    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore
    }

    const jobs = Array.from(merged.values())
      .sort((a, b) => (b.postedAtMs || 0) - (a.postedAtMs || 0))
      .slice(0, maxOut);
    return {
      ...(lastResult || {}),
      portal: lastResult?.portal || detectPortalLabel(),
      pageUrl: window.location.href,
      jobs,
      loginRequired: jobs.length === 0 && Boolean(lastResult?.loginRequired),
      captchaBlocked: jobs.length === 0 && Boolean(lastResult?.captchaBlocked),
      portalErrorPage: jobs.length === 0 && Boolean(lastResult?.portalErrorPage),
      scrollSteps: stepsRun,
      expandedPosts,
      cardsSeen: seenCardKeys.size,
    };
  }

  async function handleGoogleAccountChooserAssist(preferredEmail = '') {
    if (!window.location.hostname.includes('accounts.google.com')) {
      return { ok: false, reason: 'not_google_accounts' };
    }

    // Poll up to 2.2s for Google Account Chooser tiles or OAuth Continue button to hydrate
    let accountTiles = [];
    const pollStart = Date.now();
    while (Date.now() - pollStart < 2200) {
      await sleep(450);
      accountTiles = Array.from(
        document.querySelectorAll('[data-identifier], [data-email]')
      ).filter((el) => isElementVisible(el));
      const hasApprove = Boolean(
        document.querySelector('#submit_approve_access') || accountTiles.length > 0
      );
      if (hasApprove) break;
    }

    // Never interfere if Google asks for a password, 2FA/Passkey, or CAPTCHA
    const hasPasswordInput = Array.from(
      document.querySelectorAll('input[type="password"]')
    ).some((p) => isElementVisible(p));
    if (hasPasswordInput || detectCaptchaOrOtpGate()) {
      showBanner('Complete Google verification once in this tab to finish portal login.', 'amber');
      return { ok: false, reason: 'human_verification_needed' };
    }

    const cleanTarget = String(preferredEmail || '').trim().toLowerCase();

    if (accountTiles.length > 0) {
      let chosen = null;
      if (cleanTarget) {
        chosen = accountTiles.find((el) => {
          const idVal = String(
            el.getAttribute('data-identifier') || el.getAttribute('data-email') || ''
          )
            .trim()
            .toLowerCase();
          return idVal === cleanTarget;
        });
      }
      if (!chosen) {
        // Pick the first active signed-in Gmail tile (skip "Signed out" or "Use another account")
        chosen = accountTiles.find((el) => {
          const txt = (el.innerText || el.textContent || '').toLowerCase();
          return !/\b(signed\s*out|use\s+another\s+account)\b/.test(txt);
        });
      }
      if (chosen) {
        const clickRow =
          chosen.closest('div[role="link"], div[role="button"], li, [data-authuser]') || chosen;
        recordFlightEvent('auth', 'clicking_google_account_tile');
        await dispatchTrustedOrHumanClick(clickRow, 'google_account_chooser');
      }
    }

    // Poll up to 2.6s in case an OAuth "Continue" / "Allow" confirmation screen renders next (with no password/2FA)
    const consentPollStart = Date.now();
    while (Date.now() - consentPollStart < 2600) {
      await sleep(520);
      const hasPwdAfter = Array.from(document.querySelectorAll('input[type="password"]')).some(
        (p) => isElementVisible(p)
      );
      if (hasPwdAfter || detectCaptchaOrOtpGate()) {
        showBanner(
          'Complete Google verification once in this tab to finish portal login.',
          'amber'
        );
        return { ok: false, reason: 'human_verification_needed' };
      }
      const continueBtn = Array.from(
        document.querySelectorAll('#submit_approve_access, button, [role="button"]')
      ).find((b) => {
        if (!isElementVisible(b) || isButtonDisabled(b)) return false;
        const t = extractCleanButtonTexts(b).join(' ');
        return /^(continue|allow|continue\s+as\s+.+)$/i.test(t.trim());
      });
      if (continueBtn) {
        recordFlightEvent('auth', 'clicking_google_oauth_continue');
        await dispatchTrustedOrHumanClick(continueBtn, 'google_oauth_continue');
        return { ok: true, action: 'clicked_oauth_continue' };
      }
    }

    return { ok: accountTiles.length > 0, action: 'account_chooser_checked' };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (window.__ROLEPILOT_ACTIVE_CONTENT_VER__ !== CONTENT_SCRIPT_VER) {
      return false;
    }
    if (msg?.type === 'EXT_PING') {
      sendResponse({ ready: true, version: CONTENT_SCRIPT_VER });
      return false;
    }

    if (msg?.type === 'EXT_INSPECT_POST_SSO_TAB') {
      try {
        const loginCheck = detectPortalLoginGate(document);
        const hasPassword = queryAllDeep(document, 'input[type="password"]').some((p) =>
          isElementVisible(p)
        );
        sendResponse({
          ok: true,
          url: window.location.href,
          activeApplyRunInProgress,
          isLoginGate: Boolean(loginCheck?.isLoginGate),
          hasGenuineForm: hasGenuineApplicationFormOnScreen(),
          hasApplyTrigger: Boolean(findInitialApplyTrigger()),
          inputCount: countVisibleFormInputs(document),
          hasPassword,
          hasCaptchaOrOtp: Boolean(detectCaptchaOrOtpGate()),
        });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg?.type === 'EXT_CAPTURE_DIAGNOSTICS') {
      try {
        const snap = captureSanitizedDomSnapshot();
        const manual = Boolean(msg.manualSnapshot);
        const app = msg.application || activeFlightRecorder?.application || null;
        const notes =
          msg.summaryNotes ||
          (manual
            ? 'Manual diagnostic snapshot captured from active browser tab.'
            : 'Diagnostic snapshot captured by background watchdog.');
        const category =
          msg.failureCategory ||
          (manual ? 'manual_snapshot' : classifyFailureCategory('needs_human_click', notes, snap));
        const report = {
          reportId: `diag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          createdAtIso: new Date().toISOString(),
          durationMs: activeFlightRecorder ? Date.now() - activeFlightRecorder.startedAtMs : 0,
          extensionVersion: CONTENT_SCRIPT_VER,
          applicationId: app?.id || '',
          company: app?.company || document.title?.slice(0, 80) || window.location.hostname,
          roleTitle:
            app?.roleTitle ||
            document.querySelector('h1')?.textContent?.trim()?.slice(0, 120) ||
            document.title?.slice(0, 120) ||
            'Captured Tab',
          sourcePortal: app?.sourcePortal || detectPortalLabel(),
          initialJobUrl: app?.jobUrl || window.location.href,
          finalUrl: window.location.href,
          finalHost: window.location.hostname.toLowerCase(),
          atsAdapter: getActiveAdapter()?.id || 'generic',
          outcomeStatus: manual ? 'manual_snapshot' : 'needs_human_click',
          failureCategory: category,
          summaryNotes: redactSensitiveText(notes).slice(0, 500),
          timeline: activeFlightRecorder?.timeline || [
            {
              tMs: 0,
              phase: manual ? 'manual_capture' : 'watchdog_capture',
              event: 'snapshot_taken',
              detail: { url: window.location.href.split('?')[0] },
            },
          ],
          domSnapshot: snap,
        };
        sendResponse({ ok: true, report });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
      return false;
    }

    if (msg?.type === 'EXT_GOOGLE_OAUTH_ASSIST') {
      (async () => {
        try {
          const res = await handleGoogleAccountChooserAssist(msg.email || '');
          sendResponse(res);
        } catch (err) {
          sendResponse({ ok: false, error: String(err) });
        }
      })();
      return true;
    }

    if (msg?.type === 'EXT_SCRAPE_JOB_OR_POST') {
      sendResponse(scrapeCurrentPage());
      return false;
    }

    if (msg?.type === 'EXT_SCRAPE_JOB_LIST') {
      const runScrape = () => {
        const scrapedList = scrapeJobListFromPage();
        if (!msg.silent) {
          if (scrapedList.jobs.length > 0) {
            showBanner(
              `Detected ${scrapedList.jobs.length} job listings on ${scrapedList.portal} — filtering with Gemini AI...`,
              'green'
            );
          } else {
            showBanner(
              'No multi-job list detected on this page — try "Capture Job / Post" for a single role.',
              'amber'
            );
          }
        }
        sendResponse(scrapedList);
      };

      if (msg.deepScroll) {
        (async () => {
          try {
            const res = await deepScrollAndScrapeJobList({
              maxScrollSteps: msg.maxScrollSteps,
              maxOut: msg.maxOut,
              targetRoles: msg.targetRoles,
              idleStepLimit: msg.idleStepLimit,
              minSteps: msg.minSteps,
              scrollFactor: msg.scrollFactor,
            });
            sendResponse(res);
          } catch (err) {
            const fallback = scrapeJobListFromPage({ maxOut: msg.maxOut, targetRoles: msg.targetRoles });
            sendResponse({ ...fallback, deepScrollError: String(err).slice(0, 200) });
          }
        })();
        return true;
      }

      if (msg.autoScroll) {
        try {
          window.scrollTo(0, 750);
        } catch {
          // ignore
        }
        setTimeout(runScrape, 700);
        return true;
      }

      runScrape();
      return false;
    }

    if (msg?.type === 'EXT_AUTOFILL_FORM') {
      (async () => {
        try {
          const res = await runAutonomousApplyFlow(msg.profile, msg.application);
          if (res?.status === 'delegate_to_iframe') {
            const iframeDiag = finalizeFlightRecorderReport(res, msg.application);
            await chrome.runtime.sendMessage({
              type: 'CONTENT_DELEGATE_TO_IFRAME',
              application: msg.application || null,
              diagnosticReport: iframeDiag,
            });
            sendResponse(res);
            return;
          }
          const isTerminalOutcome =
            res?.status &&
            res.status !== 'navigating_to_form' &&
            res.status !== 'awaiting_popup_tab' &&
            res.status !== 'awaiting_google_sso' &&
            res.status !== 'in_progress' &&
            res.status !== 'ignored_subframe';

          const diagnosticReport = isTerminalOutcome
            ? finalizeFlightRecorderReport(res, msg.application)
            : null;

          if (res?.status === 'awaiting_popup_tab' && window === window.top) {
            await chrome.runtime
              .sendMessage({
                type: 'CONTENT_AWAITING_POPUP_TAB',
                applicationId: msg.application?.id || '',
                href: res.popupHref || '',
                pageUrl: window.location.href,
              })
              .catch(() => {});
          }

          // Manual "apply current tab" runs have no application id — still report terminal outcomes so the
          // background worker settles (otherwise its watchdog later flags a false timeout after a real apply).
          if (isTerminalOutcome && (msg.application?.id || window === window.top)) {
            await chrome.runtime.sendMessage({
              type: 'CONTENT_REPORT_STATUS',
              applicationId: msg.application?.id || '',
              status: res.status,
              notes: res.notes || '',
              missingQuestions: res.missingQuestions || null,
              closeTab: Boolean(res.closeTab),
              capEmployerToken: res.capEmployerToken || '',
              skipServerUpdate: Boolean(
                res.skipServerUpdate || res.status === 'email_draft_ready'
              ),
              diagnosticReport,
            });
          } else if (diagnosticReport) {
            await chrome.runtime
              .sendMessage({
                type: 'CONTENT_SUBMIT_DIAGNOSTICS',
                report: diagnosticReport,
              })
              .catch(() => {});
          }
          sendResponse(res);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          recordFlightEvent('exception', 'uncaught_error', { error: errMsg.slice(0, 220) });
          const crashRes = {
            status: 'needs_human_click',
            notes: `Stuck on page error: ${errMsg.slice(0, 200)}`,
          };
          const diagnosticReport = finalizeFlightRecorderReport(crashRes, msg.application);
          if (msg.application?.id || window === window.top) {
            await chrome.runtime.sendMessage({
              type: 'CONTENT_REPORT_STATUS',
              applicationId: msg.application?.id || '',
              status: 'needs_human_click',
              notes: crashRes.notes,
              closeTab: false,
              diagnosticReport,
            });
          } else if (diagnosticReport) {
            await chrome.runtime
              .sendMessage({
                type: 'CONTENT_SUBMIT_DIAGNOSTICS',
                report: diagnosticReport,
              })
              .catch(() => {});
          }
          sendResponse({ status: 'needs_human_click', error: errMsg });
        }
      })();
      return true;
    }

    return false;
  });
}
