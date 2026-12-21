import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ModusWcAlert,
  ModusWcButton,
  ModusWcEmptyState,
  ModusWcToast,
  ModusWcTypography,
} from '@trimble-oss/moduswebcomponents-react';
import HeroProgress from './components/HeroProgress';
import DetailModal from './components/DetailModal';
import SurfaceSkeleton from './components/SurfaceSkeleton';
import AssistFab from './components/AssistFab';
import AssistPanel from './assist/AssistPanel';
import {
  currentCalendarQuarter,
  hasChecklistSheet,
} from './assist/assistConfig';
import { takePendingChecklistRun } from './assist/pendingChecklistRun';
import { initialWorkflowData } from './data/initialData';
import { duration, easeBrand, fadeUp } from './motion/presets';

// DEV-only offline seed. Production builds must never ship real ITGC rows —
// `import.meta.env.DEV` is false in prod so this path is dead-code eliminated.
// Live Drive Link remapping runs only in the Vite `/api/live-data` middleware.
const isUiPreview =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('uiPreview');

const TOAST_META = {
  success: { variant: 'success', title: 'Success' },
  warning: { variant: 'warning', title: 'Notice' },
  error: { variant: 'error', title: 'Error' },
  info: { variant: 'info', title: 'Info' },
};

/**
 * Data provider for the authenticated app. Owns the live-sync data, toasts and the detail modal,
 * and renders the active screen through <Outlet context={…} />. Screens read the shared state
 * with `useOutletContext()` (see src/routes/).
 */
