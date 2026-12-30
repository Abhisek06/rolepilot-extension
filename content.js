// Companion Content Script v1.9.1
if (!window.__ROLEPILOT_CONTENT_V191__) {
  window.__ROLEPILOT_CONTENT_V191__ = true;
  window.__ROLEPILOT_CONTENT_READY__ = true;

  let activeApplyRunInProgress = false;

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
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
      if (Array.isArray(q.options) && q.options.length > 0) {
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
      const node = document.querySelector(sel);
      if (node && isElementVisible(node)) {
        return 'CAPTCHA challenge on page — waiting for human verification';
      }
    }

    const otpInputs = document.querySelectorAll(
      'input[autocomplete="one-time-code"], input[name*="otp" i], input[id*="otp" i], input[name*="verification_code" i], input[id*="security-code" i], input[id*="security_code" i]'
    );
    for (const inp of otpInputs) {
      if (isElementVisible(inp)) {
        return 'OTP / email verification code required on page';
      }
    }

    const bodyText = (document.body?.innerText || '').slice(0, 6000).toLowerCase();
    if (
      bodyText.includes('enter the 8-character security code') ||
      bodyText.includes('verification code sent to your email') ||
      bodyText.includes('enter otp to continue')
    ) {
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

  function findAssociatedLabelElement(el) {
    if (!el) return null;
    const wrapping = el.closest('label');
    if (wrapping) return wrapping;
    if (el.id) {
      try {
        const linked = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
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
    if (
      (el.type === 'radio' || el.type === 'checkbox') &&
      el.parentElement &&
      isElementVisible(el.parentElement)
    ) {
      return true;
    }
    return false;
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

  function collectVisibleFormErrors(root = document) {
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

    // 1. HTML5 native :invalid (including hidden styled radios/checkboxes whose labels are visible) or aria-invalid="true"
    const invalidFields = root.querySelectorAll(
      'input:invalid, select:invalid, textarea:invalid, [aria-invalid="true"]'
    );
    for (const el of invalidFields) {
      if (!isControlOrLabelVisible(el)) continue;
      const lbl = getCleanFieldLabel(el) || el.name || 'Required field';
      const nativeMsg = el.validationMessage || 'Invalid or required value';
      pushErr(`${lbl}: ${nativeMsg}`);
    }

    // 2. Visible error banners & inline field error messages
    const errNodes = root.querySelectorAll(
      '[role="alert"], .error, .error-message, .field-error, .invalid-feedback, .form-error, .has-error, .field-with-errors, [class*="error-msg" i], [class*="errorMessage" i], [class*="fieldError" i], [class*="input-error" i], [id*="error" i], [data-automation-id*="error" i]'
    );
    for (const node of errNodes) {
      if (!isElementVisible(node)) continue;
      // Avoid grabbing an entire <form class="has-error"> container's full innerText
      if (node.querySelectorAll('input, select, textarea').length > 3) continue;
      const txt = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      if (/^(job alert|create alert|saved|cookie)/i.test(txt)) continue;
      pushErr(txt);
    }

    return errors.slice(0, 12);
  }

  function detectPositiveSubmissionConfirmation(beforeUrl = '', beforeInputCount = 0) {
    const text = (document.body?.innerText || '').slice(0, 8000).toLowerCase();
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
      const appliedSpan = document.querySelector('.already-applied, #already-applied');
      if (appliedSpan && isElementVisible(appliedSpan)) return true;
    }
    if (host.includes('linkedin.com')) {
      const liApplied = Array.from(
        document.querySelectorAll(
          '.jobs-s-apply .artdeco-inline-feedback--success, .jobs-unified-top-card .artdeco-inline-feedback--success, [data-test-modal-id="easy-apply-modal"] h2, [role="dialog"] h2, [role="dialog"] h3'
        )
      ).some(
        (el) =>
          isElementVisible(el) &&
          /\b(applied\b|application sent\b)/i.test((el.textContent || '').trim())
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
      const busyIndicator = document.querySelector(
        '[aria-busy="true"], button[disabled] [class*="spinner" i], [class*="loading" i], [class*="submitting" i]'
      );
      if (!busyIndicator || !isElementVisible(busyIndicator)) {
        await sleep(900);
        return;
      }
      await sleep(900);
    }
  }

  function getTaggedControlCurrentValue(meta) {
    if (!meta) return '';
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
      const isChecked =
        meta.el.tagName === 'INPUT'
          ? Boolean(meta.el.checked)
          : meta.el.getAttribute('aria-checked') === 'true';
      return isChecked ? 'true' : 'false';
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
    const searchScope = root && root !== document ? [root, document] : [document];
    const seenEls = new Set();
    const rawInteractive = [];

    for (const scope of searchScope) {
      const nodes = scope.querySelectorAll(
        'button, input[type="submit"], input[type="button"], a[href], [role="button"]'
      );
      for (const el of nodes) {
        if (seenEls.has(el)) continue;
        seenEls.add(el);
        if (!isElementVisible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') {
          continue;
        }
        if (el.closest('nav, footer, [role="navigation"], [role="contentinfo"]')) {
          continue;
        }
        if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) {
          continue;
        }
        rawInteractive.push(el);
      }
    }

    const mainH1 = document.querySelector('h1');
    const h1Rect = mainH1?.getBoundingClientRect?.() || null;
    const h1DocTop = h1Rect ? h1Rect.top + window.scrollY : 200;

    // Prioritize high-signal Submit / Apply / Continue / Next / Review buttons ahead of "Edit" or generic links!
    const ctaPriorityRegex =
      /\b(submit|apply|continue|next|review|send|finish|complete|confirm|proceed|interested|start|begin)\b/i;
    const scoredInteractive = rawInteractive
      .map((el, idx) => {
        const text = (
          el.innerText ||
          el.value ||
          el.getAttribute('aria-label') ||
          el.textContent ||
          el.getAttribute('title') ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim();
        const rect = el.getBoundingClientRect();
        const docTopPx = Math.round(rect.top + window.scrollY);
        const nearMainHeading = mainH1 ? Math.abs(docTopPx - h1DocTop) <= 850 : docTopPx <= 950;
        let priority = 0;
        if (ctaPriorityRegex.test(text)) priority += 100;
        if (nearMainHeading) priority += 45;
        if (el.tagName === 'BUTTON' || el.tagName === 'INPUT') priority += 30;
        if ((el.getAttribute('type') || '').toLowerCase() === 'submit') priority += 50;
        if (/^(edit|change|remove|delete|cancel|back|save|share)$/i.test(text)) priority -= 40;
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
        type: item.el.getAttribute('type') || '',
        href: (item.el.getAttribute('href') || '').slice(0, 140),
        docTopPx: item.docTopPx,
        nearMainHeading: item.nearMainHeading,
      });
      if (buttons.length >= 36) break;
    }

    const modals = Array.from(
      document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], [aria-modal="true"], .modal, [class*="modal" i], [class*="popup" i]'
      )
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
          options: Array.isArray(meta.options) ? meta.options.slice(0, 25) : [],
          currentValue: getTaggedControlCurrentValue(meta),
          validationMessage: refEl.validationMessage || '',
        });
      }
    }

    return {
      buttonMap,
      payload: {
        beforeUrl,
        currentUrl: window.location.href,
        visibleFormInputsCount: countVisibleFormInputs(root),
        buttons,
        errors: collectVisibleFormErrors(root),
        modalText,
        pageSnippet,
        detectedEmails,
        fieldsForFix,
      },
    };
  }

  // ============================================================================
  // 3. Field Helpers, Date Normalizer, Radio/Consent/Combobox Drivers & Resume PDF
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

  function normalizeDateOrMonthValue(rawVal, inputType) {
    const s = String(rawVal || '').trim();
    if (!s) return s;
    if (/^(present|current|now|till date)$/i.test(s)) {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
    }

    // Already YYYY-MM-DD or YYYY-MM
    const isoFull = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
    if (isoFull) {
      const yyyy = isoFull[1];
      const mm = isoFull[2].padStart(2, '0');
      const dd = (isoFull[3] || '01').padStart(2, '0');
      return inputType === 'month' ? `${yyyy}-${mm}` : `${yyyy}-${mm}-${dd}`;
    }

    // "Jun 2022", "June 2022", "15 Jun 2022"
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

    // "MM/YYYY" or "DD/MM/YYYY"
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

    // Bare year "2022"
    if (/^\d{4}$/.test(s)) {
      return inputType === 'month' ? `${s}-01` : `${s}-01-01`;
    }

    return s;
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

  function expandTargetWithCitySynonyms(rawTarget = '') {
    const trimmed = String(rawTarget || '').trim();
    if (!trimmed) return [];
    const lower = trimmed.toLowerCase();
    const out = [trimmed];
    const headCity = lower.split(/[,•|/(-]/)[0].trim();
    const variants = CITY_SYNONYM_VARIANTS[lower] || CITY_SYNONYM_VARIANTS[headCity] || [];
    for (const v of variants) {
      if (!out.some((x) => x.toLowerCase() === v)) out.push(v);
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

  function setReactSafeValue(input, value, fieldLabel = '') {
    if (!input || value === undefined || value === null || String(value) === '') return false;
    try {
      input.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    } catch {
      // ignore
    }
    let strVal = String(value);
    if (input.type === 'date' || input.type === 'month') {
      strVal = normalizeDateOrMonthValue(strVal, input.type);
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
        x.toLowerCase().trim()
      );

      let matchedOpt = null;
      for (const normTarget of candidateTargets) {
        matchedOpt =
          validOpts.find((o) => o.text.trim().toLowerCase() === normTarget) ||
          validOpts.find((o) => o.value.trim().toLowerCase() === normTarget) ||
          validOpts.find(
            (o) =>
              o.text.trim().toLowerCase().includes(normTarget) ||
              (o.text.trim().length >= 3 && normTarget.includes(o.text.trim().toLowerCase()))
          );
        if (matchedOpt) break;
      }

      // Automatic "Other" / "Not Listed" fallback when candidate's University / College is absent from dropdown!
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
    if (nativeSetter) {
      nativeSetter.call(input, strVal);
    } else {
      input.value = strVal;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
    return Boolean(input.value || strVal);
  }

  function isConsentOrAgreementQuestion(questionText = '') {
    const q = String(questionText || '').toLowerCase();
    if (!q) return false;
    // Exclude non-consent questions like visa sponsorship, disability, relatives, relocation
    if (
      /\b(visa|sponsorship|relocat|disability|veteran|gender|race|ethnic|hispanic|relative|non-compete|convicted|felony|criminal|previously worked|former employee)\b/i.test(
        q
      )
    ) {
      return false;
    }
    return /\b(consent|privacy\s*policy|privacy\s*notice|data\s*privacy|data\s*protection|data\s*processing|process\s*my\s*(personal\s*)?data|store\s*my\s*(personal\s*)?data|retain\s*my\s*data|gdpr|terms\s*(and|&)\s*conditions|terms\s*of\s*(use|service)|acknowledge|i\s*agree|do\s*you\s*agree|hereby\s*(declare|certify|confirm|authorize)|information\s*(provided\s*)?is\s*(true|accurate|correct)|background\s*(verification|check)\s*consent|receive\s*(updates|communications)\s*about\s*(my|your)\s*application)\b/i.test(
      q
    );
  }

  function pickAffirmativeOption(options = []) {
    if (!Array.isArray(options) || options.length === 0) return null;
    const affirmativePatterns = [
      /^(yes|i agree|agree|i consent|consent|accept|i accept|acknowledge|i acknowledge|confirm|i confirm|true)$/i,
      /^(yes\b|i\s+(hereby\s+)?(agree|consent|accept|acknowledge|confirm|authorize)\b)/i,
      /\b(i agree|i consent|yes,\s*i|accept|acknowledge)\b/i,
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
      x.toLowerCase().trim()
    );
    let match = null;
    for (const normTarget of candidateTargets) {
      match =
        optionMap.find((o) => o.text.toLowerCase().trim() === normTarget) ||
        (normTarget === 'true' || normTarget === 'yes'
          ? optionMap.find((o) => /^(yes|i agree|i consent|agree|accept|acknowledge)$/i.test(o.text.trim()))
          : null) ||
        (normTarget === 'false' || normTarget === 'no'
          ? optionMap.find((o) => /^(no|i do not|disagree|decline)$/i.test(o.text.trim()))
          : null) ||
        optionMap.find(
          (o) =>
            o.text.toLowerCase().includes(normTarget) || normTarget.includes(o.text.toLowerCase())
        );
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

  function setCheckboxControlState(cbEl, shouldCheck = true) {
    if (!cbEl) return false;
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

  function getVisiblePopupOptions() {
    const nodes = Array.from(
      document.querySelectorAll(
        '[role="listbox"] [role="option"], [role="option"], [id*="react-select" i][id*="-option-"], .select__option, [class*="select__option" i], ul[role="menu"] li[role="menuitem"]'
      )
    ).filter((n) => {
      if (!isElementVisible(n)) return false;
      const t = (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim();
      if (!t || /^(no\s+options|no\s+results|no\s+matches|loading)/i.test(t)) return false;
      return true;
    });
    return nodes;
  }

  async function readComboboxOptionsPreview(comboEl) {
    if (!comboEl) return [];
    const ctrlId = comboEl.getAttribute('aria-controls') || comboEl.getAttribute('aria-owns');
    if (ctrlId) {
      const listbox = document.getElementById(ctrlId);
      if (listbox) {
        const existing = Array.from(listbox.querySelectorAll('[role="option"], li'))
          .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
          .filter((t) => t && !/^(no\s+options|no\s+results|loading)/i.test(t));
        if (existing.length > 0) return existing.slice(0, 40);
      }
    }

    // Open dropdown briefly to inspect options
    const clickTarget =
      comboEl.closest('.select__control, [class*="select__control" i], [role="combobox"]') ||
      comboEl;
    dispatchHumanClick(clickTarget);
    comboEl.focus?.();
    comboEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })
    );
    await sleep(200);

    const optNodes = getVisiblePopupOptions();
    const texts = Array.from(
      new Set(
        optNodes
          .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim())
          .filter((t) => t && t.length <= 140)
      )
    ).slice(0, 40);

    // Close popup cleanly so it doesn't obscure subsequent fields
    comboEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    await sleep(60);
    return texts;
  }

  function typeIntoComboboxInput(comboEl, text) {
    const proto = window.HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (nativeSetter) nativeSetter.call(comboEl, String(text));
    else comboEl.value = String(text);
    comboEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(text) }));
    comboEl.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function selectCustomComboboxOption(comboEl, targetValue, fieldLabel = '') {
    if (!comboEl || !targetValue) return false;
    try {
      comboEl.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    } catch {
      // ignore
    }
    const clickTarget =
      comboEl.closest('.select__control, [class*="select__control" i], [role="combobox"]') ||
      comboEl;

    dispatchHumanClick(clickTarget);
    comboEl.focus?.();
    comboEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true })
    );
    await sleep(200);

    let optNodes = getVisiblePopupOptions();
    const candidateTargets = expandTargetWithCitySynonyms(targetValue);

    const findMatchingNode = (nodes, queryStr) => {
      const q = String(queryStr || '').toLowerCase().trim();
      if (!q) return null;
      return (
        nodes.find(
          (n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === q
        ) ||
        nodes.find((n) => {
          const t = (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
          return t && (t.includes(q) || (t.length >= 3 && q.includes(t)));
        })
      );
    };

    let pickNode = null;
    for (const cand of candidateTargets) {
      pickNode = findMatchingNode(optNodes, cand);
      if (pickNode) break;
      if (comboEl.tagName === 'INPUT' && !comboEl.readOnly) {
        typeIntoComboboxInput(comboEl, cand);
        await sleep(360);
        optNodes = getVisiblePopupOptions();
        pickNode = findMatchingNode(optNodes, cand);
        if (pickNode) break;
      }
    }

    // Automatic "Other" / "Not Listed" fallback for University / College / School comboboxes!
    const combinedDesc = `${fieldLabel} ${getFieldDescriptor(comboEl)}`;
    if (!pickNode && isUniversityOrCollegeField(combinedDesc)) {
      pickNode =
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

      if (!pickNode && comboEl.tagName === 'INPUT' && !comboEl.readOnly) {
        for (const fallbackTerm of ['Other', 'Not Listed', 'Others']) {
          typeIntoComboboxInput(comboEl, fallbackTerm);
          await sleep(360);
          optNodes = getVisiblePopupOptions();
          pickNode =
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
          if (pickNode) break;
        }
      }
    }

    if (pickNode) {
      dispatchHumanClick(pickNode);
      await sleep(160);
      return true;
    }

    // Clear unmatched typed text and close popup cleanly so strict React-Select fields know they weren't matched
    if (comboEl.tagName === 'INPUT' && !comboEl.readOnly && comboEl.value) {
      typeIntoComboboxInput(comboEl, '');
    }
    comboEl.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })
    );
    return false;
  }

  function getCleanFieldLabel(el) {
    if (!el) return '';
    const candidates = [];
    if (el.id) {
      try {
        const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lbl?.textContent) candidates.push(lbl.textContent);
      } catch {
        // ignore
      }
    }
    const ariaLabelledBy = el.getAttribute('aria-labelledby');
    if (ariaLabelledBy) {
      const refText = ariaLabelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || '')
        .join(' ');
      if (refText.trim()) candidates.push(refText);
    }
    const ariaLbl = el.getAttribute('aria-label');
    if (ariaLbl) candidates.push(ariaLbl);
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent && el.type !== 'radio') candidates.push(parentLabel.textContent);

    const container = el.closest(
      '.field, .application-field, .form-group, fieldset, [role="radiogroup"], [role="group"], [data-qa], [data-automation-id*="formField"], .fb-dash-form-element, [class*="field"], [class*="question"]'
    );
    if (container) {
      const heading = container.querySelector(
        'legend, label:not([for]), .label, .application-label, [class*="label"], [class*="question-title" i], [class*="prompt" i], p'
      );
      if (heading?.textContent) candidates.push(heading.textContent);
      if (el.type !== 'radio') {
        const firstLabel = container.querySelector('label');
        if (firstLabel?.textContent) candidates.push(firstLabel.textContent);
      }
    }
    if (el.placeholder) candidates.push(el.placeholder);
    if (el.name) candidates.push(el.name.replace(/[_-]+/g, ' '));

    for (const raw of candidates) {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 2) return cleaned.slice(0, 240);
    }
    return '';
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
    if (container && container.getAttribute('aria-required') === 'true') return true;
    const labelText = el ? getCleanFieldLabel(el) : '';
    if (labelText.includes('*')) return true;
    const box =
      container ||
      el?.closest(
        '.field, .application-field, .form-group, fieldset, [role="radiogroup"], [role="group"], [class*="field"], [class*="question"]'
      );
    if (box) {
      if (
        box.getAttribute('aria-required') === 'true' ||
        box.querySelector(
          '[required], [aria-required="true"], .required, .asterisk, [aria-label*="required" i], [class*="required" i]'
        )
      ) {
        return true;
      }
      const lbl = box.querySelector('legend, label, [class*="label"]');
      if (lbl?.textContent?.includes('*') || /\brequired\b/i.test(lbl?.textContent || '')) {
        return true;
      }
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

  function isNonApplicationChromeControl(el) {
    if (!el) return true;
    const insideExplicitApplyForm = Boolean(
      el.closest(
        '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], [class*="apply-modal" i], [class*="ia-SmartApply" i], [class*="ia-BasePage" i], form[action*="apply" i], form[id*="apply" i], form[id*="application" i], #application_form, #application-form'
      )
    );
    if (!insideExplicitApplyForm) {
      if (
        el.closest(
          'header, nav, footer, [role="navigation"], [role="search"], [role="banner"], [role="contentinfo"], .global-nav, #global-nav, .jobs-search-box, [class*="jobs-search-box" i], [class*="search-bar" i], [class*="searchBox" i], [id*="keywordsearch" i], .search-reusables__filters-bar, [class*="filters-bar" i], .msg-overlay-list-bubble, .msg-overlay-conversation-bubble, [class*="msg-overlay" i], [id*="cookie" i], [class*="cookie-banner" i]'
        )
      ) {
        return true;
      }
      if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) {
        return true;
      }
    }

    const desc = getFieldDescriptor(el);
    if (
      /\b(search|keyword|city,\s*state,\s*or\s*zip|job\s*title,\s*keywords|job\s*alert|set\s*alert|create\s*alert|notify\s*me|talent\s*community|subscribe|newsletter|cookie|write\s*a\s*message)\b/i.test(
        desc
      )
    ) {
      return true;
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
    const combined = `${getFieldDescriptor(input)} ${autoId} ${ownLabel} ${boxHeading} ${modalHeading}`;

    const isExplicitResume = /\b(resume|cv|curriculum\s*vitae|autofill)\b/i.test(
      `${ownLabel} ${input.name || ''} ${input.id || ''} ${autoId} ${boxHeading} ${modalHeading}`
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

  function attachResumePdfToFileInputs(profile, root = document) {
    if (!profile?.resumeBase64) return { attachedCount: 0, requiredNonResumeLabel: '' };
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

    const allFileInputs = Array.from(root.querySelectorAll('input[type="file"]:not([disabled])')).filter(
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
        // If optional (e.g. SAP profile image or cover letter), skip silently.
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

    // Fallback ONLY when no explicit Resume/CV input existed on the form:
    // attach to at most ONE generic PDF-compatible input, and ONLY if it is required or the sole file input!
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

  function getActiveFormRoot() {
    // 1. Explicit ATS application modals (LinkedIn Easy Apply, Workday applyModal, custom apply modals)
    const explicitModals = Array.from(
      document.querySelectorAll(
        '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], [data-automation-id="applyModal"], [class*="apply-modal" i], [class*="applyModal" i], [role="dialog"][aria-label*="apply" i], [role="dialog"][aria-labelledby*="apply" i], [role="dialog"][aria-label*="resume" i]'
      )
    );
    for (const m of explicitModals) {
      if (isElementVisible(m)) return m;
    }

    // 2. Generic dialog if it genuinely looks like an application form (>= 2 controls) OR is a dedicated Resume Upload modal (contains input[type="file"])!
    const genericDialogs = Array.from(
      document.querySelectorAll('[role="dialog"], [aria-modal="true"], .modal-dialog, .modal')
    );
    for (const d of genericDialogs) {
      if (!isElementVisible(d) || isInsideNonApplicationSection(d)) continue;
      const hasFileUpload = Boolean(d.querySelector('input[type="file"]:not([disabled])'));
      if (countVisibleFormInputs(d) >= 2 || hasFileUpload) {
        return d;
      }
    }

    return document;
  }

  function countVisibleFormInputs(root = document) {
    const els = root.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="search"]), textarea, select, [role="radiogroup"], [role="combobox"], [role="checkbox"]'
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
  // 4. Intelligent CTA Button Selection (LinkedIn, Indeed, SAP, Naukri, Custom ATS + AI)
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
      el.getAttribute('aria-label') || '',
      el.textContent || '',
      el.getAttribute('title') || '',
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

    // 1. Naukri dedicated Apply buttons
    if (host.includes('naukri.com')) {
      const directApply = Array.from(
        document.querySelectorAll(
          '#apply-button, .apply-button, button[id*="apply-button"]:not(#company-site-button)'
        )
      ).find((el) => isElementVisible(el) && !isButtonDisabled(el));
      if (directApply) return { el: directApply, kind: 'naukri_direct' };

      const companySiteBtn = Array.from(
        document.querySelectorAll('#company-site-button, button[id*="company-site" i]')
      ).find((el) => isElementVisible(el) && !isButtonDisabled(el));
      if (companySiteBtn) return { el: companySiteBtn, kind: 'external_redirect' };
    }

    // 2. Indeed job view page Apply buttons (do NOT run when already inside smartapply.indeed.com form!)
    if (
      host.includes('indeed.com') &&
      !host.startsWith('smartapply.') &&
      !host.includes('.apply.indeed.') &&
      !path.includes('/indeedapply/')
    ) {
      const indeedCandidates = Array.from(
        document.querySelectorAll(
          '#indeedApplyButton, [data-testid="indeedApplyButton-testId"], button[id*="indeedApply" i], a[id*="indeedApply" i], .jobsearch-IndeedApplyButton-newDesign button, .jobsearch-IndeedApplyButton-newDesign a, span.indeed-apply-widget button, span.indeed-apply-widget a, button[aria-label*="Apply now" i], a[aria-label*="Apply on company site" i]'
        )
      ).filter((el) => isElementVisible(el) && !isButtonDisabled(el));

      if (indeedCandidates.length > 0) {
        const picked = indeedCandidates[0];
        const txt = extractCleanButtonTexts(picked).join(' ').toLowerCase();
        const isExternal = txt.includes('company site') || picked.tagName === 'A';
        return { el: picked, kind: isExternal ? 'external_redirect' : 'indeed_apply' };
      }
    }

    // 3. LinkedIn Easy Apply or External Apply button (querySelectorAll -> first VISIBLE match so hidden sticky header copy never blocks!)
    if (host.includes('linkedin.com')) {
      const liCandidates = Array.from(
        document.querySelectorAll(
          'button.jobs-apply-button, a.jobs-apply-button, #jobs-apply-button-id, [data-view-name="job-apply-button"], [data-live-test-job-apply-button], .jobs-s-apply button, .jobs-s-apply a, .jobs-unified-top-card button.artdeco-button--primary, .jobs-unified-top-card a.artdeco-button--primary, .job-details-jobs-unified-top-card__container--two-pane button.artdeco-button--primary, .job-details-jobs-unified-top-card__container--two-pane a.artdeco-button--primary, button[aria-label*="Easy Apply" i], button[aria-label*="Apply to" i], a[aria-label*="Apply to" i]'
        )
      ).filter((el) => {
        if (!isElementVisible(el) || isButtonDisabled(el)) return false;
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
      const sapManualOpt = Array.from(
        document.querySelectorAll(
          '#applyOption-top-manual, a[href*="/talentcommunity/apply/"], .applyDialogApplyButton, button[class*="applyButton" i], a[class*="applyButton" i]'
        )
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

    // 1. Explicit ATS apply modal or route with >= 2 genuine controls
    const inExplicitApplyModalOrContainer = Boolean(
      document.querySelector(
        '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], [class*="ia-SmartApply" i], [class*="ia-BasePage" i], #application_form, #application-form, form[action*="apply" i], form[id*="apply" i], form[id*="application" i]'
      )
    );
    const genuineInputs = countVisibleFormInputs();
    if (inExplicitApplyModalOrContainer && genuineInputs >= 2) {
      return true;
    }

    // 2. Explicit apply URL path (e.g. Ashby /application, Lever /apply, SmartApply, SAP /talentcommunity/apply/)
    if (
      (host.startsWith('smartapply.') ||
        /\/(apply|application|indeedapply)\b/i.test(path)) &&
      genuineInputs >= 2
    ) {
      return true;
    }

    // 3. Active Resume/CV file upload input outside any non-application widget
    const hasResumeUpload = Array.from(
      document.querySelectorAll('input[type="file"]:not([disabled])')
    ).some((inp) => {
      if (isNonApplicationChromeControl(inp)) return false;
      const purpose = classifyFileInputPurpose(inp);
      return purpose === 'resume' || (purpose === 'generic_pdf_ok' && genuineInputs >= 3);
    });
    if (hasResumeUpload && genuineInputs >= 2) {
      return true;
    }

    // 4. Full multi-field application form (>= 5 genuine non-alert fields)
    return genuineInputs >= 5;
  }

  const APPLY_WITH_RESUME_ACTION_REGEX =
    /\b(apply\s+(with|using)\s+(your\s+|my\s+|a\s+)?(resume|cv)|auto[\s-]*fill\s+(application\s+)?(with|from|using)?\s*(your\s+|my\s+)?(resume|cv)|prefill\s+(with|from)\s+(your\s+)?(resume|cv)|upload\s+(your\s+|my\s+|a\s+)?(resume|cv)(\s+to\s+apply|\s*(&|and)\s*apply|\s+first)?|parse\s+(my\s+|your\s+)?(resume|cv)|quick\s+apply\s+with\s+(resume|cv)|easy\s+apply\s+with\s+(resume|cv)|fast[\s-]*track\s+with\s+(resume|cv)|start\s+(application\s+)?with\s+(your\s+)?(resume|cv)|import\s+(profile\s+)?(from\s+)?(resume|cv)|fill\s+(form\s+|application\s+)?with\s+(resume|cv)|use\s+(my\s+|your\s+)?(resume|cv))\b/i;

  const APPLY_MANUALLY_FALLBACK_REGEX =
    /\b(apply\s+manually|fill\s+(out\s+|in\s+)?(form\s+)?manually|enter\s+(details\s+|info\s+)?manually|manual\s+application|continue\s+without\s+(resume|cv)|continue\s+to\s+application|proceed\s+to\s+application|start\s+manual\s+application)\b/i;

  const APPLY_POPUP_IGNORE_SOCIAL_REGEX =
    /\b(linkedin|seek|xing|facebook|google|apple|twitter|glassdoor|monster|dice|sign\s*in\s*with|log\s*in\s*with|cancel|close|dismiss|back|not\s*now|job\s*alert|create\s*alert|notify\s*me|subscribe|refer|share|save\s*job)\b/i;

  function findApplyMethodChoiceAction(excludeEls = new Set(), scopeOnlyPopups = false) {
    const popupSelector =
      '[data-automation-id="applyModal"], [data-automation-id*="apply" i][role="dialog"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], ul.dropdown-menu, [class*="dropdown-menu" i], [class*="apply-options" i], [class*="applyOptions" i], [class*="apply-modal" i], [class*="applyModal" i], [class*="apply-popup" i], [class*="applyPopup" i], [class*="applyDialog" i], .artdeco-modal, .modal, [class*="modal" i], [class*="popup" i], [class*="popover" i], [class*="drawer" i]';

    const popupContainers = Array.from(document.querySelectorAll(popupSelector)).filter(
      (c) =>
        isElementVisible(c) &&
        !isInsideNonApplicationSection(c) &&
        !c.matches?.('.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"]')
    );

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
      const els = node.querySelectorAll(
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
        if (el.closest('nav, footer, [role="navigation"], [role="contentinfo"]')) continue;
        if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) continue;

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
              !document.querySelector('[data-automation-id="applyManually"]') &&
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
    const candidates = Array.from(
      document.querySelectorAll(
        'a[href*="/apply"], a[href*="/application"], button, input[type="button"], a[role="button"], [role="button"], a[class*="btn" i], a[class*="button" i], a[class*="apply" i]'
      )
    );
    const ignorePattern =
      /\b(sign in with|log in with|apply with linkedin|start apply with linkedin|refer a friend|share job|save job|saved|job alert|create alert|set alert|notify me|talent community|subscribe|newsletter|apply filters|clear filters|cancel|close|cookie)\b/i;
    const exactPrimaryApplyPattern =
      /^(apply|apply now|apply with resume|autofill with resume|apply manually|apply with indeed|continue applying|quick apply|1-click apply|one-click apply|easy apply|apply for this job|apply for this role|apply for this position|apply to this job|apply on company site|apply online|i'm interested|im interested|start application|begin application|submit resume|register and apply|login to apply)$/i;

    const genuineFormAlreadyOpen = hasGenuineApplicationFormOnScreen();
    const mainH1 = document.querySelector('h1');
    const h1Rect = mainH1?.getBoundingClientRect?.() || null;
    const h1DocTop = h1Rect ? h1Rect.top + window.scrollY : 200;
    const currentJobToken = extractUrlJobIdentifierToken(window.location.href);
    const targetRoleLower = String(application?.roleTitle || '').toLowerCase().trim();

    const scoredCandidates = [];

    for (const el of candidates) {
      if (!isElementVisible(el) || isButtonDisabled(el)) continue;
      if (el.closest('nav, footer, [role="navigation"], [role="contentinfo"]')) continue;
      if (isInsideNonApplicationSection(el) || isInsideSecondaryJobListOrCard(el)) continue;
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
          /^(apply|easy apply|quick apply|continue applying|autofill with resume)\b/i.test(txt) &&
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

      // Strongly boost "Apply with Resume" / "Autofill with Resume" over "Apply Manually" if both appear on page
      if (APPLY_WITH_RESUME_ACTION_REGEX.test(matchedText)) {
        score += 140;
      } else if (APPLY_MANUALLY_FALLBACK_REGEX.test(matchedText)) {
        score -= 25;
      }

      // 1. Proximity to Main Job <h1> / Hero Header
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

      // 2. Above-the-fold / top-of-document bonus vs far-bottom penalty
      if (docTop < 850) score += 55;
      else if (docTop < 1600) score += 25;
      else if (docTop > 2800) score -= 45;

      // 3. URL Job ID / path alignment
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

      // 4. Target role title mentioned in aria-label / nearby hero container
      if (
        targetRoleLower &&
        texts.some((t) => t.toLowerCase().includes(targetRoleLower.slice(0, 24)))
      ) {
        score += 60;
      }

      // 5. Primary visual CTA class bonus
      const cls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
      if (/\b(primary|cta|apply[-_]?btn|applyButton|hero)\b/i.test(cls)) {
        score += 30;
      }

      scoredCandidates.push({ el, score, docTop });
    }

    if (scoredCandidates.length === 0) return null;

    scoredCandidates.sort((a, b) => b.score - a.score || a.docTop - b.docTop);
    return { el: scoredCandidates[0].el, kind: 'generic_apply' };
  }

  function findFormActionButtons(root = document) {
    const scopes = root && root !== document ? [root, document] : [document];

    const submitExactRegex =
      /^(submit|submit now|submit form|submit details|submit application|submit my application|submit candidacy|submit your application|submit resume|submit cv|submit profile|send application|send my application|send your application|send resume|finish|finish application|complete application|confirm and submit|confirm & submit|confirm application|apply|apply now|apply with indeed|quick apply)$/i;
    const submitPhraseRegex =
      /\b(submit\s+(my\s+|your\s+)?(application|candidacy|resume|cv|profile)|send\s+(my\s+|your\s+)?(application|candidacy|resume|cv)|complete\s+(my\s+|your\s+)?application|confirm\s+(&|and)\s+submit|finish\s+(&|and)\s+submit|apply\s+with\s+indeed)\b/i;

    const nextExactRegex =
      /^(next|next step|continue|continue applying|continue to next step|continue to application|proceed to application|start application|begin application|upload & continue|upload and continue|parse & continue|confirm & continue|review|review your application|review my application|review application|save and continue|save & continue|save and next|proceed|proceed to review)$/i;
    const nextPhraseRegex =
      /\b(continue\s+to\s+(next|review|application)|proceed\s+to\s+(next|review|application)|upload\s+(&|and)\s+continue|parse\s+(&|and)\s+continue|review\s+(your\s+|my\s+)?application|save\s+(&|and)\s+continue|next\s+step)\b/i;

    const ignoreRegex =
      /\b(cancel|back|previous|discard|close|refer|share|save job|saved|job alert|create alert|set alert|notify me|subscribe|newsletter|apply filters|clear|search|cookie|sign in with|apply with linkedin|edit\b)\b/i;

    let disabledSubmitBtn = null;

    for (const scope of scopes) {
      let submitBtn = null;
      let nextBtn = null;

      // 1. Check dedicated high-certainty ATS Submit / Next buttons first (Indeed SmartApply, LinkedIn Easy Apply, Workday, SAP)
      const explicitButtons = Array.from(
        scope.querySelectorAll(
          'button[data-testid*="submit" i], button.ia-continueButton, button[data-testid="continue-button"], button[aria-label*="Submit application" i], button[data-easy-apply-next-button], button[data-automation-id="bottom-navigation-next-button"], button#anchor_apply, input#anchor_apply, a.rcmSaveButton'
        )
      ).filter(
        (b) =>
          isElementVisible(b) &&
          !isInsideNonApplicationSection(b) &&
          !isInsideSecondaryJobListOrCard(b)
      );

      for (const btn of explicitButtons) {
        const texts = extractCleanButtonTexts(btn);
        const joined = texts.join(' ');
        if (ignoreRegex.test(joined)) continue;
        const looksLikeSubmit =
          texts.some((t) => submitExactRegex.test(t) || submitPhraseRegex.test(t)) ||
          btn.matches(
            'button[data-testid*="submit" i], button[aria-label*="Submit application" i], button#anchor_apply, input#anchor_apply, a.rcmSaveButton'
          );
        const looksLikeNext = texts.some((t) => nextExactRegex.test(t) || nextPhraseRegex.test(t));

        if (isButtonDisabled(btn)) {
          if (looksLikeSubmit && !disabledSubmitBtn) disabledSubmitBtn = btn;
          continue;
        }
        if (looksLikeSubmit && !submitBtn) {
          submitBtn = btn;
        } else if (
          (looksLikeNext ||
            btn.matches(
              '.ia-continueButton, [data-easy-apply-next-button], [data-automation-id="bottom-navigation-next-button"]'
            )) &&
          !nextBtn
        ) {
          nextBtn = btn;
        }
      }

      // 2. Scan all interactive buttons/links in scope (excluding Job Alert widgets & Similar/Other Jobs cards!)
      const buttons = Array.from(
        scope.querySelectorAll(
          'button, input[type="submit"], input[type="button"], a[role="button"], [role="button"], a.btn, a[class*="button" i]'
        )
      ).filter(
        (b) =>
          isElementVisible(b) &&
          !isInsideNonApplicationSection(b) &&
          !isInsideSecondaryJobListOrCard(b)
      );

      for (const btn of buttons) {
        if (btn.closest('nav, footer, [role="navigation"], [role="contentinfo"]')) continue;
        const texts = extractCleanButtonTexts(btn).filter((t) => t.length <= 110);
        if (texts.length === 0) continue;
        if (texts.some((t) => ignoreRegex.test(t))) continue;

        const isSubmitMatch = texts.some(
          (t) => submitExactRegex.test(t) || submitPhraseRegex.test(t)
        );
        const isNextMatch = texts.some(
          (t) =>
            nextExactRegex.test(t) ||
            nextPhraseRegex.test(t) ||
            btn.matches(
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

      // 3. Fallback to enabled button[type="submit"] / input[type="submit"] inside genuine application form
      if (!submitBtn) {
        const fallbackSubmits = Array.from(
          scope.querySelectorAll('button[type="submit"], input[type="submit"]')
        ).filter((b) => isElementVisible(b) && !isNonApplicationChromeControl(b));

        for (const fb of fallbackSubmits) {
          const texts = extractCleanButtonTexts(fb);
          if (texts.some((t) => ignoreRegex.test(t))) continue;
          if (isButtonDisabled(fb)) {
            if (!disabledSubmitBtn) disabledSubmitBtn = fb;
            continue;
          }
          if (texts.some((t) => nextExactRegex.test(t) || nextPhraseRegex.test(t))) {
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
    if (/\b(phone|mobile|contact number|telephone)\b/.test(desc) && profile.phone) {
      return profile.phone;
    }
    if (/\blinkedin\b/.test(desc) && profile.linkedinUrl) return profile.linkedinUrl;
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
    if (entry.kind === 'radio' && Array.isArray(entry.optionMap)) {
      return selectRadioGroupOption(entry.optionMap, fixedValue);
    }
    if (entry.kind === 'checkbox' && entry.el) {
      const shouldCheck = !/^(false|no|0|unchecked)$/i.test(String(fixedValue).trim());
      return setCheckboxControlState(entry.el, shouldCheck);
    }
    if (entry.kind === 'combobox' && entry.el) {
      return selectCustomComboboxOption(entry.el, fixedValue, entry.label || '');
    }
    if (entry.el) {
      return setReactSafeValue(entry.el, fixedValue, entry.label || '');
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

  async function fillAndValidateVisibleForm(profile, application) {
    const root = getActiveFormRoot();
    const { attachedCount, requiredNonResumeLabel } = attachResumePdfToFileInputs(profile, root);
    let filledCount = 0;
    let changedDropdownOrRadio = false;

    // On Indeed SmartApply resume step, if a saved resume card/radio exists and none is selected yet, select it
    if (window.location.hostname.toLowerCase().includes('indeed.com')) {
      const resumeRadios = Array.from(
        root.querySelectorAll(
          'input[type="radio"][name*="resume" i]:not([disabled]), [data-testid*="ResumeSelection" i] input[type="radio"]:not([disabled])'
        )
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
    // A. Custom Comboboxes / React-Select Dropdowns (Greenhouse, Ashby, Lever, Workday)
    // ------------------------------------------------------------------------
    const comboboxEls = Array.from(
      root.querySelectorAll(
        'input[role="combobox"]:not([disabled]), [role="combobox"]:not(input):not([aria-disabled="true"])'
      )
    ).filter(
      (el) =>
        !isNonApplicationChromeControl(el) &&
        (isElementVisible(el) || isElementVisible(el.closest('.select__control, [class*="select" i]')))
    );

    for (const combo of comboboxEls) {
      handledElements.add(combo);
      for (const innerInput of combo.querySelectorAll?.('input') || []) {
        handledElements.add(innerInput);
      }

      const selectBox = combo.closest(
        '.select__control, [class*="select__control" i], .field, .application-field, [class*="field" i]'
      );
      const singleValNode = selectBox?.querySelector(
        '.select__single-value, [class*="singleValue" i], [class*="single-value" i], [data-automation-id*="selectedItem" i]'
      );
      const existingComboVal = (
        singleValNode?.textContent ||
        (combo.tagName === 'INPUT' ? combo.value : '') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim();

      fieldSeq += 1;
      const fieldId = `combo_${fieldSeq}`;
      const label = getCleanFieldLabel(combo) || fieldId;
      const required = isFieldRequired(combo, selectBox);

      if (
        existingComboVal &&
        !/^(select|choose|--|please select|type to search)/i.test(existingComboVal)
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
        filledCount += 1;
        changedDropdownOrRadio = true;
        taggedFieldMap.set(fieldId, { el: combo, kind: 'combobox', label, required, options: [] });
        await humanPause(140, 300);
        continue;
      }

      const options = comboboxEls.length <= 14 ? await readComboboxOptionsPreview(combo) : [];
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
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(140, 300);
          continue;
        }
      }

      unresolvedItems.push({
        fieldId,
        kind: 'combobox',
        label,
        required,
        options,
        el: combo,
      });
    }

    // ------------------------------------------------------------------------
    // B. Standard Text / Number / Date / Email / URL Inputs, Textareas & Native <select>
    // ------------------------------------------------------------------------
    const controls = Array.from(
      root.querySelectorAll(
        'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="search"]), textarea, select'
      )
    ).filter(
      (el) =>
        !handledElements.has(el) &&
        !el.disabled &&
        !el.readOnly &&
        !isNonApplicationChromeControl(el) &&
        isElementVisible(el)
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

      const alreadyHasValue =
        el.tagName === 'SELECT'
          ? Boolean(
              el.value &&
                el.selectedIndex >= 0 &&
                !/^(select|choose|--|please select|none)$/i.test(
                  (el.options[el.selectedIndex]?.text || '').trim()
                )
            )
          : Boolean(el.value && el.value.trim().length > 0);

      if (alreadyHasValue) continue;

      if (el.tagName === 'SELECT') {
        const savedSel = lookupSavedAnswer(label, profile.customAnswers);
        if (savedSel !== null && setReactSafeValue(el, savedSel, label)) {
          filledCount += 1;
          changedDropdownOrRadio = true;
          await humanPause(120, 260);
          continue;
        }
        if (isConsentOrAgreementQuestion(label)) {
          const affirm = pickAffirmativeOption(options) || 'Yes';
          if (setReactSafeValue(el, affirm, label)) {
            filledCount += 1;
            changedDropdownOrRadio = true;
            await humanPause(120, 260);
            continue;
          }
        }
      } else {
        const exactVal = deterministicExactValue(el, desc, profile);
        if (exactVal !== null && setReactSafeValue(el, exactVal, label)) {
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
    const radios = Array.from(root.querySelectorAll('input[type="radio"]:not([disabled])')).filter(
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

      if (groupRadios.some((r) => r.checked)) continue;

      const savedRadio = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedRadio !== null && selectRadioGroupOption(optionMap, savedRadio)) {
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
    const ariaRadioGroups = Array.from(root.querySelectorAll('[role="radiogroup"]')).filter(
      (rg) => !isNonApplicationChromeControl(rg) && isElementVisible(rg)
    );
    for (const rg of ariaRadioGroups) {
      if (rg.querySelector('input[type="radio"]')) continue;
      const ariaRadios = Array.from(
        rg.querySelectorAll('[role="radio"]:not([aria-disabled="true"])')
      ).filter((r) => isElementVisible(r));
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
        rg.closest(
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

      if (ariaRadios.some((r) => r.getAttribute('aria-checked') === 'true')) continue;

      const savedVal = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedVal !== null && selectRadioGroupOption(optionMap, savedVal)) {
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
    const questionBoxes = Array.from(
      root.querySelectorAll(
        '.field, .application-field, .form-group, fieldset, [class*="question" i], [class*="fieldEntry" i], [class*="formField" i]'
      )
    ).filter((box) => !isNonApplicationChromeControl(box) && isElementVisible(box));

    const seenPillButtons = new Set();
    for (const box of questionBoxes) {
      if (box.querySelector('input, select, textarea, [role="radiogroup"], [role="combobox"]')) {
        continue;
      }
      const btns = Array.from(
        box.querySelectorAll('button:not([type="submit"]):not([disabled])')
      ).filter((b) => isElementVisible(b) && !seenPillButtons.has(b));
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

      const alreadySelected = btns.some(
        (b) =>
          b.getAttribute('aria-pressed') === 'true' ||
          b.getAttribute('aria-checked') === 'true' ||
          /\b(active|selected|checked)\b/i.test(b.className || '')
      );
      if (alreadySelected) continue;

      const savedPill = lookupSavedAnswer(questionLabel, profile.customAnswers);
      if (savedPill !== null && selectRadioGroupOption(optionMap, savedPill)) {
        filledCount += 1;
        changedDropdownOrRadio = true;
        await humanPause(120, 260);
        continue;
      }

      if (isConsentOrAgreementQuestion(questionLabel)) {
        const affirm = pickAffirmativeOption(texts) || 'Yes';
        if (selectRadioGroupOption(optionMap, affirm)) {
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
    // D. Checkboxes (Native <input type="checkbox"> + ARIA [role="checkbox"], including Multi-Checkbox Location/Mode Groups)
    // ------------------------------------------------------------------------
    const allCheckboxes = [
      ...Array.from(root.querySelectorAll('input[type="checkbox"]:not([disabled])')),
      ...Array.from(root.querySelectorAll('[role="checkbox"]:not([aria-disabled="true"])')),
    ].filter((cb) => !isNonApplicationChromeControl(cb) && isControlOrLabelVisible(cb));

    const cbGroupMetaCache = new Map();
    const getCheckboxGroupInfo = (cb) => {
      const groupBox = cb.closest(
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

    for (const cb of allCheckboxes) {
      const isChecked =
        cb.tagName === 'INPUT'
          ? Boolean(cb.checked)
          : cb.getAttribute('aria-checked') === 'true';
      const lbl = getCleanFieldLabel(cb);
      if (!lbl) continue;

      const { groupBox, isMultiGroup, groupHeading, groupRequired } = getCheckboxGroupInfo(cb);
      const effectiveLabel =
        isMultiGroup &&
        groupHeading &&
        !lbl.toLowerCase().includes(groupHeading.toLowerCase().slice(0, 20))
          ? `${groupHeading} — Option: ${lbl}`
          : lbl;

      const isCoreConsent =
        isConsentOrAgreementQuestion(effectiveLabel) &&
        !/\b(marketing|promotional|newsletter)\b/i.test(effectiveLabel);
      const isLocationOrModeMultiGroup =
        isMultiGroup &&
        /\b(location|city|cities|work\s*mode|work\s*arrangement|remote|hybrid|onsite|office)\b/i.test(
          `${groupHeading} ${lbl}`
        );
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

      if (isChecked) continue;

      const savedCb =
        lookupSavedAnswer(effectiveLabel, profile.customAnswers) ??
        lookupSavedAnswer(lbl, profile.customAnswers);
      if (savedCb !== null) {
        const shouldCheck = /^(yes|true|checked|1|i agree|agree|i consent)$/i.test(savedCb);
        setCheckboxControlState(cb, shouldCheck);
        if (shouldCheck) {
          filledCount += 1;
          await humanPause(110, 230);
        }
        continue;
      }

      // Always check mandatory consent / privacy / data-processing / terms / accuracy declaration checkboxes
      if (isCoreConsent) {
        if (setCheckboxControlState(cb, true)) {
          filledCount += 1;
          await humanPause(110, 230);
          continue;
        }
      }

      if (required || isLocationOrModeMultiGroup) {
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
    }

    // ------------------------------------------------------------------------
    // E. Resolve All Remaining Fields via Multimodal Resume PDF + Gemini 2.5 Flash (with 1x Retry)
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
        const decision = resolvedMap.get(item.fieldId);
        if (!decision?.known || !decision.value) continue;

        if (item.kind === 'radio' && item.optionMap) {
          if (selectRadioGroupOption(item.optionMap, decision.value)) {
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
          if (setCheckboxControlState(item.el, shouldCheck)) {
            if (shouldCheck) filledCount += 1;
            item.filled = true;
            await humanPause(110, 230);
          }
        } else if (item.kind === 'combobox' && item.el) {
          if (await selectCustomComboboxOption(item.el, decision.value, item.label)) {
            filledCount += 1;
            changedDropdownOrRadio = true;
            item.filled = true;
            await humanPause(150, 320);
          }
        } else if (item.el) {
          if (setReactSafeValue(item.el, decision.value, item.label)) {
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

    // E2. Quick follow-up pass if selecting "Other" (e.g. University -> "Other") or a radio option dynamically revealed a conditional input on the same step!
    if (aiSucceeded && changedDropdownOrRadio) {
      await sleep(320);
      const newlyRevealedControls = Array.from(
        root.querySelectorAll(
          'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="search"]), textarea, select'
        )
      ).filter(
        (el) =>
          !handledElements.has(el) &&
          !el.disabled &&
          !el.readOnly &&
          !isNonApplicationChromeControl(el) &&
          isElementVisible(el) &&
          !String(el.value || '').trim()
      );
      if (newlyRevealedControls.length > 0 && newlyRevealedControls.length <= 6) {
        const conditionalUnresolved = [];
        for (const el of newlyRevealedControls) {
          handledElements.add(el);
          fieldSeq += 1;
          const fieldId = `cond_${fieldSeq}`;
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
          const item = { fieldId, kind, label, required, options, el };
          unresolvedItems.push(item);
          conditionalUnresolved.push(item);
        }
        await applyAiDecisionsToItems(conditionalUnresolved);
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
          const anyGroupChecked = Array.from(
            item.groupBox.querySelectorAll('input[type="checkbox"], [role="checkbox"]')
          ).some((c) =>
            c.tagName === 'INPUT' ? Boolean(c.checked) : c.getAttribute('aria-checked') === 'true'
          );
          if (anyGroupChecked) continue;
        }
        const rawQ = item.groupQuestion || item.label;
        const cleanQ = rawQ.replace(/\s*\*\s*$/, '').trim();
        if (!cleanQ || seenMissingLabels.has(cleanQ.toLowerCase())) continue;
        seenMissingLabels.add(cleanQ.toLowerCase());
        missingQuestions.push({
          question: cleanQ,
          fieldType: item.options?.length > 0 && !item.groupQuestion ? 'select' : item.kind,
          options: item.groupQuestion ? [] : item.options || [],
        });
      }
    }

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

  async function handleNaukriChatbotFlow(profile, application) {
    let answeredCount = 0;
    for (let step = 0; step < 8; step += 1) {
      if (detectPositiveSubmissionConfirmation()) {
        return { done: true, status: 'applied_form', notes: 'Applied & verified on Naukri.' };
      }
      const drawer = document.querySelector(
        '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"], .chatbot_MessageContainer'
      );
      if (!drawer || !isElementVisible(drawer)) {
        break;
      }

      const botMsgs = Array.from(
        drawer.querySelectorAll('.botItem .botMsg, .botMsg, [class*="botMsg"]')
      );
      const rawQuestion = (botMsgs[botMsgs.length - 1]?.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawQuestion) break;

      const radioLabels = Array.from(
        drawer.querySelectorAll(
          '.ssrc__radio-btn-container label, .multicheckboxes-container label, [class*="chip"]'
        )
      ).filter((el) => isElementVisible(el));
      const options = radioLabels
        .map((l) => (l.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      const chatInput =
        drawer.querySelector('[contenteditable="true"].textArea, [contenteditable="true"]') ||
        drawer.querySelector('input[type="text"], input[type="number"], textarea');

      let resolvedValue = lookupSavedAnswer(rawQuestion, profile.customAnswers);
      if (!resolvedValue && isConsentOrAgreementQuestion(rawQuestion)) {
        resolvedValue = pickAffirmativeOption(options) || 'Yes';
      }
      if (!resolvedValue && chatInput) {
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
              type: options.length > 0 ? 'radio' : 'text',
              required: true,
              options,
            },
          ],
        });
        aiOk = aiResp.ok;
        const hit = aiResp.resolved?.[0];
        if (hit?.known && hit.value) {
          resolvedValue = hit.value;
        }
      }

      if (!resolvedValue) {
        if (!aiOk) {
          return {
            done: true,
            status: 'needs_human_click',
            notes: 'Gemini field resolver timed out on Naukri chatbot — left tab open.',
          };
        }
        const missing = [
          {
            question: rawQuestion,
            fieldType: options.length > 0 ? 'select' : 'text',
            options,
          },
        ];
        renderMissingDetailsOverlay(application, missing);
        return {
          done: true,
          status: 'needs_human_click',
          notes: `Missing Naukri chatbot detail: "${rawQuestion.slice(0, 120)}"`,
          missingQuestions: missing,
        };
      }

      if (options.length > 0) {
        const matchingChip =
          radioLabels.find(
            (l) =>
              (l.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() ===
              resolvedValue.toLowerCase()
          ) ||
          radioLabels.find((l) =>
            (l.textContent || '').toLowerCase().includes(resolvedValue.toLowerCase())
          );
        if (matchingChip) {
          dispatchHumanClick(matchingChip);
          answeredCount += 1;
        }
      } else if (chatInput) {
        setReactSafeValue(chatInput, resolvedValue);
        answeredCount += 1;
      }

      await sleep(350);
      const sendBtn = drawer.querySelector(
        '.sendMsg, button[class*="send" i], .send-button, button[type="submit"]'
      );
      if (sendBtn && !sendBtn.disabled) {
        dispatchHumanClick(sendBtn);
      }
      await sleep(2000);
    }

    if (detectPositiveSubmissionConfirmation()) {
      return {
        done: true,
        status: 'applied_form',
        notes: `Applied & verified on Naukri (${answeredCount} chatbot answer(s)).`,
      };
    }
    return { done: false };
  }

  // ============================================================================
  // 6. Strict Post-Submit Verifier (Never Closes Tab on Error / Unconfirmed Submit)
  // ============================================================================
  async function verifySubmissionOutcome({
    profile,
    application,
    submitBtn,
    beforeUrl,
    beforeInputCount,
    taggedFieldMap,
    totalFilled,
    totalAttached,
    allowFormatFixRetry = true,
  }) {
    await waitForSubmissionSettle(6200);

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
    const visibleErrors = collectVisibleFormErrors(root);

    // 3. Deterministic positive confirmation ONLY when zero form errors are visible
    if (
      visibleErrors.length === 0 &&
      detectPositiveSubmissionConfirmation(beforeUrl, beforeInputCount)
    ) {
      showBanner('Verified: application submitted successfully!', 'green');
      return {
        status: 'applied_form',
        notes: `Verified submitted (${totalFilled} fields + Resume PDF).`,
        filledCount: totalFilled,
        attachedCount: totalAttached,
        closeTab: true,
      };
    }

    // 4. Ask Gemini Page-State Verifier to inspect actual DOM errors, missed radios/checkboxes, popups, or confirmation
    const aiCheck = await askAiForActionOrVerification(
      'verify_submit',
      application,
      root,
      beforeUrl,
      taggedFieldMap
    );
    const analysis = aiCheck?.analysis;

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

    // 5. Auto-fix validation / format / missed-radio / missed-consent errors once and re-submit!
    if (allowFormatFixRetry) {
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

      // Also re-scan the active form in case Submit newly revealed required fields or invalid consent radios/checkboxes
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

      if (fixedAny) {
        showBanner('Auto-fixed form validation error — retrying Submit & verifying...', 'green');
        await sleep(550);
        const retryButtons = findFormActionButtons(getActiveFormRoot());
        const btnToClick = retryButtons.submitBtn || submitBtn;
        if (btnToClick && isElementVisible(btnToClick) && !btnToClick.disabled) {
          dispatchHumanClick(btnToClick);
          return verifySubmissionOutcome({
            profile,
            application,
            submitBtn: btnToClick,
            beforeUrl,
            beforeInputCount,
            taggedFieldMap: postFill.taggedFieldMap || taggedFieldMap,
            totalFilled: totalFilled + postFill.filledCount,
            totalAttached: Math.max(totalAttached, postFill.attachedCount),
            allowFormatFixRetry: false,
          });
        }
      }
    }

    // 6. If clicking Submit opened a secondary "Confirm & Send" dialog button, click it once and verify
    if (
      allowFormatFixRetry &&
      analysis?.state === 'click_action' &&
      analysis.targetButtonId &&
      aiCheck?.buttonMap?.has(analysis.targetButtonId)
    ) {
      const confirmBtn = aiCheck.buttonMap.get(analysis.targetButtonId);
      if (confirmBtn && confirmBtn !== submitBtn && isElementVisible(confirmBtn)) {
        dispatchHumanClick(confirmBtn);
        return verifySubmissionOutcome({
          profile,
          application,
          submitBtn: confirmBtn,
          beforeUrl,
          beforeInputCount,
          taggedFieldMap,
          totalFilled,
          totalAttached,
          allowFormatFixRetry: false,
        });
      }
    }

    // NEVER falsely mark applied_form or close the tab when an error occurred or confirmation wasn't shown!
    const errDetail =
      analysis?.errorSummary ||
      visibleErrors[0] ||
      'Portal did not confirm submission (form still open — left tab open for inspection).';
    showBanner(`Not confirmed submitted: ${errDetail}`, 'red');
    return {
      status: 'needs_human_click',
      notes: `Form error / unconfirmed submit: ${errDetail}`.slice(0, 500),
      closeTab: false,
    };
  }

  // ============================================================================
  // 7. End-to-End Autonomous Apply Orchestrator
  // ============================================================================
  function findEmbeddedAtsIframe() {
    if (window !== window.top) return null;
    const iframes = Array.from(
      document.querySelectorAll(
        'iframe[src*="smartapply.indeed"], iframe[src*="apply.indeed"], iframe[src*="indeedapply"], iframe[name*="indeedapply" i], iframe[id*="indeedapply" i], iframe[src*="greenhouse.io/embed"], iframe#grnhse_iframe, iframe[src*="icims.com"], iframe[src*="workable.com"]'
      )
    );
    return iframes.find((f) => isElementVisible(f)) || null;
  }

  async function checkPopupTabTransferred(application) {
    if (!application?.id) return false;
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'CONTENT_CHECK_POPUP_TRANSFERRED',
        applicationId: application.id,
      });
      return Boolean(resp?.transferred);
    } catch {
      return false;
    }
  }

  function scrollFormToRevealActions(root = document) {
    try {
      if (root && root !== document && typeof root.scrollTo === 'function') {
        root.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
      }
      const scrollableModalBody = (root !== document ? root : document).querySelector(
        '.jobs-easy-apply-content, .artdeco-modal__content, [class*="ia-BasePage" i], [class*="modal-body" i]'
      );
      if (scrollableModalBody && typeof scrollableModalBody.scrollTo === 'function') {
        scrollableModalBody.scrollTo({
          top: scrollableModalBody.scrollHeight,
          behavior: 'instant',
        });
      }
      window.scrollTo({
        top: Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0),
        behavior: 'instant',
      });
    } catch {
      // ignore scroll restrictions
    }
  }

  async function waitForStepContentSettle(maxWaitMs = 3600) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      const busy = document.querySelector(
        '[aria-busy="true"], .artdeco-loader, [class*="ia-Loading" i], [class*="skeleton" i], [data-testid*="loading" i]'
      );
      if (!busy || !isElementVisible(busy)) {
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
        findInitialApplyTrigger() ||
        countVisibleFormInputs() >= 2
      ) {
        return;
      }
      const { submitBtn, nextBtn } = findFormActionButtons(getActiveFormRoot());
      if (submitBtn || nextBtn) return;

      const bodyLower = (document.body?.innerText || '').slice(0, 4000).toLowerCase();
      if (bodyLower.includes('no longer accepting applications')) return;

      const hasVisiblePwd = Array.from(document.querySelectorAll('input[type="password"]')).some(
        (p) => isElementVisible(p)
      );
      if (hasVisiblePwd) return;

      await sleep(420);
    }
  }

  async function waitForActionButtonsReady(maxWaitMs = 5600) {
    const start = Date.now();
    let latest = { submitBtn: null, nextBtn: null, disabledSubmitBtn: null };

    while (Date.now() - start < maxWaitMs) {
      const root = getActiveFormRoot();
      latest = findFormActionButtons(root);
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
    if (countVisibleFormInputs() > 0 || findInitialApplyTrigger()) return false;
    const title = (document.title || '').toLowerCase();
    const text = (document.body?.innerText || '').slice(0, 3200).toLowerCase();
    return /\b(429\s*too\s*many\s*requests|too\s*many\s*requests|rate\s*limit\s*exceeded|error\s*1015|you\s*are\s*being\s*rate\s*limited|unusual\s*traffic\s*from\s*your\s*computer|access\s*temporarily\s*blocked)\b/i.test(
      `${title} ${text}`
    );
  }

  async function runAutonomousApplyFlow(profile, application) {
    if (window !== window.top) {
      const subHost = window.location.hostname.toLowerCase();
      const isAtsFrame =
        /(indeed\.com|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|successfactors|sap\.com|icims\.com|taleo\.net|workable\.com|bamboohr\.com|darwinbox)/i.test(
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

    try {
      // Wait for SPA job details / Apply button / SmartApply step to finish hydrating in background tabs
      await waitForPortalPageHydration(6000);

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

      // Check closed / expired job banners on LinkedIn & Indeed
      const earlyBodyText = (document.body?.innerText || '').slice(0, 5000).toLowerCase();
      if (
        earlyBodyText.includes('no longer accepting applications') ||
        earlyBodyText.includes('this job has expired') ||
        earlyBodyText.includes('position has been filled')
      ) {
        showBanner('Job is closed / no longer accepting applications — skipped cleanly.', 'amber');
        return {
          status: 'skipped_portal_limit',
          notes: 'Job is closed / no longer accepting applications on portal.',
          closeTab: true,
        };
      }

      // Check LinkedIn logged-out authwall
      if (
        host.includes('linkedin.com') &&
        (window.location.pathname.includes('/authwall') ||
          window.location.pathname.includes('/login') ||
          (!findInitialApplyTrigger(application) &&
            Boolean(
              document.querySelector('a.nav__button-secondary[href*="login"], form.login__form')
            )))
      ) {
        showBanner('Sign in to LinkedIn once in Chrome so RolePilot can apply.', 'amber');
        return {
          status: 'needs_human_click',
          notes: 'LinkedIn sign-in required in Chrome.',
          closeTab: false,
        };
      }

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

      // 5. Login wall check
      const visiblePassword = Array.from(document.querySelectorAll('input[type="password"]')).some(
        (p) => isElementVisible(p)
      );
      if (visiblePassword && countVisibleFormInputs() <= 3 && !findInitialApplyTrigger(application)) {
        showBanner('Portal sign-in required — marked & moving to next jobs.', 'amber');
        return {
          status: 'needs_human_click',
          notes: 'Portal account sign-in required on this site.',
          closeTab: false,
        };
      }

      // 6. Phase A: Click Main-Job Initial Apply Button (and smartly handle post-Apply "Apply with Resume" / "Autofill with Resume" vs "Apply Manually" popups!)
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
              r.querySelector(
                '[aria-busy="true"], [data-automation-id*="loading" i], [class*="loading-spinner" i], [class*="progressBar" i]'
              )
            );
          if (!isParsingBusy) {
            const { nextBtn } = findFormActionButtons(r);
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
          dispatchHumanClick(choice.el);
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
          const linked = forId ? document.getElementById(forId) : null;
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
          dispatchHumanClick(choice.el);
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

            // If still on a dedicated 1-field "Upload Your Resume" modal/step, click its "Continue" / "Next" / "Start Application" button!
            const uploadRoot = getActiveFormRoot();
            if (countVisibleFormInputs(uploadRoot) <= 2) {
              const { nextBtn } = findFormActionButtons(uploadRoot);
              const confirmUploadBtn =
                nextBtn ||
                Array.from(
                  uploadRoot.querySelectorAll(
                    'button[data-automation-id="bottom-navigation-next-button"], button, input[type="submit"], input[type="button"], [role="button"]'
                  )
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
                dispatchHumanClick(confirmUploadBtn);
                await sleep(1600);
                await waitForStepContentSettle(4000);
              }
            }
            return { handled: true, resumeUploaded: true };
          }

          // If clicking "Autofill with Resume" opened a Portal Sign-In / Create Account screen (e.g. logged-out Workday), stop polling so password check reports it cleanly
          const pwdMounted = Array.from(document.querySelectorAll('input[type="password"]')).some(
            (p) => isElementVisible(p)
          );
          if (pwdMounted && countVisibleFormInputs() <= 5) {
            break;
          }

          if (hasGenuineApplicationFormOnScreen()) {
            break;
          }
        }

        return { handled: true, resumeUploaded: resumeUploadedInPopup };
      };

      const hasOpenModal = Boolean(
        document.querySelector(
          '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], .chatbot_DrawerContentWrapper'
        )
      );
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

        // AI fallback when button has non-standard wording
        if (!trigger) {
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
            const pickedText = extractCleanButtonTexts(pickedEl).join(' ');
            trigger = {
              el: pickedEl,
              kind: APPLY_WITH_RESUME_ACTION_REGEX.test(pickedText)
                ? 'apply_with_resume'
                : 'ai_detected_apply',
              label: (pickedText || 'Apply').slice(0, 48),
            };
          }
        }

        if (trigger?.el) {
          const beforeClickUrl = window.location.href;

          // Case 1: Page already has "Apply with Resume" / "Autofill with Resume" open right now!
          if (trigger.kind === 'apply_with_resume') {
            const directChoiceOutcome = await executeApplyMethodChoiceAndStartForm(trigger);
            if (directChoiceOutcome?.earlyStatus) {
              return { status: directChoiceOutcome.earlyStatus };
            }
          } else {
            // Case 2: Click Main-Job Apply button, then watch for "Apply with Resume" vs "Apply Manually" popup!
            const btnLabel = (extractCleanButtonTexts(trigger.el)[0] || 'Apply').slice(0, 40);
            showBanner(`RolePilot clicking main "${btnLabel}" button...`, 'green');

            await humanPause(1100, 2200);
            dispatchHumanClick(trigger.el);

            const clickedChoiceEls = new Set([trigger.el]);
            const waitStart = Date.now();
            while (Date.now() - waitStart < 5600) {
              await sleep(550);

              if (await checkPopupTabTransferred(application)) {
                return { status: 'awaiting_popup_tab' };
              }

              if (window.location.href !== beforeClickUrl && !hasGenuineApplicationFormOnScreen()) {
                // Give new SPA route a moment to mount its popup or application form
                await sleep(950);
              }

              if (findEmbeddedAtsIframe()) {
                return { status: 'delegate_to_iframe' };
              }

              // Smart Post-Apply Popup Handler: ALWAYS prefers "Apply with Resume" / "Autofill with Resume" over "Apply Manually"!
              const popupChoice = findApplyMethodChoiceAction(clickedChoiceEls, true);
              if (popupChoice?.el) {
                // Give 1 quick extra tick if only "Apply Manually" appeared in the first 900ms while "Autofill with Resume" finishes rendering
                if (
                  popupChoice.kind === 'apply_manually_fallback' &&
                  Date.now() - waitStart < 950
                ) {
                  await sleep(400);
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
                document.querySelector(
                  '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], .chatbot_DrawerContentWrapper'
                ) ||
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

          // Re-check if clicking Apply / Autofill with Resume navigated to a Portal Sign-In / Password screen (e.g. Workday or SAP Talent Community login)
          const postClickPassword = Array.from(
            document.querySelectorAll('input[type="password"]')
          ).some((p) => isElementVisible(p));
          if (postClickPassword && countVisibleFormInputs() <= 5) {
            showBanner('Portal account sign-in required — tab left open & moving on.', 'amber');
            return {
              status: 'needs_human_click',
              notes: 'Portal account sign-in required after clicking Apply.',
              closeTab: false,
            };
          }

          if (host.includes('naukri.com')) {
            if (trigger.kind === 'external_redirect') {
              return { status: 'awaiting_popup_tab' };
            }
            const naukriRes = await handleNaukriChatbotFlow(profile, application);
            if (naukriRes.done) {
              showBanner(
                naukriRes.notes,
                naukriRes.status === 'applied_form' ? 'green' : 'amber'
              );
              return {
                status: naukriRes.status,
                notes: naukriRes.notes,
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

      // Naukri chatbot drawer if already open
      if (host.includes('naukri.com')) {
        const drawer = document.querySelector(
          '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer"]'
        );
        if (drawer && isElementVisible(drawer)) {
          const naukriRes = await handleNaukriChatbotFlow(profile, application);
          if (naukriRes.done) {
            showBanner(naukriRes.notes, naukriRes.status === 'applied_form' ? 'green' : 'amber');
            return {
              status: naukriRes.status,
              notes: naukriRes.notes,
              missingQuestions: naukriRes.missingQuestions,
              closeTab: naukriRes.status === 'applied_form',
            };
          }
        }
      }

      // 7. Phase B: Multi-Step Wizard (up to 16 distinct steps, strictly bounded to <= 3 tries on any stalled step!)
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

        // If an "Apply with Resume" / "Autofill with Resume" choice popup appeared late right as Phase B started, handle it cleanly!
        if (wizardStep === 0 && !hasGenuineApplicationFormOnScreen()) {
          const latePopupChoice = findApplyMethodChoiceAction(new Set(), true);
          if (latePopupChoice?.el) {
            const lateOutcome = await executeApplyMethodChoiceAndStartForm(latePopupChoice);
            if (lateOutcome?.earlyStatus) {
              return { status: lateOutcome.earlyStatus };
            }
          }
        }

        // Check if current step is a Portal Sign-In / Create Account password gate (e.g. Workday after clicking Autofill with Resume)
        const stepPwdRoot = getActiveFormRoot();
        const stepHasPassword = Array.from(
          stepPwdRoot.querySelectorAll('input[type="password"]')
        ).some((p) => isElementVisible(p));
        if (stepHasPassword && countVisibleFormInputs(stepPwdRoot) <= 5) {
          const pwdGateMsg =
            'Portal account sign-in / registration required — kept this 1 tab open for your sign-in.';
          showBanner(pwdGateMsg, 'amber');
          return {
            status: 'needs_human_click',
            notes: pwdGateMsg,
            closeTab: false,
          };
        }

        const stepFill = await fillAndValidateVisibleForm(profile, application);
        totalFilled += stepFill.filledCount;
        totalAttached = Math.max(totalAttached, stepFill.attachedCount);

        const currentFingerprint = `${window.location.href}|${stepFill.totalControlsCount}|${Array.from(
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

        // Wait up to 5.6s for bottom action buttons (e.g. Indeed Review step "Submit your application") to finish mounting & enabling!
        let { submitBtn, nextBtn, disabledSubmitBtn } = await waitForActionButtonsReady(5600);
        if (disabledSubmitBtn) lastDisabledSubmitBtn = disabledSubmitBtn;

        // Re-check CAPTCHA/Turnstile in case it mounted above "Submit your application" during the review step!
        const lateGate = detectCaptchaOrOtpGate();
        if (lateGate && lateGate !== 'PORTAL_LIMIT') {
          showBanner(`Paused for human verification: ${lateGate}`, 'amber');
          return {
            status: 'needs_human_click',
            notes: lateGate,
            closeTab: false,
          };
        }

        // AI fallback for non-standard Submit / Next button labels
        if (!submitBtn && !nextBtn) {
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

        if (submitBtn) {
          const beforeUrl = window.location.href;
          const beforeInputCount = countVisibleFormInputs(root);
          const submitLabel = (extractCleanButtonTexts(submitBtn)[0] || 'Submit').slice(0, 42);
          showBanner(`Clicking "${submitLabel}" & verifying confirmation...`, 'green');
          await humanPause(950, 1850);
          dispatchHumanClick(submitBtn);

          return verifySubmissionOutcome({
            profile,
            application,
            submitBtn,
            beforeUrl,
            beforeInputCount,
            taggedFieldMap: stepFill.taggedFieldMap,
            totalFilled,
            totalAttached,
            allowFormatFixRetry: true,
          });
        }

        if (nextBtn) {
          const beforeStepUrl = window.location.href;
          const beforeStepErrors = collectVisibleFormErrors(root);
          await humanPause(850, 1650);
          dispatchHumanClick(nextBtn);
          await sleep(2200);
          await waitForStepContentSettle(3600);

          let afterStepErrors = collectVisibleFormErrors(getActiveFormRoot());

          if (afterStepErrors.length > beforeStepErrors.length) {
            const stepCheck = await askAiForActionOrVerification(
              'verify_submit',
              application,
              getActiveFormRoot(),
              beforeStepUrl,
              stepFill.taggedFieldMap
            );
            let stepFixed = false;
            if (Array.isArray(stepCheck?.analysis?.fieldFixes)) {
              for (const fix of stepCheck.analysis.fieldFixes) {
                const entry = stepFill.taggedFieldMap.get(fix.fieldId);
                if (entry && (await applyTaggedControlFix(entry, fix.fixedValue))) {
                  stepFixed = true;
                }
              }
            }
            if (stepFixed && isElementVisible(nextBtn) && !isButtonDisabled(nextBtn)) {
              showBanner('Auto-fixed step validation error — continuing...', 'green');
              await humanPause(550, 950);
              dispatchHumanClick(nextBtn);
              await sleep(2200);
              afterStepErrors = collectVisibleFormErrors(getActiveFormRoot());
            }
            if (afterStepErrors.length > beforeStepErrors.length && wizardStep >= 2) {
              const errMsg = stepCheck?.analysis?.errorSummary || afterStepErrors[0];
              showBanner(`Form step validation error: ${errMsg}`, 'red');
              return {
                status: 'needs_human_click',
                notes: `Form step validation error: ${errMsg}`.slice(0, 500),
                closeTab: false,
              };
            }
          }
          continue;
        }

        break;
      }

      if (await checkPopupTabTransferred(application)) {
        return { status: 'awaiting_popup_tab' };
      }

      if (detectPositiveSubmissionConfirmation()) {
        return {
          status: 'applied_form',
          notes: 'Verified submitted on portal.',
          closeTab: true,
        };
      }

      const finalErrors = collectVisibleFormErrors(document);
      if (finalErrors.length > 0) {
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

      if (lastDisabledSubmitBtn) {
        const btnTxt = extractCleanButtonTexts(lastDisabledSubmitBtn)[0] || 'Submit';
        const disNote = `"${btnTxt}" button remained disabled by portal (check required verification or attachment on tab).`;
        showBanner(disNote, 'amber');
        return {
          status: 'needs_human_click',
          notes: disNote.slice(0, 500),
          filledCount: totalFilled,
          attachedCount: totalAttached,
          closeTab: false,
        };
      }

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
    const cleanHost = host.replace(/^(www|careers|jobs)\./, '').split('.')[0] || 'Company';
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

  function scrapeJobListFromPage() {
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
        if (collected.length >= 45) break;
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
        return { portal, pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(26) };
      }
    }

    if (host.includes('linkedin.com')) {
      const liCards = document.querySelectorAll(
        '.job-card-container, .jobs-search-results__list-item, li[data-occludable-job-id]'
      );
      for (const card of liCards) {
        if (collected.length >= 45) break;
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
          jobs: finalizeFreshSortedJobs(26),
        };
      }

      const postCards = document.querySelectorAll(
        'div[data-urn*="urn:li:activity:"], .feed-shared-update-v2, .reusable-search__result-container'
      );
      for (const post of postCards) {
        if (collected.length >= 36) break;
        const text = (post.innerText || '').replace(/\s+/g, ' ').trim();
        if (text.length < 40) continue;
        const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        const jobLink = post.querySelector(
          'a[href*="/jobs/view/"], a[href*="/posts/"], a[href*="activity-"]'
        );
        const urn =
          post.getAttribute('data-urn') ||
          post.querySelector('[data-urn*="activity:"]')?.getAttribute('data-urn') ||
          '';
        const urnId = urn.match(/activity:(\d+)/)?.[1] || '';
        if (!emailMatch && !/\b(hiring|looking for|opening|engineer|developer|sde)\b/i.test(text)) {
          continue;
        }
        const authorEl = post.querySelector(
          '.update-components-actor__title, .update-components-actor__name'
        );
        const authorName = (authorEl?.innerText?.split('\n')[0] || 'LinkedIn Hiring Post').trim();
        const roleGuess =
          text.match(
            /\b(Senior|Staff|Lead|Principal)?\s*(Software|Backend|Frontend|Full[\s-]*Stack|Platform|ML|AI|Data|DevOps|Cloud)\s*(Engineer|Developer|Architect|SDE[\s-]*[123I]*)\b/i
          )?.[0] || 'Software Engineer (Hiring Post)';
        const postSlug = `${authorName}-${emailMatch?.[0] || text.slice(0, 64)}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 72);
        const postUrl =
          jobLink?.href ||
          (urnId
            ? `https://www.linkedin.com/feed/update/urn:li:activity:${urnId}/`
            : `https://www.linkedin.com/search/results/content/?postKey=${encodeURIComponent(postSlug)}`);
        pushUniqueJob(
          {
            roleTitle: roleGuess,
            company: authorName,
            location: '',
            listedComp: '',
            jobUrl: postUrl,
            recruiterEmail: emailMatch?.[0] || '',
            sourcePortal: 'LinkedIn Post',
            description: text.slice(0, 1100),
          },
          post,
          jobLink
        );
      }
      if (collected.length > 0) {
        return {
          portal: 'LinkedIn Post',
          pageUrl: window.location.href,
          jobs: finalizeFreshSortedJobs(22),
        };
      }
    }

    if (host.includes('indeed.com')) {
      const indeedCards = document.querySelectorAll(
        '.job_seen_beacon, [data-jk], .resultContent, .tapItem'
      );
      for (const card of indeedCards) {
        if (collected.length >= 45) break;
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
        return { portal: 'Indeed', pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(26) };
      }
    }

    if (host.includes('instahyre.com')) {
      const ihCards = document.querySelectorAll(
        '.employer-row, .opportunity-box, [ng-repeat*="opp"], .job-card'
      );
      for (const card of ihCards) {
        if (collected.length >= 45) break;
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
          jobs: finalizeFreshSortedJobs(26),
        };
      }
    }

    if (host.includes('myworkdayjobs.com')) {
      const wdLinks = document.querySelectorAll('a[data-automation-id="jobTitle"][href]');
      for (const link of wdLinks) {
        if (collected.length >= 45) break;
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
        return { portal, pageUrl: window.location.href, jobs: finalizeFreshSortedJobs(26) };
      }
    }

    const anchors = Array.from(document.querySelectorAll('a[href]'));
    const navIgnore =
      /^(home|about|about us|sign in|log in|login|register|privacy|terms|cookie|contact|blog|press|investors|saved jobs|job alerts|benefits|culture|teams|locations|skip to|learn more|read more|apply now|view all)$/i;

    for (const a of anchors) {
      if (collected.length >= 45) break;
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

    const jobs = finalizeFreshSortedJobs(26);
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

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'EXT_PING') {
      sendResponse({ ready: true, version: '1.9.1' });
      return false;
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
              `RolePilot detected ${scrapedList.jobs.length} job listings on ${scrapedList.portal} — filtering with Gemini AI...`,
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
            await chrome.runtime.sendMessage({
              type: 'CONTENT_DELEGATE_TO_IFRAME',
              application: msg.application || null,
            });
            sendResponse(res);
            return;
          }
          if (
            msg.application?.id &&
            res?.status &&
            res.status !== 'navigating_to_form' &&
            res.status !== 'awaiting_popup_tab' &&
            res.status !== 'in_progress' &&
            res.status !== 'ignored_subframe'
          ) {
            // Note: email_draft_ready already updated Firestore inside convertJobToEmailOutreach, and rate_limited_cooldown stays queued_form for tomorrow
            await chrome.runtime.sendMessage({
              type: 'CONTENT_REPORT_STATUS',
              applicationId: msg.application.id,
              status: res.status,
              notes: res.notes || '',
              missingQuestions: res.missingQuestions || null,
              closeTab: Boolean(res.closeTab),
              skipServerUpdate: Boolean(
                res.skipServerUpdate || res.status === 'email_draft_ready'
              ),
            });
          }
          sendResponse(res);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          if (msg.application?.id) {
            await chrome.runtime.sendMessage({
              type: 'CONTENT_REPORT_STATUS',
              applicationId: msg.application.id,
              status: 'needs_human_click',
              notes: `Stuck on page error: ${errMsg.slice(0, 200)}`,
              closeTab: false,
            });
          }
          sendResponse({ status: 'needs_human_click', error: errMsg });
        }
      })();
      return true;
    }

    return false;
  });
}
