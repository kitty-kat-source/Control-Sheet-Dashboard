import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ModusWcAlert,
  ModusWcButton,
  ModusWcEmptyState,
  ModusWcIcon,
  ModusWcSelect,
  ModusWcTypography,
  ModusWcUtilityPanel,
} from '@trimble-oss/moduswebcomponents-react';
import { useAppAuth } from '../auth/AppAuthContext';
import {
  CHAT_UI_IFRAME_SANDBOX_ATTRIBUTES,
  ChatUiVariants,
  ContentVariants,
  getChatUiOrigin,
  getChatUiUrl,
  listenToChatUi,
  sendMessage,
  subscribeToChatEvents,
} from '@trimble-agentic-external-npm-local/agentic-platform-sdk-iframe-typescript';
import { readInputString } from '../utils/modusFormEvents';
import {
  AGENT_RUNTIME_OPTIONS,
  REPORT_CHECKLIST_RESULT_TOOL,
  buildAuditPayload,
  checklistLabel,
  currentCalendarQuarter,
  driveLinkForQuarter,
  getAssistConfig,
  isGoogleSheetUrl,
  normalizeChecklistOutput,
} from './assistConfig';
import {
  inspectAccessToken,
  missingAgentsScope,
  runAgentWithUserToken,
} from './agentApi';
import { stashPendingChecklistRun } from './pendingChecklistRun';
import { useMinWidth } from '../components/shell/useMinWidth';
import { PUSH_LAYOUT_MIN_PX } from '../components/shell/shellLayout';
import '../styles/surface-helpers.css';
import '../styles/assist-panel.css';

/** Shell ids/classes the utility panel attaches to (see components/shell/AppShell.jsx). */
const PUSH_TARGET_ID = 'main-content';
const PANEL_HOST_SELECTOR = '.app-body-row';
const PUSHED_CLASS = 'modus-wc-utility-panel-pushed';

function resolveTheme() {
  try {
    if (document.documentElement.classList.contains('dark')) return 'dark';
    if (document.documentElement.dataset.mode === 'dark') return 'dark';
  } catch {
    /* ignore */
  }
  return 'light';
}

function parseOutputFromText(text) {
  const raw = String(text || '');
  const tagged = raw.match(
    /CHECKLIST_OUTPUT\s*:\s*(success|failed|false|true|passed|pass)/i
  );
  if (tagged?.[1]) return normalizeChecklistOutput(tagged[1]);
  return null;
}

/**
 * Assist iframe loads the agent from Agents API, then uses models and skills.
 * All three must be on the user access token or the embed 401s with an
 * invalid-audience error.
 */
const ASSIST_EMBED_SCOPES = ['agents', 'models', 'skills'];

function hasScope(claims, name) {
  if (!claims?.scopeSet) return false;
  return [...claims.scopeSet].some(
    (scope) => scope === name || scope.endsWith(`-${name}`)
  );
}

function missingAssistScopes(claims) {
  return ASSIST_EMBED_SCOPES.filter((name) => !hasScope(claims, name));
}

function missingScopesForRuntime(runtime, claims) {
  return runtime === 'assist'
    ? missingAssistScopes(claims)
    : missingAgentsScope(claims);
}

/**
 * Sandbox for Assist iframe. Popups + top-nav-by-gesture so TID Sign in can leave
 * the frame (Cursor/embedded browsers often block sandboxed OAuth popups otherwise).
 */
const ASSIST_IFRAME_SANDBOX = `${CHAT_UI_IFRAME_SANDBOX_ATTRIBUTES} allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation`;

/**
 * Side panel for checklist runs via Agents API or Trimble Assist iframe.
 *
 * Auth: dashboard Trimble ID *user* access token (not n8n client-credentials).
 * Login scopes should include agents,models,skills so both runtimes work.
 */