export default function App() {
  const location = useLocation();
  // Empty until the n8n production webhook responds (no executions-API bootstrap).
  // DEV ?uiPreview=1 seeds sample rows so UI surfaces can be reviewed offline.
  const [items, setItems] = useState(() =>
    isUiPreview ? initialWorkflowData : []
  );
  const [selectedControl, setSelectedControl] = useState(null);
  const [assistOpen, setAssistOpen] = useState(false);
  const [assistControl, setAssistControl] = useState(null);
  const [assistQuarter, setAssistQuarter] = useState(() =>
    currentCalendarQuarter()
  );
  /**
   * checklist = Run checklist (auto-send audit prompt for that control).
   * chat = Assist launcher (open iframe only; user types the prompt).
   */
  const [assistMode, setAssistMode] = useState('chat');
  /** Bumps on each Run checklist click so the panel re-triggers auto-start. */
  const [assistRunKey, setAssistRunKey] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [syncState, setSyncState] = useState(isUiPreview ? 'ready' : 'loading');
  const [lastSyncedAt, setLastSyncedAt] = useState(() =>
    isUiPreview ? new Date() : null
  );
  const [syncError, setSyncError] = useState(null);
  const [successPulse, setSuccessPulse] = useState(false);
  const syncInFlightRef = useRef(false);
  const itemsLengthRef = useRef(items.length);

  useEffect(() => {
    itemsLengthRef.current = items.length;
  }, [items.length]);

  const showToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  /**
   * Run checklist: open Assist and auto-start the audit prompt for that control
   * (owner / Drive folder / checklist from the sheet row).
   */
  const handleRunChecklist = useCallback(
    (control, options = {}) => {
      if (!control) return;
      if (!hasChecklistSheet(control)) {
        showToast(
          `${control['Control ID'] || 'Control'} has no checklist on the sheet.`,
          'warning'
        );
        return;
      }
      const quarter =
        options.quarter || currentCalendarQuarter();
      setAssistMode('checklist');
      setAssistQuarter(quarter);
      setAssistControl(control);
      setAssistOpen(true);
      setAssistRunKey((n) => n + 1);
      showToast(
        `Starting checklist for ${control['Control ID'] || 'control'}…`,
        'info'
      );
    },
    [showToast]
  );

  const isChecklistRoute = location.pathname.startsWith('/checklist');

  /**
   * Checklist tab: Assist stays open (mandatory). Other tabs: user can dismiss.
   */
  const handleAssistClose = useCallback(() => {
    if (location.pathname.startsWith('/checklist')) return;
    setAssistOpen(false);
    setAssistMode('chat');
    setAssistControl(null);
  }, [location.pathname]);

  /**
   * Assist launcher (FAB): open chat only — do not auto-send a checklist prompt.
   * User types freely in the Assist iframe. (FAB is hidden on the Checklist tab.)
   */
  const handleAssistFabOpen = useCallback(() => {
    setAssistMode('chat');
    setAssistControl(null);
    setAssistOpen(true);
  }, []);

  // Checklist tab only: keep Trimble Assist popped out (iframe visible). Leave other tabs alone.
  useEffect(() => {
    if (isChecklistRoute) {
      setAssistOpen(true);
      // Free-prompt chat by default when entering the tab; Run checklist still switches mode.
      setAssistMode((prev) => (prev === 'checklist' ? prev : 'chat'));
      return;
    }
    setAssistOpen(false);
    setAssistMode('chat');
    setAssistControl(null);
  }, [isChecklistRoute]);

  const handleChecklistResult = useCallback(
    ({ controlId, status, targetSheetUrl, summary, quarter }) => {
      if (!controlId || !status) return;
      const q = String(quarter || '')
        .trim()
        .toUpperCase()
        .replace(/^([1-4])$/, 'Q$1');
      setItems((prev) =>
        prev.map((row) => {
          const id = row.id || row['Control ID'];
          if (id !== controlId) return row;
          return {
            ...row,
            OUTPUT: status,
            ...(targetSheetUrl
              ? {
                  ...(q
                    ? {
                        [`TARGET SHEET ${q}`]: targetSheetUrl,
                        [`Target Sheet ${q}`]: targetSheetUrl,
                      }
                    : {}),
                  'TARGET SHEET': targetSheetUrl,
                  'Target Sheet': targetSheetUrl,
                  ...(q
                    ? {
                        'TARGET SHEET QUARTER': q,
                        'Target Sheet Quarter': q,
                      }
                    : {}),
                }
              : {}),
          };
        })
      );
      if (status === 'success') {
        setSuccessPulse(true);
        window.setTimeout(() => setSuccessPulse(false), 520);
      }
      const summaryText = String(summary || '');
      const missingSheet =
        /concern sheet is missing|missing in the specified location|empty|no target|no google sheet|folder is empty|evidence sheets? are missing|restricted|not shared with the assist|critical failure in the audit/i.test(
          summaryText
        );
      const permissionLikely =
        /restricted|not shared|empty|folder is empty|evidence sheets? are missing/i.test(
          summaryText
        );
      showToast(
        status === 'success'
          ? `Checklist Success${summary ? ` — ${summary}` : ''}`
          : missingSheet
            ? permissionLikely
              ? 'Evidence sheet may be Restricted — share it with the Assist Google account, then run again'
              : `The concern sheet is missing in the specified location or drive${
                  summary && !/concern sheet is missing/i.test(summary)
                    ? ` — ${summary}`
                    : ''
                }`
            : `Checklist Failed${summary ? ` — ${summary}` : ''}`,
        status === 'success' ? 'success' : missingSheet ? 'info' : 'warning'
      );
    },
    [showToast]
  );

  const fetchLiveData = useCallback(
    async (isManual = false) => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncState((prev) => (prev === 'ready' && !isManual ? prev : 'loading'));
      setSyncError(null);
      try {
        const res = await fetch('/api/live-data');
        const json = await res.json().catch(() => null);

        if (res.ok && json?.data?.length > 0) {
          // Keep local Assist results (OUTPUT / per-quarter TARGET SHEET) across webhook refreshes.
          setItems((prev) => {
            const priorById = new Map(
              prev.map((row) => [row.id || row['Control ID'], row])
            );
            // Drive Link Qn remapping is applied in `/api/live-data` (server-only).
            return json.data.map((row) => {
              const prior = priorById.get(row.id || row['Control ID']);
              if (!prior) return row;
              const retained = {};
              if (prior.OUTPUT) retained.OUTPUT = prior.OUTPUT;
              for (const q of ['Q1', 'Q2', 'Q3', 'Q4']) {
                const sheet =
                  prior[`TARGET SHEET ${q}`] || prior[`Target Sheet ${q}`];
                if (sheet) {
                  retained[`TARGET SHEET ${q}`] = sheet;
                  retained[`Target Sheet ${q}`] = sheet;
                }
              }
              const generic =
                prior['TARGET SHEET'] || prior['Target Sheet'];
              const taggedQuarter =
                prior['TARGET SHEET QUARTER'] ||
                prior['Target Sheet Quarter'];
              if (generic) {
                retained['TARGET SHEET'] = generic;
                retained['Target Sheet'] = generic;
              }
              if (taggedQuarter) {
                retained['TARGET SHEET QUARTER'] = taggedQuarter;
                retained['Target Sheet Quarter'] = taggedQuarter;
              }
              return { ...row, ...retained };
            });
          });
          setSyncState('ready');
          setLastSyncedAt(new Date());
          setSyncError(null);

          if (isManual) {
            const completed =
              json.completedCount ??
              json.data.filter((it) => it.isCompleted).length;
            const source = json.source || 'unknown';

            if (json.live && source === 'n8n_webhook_production') {
              showToast(
                `Synced ${json.data.length} controls (${completed} with ticket)`,
                'success'
              );
            } else if (
              source === 'cached_snapshot' ||
              source === 'bundled_initial_data'
            ) {
              showToast(
                json.message ||
                  'Webhook unavailable — using offline snapshot',
                'warning'
              );
            } else {
              showToast(
                json.message ||
                  `Synced ${json.data.length} controls from ${source}`,
                json.live ? 'success' : 'warning'
              );
            }
          }
          return;
        }

        const message =
          json?.message ||
          json?.error ||
          (!res.ok
            ? 'Sync failed (no data sources available)'
            : 'No rows returned from sync');
        setSyncState(itemsLengthRef.current ? 'ready' : 'error');
        setSyncError(message);
        if (isManual) {
          showToast(message, res.ok ? 'warning' : 'error');
        } else if (!res.ok) {
          console.warn('[Live Sync] Auto-refresh failed:', message);
        }
      } catch (err) {
        console.warn('Live fetch error:', err.message);
        const message = 'Live endpoint unreachable — keeping current data';
        setSyncState(itemsLengthRef.current ? 'ready' : 'error');
        setSyncError(err.message || message);
        if (isManual) {
          showToast(message, 'error');
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [showToast]
  );

  useEffect(() => {
    fetchLiveData(false);
  }, [fetchLiveData]);

  // Background sync every 30s (header refresh controls replaced by Checklist tab)
  useEffect(() => {
    const timer = setInterval(() => {
      fetchLiveData(false);
    }, 30000);
    return () => clearInterval(timer);
  }, [fetchLiveData]);

  // After Trimble ID login, resume a checklist run that was interrupted by OAuth.
  useEffect(() => {
    if (!items.length) return;
    const pending = takePendingChecklistRun();
    if (!pending?.controlId) return;
    const match = items.find(
      (row) => String(row.id || row['Control ID'] || '') === pending.controlId
    );
    if (!match) return;
    const quarter = pending.quarter || currentCalendarQuarter();
    setAssistMode('checklist');
    setAssistQuarter(quarter);
    setAssistControl(match);
    setAssistOpen(true);
    setAssistRunKey((n) => n + 1);
  }, [items]);

  const { stats, ownerStats } = useMemo(() => {
    const totalControls = items.length;
    const completedControls = items.filter((i) => i.isCompleted).length;
    const pendingControls = totalControls - completedControls;
    const completionPercentage =
      totalControls > 0
        ? Number(((completedControls / totalControls) * 100).toFixed(1))
        : 0;

    const ownersMap = {};
    items.forEach((item) => {
      const rawOwner = item['Control Owner'] || 'Unassigned';
      const cleanOwner = rawOwner.replace(/\u200b/g, '').trim();

      if (!ownersMap[cleanOwner]) {
        ownersMap[cleanOwner] = {
          name: cleanOwner,
          totalControls: 0,
          completedControlsCount: 0,
          pendingControlsCount: 0,
          apps: new Set(),
          controls: [],
        };
      }

      ownersMap[cleanOwner].totalControls += 1;
      if (item.isCompleted) {
        ownersMap[cleanOwner].completedControlsCount += 1;
      } else {
        ownersMap[cleanOwner].pendingControlsCount += 1;
      }

      if (item['Application Name']) {
        ownersMap[cleanOwner].apps.add(
          item['Application Name'].replace(/\u200b/g, '').trim()
        );
      }
      ownersMap[cleanOwner].controls.push(item);
    });

    const ownerList = Object.values(ownersMap).map((o) => ({
      ...o,
      apps: Array.from(o.apps),
      completionPercentage:
        o.totalControls > 0
          ? Number(((o.completedControlsCount / o.totalControls) * 100).toFixed(1))
          : 0,
    }));

    const completedOwnersList = ownerList
      .filter((o) => o.completedControlsCount > 0)
      .sort(
        (a, b) =>
          b.completedControlsCount - a.completedControlsCount ||
          a.name.localeCompare(b.name)
      );

    const pendingOwnersList = ownerList
      .filter((o) => o.pendingControlsCount > 0)
      .sort(
        (a, b) =>
          b.pendingControlsCount - a.pendingControlsCount ||
          a.name.localeCompare(b.name)
      );

    const criticalPending = items
      .filter((i) => !i.isCompleted)
      .slice(0, 5)
      .map((i) => ({
        id: i.id || i['Control ID'],
        controlId: i['Control ID'],
        owner: i['Control Owner'],
        app: i['Application Name'],
        item: i,
      }));

    return {
      stats: {
        totalControls,
        completedControls,
        pendingControls,
        completionPercentage,
        totalOwners: ownerList.length,
        completedOwnersCount: completedOwnersList.length,
        pendingOwnersCount: pendingOwnersList.length,
        criticalPending,
      },
      ownerStats: ownerList,
    };
  }, [items]);

  const showSkeleton = !isUiPreview && items.length === 0 && syncState === 'loading';
  const showSyncError =
    !isUiPreview && items.length === 0 && syncState === 'error';
  const reduceMotion = useReducedMotion();

  const sendIncompleteMail = useCallback(
    async (payload) => {
      try {
        const res = await fetch('/api/send-incomplete-mail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          showToast(
            json.message || json.error || 'Failed to send reminder email',
            'error'
          );
          return;
        }
        const kind =
          payload.mailType === 'follow_up'
            ? 'Follow-up'
            : payload.mailType === 'draft'
              ? 'Draft'
              : 'Reminder';
        showToast(
          json.message ||
            `${kind} mail queued for ${payload.ownerName} (${payload.incompleteCount} controls)`,
          'success'
        );
      } catch (err) {
        showToast(err.message || 'Failed to reach mail workflow', 'error');
      }
    },
    [showToast]
  );

  // Shared with every screen via useOutletContext() (src/routes/).
  const screenContext = {
    items,
    stats,
    ownerStats,
    showToast,
    onSelectControl: setSelectedControl,
    onRunChecklist: handleRunChecklist,
    onSendIncompleteMail: sendIncompleteMail,
    onChecklistResult: handleChecklistResult,
  };

  const syncLabel =
    syncState === 'loading'
      ? 'Syncing…'
      : syncState === 'error'
        ? syncError || 'Sync failed'
        : lastSyncedAt
          ? `Synced ${lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : 'Waiting for sheet';

  // The shell owns <main> and the capped column; this is only the page body.
  return (
    <div
      className={`flex min-w-0 flex-col gap-5${successPulse ? ' success-pulse-host' : ''}`}
    >
      {successPulse ? (
        <span className="success-pulse success-pulse--global" aria-hidden="true" />
      ) : null}

      <div
        className="flex min-w-0 items-center justify-end gap-2"
        role="status"
        aria-live="polite"
      >
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          label={syncLabel}
          customClass={
            syncState === 'error'
              ? 'text-[var(--modus-wc-color-error)]'
              : 'text-[var(--modus-wc-color-base-content-low-contrast)]'
          }
        />
        <span className={syncState === 'error' ? 'inline-flex' : 'hidden'}>
          <ModusWcButton
            color="tertiary"
            variant="outlined"
            size="sm"
            aria-label="Retry sheet sync"
            onButtonClick={() => fetchLiveData(true)}
          >
            <span>Retry</span>
          </ModusWcButton>
        </span>
      </div>

      {showSkeleton ? (
        <SurfaceSkeleton />
      ) : showSyncError ? (
        <div className="surface-error" role="alert">
          <ModusWcEmptyState
            variant="error"
            illustration="error_404"
            heading="Control sheet unavailable"
            subtitle={syncError || 'Could not load live controls. Check your connection and try again.'}
            actionLabel="Retry sync"
            onActionClick={() => fetchLiveData(true)}
          />
        </div>
      ) : (
        <>
          {!isChecklistRoute ? (
            <HeroProgress stats={stats} onSelectControl={setSelectedControl} />
          ) : null}

          <motion.div
            key={location.pathname}
            className="tab-panel"
            {...fadeUp(reduceMotion, 10)}
            transition={{ duration: duration.ui, ease: easeBrand }}
          >
            <Outlet context={screenContext} />
          </motion.div>
        </>
      )}

      <DetailModal
        control={selectedControl}
        onClose={() => setSelectedControl(null)}
        onRunChecklist={(control) => {
          setSelectedControl(null);
          handleRunChecklist(control);
        }}
      />

      <AssistPanel
        open={assistOpen || isChecklistRoute}
        mandatoryOpen={isChecklistRoute}
        mode={assistMode}
        control={assistControl}
        controls={items}
        initialQuarter={assistQuarter}
        autoStart={assistMode === 'checklist'}
        autoStartKey={assistRunKey}
        onClose={handleAssistClose}
        onChecklistResult={handleChecklistResult}
      />

      <AssistFab
        open={assistOpen || isChecklistRoute}
        onOpen={handleAssistFabOpen}
      />

      <ModusWcToast position="bottom-end" delay={3500}>
        {toasts.map((t) => {
          const meta = TOAST_META[t.type] || TOAST_META.info;
          return (
            <ModusWcAlert
              key={t.id}
              variant={meta.variant}
              alertTitle={meta.title}
              alertDescription={t.message}
              role="status"
            />
          );
        })}
      </ModusWcToast>

      <footer className="app-footer">
        <div className="footer-content">
          <div>
            <strong>Control sheet dashboard</strong>
            {' · '}
            Ticket verification and control completion tracking
          </div>
        </div>
      </footer>
    </div>
  );
}