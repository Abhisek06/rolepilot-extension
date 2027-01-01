// Modular ATS & Job Portal Form Adapter Registry (14 Dedicated Form Skills + Shadow DOM Traversal)
(function initFormAdapters() {
  function collectOpenShadowRoots(startNode, out = [], depth = 0) {
    if (!startNode || depth > 6) return out;
    let walkerRoot = startNode;
    if (startNode === document) {
      walkerRoot = document.documentElement || document.body;
    }
    if (!walkerRoot || typeof walkerRoot.querySelectorAll !== 'function') return out;

    // Fast path for LinkedIn #interop-outlet and common web-component hosts
    if (startNode === document) {
      const interop = document.getElementById('interop-outlet');
      if (interop?.shadowRoot && !out.includes(interop.shadowRoot)) {
        out.push(interop.shadowRoot);
        collectOpenShadowRoots(interop.shadowRoot, out, depth + 1);
      }
    }

    const allNodes = walkerRoot.querySelectorAll('*');
    for (let i = 0; i < allNodes.length; i += 1) {
      const node = allNodes[i];
      if (node.id === 'rolepilot-shadow-ui-host') continue;
      if (node.shadowRoot && !out.includes(node.shadowRoot)) {
        out.push(node.shadowRoot);
        collectOpenShadowRoots(node.shadowRoot, out, depth + 1);
      }
    }
    return out;
  }

  function querySelectorAllDeep(root, selector) {
    if (!root || !selector) return [];
    const results = [];
    const seen = new Set();

    const pushMatches = (scope) => {
      if (!scope || typeof scope.querySelectorAll !== 'function') return;
      let list;
      try {
        list = scope.querySelectorAll(selector);
      } catch {
        return;
      }
      for (let i = 0; i < list.length; i += 1) {
        const item = list[i];
        if (!seen.has(item)) {
          seen.add(item);
          results.push(item);
        }
      }
    };

    pushMatches(root);
    const shadowRoots = collectOpenShadowRoots(root);
    for (const sr of shadowRoots) {
      pushMatches(sr);
    }
    return results;
  }

  function querySelectorDeep(root, selector) {
    const all = querySelectorAllDeep(root, selector);
    return all.length > 0 ? all[0] : null;
  }

  // ==========================================================================
  // 14 Dedicated ATS & Job Portal Form Skills
  // ==========================================================================
  const FORM_ADAPTERS = [
    {
      id: 'linkedin_easy_apply',
      label: 'LinkedIn Easy Apply',
      match: (host) => host.includes('linkedin.com'),
      isModalScoped: true,
      minInputsForForm: 0, // Resume & Review steps on LinkedIn Easy Apply can have 0 editable text inputs!
      requiresTypeaheadClick: true,
      modalSelectors:
        '.jobs-easy-apply-modal, [data-test-modal-id="easy-apply-modal"], [data-test-modal][role="dialog"], .artdeco-modal[role="dialog"], dialog[open]',
      isGenuineModal: (modalEl) => {
        const cls = `${modalEl.className || ''} ${modalEl.getAttribute('data-test-modal-id') || ''}`;
        if (/easy-apply/i.test(cls)) return true;
        if (modalEl.querySelector('.jobs-easy-apply-content, [data-easy-apply-next-button]')) {
          return true;
        }
        const headings = Array.from(
          modalEl.querySelectorAll('h1, h2, h3, h4, [role="heading"], [id*="jobs-apply-header" i]')
        )
          .map((n) => (n.textContent || '').trim())
          .filter(Boolean)
          .join(' | ');
        const textSample = `${headings} ${(modalEl.innerText || modalEl.textContent || '').slice(0, 700)}`;
        if (
          /\b(save\s+this\s+application\?|discard\s+application)\b/i.test(textSample) &&
          !/\b(\d+\s*\/\s*\d+\s*pages?|contact\s+info|review\s+your\s+application)\b/i.test(textSample)
        ) {
          return false;
        }
        return /\b(apply\s+to\s+\S|\d+\s*\/\s*\d+\s*pages?|contact\s+info|resume|additional\s+questions|work\s+authorization|review\s+your\s+application|screening\s+questions|submit\s+application)\b/i.test(
          textSample
        );
      },
      nextButtonSelectors:
        'button[aria-label*="Continue to next step" i], button[data-easy-apply-next-button], button[data-live-test-easy-apply-next-button], button[aria-label*="Review your application" i], button[data-live-test-easy-apply-review-button], footer button.artdeco-button--primary, dialog[open] footer button',
      submitButtonSelectors:
        'button[aria-label*="Submit application" i], button[data-live-test-easy-apply-submit-button]',
      errorSelectors:
        '.artdeco-inline-feedback--error, [data-test-form-element-error-messages], .fb-dash-form-element__error-field, [id*="-error"].artdeco-inline-feedback, dialog[open] [role="alert"]',
      googleSsoSelectors:
        'button[aria-label*="Continue with Google" i], [id*="google" i][role="button"], iframe[src*="accounts.google.com/gsi/button"]',
    },
    {
      id: 'indeed_smartapply',
      label: 'Indeed SmartApply',
      match: (host, path) =>
        host.includes('indeed.com') ||
        host.startsWith('smartapply.') ||
        path.includes('/indeedapply/'),
      isModalScoped: false,
      minInputsForForm: 0,
      requiresTypeaheadClick: true,
      formRootSelectors: '[class*="ia-SmartApply" i], [class*="ia-BasePage" i], main form, main',
      nextButtonSelectors:
        'button[data-testid="continue-button"], button.ia-continueButton, [data-testid*="continue" i] button',
      submitButtonSelectors:
        'button[data-testid*="submit-application" i], button[data-testid*="submit" i], button.ia-SubmitButton',
      errorSelectors:
        '[id*="errorText" i], [data-testid*="error" i], [class*="ia-Error" i], [role="alert"]',
      googleSsoSelectors:
        '#login-google-button, button[data-tn-element*="google" i], button[id*="google-login" i]',
    },
    {
      id: 'naukri_apply',
      label: 'Naukri Apply & Questionnaire',
      match: (host) => host.includes('naukri.com'),
      isModalScoped: false,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      modalSelectors: '.chatbot_DrawerContentWrapper, [class*="chatbot_Drawer" i]',
      applyButtonSelectors:
        '#apply-button, .apply-button, #company-site-button, .company-site-button, button[id*="company-site" i], button[class*="company-site" i], a[id*="company-site" i], a[class*="company-site" i]',
      nextButtonSelectors: '.sendMsg, .chatbot_SendButton, button[class*="save" i]',
      submitButtonSelectors: 'button[id*="submit" i], .sendMsg',
      errorSelectors: '.err-msg, .erLbl, [class*="error" i]',
      googleSsoSelectors:
        '.google-text, [class*="googleSignIn" i], button[class*="google" i], a[class*="google" i]',
    },
    {
      id: 'greenhouse',
      label: 'Greenhouse ATS',
      match: (host, _path, doc) =>
        host.includes('greenhouse.io') ||
        Boolean(doc.querySelector('#application_form, #grnhse_app, form[action*="greenhouse"]')),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      supportsSelect2: true,
      formRootSelectors: '#application_form, #application-form, #grnhse_app, main form',
      nextButtonSelectors: 'button[data-testid*="next" i]',
      submitButtonSelectors:
        '#submit_app, input#submit_app, button#submit_app, form#application-form button[type="submit"], #application_form button[type="submit"]',
      errorSelectors:
        '.field-error, .error-message, [class*="error-message" i], [id*="-error" i], .select2-container.field-with-errors',
      googleSsoSelectors: '',
    },
    {
      id: 'lever',
      label: 'Lever ATS',
      match: (host, _path, doc) =>
        host.includes('lever.co') ||
        Boolean(doc.querySelector('form#application-form[action*="lever"], .posting-apply')),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      formRootSelectors: 'form#application-form, .section-wrapper.application-form, main form',
      nextButtonSelectors: '',
      submitButtonSelectors:
        'button#btn-submit, button.postings-btn[type="submit"], form#application-form button[type="submit"]',
      errorSelectors: '.error-message, .application-error, [class*="error" i]',
      googleSsoSelectors: '',
    },
    {
      id: 'ashby',
      label: 'Ashby ATS',
      match: (host, _path, doc) =>
        host.includes('ashbyhq.com') || Boolean(doc.querySelector('[class*="ashby-application" i]')),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      formRootSelectors: '[class*="ashby-application" i], main form, main',
      nextButtonSelectors: '',
      submitButtonSelectors:
        'button[type="submit"], button[class*="submit" i]',
      errorSelectors: '[class*="error" i], [role="alert"]',
      googleSsoSelectors: '',
    },
    {
      id: 'workday',
      label: 'Workday Recruiting',
      match: (host, _path, doc) =>
        host.includes('myworkdayjobs.com') ||
        host.includes('myworkdaysite.com') ||
        Boolean(doc.querySelector('[data-automation-id="applyModal"], [data-automation-id="bottom-navigation-next-button"]')),
      isModalScoped: false,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      supportsListboxButtons: true,
      modalSelectors: '[data-automation-id="applyModal"]',
      formRootSelectors: '[data-automation-id="applyFlowPage"], main',
      nextButtonSelectors:
        'button[data-automation-id="bottom-navigation-next-button"]',
      submitButtonSelectors:
        'button[data-automation-id="bottom-navigation-next-button"]',
      errorSelectors:
        '[data-automation-id="errorHeading"], [data-automation-id*="errorMessage" i], [data-automation-id*="error" i]',
      googleSsoSelectors:
        'button[data-automation-id*="google" i], a[href*="accounts.google.com"]',
    },
    {
      id: 'smartrecruiters',
      label: 'SmartRecruiters OneClick',
      match: (host, _path, doc) =>
        host.includes('smartrecruiters.com') ||
        Boolean(doc.querySelector('oc-application-form, #st-apply')),
      isModalScoped: false,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      formRootSelectors: 'oc-application-form, [data-test="application-form"], main',
      nextButtonSelectors:
        'button[data-test="footer-next"], [data-test*="next" i] button, button[data-test*="continue" i]',
      submitButtonSelectors:
        'button[data-test="footer-submit"], [data-test*="submit" i] button',
      errorSelectors: '[data-test*="error" i], .oc-error, [role="alert"]',
      googleSsoSelectors:
        'button[data-test*="google" i], a[href*="google"][class*="social" i]',
    },
    {
      id: 'sap_successfactors',
      label: 'SAP SuccessFactors',
      match: (host, path) =>
        host.includes('successfactors.') ||
        host.includes('sap.com') ||
        path.includes('/talentcommunity/apply/'),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      formRootSelectors: 'form[name*="career" i], form[id*="rcm" i], main form, main',
      nextButtonSelectors: 'button[id*="next" i], a[id*="next" i]',
      submitButtonSelectors:
        'button#anchor_apply, input#anchor_apply, a.rcmSaveButton, button[id*="apply" i][type="submit"]',
      errorSelectors: '.rcmError, .errorMessage, [role="alert"], [class*="error" i]',
      googleSsoSelectors: '',
    },
    {
      id: 'icims',
      label: 'iCIMS Career Portal',
      match: (host, _path, doc) =>
        host.includes('icims.com') || Boolean(doc.querySelector('.iCIMS_MainWrapper, #icims_content_iframe')),
      isModalScoped: false,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      supportsSelect2: true,
      formRootSelectors: '.iCIMS_MainWrapper form, .iCIMS_MainWrapper, main form',
      nextButtonSelectors: 'input.iCIMS_PrimaryButton[value*="Next" i], button.iCIMS_PrimaryButton',
      submitButtonSelectors:
        'input.iCIMS_PrimaryButton[value*="Submit" i], button.iCIMS_PrimaryButton[type="submit"]',
      errorSelectors: '.iCIMS_ErrorMessage, .iCIMS_FieldError, [role="alert"]',
      googleSsoSelectors:
        'a.iCIMS_SocialLoginButton[href*="google" i], a[title*="Google" i][href*="oauth" i]',
    },
    {
      id: 'workable',
      label: 'Workable ATS',
      match: (host, _path, doc) =>
        host.includes('workable.com') ||
        Boolean(doc.querySelector('form[data-ui="application-form"], [data-ui="application-form-tab"]')),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      formRootSelectors: 'form[data-ui="application-form"], main form, main',
      nextButtonSelectors: '',
      submitButtonSelectors:
        'button[data-ui="application-form-submit"], form[data-ui="application-form"] button[type="submit"]',
      errorSelectors: '[data-ui*="error" i], [role="alert"], [class*="error" i]',
      googleSsoSelectors: '',
    },
    {
      id: 'bamboohr_recruitee_jazzhr',
      label: 'BambooHR / Recruitee / JazzHR',
      match: (host) =>
        host.includes('bamboohr.com') ||
        host.includes('recruitee.com') ||
        host.includes('applytojob.com'),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      supportsListboxButtons: true,
      formRootSelectors: '#application-form, form[action*="apply" i], main form, main',
      nextButtonSelectors: '',
      submitButtonSelectors:
        'button[type="submit"], input[type="submit"], button.fab-Button--primary',
      errorSelectors: '.fab-InputError, .resumator-error, [role="alert"], [class*="error" i]',
      googleSsoSelectors: '',
    },
    {
      id: 'startup_google_sso_portals',
      label: 'Instahyre / Wellfound / Cutshort / Hirist',
      match: (host) =>
        host.includes('instahyre.com') ||
        host.includes('wellfound.com') ||
        host.includes('cutshort.io') ||
        host.includes('hirist.') ||
        host.includes('glassdoor.'),
      isModalScoped: true,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      modalSelectors: '[role="dialog"], .modal-dialog, .ReactModal__Content',
      formRootSelectors: '[role="dialog"], .application-modal, main, body',
      nextButtonSelectors: 'button[data-test*="next" i]',
      submitButtonSelectors:
        '#apply-btn, button[data-test*="JobApplicationModal--SubmitButton" i], [role="dialog"] button[type="submit"]',
      errorSelectors: '[role="alert"], .error, [class*="error" i]',
      googleSsoSelectors:
        'a[href*="/accounts/google/login"], a[href*="/auth/google"], button[data-test*="google" i], [class*="google-login" i], [id*="google-signin" i]',
    },
    {
      id: 'eightfold_ai',
      label: 'Eightfold AI Career Portal (Microsoft / Enterprise)',
      match: (host, path, doc) =>
        host.includes('eightfold.ai') ||
        host.includes('careers.microsoft.com') ||
        (path.includes('/careers/') &&
          Boolean(
            doc?.querySelector?.(
              '[data-test-id*="position-apply-button" i], a[href*="/careers/apply?pid="], [class*="ef-"], script[src*="eightfold"]'
            )
          )),
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      supportsSelect2: true,
      supportsListboxButtons: true,
      modalSelectors:
        '[role="dialog"], [aria-modal="true"], [class*="ef-modal" i], [class*="apply-modal" i]',
      formRootSelectors:
        '[data-test-id*="apply-form" i], form[action*="apply" i], form, main',
      applyButtonSelectors:
        '[data-test-id*="position-apply-button" i], a[href*="/careers/apply?pid="], button[data-test-id*="apply" i]',
      nextButtonSelectors:
        'button[data-test-id*="next" i], button[data-test-id*="continue" i]',
      submitButtonSelectors:
        'button[data-test-id*="submit" i], button[type="submit"]',
      errorSelectors:
        '[role="alert"], .error, .error-message, .field-error, [class*="error-text" i]',
      googleSsoSelectors:
        'a[href*="google_auth" i], a[href*="provider=google" i], button[data-test-id*="google" i], a[data-test-id*="google" i], [data-testid*="google" i], button[aria-label*="Google" i], a[aria-label*="Google" i], [class*="google-login" i], [class*="google-btn" i], [class*="sso-google" i]',
    },
    {
      id: 'amazon_jobs',
      label: 'Amazon Jobs & A-to-Z Career Portal',
      match: (host) =>
        host.includes('amazon.jobs') ||
        host.includes('atoz.amazon') ||
        host.includes('atoz-login.amazon') ||
        host.includes('hiring.amazon.'),
      isModalScoped: false,
      minInputsForForm: 1,
      requiresTypeaheadClick: true,
      supportsListboxButtons: true,
      formRootSelectors: 'form, main, [role="main"]',
      nextButtonSelectors:
        'button[data-test-id*="continue" i], button[data-testid*="continue" i]',
      submitButtonSelectors:
        'button[data-test-id*="submit" i], button[data-testid*="submit" i]',
      errorSelectors: '[role="alert"], [class*="error" i]',
      googleSsoSelectors: 'button[data-provider*="google" i], a[href*="google" i]',
    },
    {
      id: 'enterprise_and_generic',
      label: 'Enterprise & Custom Career Form',
      match: () => true,
      isModalScoped: false,
      minInputsForForm: 2,
      requiresTypeaheadClick: true,
      supportsSelect2: true,
      supportsListboxButtons: true,
      modalSelectors:
        '[role="dialog"][aria-label*="apply" i], [role="dialog"][aria-labelledby*="apply" i], [class*="apply-modal" i], [class*="applyModal" i]',
      formRootSelectors:
        '#application_form, #application-form, form[action*="apply" i], form[id*="apply" i], form[id*="application" i], main form',
      nextButtonSelectors: '',
      submitButtonSelectors: '',
      errorSelectors: '[role="alert"], .error, .error-message, .field-error, .invalid-feedback',
      googleSsoSelectors: '',
    },
  ];

  function resolveActiveAdapter() {
    const host = (window.location.hostname || '').toLowerCase();
    const path = (window.location.pathname || '').toLowerCase();
    for (const adapter of FORM_ADAPTERS) {
      try {
        if (adapter.match(host, path, document)) {
          return adapter;
        }
      } catch {
        // ignore matcher error
      }
    }
    return FORM_ADAPTERS[FORM_ADAPTERS.length - 1];
  }

  function isCompetingNonGoogleSsoButton(el, extractTextsFn) {
    if (!el) return false;
    const href = String(
      el.getAttribute?.('href') || el.getAttribute?.('data-href') || ''
    ).toLowerCase();
    const attrs = [
      el.id || '',
      el.getAttribute?.('data-provider') || '',
      el.getAttribute?.('data-idp') || '',
      el.getAttribute?.('data-source') || '',
      el.getAttribute?.('data-test-id') || '',
      el.getAttribute?.('data-testid') || '',
      el.getAttribute?.('data-automation-id') || '',
      el.getAttribute?.('aria-label') || '',
      el.getAttribute?.('title') || '',
    ]
      .join(' ')
      .toLowerCase();

    const texts = typeof extractTextsFn === 'function' ? extractTextsFn(el) : [];
    const joined = `${texts.join(' ')} ${attrs}`.replace(/\s+/g, ' ').trim();

    // Never flag a genuine Google login button as competing
    if (/\bgoogle\b/i.test(joined) && !/\b(microsoft|apple|facebook|linkedin|github)\b/i.test(joined)) {
      return false;
    }

    if (
      href.includes('microsoft_auth') ||
      href.includes('login.microsoftonline.com') ||
      href.includes('login.live.com') ||
      href.includes('appleid.apple.com') ||
      href.includes('facebook_auth') ||
      href.includes('linkedin_auth') ||
      href.includes('github_auth') ||
      /\bprovider=(microsoft|azure|live|apple|facebook|linkedin|github)\b/i.test(href)
    ) {
      return true;
    }

    if (
      /\b(data-provider|provider|sso|login|signin|sign-in|auth)[-_:\s]*(microsoft|azuread|live|apple|facebook|linkedin|github)\b/i.test(
        attrs
      ) ||
      /\b(microsoft|apple|facebook|linkedin|github)[-_](sso|login|signin|sign-in|auth|oauth)\b/i.test(
        attrs
      )
    ) {
      return true;
    }

    if (
      /\b(continue|sign\s*in|log\s*in|sign\s*up|register|connect|authenticate|proceed|use|apply)\s+(with|using|via|through)\s+(microsoft|microsoft\s+account|work\s+or\s+school|apple|apple\s+id|facebook|linkedin|github|twitter|x|yahoo|corporate\s+sso)\b/i.test(
        joined
      )
    ) {
      return true;
    }

    // Bare provider button ("Microsoft", "Apple", "Facebook", "LinkedIn") inside a login/SSO popup or auth container
    if (
      texts.some((t) =>
        /^(microsoft|microsoft\s+account|apple|apple\s+id|facebook|linkedin|github)$/i.test(t.trim())
      ) &&
      Boolean(
        el.closest?.(
          '[class*="login" i], [class*="signin" i], [class*="sign-in" i], [class*="signup" i], [class*="auth" i], [class*="sso" i], [class*="social" i], [role="dialog"], [aria-modal="true"], .modal'
        )
      )
    ) {
      return true;
    }

    return false;
  }

  function findGoogleSsoButton(root, isElementVisible, isButtonDisabled, extractTextsFn) {
    const adapter = resolveActiveAdapter();
    const selectors = [
      adapter?.googleSsoSelectors || '',
      'a[href*="accounts.google.com/o/oauth2"]',
      'a[href*="/auth/google"]',
      'a[href*="google_auth" i]',
      'a[href*="google_login" i]',
      'a[href*="provider=google" i]',
      'a[href*="idp=google" i]',
      'a[href*="/oauth2/authorization/google"]',
      'a[href*="/accounts/google/login"]',
      'a[href*="/sso/google"]',
      'button[data-provider*="google" i]',
      '[data-idp*="google" i]',
      '[data-test-id*="google" i]',
      '[data-testid*="google" i]',
      '[data-automation-id*="google" i]',
      '#login-google-button',
      '.gsi-material-button',
      'button[aria-label*="Google" i]',
      'a[aria-label*="Google" i]',
      '[role="button"][aria-label*="Google" i]',
      'button',
      'a[href]',
      '[role="button"]',
    ]
      .filter(Boolean)
      .join(', ');

    const nodes = querySelectorAllDeep(root || document, selectors);
    const googleLoginPhrase =
      /\b(continue|sign\s*in|log\s*in|sign\s*up|register|connect|authenticate|proceed|use|apply)\s+(with|using|via|through)\s+google(\s+account)?\b/i;
    const googleExactShort =
      /^(google|google\s+account|google\s+sign[\s-]?in|google\s+log[\s-]?in|google\s+sso)$/i;

    for (const el of nodes) {
      if (!isElementVisible(el) || isButtonDisabled(el)) continue;
      if (el.closest?.('footer, [role="contentinfo"]')) continue;
      if (isCompetingNonGoogleSsoButton(el, extractTextsFn)) continue;

      const href = String(
        el.getAttribute?.('href') || el.getAttribute?.('data-href') || ''
      ).toLowerCase();
      const onclick = String(el.getAttribute?.('onclick') || '').toLowerCase();
      const attrs = [
        el.id || '',
        typeof el.className === 'string' ? el.className : '',
        el.getAttribute?.('data-provider') || '',
        el.getAttribute?.('data-idp') || '',
        el.getAttribute?.('data-source') || '',
        el.getAttribute?.('data-test-id') || '',
        el.getAttribute?.('data-testid') || '',
        el.getAttribute?.('data-automation-id') || '',
        el.getAttribute?.('aria-label') || '',
        el.getAttribute?.('title') || '',
      ]
        .join(' ')
        .toLowerCase();

      const texts = extractTextsFn(el);
      const joined = `${texts.join(' ')} ${attrs}`.trim();

      if (
        /share|play\s+store|google\s+play|google\s+maps|translate|calendar|google\s+cloud|google\s+scholar|google\s+drive|google\s+docs|recaptcha|privacy\s+policy|terms\s+of\s+service/i.test(
          `${joined} ${href}`
        )
      ) {
        continue;
      }

      if (
        href.includes('accounts.google.com/o/oauth2') ||
        href.includes('/auth/google') ||
        href.includes('google_auth') ||
        href.includes('google_login') ||
        href.includes('google-oauth') ||
        href.includes('/oauth2/authorization/google') ||
        href.includes('/accounts/google/login') ||
        href.includes('/sso/google') ||
        /[?&](provider|idp|connection)=google\b/.test(href) ||
        onclick.includes('google_auth') ||
        onclick.includes("'google'") ||
        onclick.includes('"google"')
      ) {
        return el;
      }

      if (
        texts.some((t) => googleLoginPhrase.test(t.trim())) ||
        googleLoginPhrase.test(el.getAttribute?.('aria-label') || '') ||
        googleLoginPhrase.test(el.getAttribute?.('title') || '')
      ) {
        return el;
      }

      // Explicit Google SSO provider attribute on button/link
      if (
        /\b(google[-_]?(sso|login|signin|sign-in|signup|auth|oauth|btn|button)|(sso|login|signin|sign-in|auth)[-_]?google)\b/i.test(
          attrs
        ) ||
        /^(google)$/i.test(el.getAttribute?.('data-provider') || '') ||
        /^(google)$/i.test(el.getAttribute?.('data-idp') || '')
      ) {
        return el;
      }

      // Social login row where button simply says "Google" (with an SVG/image icon, auth ancestor, or sibling SSO buttons on page)
      const hasGoogleIcon = Boolean(
        el.querySelector?.(
          'img[alt*="google" i], img[src*="google" i], svg[aria-label*="google" i], [class*="google" i], svg path[fill*="#4285" i], svg path[fill*="#EA43" i], svg, img'
        )
      );
      if (
        texts.some((t) => googleExactShort.test(t.trim())) &&
        (hasGoogleIcon ||
          nodes.some((other) => other !== el && isElementVisible(other) && isCompetingNonGoogleSsoButton(other, extractTextsFn)) ||
          Boolean(
            el.closest?.(
              '[class*="login" i], [class*="signin" i], [class*="sign-in" i], [class*="signup" i], [class*="auth" i], [class*="sso" i], [class*="social" i], [class*="ef-" i], [role="dialog"], [aria-modal="true"], .modal, form'
            )
          ))
      ) {
        return el;
      }
    }

    // Check embedded Google Identity Services Sign-In button iframe
    const gsiIframe = querySelectorAllDeep(
      root || document,
      'iframe[src*="accounts.google.com/gsi/button"], #credential_picker_container iframe'
    ).find((f) => isElementVisible(f));
    if (gsiIframe) {
      return gsiIframe;
    }

    return null;
  }

  window.__RP_FORM_ADAPTERS__ = {
    FORM_ADAPTERS,
    querySelectorAllDeep,
    querySelectorDeep,
    resolveActiveAdapter,
    findGoogleSsoButton,
    isCompetingNonGoogleSsoButton,
  };
})();