export default function AssistPanel({
  open,
  control,
  initialQuarter,
  onClose,
  onChecklistResult,
  /** When true, start the checklist as soon as auth (and iframe, if needed) are ready. */
  autoStart = false,
  /** Increment from the parent on each Run checklist click to re-trigger auto-start. */
  autoStartKey = 0,
}) {
  const {
    provider: authProvider,
    getAccessTokenSilently,
    getTokens,
    isAuthenticated,
    loginWithRedirect,
  } = useAppAuth();
  const iframeRef = useRef(null);
  const panelRef = useRef(null);
  const returnFocusRef = useRef(null);
  const readyRef = useRef(false);
  const pendingAutoStartRef = useRef(false);
  const latestTokenRef = useRef('');
  const tokenRejectedRef = useRef(false);
  const runAbortRef = useRef(null);
  const runGuardRef = useRef(false);
  const controlRef = useRef(control);
  const quarterRef = useRef(initialQuarter || currentCalendarQuarter());
  const onResultRef = useRef(onChecklistResult);
  const provideTokenRef = useRef(async () => '');
  const buildOnBeforeRunRef = useRef(() => ({
    tools: { runTime: {}, global: {} },
    runContext: { context: [] },
  }));
  const handleUnauthorizedRef = useRef(async () => undefined);
  const [quarter, setQuarter] = useState(
    () => initialQuarter || currentCalendarQuarter()
  );
  const [theme, setTheme] = useState(resolveTheme);
  /** Shown only for failures — no static session / progress banners. */
  const [panelError, setPanelError] = useState('');
  const [iframeReady, setIframeReady] = useState(false);
  const [embedError, setEmbedError] = useState('');
  const [needsAssistReauth, setNeedsAssistReauth] = useState(false);
  const [agentTranscript, setAgentTranscript] = useState('');
  const [agentRunning, setAgentRunning] = useState(false);
  // Keep iframe mounted after first open so Assist TID session can stick.
  const [everOpened, setEverOpened] = useState(false);
  // The shell owns <main> and the body row; the panel docks to the body row and pushes <main>.
  const [dock, setDock] = useState({ host: null, target: null });
  const isPushLayout = useMinWidth(PUSH_LAYOUT_MIN_PX);
  const assist = useMemo(() => getAssistConfig(), []);
  const [runtime, setRuntime] = useState(() => assist.runtime);
  const useAgentsApi = runtime !== 'assist';
  const pageIsHttps =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  useEffect(() => {
    if (runtime === 'assist' && open) {
      setEverOpened(true);
    }
  }, [runtime, open]);

  useEffect(() => {
    controlRef.current = control;
    quarterRef.current = quarter;
    onResultRef.current = onChecklistResult;
  }, [control, quarter, onChecklistResult]);

  // Ignore panelClosed that fires while we are programmatically opening the drawer
  // (Stencil can emit closed on first paint / targetElement attach and instantly shut it).
  const ignorePanelClosedRef = useRef(false);

  // Resolve the shell elements before paint so the panel never renders in the wrong place.
  // Re-resolve when opening in case the shell wasn't ready on the first mount.
  useLayoutEffect(() => {
    setDock({
      host: document.querySelector(PANEL_HOST_SELECTOR),
      target: document.getElementById(PUSH_TARGET_ID),
    });
  }, [open]);

  // The utility panel leaves its push class on <main> when it unmounts (route change).
  useEffect(() => {
    const target = dock.target;
    return () => target?.classList.remove(PUSHED_CLASS);
  }, [dock.target]);

  // Push on desktop, overlay below the shell breakpoint. The component only re-evaluates the
  // push class on open/close, so keep it in step when the viewport crosses the breakpoint.
  useEffect(() => {
    const target = dock.target;
    if (!target) return;
    if (open && isPushLayout) {
      target.classList.add('modus-wc-utility-panel-push-target', PUSHED_CLASS);
    } else {
      target.classList.remove(PUSHED_CLASS);
    }
  }, [open, isPushLayout, dock.target]);

  // Focus return: remember the opener, send focus back when the panel closes (Escape, ×, Run again).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open) {
      ignorePanelClosedRef.current = true;
      window.setTimeout(() => {
        ignorePanelClosedRef.current = false;
      }, 400);
      setEverOpened(true);
      returnFocusRef.current = document.activeElement;
    } else if (wasOpenRef.current) {
      const el = returnFocusRef.current;
      if (el && typeof el.focus === 'function' && el.isConnected) {
        window.setTimeout(() => el.focus({ preventScroll: true }), 0);
      }
    }
    wasOpenRef.current = open;
  }, [open]);

  // Move focus into the panel once it opens. preventScroll: the closed panel sits off-canvas.
  const handlePanelOpened = useCallback(() => {
    ignorePanelClosedRef.current = false;
    window.setTimeout(() => {
      const closeHost = panelRef.current?.querySelector?.('[data-assist-close]');
      const control = closeHost?.querySelector?.('button') || closeHost;
      control?.focus?.({ preventScroll: true });
    }, 0);
  }, []);

  const handlePanelClosed = useCallback(() => {
    // Stencil can emit panelClosed while we are opening (first paint / target attach).
    // Keep the drawer open for that grace window; real dismissals clear the flag first.
    if (ignorePanelClosedRef.current) {
      if (panelRef.current) {
        try {
          panelRef.current.expanded = true;
        } catch {
          /* host may not expose expanded yet */
        }
      }
      return;
    }
    onClose?.();
  }, [onClose]);

  const environment = assist.environment;
  const chatOrigin = useMemo(
    () => (assist.configured ? getChatUiOrigin(environment) : ''),
    [assist.configured, environment]
  );
  const chatUrl = useMemo(
    () =>
      assist.configured
        ? getChatUiUrl(environment, 'auto', { theme })
        : '',
    [assist.configured, environment, theme]
  );

  const publishResult = useCallback((partial) => {
    const current = controlRef.current;
    if (!current) return;
    const statusValue = normalizeChecklistOutput(partial?.status);
    if (!statusValue) return;

    const targetSheetUrl = String(partial?.targetSheetUrl || '').trim();
    onResultRef.current?.({
      controlId: current.id || current['Control ID'],
      control: current,
      quarter: quarterRef.current,
      status: statusValue,
      targetSheetUrl: isGoogleSheetUrl(targetSheetUrl) ? targetSheetUrl : '',
      summary: String(partial?.summary || '').trim(),
    });
    if (statusValue !== 'success') {
      setPanelError(
        `Checklist finished: Failed${partial?.summary ? ` — ${partial.summary}` : ''}`
      );
    } else {
      setPanelError('');
    }
  }, []);

  useEffect(() => {
    if (initialQuarter) setQuarter(initialQuarter);
  }, [initialQuarter, control?.id]);

  useEffect(() => {
    if (!open || !control) {
      setPanelError('');
      return;
    }
    if (!checklistLabel(control)) {
      setPanelError('Checklist is missing on this control row.');
      return;
    }
    const q = initialQuarter || quarter;
    if (!driveLinkForQuarter(control, q)) {
      setPanelError(`${q} Drive link is missing on this control row.`);
      return;
    }
    setPanelError('');
  }, [open, control, initialQuarter, quarter]);

  // Escape is handled by modus-wc-utility-panel itself (it emits panelClosed).
  useEffect(() => {
    if (open) setTheme(resolveTheme());
  }, [open]);

  const resolveAccessToken = useCallback(
    async ({ forceRefresh = false } = {}) => {
      if (!isAuthenticated) {
        throw new Error(
          'Sign in on the dashboard login screen first.'
        );
      }
      if (authProvider === 'okta') {
        const err = new Error(
          'Checklist Assist needs a Trimble ID access token (agents, models, skills). Switch to VITE_AUTH_PROVIDER=tid with Okta→Trimble ID federation, or keep TID as the SPA login provider.'
        );
        err.code = 'ASSIST_NEEDS_TID';
        throw err;
      }
      if (forceRefresh) {
        latestTokenRef.current = '';
      }
      if (!forceRefresh && latestTokenRef.current) {
        return latestTokenRef.current;
      }

      let accessToken = '';
      // Prefer silent refresh so scope changes in .env are picked up after re-login.
      if (typeof getAccessTokenSilently === 'function') {
        try {
          accessToken = (await getAccessTokenSilently()) || '';
        } catch {
          accessToken = '';
        }
      }
      if (!accessToken && typeof getTokens === 'function') {
        const tokens = await getTokens();
        accessToken = tokens?.access_token || '';
      }
      if (!accessToken) {
        throw new Error('No Trimble ID access token available.');
      }

      const claims = inspectAccessToken(accessToken);
      const missing = missingScopesForRuntime(runtime, claims);
      if (missing.length) {
        latestTokenRef.current = '';
        setNeedsAssistReauth(true);
        const err = new Error(
          useAgentsApi
            ? `Login token is missing scope(s): ${missing.join(', ')}. Sign out and sign in again so VITE_ASSIST_API_SCOPE includes agents (user token, not the app client-credentials token).`
            : `Dashboard token is missing ${missing.join(', ')}. Use Grant access so Trimble ID can issue a token Assist accepts.`
        );
        err.code = 'ASSIST_SCOPES_MISSING';
        err.claims = claims;
        throw err;
      }

      latestTokenRef.current = accessToken;
      tokenRejectedRef.current = false;
      setNeedsAssistReauth(false);
      return accessToken;
    },
    [
      authProvider,
      getAccessTokenSilently,
      getTokens,
      isAuthenticated,
      runtime,
      useAgentsApi,
    ]
  );

  const reauthToAssist = useCallback(async () => {
    latestTokenRef.current = '';
    tokenRejectedRef.current = true;
    setPanelError('');

    // Prefer a silent refresh so an already-signed-in user stays on this page.
    try {
      await resolveAccessToken({ forceRefresh: true });
      setNeedsAssistReauth(false);
      tokenRejectedRef.current = false;
      const iframe = iframeRef.current;
      if (iframe && chatUrl && !useAgentsApi) {
        readyRef.current = false;
        setIframeReady(false);
        const next = new URL(chatUrl, window.location.href);
        next.searchParams.set('_host', String(Date.now()));
        iframe.src = next.toString();
      }
      return;
    } catch (err) {
      if (err?.code !== 'ASSIST_SCOPES_MISSING' && isAuthenticated) {
        setNeedsAssistReauth(true);
        setPanelError(
          err?.message ||
            'Could not refresh your Trimble ID token. Try again, or use Sign out on the header.'
        );
        return;
      }
    }

    // Missing Assist scopes need a full consent redirect (leaves this page).
    setNeedsAssistReauth(true);
    if (control) {
      stashPendingChecklistRun({
        controlId: control.id || control['Control ID'],
        quarter,
        autoStart: true,
      });
    }
    try {
      await loginWithRedirect();
    } catch (err) {
      setPanelError(
        err?.message ||
          'Could not start Trimble ID sign-in. Use Sign out on the header, then sign in again.'
      );
    }
  }, [
    loginWithRedirect,
    resolveAccessToken,
    chatUrl,
    useAgentsApi,
    isAuthenticated,
    control,
    quarter,
  ]);

  // Prefetch dashboard TID access token whenever the panel is used.
  // Quiet on success — only surface auth failures.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;

    (async () => {
      if (!isAuthenticated) {
        latestTokenRef.current = '';
        setNeedsAssistReauth(false);
        return;
      }
      try {
        await resolveAccessToken({ forceRefresh: false });
        if (cancelled) return;
      } catch (err) {
        if (cancelled) return;
        latestTokenRef.current = '';
        if (err?.code === 'ASSIST_SCOPES_MISSING') {
          const claims = err.claims;
          const missing = missingScopesForRuntime(runtime, claims);
          setPanelError(
            useAgentsApi
              ? `Signed in, but this user token cannot call Agents API (missing ${missing.join(', ') || 'agents'}). Use Grant access below.`
              : `Signed in, but this access token is missing ${missing.join(', ') || 'Assist scopes'}. Use Grant access below.`
          );
          return;
        }
        setPanelError(
          err?.message ||
            'Could not read the dashboard Trimble ID access token. Sign out and sign in again.'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, isAuthenticated, resolveAccessToken, runtime, useAgentsApi]);

  // Assist asks the parent for the dashboard access token over postMessage.
  // Do NOT redirect to login from this callback — that aborts the checklist.
  const provideToken = useCallback(async () => {
    const accessToken = await resolveAccessToken({
      forceRefresh: tokenRejectedRef.current,
    });
    return accessToken;
  }, [resolveAccessToken]);

  const handleUnauthorized = useCallback(async () => {
    const previous = latestTokenRef.current;
    tokenRejectedRef.current = true;
    latestTokenRef.current = '';
    pendingAutoStartRef.current = true;

    try {
      const accessToken = await resolveAccessToken({ forceRefresh: true });
      // The embed uses this return value as the next Bearer token.
      // A different token can recover a 401. The same token cannot.
      if (accessToken && accessToken !== previous) {
        setNeedsAssistReauth(false);
        setPanelError('');
        return accessToken;
      }
      const claims = inspectAccessToken(accessToken || previous);
      setNeedsAssistReauth(true);
      setPanelError(
        `Assist rejected this access token${claims?.scope ? ` (scope: ${claims.scope})` : ''}. Share this stage agent with your account, then use Grant access.`
      );
      return undefined;
    } catch (err) {
      setNeedsAssistReauth(true);
      const missing = missingScopesForRuntime(runtime, err?.claims);
      setPanelError(
        err?.code === 'ASSIST_SCOPES_MISSING'
          ? `This sign-in is missing ${missing.join(', ') || 'agents, models, skills'}. Use Grant access, then run the checklist again.`
          : err?.message ||
              'Assist rejected the dashboard access token. Use Grant access, then run the checklist again.'
      );
      return undefined;
    }
  }, [resolveAccessToken, runtime]);

  useEffect(() => {
    provideTokenRef.current = provideToken;
    handleUnauthorizedRef.current = handleUnauthorized;
  }, [provideToken, handleUnauthorized]);

  const buildOnBeforeRun = useCallback(() => {
    const current = controlRef.current;
    const q = quarterRef.current;
    if (!current) {
      return { tools: { runTime: {}, global: {} }, runContext: { context: [] } };
    }
    const { context } = buildAuditPayload(current, q);
    return {
      tools: {
        runTime: {
          report_checklist_result: {
            definition: REPORT_CHECKLIST_RESULT_TOOL,
            callback: async (args) => {
              publishResult({
                status: args?.status,
                targetSheetUrl: args?.targetSheetUrl,
                summary: args?.summary,
              });
              return JSON.stringify({
                recorded: true,
                status: normalizeChecklistOutput(args?.status) || 'unknown',
              });
            },
            timeOutInMs: 15000,
          },
        },
        global: {},
      },
      runContext: { context },
    };
  }, [publishResult]);

  useEffect(() => {
    buildOnBeforeRunRef.current = buildOnBeforeRun;
  }, [buildOnBeforeRun]);

  // Wire iframe ↔ host once the iframe exists. Keep listener while everOpened.
  // Callbacks are read from refs so changing control/quarter does NOT tear down
  // the postMessage bridge (that was dropping Assist auth mid-session).
  useLayoutEffect(() => {
    if (useAgentsApi) return undefined;
    if (!everOpened || !assist.configured || !chatOrigin || !chatUrl) {
      return undefined;
    }
    const iframe = iframeRef.current;
    if (!iframe) return undefined;

    readyRef.current = false;
    setIframeReady(false);
    setEmbedError('');

    let handshakeDone = false;
    const provideConfig = () => {
      handshakeDone = true;
      readyRef.current = true;
      setIframeReady(true);
      setEmbedError('');
      return {
        environment,
        agentId: assist.agentId,
        localization: { locale: 'en-US' },
        // Checklist agent uses Agent Studio skills — needs `skills` TID scope.
        features: { skills: true, debugLogging: true },
        uiConfig: {
          theme,
          contentVariant: ContentVariants.Chat,
          variant: ChatUiVariants.Minimal,
          chatInput: { buttons: [], hideModelSelection: true },
          // Must stay false: true shows Assist's own TID Sign in screen and
          // ignores/overlays the parent-provided dashboard access token. That
          // in-iframe Sign in also cannot open a TID popup in this browser.
          showSignIn: false,
        },
      };
    };

    const cleanup = listenToChatUi(
      iframe,
      chatOrigin,
      provideConfig,
      () => provideTokenRef.current(),
      () => buildOnBeforeRunRef.current(),
      () => handleUnauthorizedRef.current()
    );

    // Force Chat UI to re-request config/token with the latest host settings
    // (showSignIn:false). Plain same-src assignment is a no-op in browsers.
    const next = new URL(chatUrl, window.location.href);
    next.searchParams.set('_host', String(Date.now()));
    iframe.src = next.toString();

    const handshakeTimer = window.setTimeout(() => {
      if (handshakeDone || readyRef.current) return;
      const httpHint = pageIsHttps
        ? ''
        : ' This app is on HTTP localhost — Trimble Assist only allows embedding from HTTPS parents (frame-ancestors). Serve the dashboard over HTTPS, or open Assist from an HTTPS-hosted build.';
      setEmbedError(
        `Assist embed at ${chatOrigin} did not connect.${httpHint}`
      );
    }, 8000);

    return () => {
      window.clearTimeout(handshakeTimer);
      cleanup();
      readyRef.current = false;
      setIframeReady(false);
    };
  }, [
    everOpened,
    assist.configured,
    assist.agentId,
    chatOrigin,
    chatUrl,
    environment,
    theme,
    pageIsHttps,
    useAgentsApi,
  ]);

  // Fallback: parse CHECKLIST_OUTPUT from chat events if the host tool was not called.
  useEffect(() => {
    if (useAgentsApi) return undefined;
    if (!everOpened || !assist.configured || !chatOrigin) return undefined;
    return subscribeToChatEvents(chatOrigin, (event) => {
      if (event?.type !== 'run:ended') return;
      if (event.payload?.status === 'failed') {
        setPanelError((prev) =>
          prev?.startsWith('Checklist finished')
            ? prev
            : 'Assist run ended with an error — check the chat for details.'
        );
      }
      const text =
        event.payload?.message ||
        event.payload?.text ||
        event.payload?.content ||
        '';
      const parsed = parseOutputFromText(text);
      if (parsed) {
        publishResult({ status: parsed });
      }
    });
  }, [everOpened, assist.configured, chatOrigin, publishResult, useAgentsApi]);

  const startAudit = useCallback(async () => {
    if (runGuardRef.current || agentRunning) return;
    if (!control) {
      setPanelError('Select a completed control first.');
      return;
    }
    const payload = buildAuditPayload(control, quarter);
    if (!payload.checklist) {
      setPanelError('Checklist is missing on this control row.');
      return;
    }
    if (!payload.driveFolderUrl) {
      setPanelError(`${quarter} Drive link is missing on this control row.`);
      return;
    }
    if (!assist.configured) {
      setPanelError('Set VITE_ASSIST_AGENT_ID in .env to your Agent Studio UUID.');
      return;
    }

    if (!isAuthenticated) {
      stashPendingChecklistRun({
        controlId: control.id || control['Control ID'],
        quarter,
        autoStart: true,
      });
      try {
        await loginWithRedirect();
      } catch (err) {
        setPanelError(
          err?.message ||
            'Could not start sign-in. Open the login screen, then run the checklist again.'
        );
      }
      return;
    }

    let accessToken = '';
    try {
      accessToken = await resolveAccessToken({
        forceRefresh: tokenRejectedRef.current,
      });
    } catch (err) {
      setPanelError(err?.message || 'Auth is not ready.');
      if (err?.code === 'ASSIST_SCOPES_MISSING') {
        setNeedsAssistReauth(true);
        stashPendingChecklistRun({
          controlId: control.id || control['Control ID'],
          quarter,
          autoStart: true,
        });
      }
      return;
    }

    if (useAgentsApi) {
      runGuardRef.current = true;
      runAbortRef.current?.abort();
      const controller = new AbortController();
      runAbortRef.current = controller;
      setAgentRunning(true);
      setAgentTranscript('');
      setPanelError('');
      try {
        const result = await runAgentWithUserToken({
          agentId: assist.agentId,
          accessToken,
          message: payload.message,
          context: payload.context,
          environment: assist.environment,
          signal: controller.signal,
          onEvent: (event) => {
            if (event?.type === 'TEXT_MESSAGE_CONTENT' && event.delta) {
              setAgentTranscript((prev) => prev + event.delta);
            }
          },
        });
        setAgentTranscript(result.text || '');
        const parsed = parseOutputFromText(result.text);
        if (parsed) {
          publishResult({ status: parsed });
        } else {
          setPanelError(
            'Agent run finished. No CHECKLIST_OUTPUT line found — check the reply below.'
          );
        }
      } catch (err) {
        if (err?.name === 'AbortError') {
          setPanelError('');
          return;
        }
        if (err?.code === 'AGENTS_SCOPE_MISSING') {
          setNeedsAssistReauth(true);
        }
        if (err?.code === 'AGENTS_NOT_FOUND') {
          setPanelError(
            `Agent ${assist.agentId} was not found for your user token. Share the agent with your user/org (Viewer) in Agent Studio — this path does not use the app client-credentials token.`
          );
          return;
        }
        setPanelError(err?.message || 'Agent run failed.');
      } finally {
        setAgentRunning(false);
        runGuardRef.current = false;
      }
      return;
    }

    const iframe = iframeRef.current;
    if (!iframe?.contentWindow || !chatOrigin || !iframeReady) {
      if (autoStart) pendingAutoStartRef.current = true;
      setPanelError(
        embedError ||
          'Assist iframe is not ready yet. Wait for Trimble Assist to connect, then try again.'
      );
      return;
    }

    setPanelError('');
    try {
      sendMessage(
        iframe,
        chatOrigin,
        { type: 'text', text: payload.message },
        { behavior: 'send' }
      );
    } catch (err) {
      setPanelError(err?.message || 'Failed to send checklist message.');
    }
  }, [
    assist.configured,
    assist.agentId,
    assist.environment,
    chatOrigin,
    control,
    quarter,
    iframeReady,
    embedError,
    autoStart,
    resolveAccessToken,
    useAgentsApi,
    publishResult,
    agentRunning,
    isAuthenticated,
    loginWithRedirect,
  ]);

  useEffect(() => {
    if (open && autoStart && autoStartKey > 0) {
      pendingAutoStartRef.current = true;
    }
    if (!open) {
      pendingAutoStartRef.current = false;
      runAbortRef.current?.abort();
    }
  }, [open, autoStart, control, autoStartKey]);

  useEffect(() => {
    if (!open || !autoStart || !pendingAutoStartRef.current) return;
    // Wait for auth + scopes before consuming the auto-start latch.
    if (!isAuthenticated) return;
    if (needsAssistReauth) return;
    // Agents API can start immediately; Assist iframe waits for handshake.
    if (!useAgentsApi && !iframeReady) return;
    pendingAutoStartRef.current = false;
    void startAudit();
  }, [
    open,
    autoStart,
    autoStartKey,
    control,
    iframeReady,
    startAudit,
    needsAssistReauth,
    useAgentsApi,
    isAuthenticated,
  ]);

  const drivePreview = control
    ? driveLinkForQuarter(control, quarter)
    : '';
  const checklistName = control ? checklistLabel(control) : '';
  const canRunChecklist = Boolean(
    control &&
      checklistName &&
      drivePreview &&
      assist.configured &&
      (useAgentsApi || iframeReady)
  );

  const reauthLabel = 'Grant access';
  const reauthAriaLabel = useAgentsApi
    ? 'Grant Agents API access'
    : 'Grant Assist access';
  const reauthMessage = useAgentsApi
    ? 'This checklist needs your Trimble ID user token with the agents scope. Grant access refreshes that consent. The n8n app token is not used here.'
    : 'Assist needs agents, models, and skills on your Trimble ID token. Grant access refreshes consent when possible without leaving this page.';
  const embedErrorMessage = embedError
    ? `${embedError}${
        pageIsHttps
          ? ''
          : ' Restart with npm run dev (HTTPS is enabled in Vite) and open https://localhost:3000. Accept the browser certificate warning, then register the same HTTPS callback URLs on your Trimble ID SPA app.'
      }`
    : '';
  // Collapsed content stays mounted (Modus slots) but must not be tabbable off-canvas.
  const inert = open ? undefined : true;

  const panel = (
    <ModusWcUtilityPanel
      ref={panelRef}
      expanded={open}
      pushContent={isPushLayout}
      targetElement={dock.target}
      customClass="assist-utility-panel"
      aria-label="Run checklist with Trimble agent"
      onPanelOpened={handlePanelOpened}
      onPanelClosed={handlePanelClosed}
    >
      <div
        slot="header"
        inert={inert}
        className="flex w-full min-w-0 items-center justify-between gap-2"
      >
        <ModusWcTypography
          hierarchy="h2"
          size="lg"
          weight="semibold"
          customClass="!m-0"
          label="Run checklist"
        />
        <ModusWcButton
          data-assist-close
          variant="borderless"
          color="tertiary"
          shape="square"
          size="sm"
          aria-label="Close run checklist panel"
          onButtonClick={() => {
            ignorePanelClosedRef.current = false;
            onClose?.();
          }}
        >
          <ModusWcIcon name="x" version="2.0" size="xs" decorative />
        </ModusWcButton>
      </div>

      <div slot="body" inert={inert} className="flex h-full min-h-0 min-w-0 flex-col gap-3">
        <ModusWcSelect
          label="Agent runtime"
          size="sm"
          value={runtime}
          options={AGENT_RUNTIME_OPTIONS}
          disabled={agentRunning}
          onInputChange={(e) => {
            const next = readInputString(e);
            if (next !== 'api' && next !== 'assist') return;
            if (next === runtime) return;
            runAbortRef.current?.abort();
            setAgentTranscript('');
            setEmbedError('');
            setPanelError('');
            setRuntime(next);
          }}
        />

        <div className="flex flex-wrap items-center justify-end gap-2">
          {needsAssistReauth ? (
            <ModusWcButton
              variant="outlined"
              color="tertiary"
              size="sm"
              aria-label={reauthAriaLabel}
              onButtonClick={() => {
                void reauthToAssist();
              }}
            >
              <ModusWcIcon name="user" version="2.0" size="xs" decorative />
              <span>{reauthLabel}</span>
            </ModusWcButton>
          ) : null}
          <ModusWcButton
            variant="filled"
            color="primary"
            size="sm"
            disabled={!canRunChecklist || needsAssistReauth || agentRunning}
            aria-busy={agentRunning || undefined}
            onButtonClick={() => {
              if (runGuardRef.current || agentRunning) return;
              void startAudit();
            }}
          >
            <ModusWcIcon name="clipboard-check" version="2.0" size="xs" decorative />
            <span>{agentRunning ? 'Running…' : 'Run checklist'}</span>
          </ModusWcButton>
        </div>

        {/* Errors / reauth only — no static session or progress banners. */}
        <div className="flex flex-col gap-2 empty:hidden">
          {needsAssistReauth ? (
            <ModusWcAlert
              variant="warning"
              role="alert"
              alertTitle="Assist needs access"
              alertDescription={reauthMessage}
            />
          ) : null}
          {panelError ? (
            <ModusWcAlert
              variant="error"
              role="alert"
              alertDescription={panelError}
            />
          ) : null}
          {embedErrorMessage ? (
            <ModusWcAlert
              variant="error"
              role="alert"
              alertTitle="Assist didn't connect"
              alertDescription={embedErrorMessage}
            />
          ) : null}
        </div>

        {!control ? (
          <ModusWcEmptyState
            variant="compact"
            illustration="selection_plus"
            heading="No control selected"
            subtitle="Choose a ticketed control, then run the checklist."
          />
        ) : null}

        <div className="assist-chat flex min-h-64 min-w-0 flex-1 flex-col">
          {!assist.configured ? (
            <ModusWcAlert
              variant="warning"
              role="status"
              alertTitle="Agent isn't configured"
              alertDescription="Set VITE_ASSIST_AGENT_ID in .env to the UUID of your Agent Studio agent (the one with the checklist skill attached)."
            />
          ) : (
            <>
              <div
                role="log"
                aria-live="polite"
                className="assist-transcript"
                hidden={runtime !== 'api'}
              >
                {agentTranscript ? (
                  <pre>{agentTranscript}</pre>
                ) : (
                  <ModusWcTypography
                    hierarchy="p"
                    size="sm"
                    customClass="surface-muted !m-0"
                    label="Agent replies stream here when Agent runtime is Agents API."
                  />
                )}
              </div>
              {everOpened ? (
                <iframe
                  ref={iframeRef}
                  title="Trimble Assist"
                  src={chatUrl}
                  className="assist-chat-frame"
                  hidden={runtime !== 'assist'}
                  sandbox={ASSIST_IFRAME_SANDBOX}
                  allow="clipboard-read; clipboard-write"
                />
              ) : null}
            </>
          )}
        </div>
      </div>
    </ModusWcUtilityPanel>
  );

  // Prefer docking beside <main>; if the shell host isn't ready yet, still render
  // in place so Run Checklist never looks like a no-op.
  if (!dock.host) {
    return open ? panel : null;
  }
  return createPortal(panel, dock.host);
}
