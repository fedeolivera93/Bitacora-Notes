/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  deleteUser,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  browserPopupRedirectResolver,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  BitacoraState,
  ContextItem,
  TaskItem,
  PageItem,
  TrashItem,
  SlotType,
  PendingSyncData,
  getPendingKey,
  PALETTE,
  LS_KEY,
  dstr,
  uid,
  seed,
  normalize,
  isAdminUser,
  ADMIN_EMAIL,
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { SessionExpiredModal } from './components/SessionExpiredModal';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { AddTaskForm } from './components/AddTaskForm';
import { TaskRow } from './components/TaskRow';
import { SearchView } from './components/SearchView';
import { TrashView } from './components/TrashView';
import { PageEditorModal } from './components/PageEditorModal';
import { PageCard } from './components/PageCard';
import { Stamp } from './components/Stamp';
import { ConfirmationModal } from './components/ConfirmationModal';
import { PrivacyModal } from './components/PrivacyModal';
import { SettingsModal } from './components/SettingsModal';
import { GuidedTour } from './components/GuidedTour';
import { SupportModal } from './components/SupportModal';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ChevronDown, ChevronRight, Plus, PencilLine, Trash2, FileText } from 'lucide-react';

interface ToastInfo {
  id: string;
  msg: string;
  action?: {
    label: string;
    fn: () => void;
  };
}

const RETRY_BACKOFF_MS = [5000, 15000, 60000];

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      const mode = localStorage.getItem('bitacora.auth.mode') || sessionStorage.getItem('bitacora.mode');
      return mode === 'trial' || mode === 'guest';
    } catch (_) {
      return false;
    }
  });
  const [sessionExpired, setSessionExpired] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  // App state
  const [state, setState] = useState<BitacoraState>(() => seed());
  const [currentView, setCurrentView] = useState<string>('today');
  const [prevView, setPrevView] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    man: true,
    des: true,
  });
  const [lastAddedTaskId, setLastAddedTaskId] = useState<string | null>(null);

  // Modals & Stamp
  const [showStamp, setShowStamp] = useState(false);
  const [stampDate, setStampDate] = useState('');
  const [toasts, setToasts] = useState<ToastInfo[]>([]);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveCountdown, setSaveCountdown] = useState<number | null>(null);

  // Modals
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [showImportLocalModal, setShowImportLocalModal] = useState(false);
  const [pendingLocalState, setPendingLocalState] = useState<BitacoraState | null>(null);

  // Privacy Modal
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [privacyRequiresAck, setPrivacyRequiresAck] = useState(false);

  // Settings modal, support modal, guided tour & preferences
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showGuidedTour, setShowGuidedTour] = useState(false);
  const pendingAutoTourRef = useRef<boolean>(false);
  const tourReturnViewRef = useRef<string | null>(null);
  const syncedStatsUidRef = useRef<string | null>(null);

  const getTourKey = useCallback((uidOrGuest: string) => `bitacora.tour.v1.${uidOrGuest}`, []);
  const hasSeenTour = useCallback(
    (uidOrGuest: string) => {
      try {
        return localStorage.getItem(getTourKey(uidOrGuest)) === 'done';
      } catch (_) {
        return false;
      }
    },
    [getTourKey]
  );
  const markTourSeen = useCallback(
    (uidOrGuest: string) => {
      try {
        localStorage.setItem(getTourKey(uidOrGuest), 'done');
      } catch (_) {}
    },
    [getTourKey]
  );
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bitacora.pref.confirm_delete') === 'true';
    } catch (_) {
      return false;
    }
  });
  const [taskToDelete, setTaskToDelete] = useState<TaskItem | null>(null);
  const [pageToDelete, setPageToDelete] = useState<PageItem | null>(null);

  const handleToggleConfirmDeleteTask = () => {
    setConfirmDeleteTask((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('bitacora.pref.confirm_delete', String(next));
      } catch (_) {}
      return next;
    });
  };

  // Conflict resolution modal
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [conflictCloudState, setConflictCloudState] = useState<BitacoraState | null>(null);
  const [conflictPendingState, setConflictPendingState] = useState<BitacoraState | null>(null);

  // Context group creation in Context View
  const [isAddingGroup, setIsAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');

  // Groups expansion state (collapsed by default)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [groupQuickInputs, setGroupQuickInputs] = useState<Record<string, string>>({});

  // Drag and drop tracking
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const draggingTaskIdRef = useRef<string | null>(null);

  // Pages modal & selection
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [isPageModalOpen, setIsPageModalOpen] = useState(false);

  const importFileInputRef = useRef<HTMLInputElement>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef<number>(0);

  const stateRef = useRef<BitacoraState>(state);
  stateRef.current = state;

  const hasEverLoggedInRef = useRef<boolean>(false);
  const lastSyncedAtRef = useRef<number>(Date.now());
  const hasUnsavedChangesRef = useRef<boolean>(false);
  const currentUidRef = useRef<string | null>(null);

  // Toast helper
  const addToast = useCallback((msg: string, action?: { label: string; fn: () => void }) => {
    const id = uid();
    setToasts((prev) => [...prev, { id, msg, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 6000 : 3500);
  }, []);

  // Alert before closing / reloading if there are unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChangesRef.current) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Rollover logic: "Mañana" -> "Hoy", "Hoy" -> "Stale", auto-archive completed > 3 days, and purge trash > 15 days
  const checkRollover = useCallback(
    (st: BitacoraState): { state: BitacoraState; count: number } => {
      const today = dstr();
      if (st.day === today) {
        const normalized = normalize(st);
        return { state: normalized, count: 0 };
      }
      let count = 0;
      const newTasks = st.tasks.map((t) => {
        if (t.done) return t;
        if (t.slot === 'manana') {
          count++;
          return { ...t, slot: 'hoy' as SlotType, stale: true };
        }
        if (t.slot === 'hoy') {
          count++;
          return { ...t, stale: true };
        }
        return t;
      });
      const normalized = normalize({ ...st, day: today, tasks: newTasks });
      return {
        state: normalized,
        count,
      };
    },
    []
  );

  // Firestore write with deep sanitization and 20-second timeout
  const writeToFirestoreWithTimeout = useCallback(
    async (targetUid: string, stateToSave: BitacoraState): Promise<void> => {
      // Deep sanitize via JSON serialization to ensure zero undefined fields exist anywhere
      const cleanState = JSON.parse(JSON.stringify(stateToSave));
      const payload = {
        ...cleanState,
        updatedAt: Date.now(),
      };

      const writePromise = setDoc(doc(db, 'users', targetUid), payload);
      let timer: ReturnType<typeof setTimeout>;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error('TIMEOUT_20S');
          (timeoutErr as any).code = 'timeout';
          reject(timeoutErr);
        }, 20000);
      });

      try {
        await Promise.race([writePromise, timeoutPromise]);
      } finally {
        clearTimeout(timer!);
      }
    },
    []
  );

  // Privacy-preserving activity summary sync (zero PII / zero note text)
  const syncUserStats = useCallback(async (targetUid: string, st: BitacoraState) => {
    const activeAuth = auth.currentUser;
    if (!activeAuth || activeAuth.uid !== targetUid || !activeAuth.emailVerified) {
      return;
    }

    const tasksCount = Math.min(10000, Math.max(0, st.tasks.length));
    const completedCount = Math.min(10000, Math.max(0, st.tasks.filter((t) => t.done).length));
    const contextsCount = Math.min(200, Math.max(0, st.ctx.length));
    const pagesCount = Math.min(5000, Math.max(0, (st.pages || []).length));

    const statsRef = doc(db, 'user_stats', targetUid);
    try {
      if (syncedStatsUidRef.current !== targetUid) {
        const snap = await getDoc(statsRef);
        if (!snap.exists()) {
          await setDoc(statsRef, {
            uid: targetUid,
            tasksCount,
            completedCount,
            contextsCount,
            pagesCount,
            createdAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
          });
          syncedStatsUidRef.current = targetUid;
          return;
        }
        syncedStatsUidRef.current = targetUid;
      }

      await updateDoc(statsRef, {
        tasksCount,
        completedCount,
        contextsCount,
        pagesCount,
        lastActiveAt: serverTimestamp(),
      });
    } catch (err: any) {
      if (err?.code === 'not-found') {
        try {
          await setDoc(statsRef, {
            uid: targetUid,
            tasksCount,
            completedCount,
            contextsCount,
            pagesCount,
            createdAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
          });
          syncedStatsUidRef.current = targetUid;
          return;
        } catch (createErr) {
          handleFirestoreError(createErr, OperationType.CREATE, `user_stats/${targetUid}`);
        }
      } else {
        handleFirestoreError(err, OperationType.WRITE, `user_stats/${targetUid}`);
      }
    }
  }, []);

  // Schedule auto-retry with exponential backoff [5s, 15s, 60s]
  const scheduleRetry = useCallback(() => {
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
    }
    const delay =
      RETRY_BACKOFF_MS[
        Math.min(retryCountRef.current, RETRY_BACKOFF_MS.length - 1)
      ];
    retryCountRef.current++;

    retryTimeoutRef.current = setTimeout(() => {
      if (hasUnsavedChangesRef.current && currentUidRef.current) {
        executeCloudSave(currentUidRef.current, stateRef.current);
      }
    }, delay);
  }, []);

  // Direct cloud save execution
  const executeCloudSave = useCallback(
    async (targetUid: string, stateToSave: BitacoraState) => {
      if (!auth.currentUser) {
        try {
          await auth.authStateReady();
        } catch (_) {}
      }

      if (!auth.currentUser || auth.currentUser.uid !== targetUid) {
        console.error(
          '[Save Error Code]: unauthenticated - No active matching user session'
        );
        setSaveStatus('error');
        scheduleRetry();
        return;
      }

      setSaveStatus('saving');

      // Proactively ensure auth token is fresh before the network request
      try {
        await auth.currentUser.getIdToken(false);
      } catch (tokErr) {
        console.warn('[Token Check Warning]:', tokErr);
      }

      // Ensure pending copy exists in localStorage before the network call
      try {
        const pendingData: PendingSyncData = {
          state: stateToSave,
          lastSyncedAt: lastSyncedAtRef.current,
        };
        localStorage.setItem(getPendingKey(targetUid), JSON.stringify(pendingData));
      } catch (err: any) {
        console.error(
          '[LocalStorage Error Code]:',
          err?.code || err?.name || 'unknown',
          err
        );
      }

      try {
        await writeToFirestoreWithTimeout(targetUid, stateToSave);

        // Success: clear pending copy and reset errors
        localStorage.removeItem(getPendingKey(targetUid));
        try {
          localStorage.setItem(`bitacora.cache.${targetUid}`, JSON.stringify(stateToSave));
        } catch (_) {}
        lastSyncedAtRef.current = Date.now();
        hasUnsavedChangesRef.current = false;
        retryCountRef.current = 0;
        setSaveStatus('saved');
        setSaveCountdown(null);
        if (retryTimeoutRef.current) {
          clearTimeout(retryTimeoutRef.current);
          retryTimeoutRef.current = null;
        }
        syncUserStats(targetUid, stateToSave);
      } catch (err: any) {
        const errCode = err?.code || err?.name || err?.message || 'UNKNOWN';
        console.error(
          `[Firestore Error Code: ${errCode}] during save to users/${targetUid}:`,
          err
        );
        handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);

        setSaveStatus('error');
        setSaveCountdown(null);
        hasUnsavedChangesRef.current = true;
        scheduleRetry();
      }
    },
    [writeToFirestoreWithTimeout, scheduleRetry, syncUserStats]
  );

  // Trigger Save (debounced with live 3s countdown)
  const triggerSave = useCallback(
    (newState: BitacoraState, immediateLocal = false) => {
      setState(newState);

      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }

      if (user) {
        hasUnsavedChangesRef.current = true;
        setSaveStatus('saving');
        setSaveCountdown(3);

        let remaining = 3;
        countdownIntervalRef.current = setInterval(() => {
          remaining -= 1;
          if (remaining > 0) {
            setSaveCountdown(remaining);
          } else {
            if (countdownIntervalRef.current) {
              clearInterval(countdownIntervalRef.current);
              countdownIntervalRef.current = null;
            }
          }
        }, 1000);

        // Immediately update pending changes in localStorage so power cut / tab close won't lose them
        try {
          const pendingData: PendingSyncData = {
            state: newState,
            lastSyncedAt: lastSyncedAtRef.current,
          };
          localStorage.setItem(getPendingKey(user.uid), JSON.stringify(pendingData));
        } catch (e: any) {
          console.error('[LocalStorage Save Pending Error]:', e?.code || e);
        }

        saveTimeoutRef.current = setTimeout(() => {
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          executeCloudSave(user.uid, newState);
        }, 3000);
      } else {
        // Local mode
        const delay = immediateLocal ? 0 : 150;
        saveTimeoutRef.current = setTimeout(() => {
          try {
            localStorage.setItem(LS_KEY, JSON.stringify(newState));
            setSaveStatus('saved');
            setSaveCountdown(null);
          } catch (e: any) {
            console.error('[LocalStorage Error Code]:', e?.code || e);
            addToast('No se pudo guardar localmente (¿almacenamiento lleno?)');
          }
        }, delay);
      }
    },
    [user, executeCloudSave, addToast]
  );

  // Retry save manually
  const handleManualRetrySave = useCallback(() => {
    if (user) {
      retryCountRef.current = 0;
      executeCloudSave(user.uid, stateRef.current);
    }
  }, [user, executeCloudSave]);

  // Check if all today tasks are completed
  const checkCompletionStamp = useCallback(
    (st: BitacoraState) => {
      const today = dstr();
      const pendingHoy = st.tasks.some((t) => !t.done && t.slot === 'hoy');
      if (!pendingHoy && (st.log[today] || 0) > 0 && st.stamp !== today) {
        const nextState = { ...st, stamp: today };
        triggerSave(nextState);
        setStampDate(today);
        setShowStamp(true);
        setTimeout(() => setShowStamp(false), 3400);
      }
    },
    [triggerSave]
  );

  // Proactive session heartbeat & auto token refresher (guarantees session never expires after 20 mins)
  useEffect(() => {
    const refreshToken = async () => {
      if (auth.currentUser) {
        try {
          await auth.currentUser.getIdToken(true);
        } catch (err: any) {
          console.warn('[Auth Heartbeat] Token refresh attempt:', err?.code || err);
        }
      }
    };

    // Heartbeat every 10 minutes (prevents the default 60-minute token expiration)
    const interval = setInterval(refreshToken, 10 * 60 * 1000);

    const handleOnline = () => {
      refreshToken();
      if (hasUnsavedChangesRef.current && currentUidRef.current) {
        retryCountRef.current = 0;
        executeCloudSave(currentUidRef.current, stateRef.current);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshToken();
        if (hasUnsavedChangesRef.current && currentUidRef.current) {
          retryCountRef.current = 0;
          executeCloudSave(currentUidRef.current, stateRef.current);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [executeCloudSave]);

  // Download entire current state as JSON backup
  const handleDownloadCurrentStateJson = useCallback(() => {
    try {
      const blob = new Blob([JSON.stringify(stateRef.current, null, 2)], {
        type: 'application/json',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const [y, m, d] = dstr().split('-');
      a.download = `bitacora-respaldo-${d}${m}${y}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
      addToast('Copia de seguridad descargada');
    } catch (err: any) {
      console.error('[Export Error Code]:', err?.code || err);
      addToast('No se pudo descargar la copia local');
    }
  }, [addToast]);

  // Download pending copy as JSON
  const downloadPendingJson = useCallback(() => {
    if (!conflictPendingState) return;
    try {
      const blob = new Blob([JSON.stringify(conflictPendingState, null, 2)], {
        type: 'application/json',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const [y, m, d] = dstr().split('-');
      a.download = `bitacora-pendiente-${d}${m}${y}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
      addToast('Copia local pendiente descargada');
    } catch (err: any) {
      console.error('[Export Error Code]:', err?.code || err);
      addToast('No se pudo descargar la copia local');
    }
  }, [conflictPendingState, addToast]);

  // Auth observer: Centralized onAuthStateChanged listener
  useEffect(() => {
    let isCancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (isCancelled) return;

      if (currentUser) {
        setUser(currentUser);
        setIsGuest(false);
        setSessionExpired(false);
        currentUidRef.current = currentUser.uid;
        hasEverLoggedInRef.current = true;

        try {
          localStorage.setItem('bitacora.auth.mode', 'google');
          localStorage.setItem('bitacora.auth.method', 'google');
          localStorage.setItem('bitacora.auth.uid', currentUser.uid);
          localStorage.removeItem('bitacora.mode');
          sessionStorage.removeItem('bitacora.mode');
        } catch (_) {}

        try {
          // Read directly from Firestore
          let userDocSnap;
          try {
            userDocSnap = await getDoc(doc(db, 'users', currentUser.uid));
          } catch (err: any) {
            console.error(
              '[Firestore Fetch Error Code]:',
              err?.code || err?.name || 'unknown',
              err
            );
            handleFirestoreError(
              err,
              OperationType.GET,
              `users/${currentUser.uid}`
            );
            // In case of transient network glitch, restore from local cache
            try {
              const cached = localStorage.getItem(`bitacora.cache.${currentUser.uid}`);
              if (cached) {
                const parsedCached = normalize(JSON.parse(cached));
                setState(parsedCached);
              }
            } catch (_) {}
            if (!isCancelled) {
              setIsAuthChecking(false);
            }
            return;
          }

          // Check if there are pending unconfirmed changes strictly for THIS user
          let pendingForThisUser: PendingSyncData | null = null;
          try {
            const rawPending = localStorage.getItem(getPendingKey(currentUser.uid));
            if (rawPending) {
              pendingForThisUser = JSON.parse(rawPending);
            }
          } catch (e: any) {
            console.error('[Pending Read Error Code]:', e?.code || e);
          }

          if (userDocSnap?.exists()) {
            const cloudState = normalize(userDocSnap.data());
            const cloudUpdatedAt = cloudState.updatedAt || 0;

            // Cache cloud state locally
            try {
              localStorage.setItem(`bitacora.cache.${currentUser.uid}`, JSON.stringify(cloudState));
            } catch (_) {}

            if (pendingForThisUser?.state) {
              const pendingState = normalize(pendingForThisUser.state);
              const lastSyncedAt = pendingForThisUser.lastSyncedAt || 0;

              // Compare timestamps
              if (cloudUpdatedAt <= lastSyncedAt) {
                // Cloud has not changed elsewhere; upload pending state to Firestore
                const { state: rolled } = checkRollover(pendingState);
                setState(rolled);
                lastSyncedAtRef.current = cloudUpdatedAt;
                hasUnsavedChangesRef.current = true;
                executeCloudSave(currentUser.uid, rolled);
                addToast('Se han sincronizado tus cambios pendientes con la nube.');
              } else {
                // Conflict! Cloud was modified elsewhere
                setConflictCloudState(cloudState);
                setConflictPendingState(pendingState);
                setShowConflictModal(true);
                setState(cloudState);
              }
            } else {
              // Normal load directly from Firestore
              const { state: rolled } = checkRollover(cloudState);
              setState(rolled);
              lastSyncedAtRef.current = cloudUpdatedAt;
              hasUnsavedChangesRef.current = false;
              setSaveStatus('saved');
              syncUserStats(currentUser.uid, rolled);
            }

            // Check if user has already accepted privacy on this device
            const privacyKey = `bitacora.privacy.v1.${currentUser.uid}`;
            const isPrivacyAccepted = localStorage.getItem(privacyKey) === 'accepted';
            let localDataNeedsImport = false;

            // Check if there are separate guest data in localStorage to optionally import
            let localRaw: string | null = null;
            try {
              localRaw = localStorage.getItem(LS_KEY);
            } catch (_) {}
            if (localRaw) {
              try {
                const parsedLocal = normalize(JSON.parse(localRaw));
                if (parsedLocal.tasks.length > 0 || parsedLocal.notes.length > 0) {
                  setPendingLocalState(parsedLocal);
                  localDataNeedsImport = true;
                }
              } catch (_) {}
            }

            if (!isPrivacyAccepted) {
              setPrivacyRequiresAck(true);
              setShowPrivacyModal(true);
            } else if (localDataNeedsImport) {
              setShowImportLocalModal(true);
            }
          } else {
            // New user document in Firestore - write directly to Firestore!
            let initialState: BitacoraState;
            if (pendingForThisUser?.state) {
              initialState = normalize(pendingForThisUser.state);
            } else {
              let localRaw: string | null = null;
              try {
                localRaw = localStorage.getItem(LS_KEY);
              } catch (_) {}
              if (localRaw) {
                try {
                  initialState = normalize(JSON.parse(localRaw));
                } catch (_) {
                  initialState = seed();
                }
              } else {
                initialState = seed();
              }
            }

            const { state: rolled } = checkRollover(initialState);
            setState(rolled);
            hasUnsavedChangesRef.current = true;
            executeCloudSave(currentUser.uid, rolled);

            const privacyKey = `bitacora.privacy.v1.${currentUser.uid}`;
            const isPrivacyAccepted = localStorage.getItem(privacyKey) === 'accepted';
            const needsTour = !hasSeenTour(currentUser.uid);
            if (!isPrivacyAccepted) {
              if (needsTour) {
                pendingAutoTourRef.current = true;
              }
              setPrivacyRequiresAck(true);
              setShowPrivacyModal(true);
            } else if (needsTour) {
              setTimeout(() => {
                tourReturnViewRef.current = 'today';
                setCurrentView('today');
                setShowGuidedTour(true);
              }, 450);
            } else {
              setTimeout(() => {
                addToast(
                  '¡Te damos la bienvenida a Bitácora! Empieza añadiendo tus tareas y notas.'
                );
              }, 600);
            }
          }
        } catch (err: any) {
          console.error(
            '[Auth Setup Error Code]:',
            err?.code || err?.name || 'unknown',
            err
          );
        }
      } else {
        // User is NULL after auth resolution
        const savedAuthMode = localStorage.getItem('bitacora.auth.mode');
        const savedAuthUid = localStorage.getItem('bitacora.auth.uid');

        if (savedAuthMode === 'google' && savedAuthUid && hasEverLoggedInRef.current) {
          // Do not abruptly unmount the app or wipe state!
          auth.authStateReady().then(() => {
            if (auth.currentUser) {
              setUser(auth.currentUser);
              setSessionExpired(false);
            } else {
              setSessionExpired(true);
            }
          });
        } else if (savedAuthMode === 'guest' || savedAuthMode === 'trial') {
          setIsGuest(true);
          setUser(null);
          currentUidRef.current = null;
          setSessionExpired(false);
          try {
            const raw = localStorage.getItem(LS_KEY);
            if (raw) {
              setState(normalize(JSON.parse(raw)));
            }
          } catch (_) {}
        } else {
          setUser(null);
          currentUidRef.current = null;
          setIsGuest(false);
          setSessionExpired(false);
        }
      }

      if (!isCancelled) {
        setIsAuthChecking(false);
      }
    });

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [addToast, checkRollover, executeCloudSave]);

  // Midnight interval check
  useEffect(() => {
    const timer = setInterval(() => {
      const today = dstr();
      if (today !== stateRef.current.day) {
        const { state: updated, count } = checkRollover(stateRef.current);
        triggerSave(updated, true);
        if (count > 0) {
          addToast(
            `Un nuevo día: lo de «Mañana» pasó a «Hoy» · ${count} ${
              count === 1 ? 'tarea quedó marcada' : 'tareas quedaron marcadas'
            } «DE AYER»`
          );
        }
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [checkRollover, triggerSave, addToast]);

  // Google sign in handler
  const handleGoogleLogin = async () => {
    setAuthError(null);
    setIsAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      if (cred?.user) {
        setUser(cred.user);
        setIsGuest(false);
        setSessionExpired(false);
        hasEverLoggedInRef.current = true;
        currentUidRef.current = cred.user.uid;
        try {
          localStorage.setItem('bitacora.auth.mode', 'google');
          localStorage.setItem('bitacora.auth.method', 'google');
          localStorage.setItem('bitacora.auth.uid', cred.user.uid);
          localStorage.removeItem('bitacora.mode');
          sessionStorage.removeItem('bitacora.mode');
        } catch (_) {}
        if (hasUnsavedChangesRef.current) {
          executeCloudSave(cred.user.uid, stateRef.current);
          addToast('¡Sesión restaurada! Tus cambios se sincronizaron con la nube.');
        }
      }
    } catch (err: any) {
      console.error(
        '[Google Login Error Code]:',
        err?.code || err?.name || 'unknown',
        err
      );
      if (err.code !== 'auth/popup-closed-by-user') {
        setAuthError('No se pudo iniciar sesión con Google. Inténtalo de nuevo.');
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Continue as guest
  const handleContinueGuest = () => {
    localStorage.setItem('bitacora.auth.mode', 'guest');
    sessionStorage.setItem('bitacora.mode', 'trial');
    localStorage.removeItem('bitacora.auth.method');
    localStorage.removeItem('bitacora.auth.uid');
    setIsGuest(true);
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(LS_KEY);
    } catch (_) {
      /* noop */
    }
    if (raw) {
      try {
        const loaded = normalize(JSON.parse(raw));
        setState(loaded);
      } catch (_) {
        const s = seed();
        setState(s);
        localStorage.setItem(LS_KEY, JSON.stringify(s));
      }
    } else {
      const s = seed();
      setState(s);
      localStorage.setItem(LS_KEY, JSON.stringify(s));
      if (!hasSeenTour('guest')) {
        setTimeout(() => {
          tourReturnViewRef.current = 'today';
          setCurrentView('today');
          setShowGuidedTour(true);
        }, 400);
      } else {
        setTimeout(() => {
          addToast(
            '¡Te damos la bienvenida a Bitácora! Empieza añadiendo tus tareas y notas.'
          );
        }, 500);
      }
    }
  };

  // Logout handler
  const handleLogout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setIsGuest(false);
      setSessionExpired(false);
      setShowSupportModal(false);
      if (currentView === 'admin') {
        setCurrentView('today');
      }
      syncedStatsUidRef.current = null;
      hasEverLoggedInRef.current = false;
      currentUidRef.current = null;
      localStorage.removeItem('bitacora.auth.mode');
      localStorage.removeItem('bitacora.mode');
      sessionStorage.removeItem('bitacora.mode');
      localStorage.removeItem('bitacora.auth.method');
      localStorage.removeItem('bitacora.auth.uid');
      addToast('Sesión cerrada');
    } catch (err: any) {
      console.error(
        '[Logout Error Code]:',
        err?.code || err?.name || 'unknown',
        err
      );
    }
  };

  // Delete account & data
  const handleDeleteAccount = async () => {
    if (!user) return;
    try {
      try {
        await deleteDoc(doc(db, 'users', user.uid));
      } catch (err: any) {
        console.error(
          '[Delete Doc Error Code]:',
          err?.code || err?.name || 'unknown',
          err
        );
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}`);
      }

      try {
        await deleteDoc(doc(db, 'user_stats', user.uid));
      } catch (_) {}

      await deleteUser(user);

      localStorage.removeItem('bitacora.auth.mode');
      localStorage.removeItem(getPendingKey(user.uid));
      localStorage.removeItem(`bitacora.privacy.v1.${user.uid}`);
      localStorage.removeItem(getTourKey(user.uid));
      localStorage.removeItem(LS_KEY);
      localStorage.removeItem('bitacora.mode');
      localStorage.removeItem('bitacora.auth.method');
      localStorage.removeItem('bitacora.auth.uid');
      setUser(null);
      setIsGuest(false);
      setSessionExpired(false);
      hasEverLoggedInRef.current = false;
      currentUidRef.current = null;
      setShowDeleteAccountModal(false);
      setState(seed());
      addToast('Tu cuenta y tus datos han sido eliminados.');
    } catch (err: any) {
      console.error(
        '[Delete User Error Code]:',
        err?.code || err?.name || 'unknown',
        err
      );
      if (err.code === 'auth/requires-recent-login') {
        addToast('Por seguridad, vuelve a iniciar sesión antes de eliminar tu cuenta.');
      } else {
        addToast('No se pudo eliminar la cuenta. Inténtalo de nuevo.');
      }
      setShowDeleteAccountModal(false);
    }
  };

  // Privacy modal actions
  const handleAcceptPrivacy = () => {
    if (user) {
      localStorage.setItem(`bitacora.privacy.v1.${user.uid}`, 'accepted');
    }
    setShowPrivacyModal(false);
    setPrivacyRequiresAck(false);

    // If there were local guest data waiting to be imported, show import dialog now
    if (
      pendingLocalState &&
      (pendingLocalState.tasks.length > 0 || pendingLocalState.notes.length > 0)
    ) {
      setShowImportLocalModal(true);
    } else if (pendingAutoTourRef.current) {
      pendingAutoTourRef.current = false;
      setTimeout(() => {
        tourReturnViewRef.current = 'today';
        setCurrentView('today');
        setShowGuidedTour(true);
      }, 280);
    }
  };

  const handleStartGuidedTour = useCallback(() => {
    tourReturnViewRef.current = currentView === 'search' ? 'today' : currentView;
    setCurrentView('today');
    setSearchQuery('');
    setShowGuidedTour(true);
  }, [currentView]);

  const handleCloseGuidedTour = useCallback(() => {
    setShowGuidedTour(false);
    pendingAutoTourRef.current = false;
    markTourSeen(user ? user.uid : 'guest');
    const ret = tourReturnViewRef.current;
    tourReturnViewRef.current = null;
    if (ret && (ret === 'today' || ret === 'trash' || stateRef.current.ctx.some((c) => c.id === ret))) {
      setCurrentView(ret);
    } else {
      setCurrentView('today');
    }
  }, [markTourSeen, user]);

  // Import local data to cloud account modal actions
  const handleConfirmImportLocal = () => {
    if (pendingLocalState && user) {
      triggerSave(pendingLocalState);
      localStorage.removeItem(LS_KEY);
      addToast('Datos locales importados con éxito a tu cuenta en la nube.');
    }
    setShowImportLocalModal(false);
    setPendingLocalState(null);
    if (pendingAutoTourRef.current) {
      pendingAutoTourRef.current = false;
      setTimeout(() => {
        tourReturnViewRef.current = 'today';
        setCurrentView('today');
        setShowGuidedTour(true);
      }, 280);
    }
  };

  const handleDeclineImportLocal = () => {
    setShowImportLocalModal(false);
    setPendingLocalState(null);
    addToast('Conservando los datos existentes en la nube.');
    if (pendingAutoTourRef.current) {
      pendingAutoTourRef.current = false;
      setTimeout(() => {
        tourReturnViewRef.current = 'today';
        setCurrentView('today');
        setShowGuidedTour(true);
      }, 280);
    }
  };

  // Conflict modal actions
  const handleResolveConflictLocal = () => {
    if (conflictPendingState && user) {
      triggerSave(conflictPendingState);
      localStorage.removeItem(getPendingKey(user.uid));
      addToast('Se aplicó la versión de este navegador a la nube.');
    }
    setShowConflictModal(false);
    setConflictPendingState(null);
    setConflictCloudState(null);
  };

  const handleResolveConflictCloud = () => {
    if (conflictCloudState && user) {
      setState(conflictCloudState);
      localStorage.removeItem(getPendingKey(user.uid));
      hasUnsavedChangesRef.current = false;
      setSaveStatus('saved');
      addToast('Se conservó la versión de la nube.');
    }
    setShowConflictModal(false);
    setConflictPendingState(null);
    setConflictCloudState(null);
  };

  // View navigation
  const handleSelectView = (view: string) => {
    if (view !== currentView) {
      if (currentView !== 'search') {
        setPrevView(currentView);
      }
      setCurrentView(view);
      setSearchQuery('');
    }
  };

  // Search input change
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (query.trim().length > 0) {
      if (currentView !== 'search') {
        setPrevView(currentView);
        setCurrentView('search');
      }
    } else {
      setCurrentView(prevView && prevView !== 'search' ? prevView : 'today');
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setCurrentView(prevView && prevView !== 'search' ? prevView : 'today');
  };

  // Toggle collapse section
  const handleToggleCollapse = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Task operations
  const handleAddTask = (
    text: string,
    note: string = '',
    ctxId: string | null = null,
    slot: SlotType = 'hoy',
    urgent: boolean = false
  ) => {
    const newTask: TaskItem = {
      id: uid(),
      text,
      note,
      ctx: ctxId || null,
      slot,
      urgent,
      done: false,
      doneAt: null,
      stale: false,
    };
    const nextState = {
      ...state,
      tasks: [...state.tasks, newTask],
    };
    setLastAddedTaskId(newTask.id);
    triggerSave(nextState);
    setTimeout(() => {
      setLastAddedTaskId((prev) => (prev === newTask.id ? null : prev));
    }, 1500);
  };

  const handleSendTaskToContext = (taskId: string, targetCtxId: string) => {
    const targetCtx = state.ctx.find((c) => c.id === targetCtxId);
    if (!targetCtx) return;
    const updatedTasks = state.tasks.map((t) =>
      t.id === taskId ? { ...t, ctx: targetCtxId, groupId: null } : t
    );
    triggerSave({ ...state, tasks: updatedTasks });
    addToast(`Nota enviada a «${targetCtx.name}»`);
  };

  const handleToggleTask = (taskId: string) => {
    const today = dstr();
    const t = state.tasks.find((x) => x.id === taskId);
    if (!t) return;

    if (!t.done) {
      const updatedTasks = state.tasks.map((x) =>
        x.id === taskId ? { ...x, done: true, doneAt: today } : x
      );
      const newLog = { ...state.log, [today]: (state.log[today] || 0) + 1 };
      const nextState: BitacoraState = {
        ...state,
        tasks: updatedTasks,
        log: newLog,
        focus: state.focus === taskId ? null : state.focus,
      };
      triggerSave(nextState);
      checkCompletionStamp(nextState);
    } else {
      const updatedTasks = state.tasks.map((x) =>
        x.id === taskId ? { ...x, done: false, doneAt: null } : x
      );
      const newLog = { ...state.log };
      if (t.doneAt === today && (newLog[today] || 0) > 0) {
        newLog[today]--;
      }
      const nextState = {
        ...state,
        tasks: updatedTasks,
        log: newLog,
      };
      triggerSave(nextState);
    }
  };

  const handleUpdateTask = (
    id: string,
    text: string,
    note: string,
    slot: SlotType,
    urgent: boolean
  ) => {
    const updatedTasks = state.tasks.map((t) => {
      if (t.id === id) {
        const slotChanged = t.slot !== slot;
        return {
          ...t,
          text,
          note,
          slot,
          urgent,
          stale: slotChanged ? false : t.stale,
        };
      }
      return t;
    });
    triggerSave({ ...state, tasks: updatedTasks });
  };

  const handleDeleteTask = (id: string) => {
    const taskIndex = state.tasks.findIndex((t) => t.id === id);
    if (taskIndex < 0) return;
    const task = state.tasks[taskIndex];

    if (confirmDeleteTask) {
      setTaskToDelete(task);
      return;
    }

    performDeleteTask(id);
  };

  const performDeleteTask = (id: string) => {
    const taskIndex = state.tasks.findIndex((t) => t.id === id);
    if (taskIndex < 0) return;
    const deletedTask = state.tasks[taskIndex];
    const updatedTasks = state.tasks.filter((t) => t.id !== id);

    const trashItem: TrashItem = {
      id: uid(),
      type: 'task',
      deletedAt: Date.now(),
      reason: 'user_deleted',
      task: deletedTask,
    };

    const nextState = {
      ...state,
      tasks: updatedTasks,
      focus: state.focus === id ? null : state.focus,
      trash: [trashItem, ...(state.trash || [])],
    };
    triggerSave(nextState);

    const snippet =
      deletedTask.text.length > 28
        ? deletedTask.text.slice(0, 28) + '…'
        : deletedTask.text;

    addToast(`Eliminada: «${snippet}»`, {
      label: 'Deshacer',
      fn: () => {
        handleRestoreTrashItem(trashItem.id);
      },
    });
  };

  const handleRestoreTrashItem = (trashId: string) => {
    const curTrash = stateRef.current.trash || [];
    const item = curTrash.find((i) => i.id === trashId);
    if (!item) return;

    const nextTrash = curTrash.filter((i) => i.id !== trashId);
    let nextTasks = [...stateRef.current.tasks];
    let nextPages = [...(stateRef.current.pages || [])];
    let itemTitle = '';

    if (item.type === 'task' && item.task) {
      if (!nextTasks.some((t) => t.id === item.task!.id)) {
        // If task was completed, refresh doneAt to today so it's not immediately auto-archived again
        const restoredTask = {
          ...item.task,
          doneAt: item.task.done ? dstr() : null,
        };
        nextTasks.push(restoredTask);
      }
      itemTitle = item.task.text;
    } else if (item.type === 'page' && item.page) {
      if (!nextPages.some((p) => p.id === item.page!.id)) {
        nextPages.push(item.page);
      }
      itemTitle = item.page.title || 'Sin título';
    }

    const nextState: BitacoraState = {
      ...stateRef.current,
      tasks: nextTasks,
      pages: nextPages,
      trash: nextTrash,
    };
    triggerSave(nextState);

    const snippet = itemTitle.length > 28 ? itemTitle.slice(0, 28) + '…' : itemTitle;
    addToast(`«${snippet}» restablecida a su lugar original`);
  };

  const handlePermanentDeleteTrashItem = (trashId: string) => {
    const nextTrash = (state.trash || []).filter((i) => i.id !== trashId);
    triggerSave({ ...state, trash: nextTrash });
    addToast('Elemento eliminado definitivamente');
  };

  const handleEmptyTrash = () => {
    triggerSave({ ...state, trash: [] });
    addToast('Papelera vaciada por completo');
  };

  const handleMoveTaskSlot = (id: string) => {
    const updatedTasks = state.tasks.map((t) => {
      if (t.id === id) {
        const nextSlot: SlotType =
          t.slot === 'hoy' ? 'manana' : t.slot === 'manana' ? 'despues' : 'hoy';
        return { ...t, slot: nextSlot, stale: false };
      }
      return t;
    });
    setLastAddedTaskId(id);
    triggerSave({ ...state, tasks: updatedTasks });
    setTimeout(() => {
      setLastAddedTaskId((prev) => (prev === id ? null : prev));
    }, 1400);
  };

  const handleFocusTask = (id: string) => {
    const nextFocus = state.focus === id ? null : id;
    triggerSave({ ...state, focus: nextFocus });
  };

  const handleUnfocus = () => {
    triggerSave({ ...state, focus: null });
  };

  // Context management
  const handleAddContext = (name: string) => {
    const newCtx: ContextItem = {
      id: uid(),
      name,
      color: PALETTE[state.ctx.length % PALETTE.length],
      groups: [],
    };
    const nextState = {
      ...state,
      ctx: [...state.ctx, newCtx],
    };
    triggerSave(nextState);
    setCurrentView(newCtx.id);
    addToast(`Contexto «${name}» creado`);
  };

  const handleRenameContext = (ctxId: string, newName: string) => {
    const updatedCtx = state.ctx.map((c) =>
      c.id === ctxId ? { ...c, name: newName } : c
    );
    triggerSave({ ...state, ctx: updatedCtx });
  };

  const handleDeleteContext = (ctxId: string) => {
    if (state.ctx.length <= 1) {
      addToast('Necesitas al menos un contexto');
      return;
    }
    const deletingCtx = state.ctx.find((c) => c.id === ctxId);
    if (!deletingCtx) return;

    // Do not allow deleting a context if it contains notes or pages
    const hasTasks = state.tasks.some((t) => t.ctx === ctxId);
    const hasNotes = state.notes.some((n) => n.ctx === ctxId);
    const hasPages = (state.pages || []).some((p) => p.ctx === ctxId);

    if (hasTasks || hasNotes || hasPages) {
      addToast('Para eliminar un contexto primero elimina sus notas y páginas internas');
      return;
    }

    const updatedCtx = state.ctx.filter((c) => c.id !== ctxId);

    const nextState = {
      ...state,
      ctx: updatedCtx,
    };
    if (currentView === ctxId) {
      setCurrentView('today');
    }
    triggerSave(nextState);

    addToast(`Contexto «${deletingCtx.name}» eliminado`, {
      label: 'Deshacer',
      fn: () => {
        const restoredCtx = [...stateRef.current.ctx, deletingCtx];
        triggerSave({
          ...stateRef.current,
          ctx: restoredCtx,
        });
      },
    });
  };

  const handleReorderContexts = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const list = [...state.ctx];
    const fromIdx = list.findIndex((c) => c.id === sourceId);
    if (fromIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    const toIdx = list.findIndex((c) => c.id === targetId);
    if (toIdx === -1) return;
    const insertIdx = position === 'after' ? toIdx + 1 : toIdx;
    list.splice(insertIdx, 0, moved);

    const changed = list.some((c, idx) => c.id !== state.ctx[idx]?.id);
    if (!changed) return;

    triggerSave({ ...state, ctx: list });
  };

  // Group management inside context
  const handleCommitAddGroup = () => {
    const val = newGroupName.trim();
    if (val && activeContext) {
      const newGrp = { id: uid(), name: val };
      const updatedCtx = state.ctx.map((c) =>
        c.id === activeContext.id ? { ...c, groups: [...c.groups, newGrp] } : c
      );
      triggerSave({ ...state, ctx: updatedCtx });
    }
    setNewGroupName('');
    setIsAddingGroup(false);
  };

  const handleCommitRenameGroup = () => {
    const val = editingGroupName.trim();
    if (val && editingGroupId && activeContext) {
      const updatedCtx = state.ctx.map((c) =>
        c.id === activeContext.id
          ? {
              ...c,
              groups: c.groups.map((g) => (g.id === editingGroupId ? { ...g, name: val } : g)),
            }
          : c
      );
      triggerSave({ ...state, ctx: updatedCtx });
    }
    setEditingGroupId(null);
    setEditingGroupName('');
  };

  const handleDeleteGroup = (groupId: string) => {
    if (!activeContext) return;
    const delGrp = activeContext.groups.find((g) => g.id === groupId);
    if (!delGrp) return;

    const updatedCtx = state.ctx.map((c) =>
      c.id === activeContext.id
        ? { ...c, groups: c.groups.filter((g) => g.id !== groupId) }
        : c
    );
    const updatedTasks = state.tasks.map((t) =>
      t.ctx === activeContext.id && t.groupId === groupId ? { ...t, groupId: null } : t
    );
    const updatedPages = (state.pages || []).map((p) =>
      p.ctx === activeContext.id && p.groupId === groupId ? { ...p, groupId: null } : p
    );

    triggerSave({ ...state, ctx: updatedCtx, tasks: updatedTasks, pages: updatedPages });
    addToast(`Grupo «${delGrp.name}» eliminado — sus notas y páginas pasaron a la raíz`);
  };

  // Page handlers
  const handleOpenPage = (page: PageItem) => {
    setSelectedPageId(page.id);
    setIsPageModalOpen(true);
  };

  const handleCreatePage = (ctxId: string, groupId?: string | null) => {
    const newPage: PageItem = {
      id: uid(),
      title: 'Sin título',
      content: '<p><br></p>',
      ctx: ctxId,
      groupId: groupId || null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const nextPages = [...(state.pages || []), newPage];
    const nextState = {
      ...state,
      pages: nextPages,
    };
    triggerSave(nextState);
    setSelectedPageId(newPage.id);
    setIsPageModalOpen(true);
  };

  const handleUpdatePage = (
    id: string,
    title: string,
    content: string,
    groupId: string | null
  ) => {
    const nextPages = (state.pages || []).map((p) =>
      p.id === id
        ? {
            ...p,
            title: title.slice(0, 150),
            content,
            groupId: groupId || null,
            updatedAt: Date.now(),
          }
        : p
    );
    const nextState = {
      ...state,
      pages: nextPages,
    };
    triggerSave(nextState);
  };

  const handleDeletePage = (id: string) => {
    const page = (state.pages || []).find((p) => p.id === id);
    if (!page) return;

    if (confirmDeleteTask) {
      setPageToDelete(page);
      return;
    }

    performDeletePage(id);
  };

  const performDeletePage = (id: string) => {
    const pageIndex = (state.pages || []).findIndex((p) => p.id === id);
    if (pageIndex < 0) return;
    const deletedPage = state.pages[pageIndex];
    const nextPages = (state.pages || []).filter((p) => p.id !== id);

    const trashItem: TrashItem = {
      id: uid(),
      type: 'page',
      deletedAt: Date.now(),
      reason: 'user_deleted',
      page: deletedPage,
    };

    const nextState = {
      ...state,
      pages: nextPages,
      trash: [trashItem, ...(state.trash || [])],
    };
    triggerSave(nextState);

    if (selectedPageId === id) {
      setIsPageModalOpen(false);
      setSelectedPageId(null);
    }

    const snippet =
      (deletedPage.title || 'Sin título').length > 28
        ? (deletedPage.title || 'Sin título').slice(0, 28) + '…'
        : (deletedPage.title || 'Sin título');

    addToast(`Página eliminada: «${snippet}»`, {
      label: 'Deshacer',
      fn: () => {
        handleRestoreTrashItem(trashItem.id);
      },
    });
  };

  // Group toggle (collapsed by default)
  const handleToggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  // Group quick tasks
  const handleAddGroupQuickTask = (ctxId: string, groupId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const newTask: TaskItem = {
      id: uid(),
      text: trimmed,
      note: '',
      ctx: ctxId,
      groupId: groupId,
      slot: 'hoy',
      urgent: false,
      done: false,
      doneAt: null,
      stale: false,
    };
    const nextState = {
      ...state,
      tasks: [...state.tasks, newTask],
    };
    setLastAddedTaskId(newTask.id);
    triggerSave(nextState);
    setTimeout(() => {
      setLastAddedTaskId((prev) => (prev === newTask.id ? null : prev));
    }, 1500);
  };

  // Drag and drop operations
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    draggingTaskIdRef.current = taskId;
    setDraggingTaskId(taskId);
    try {
      e.dataTransfer.setData('application/x-bitacora-task', taskId);
      e.dataTransfer.setData('text/plain', taskId);
      e.dataTransfer.effectAllowed = 'move';
    } catch (_) {}
  };

  const handleDragEnd = () => {
    setTimeout(() => {
      draggingTaskIdRef.current = null;
      setDraggingTaskId(null);
    }, 150);
  };

  const handleDropOnZone = (
    e: React.DragEvent,
    slot: SlotType,
    targetCtxId: string | null = null,
    targetGroupId: string | null = null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const draggedId =
      e.dataTransfer?.getData('application/x-bitacora-task') ||
      e.dataTransfer?.getData('text/plain') ||
      draggingTaskIdRef.current ||
      draggingTaskId;

    if (!draggedId) return;
    const task = state.tasks.find((t) => t.id === draggedId);
    if (!task) return;

    const remainingTasks = state.tasks.filter((t) => t.id !== draggedId);
    const updatedTask: TaskItem = {
      ...task,
      slot,
      ctx: targetCtxId,
      groupId: targetGroupId,
      stale: false,
    };
    const nextState = {
      ...state,
      tasks: [...remainingTasks, updatedTask],
    };
    setLastAddedTaskId(task.id);
    draggingTaskIdRef.current = null;
    setDraggingTaskId(null);
    triggerSave(nextState);
    setTimeout(() => {
      setLastAddedTaskId((prev) => (prev === task.id ? null : prev));
    }, 1400);
  };

  const handleDropOnTask = (
    e: React.DragEvent,
    targetTaskId: string,
    position?: 'before' | 'after'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const draggedId =
      e.dataTransfer?.getData('application/x-bitacora-task') ||
      e.dataTransfer?.getData('text/plain') ||
      draggingTaskIdRef.current ||
      draggingTaskId;

    if (!draggedId || draggedId === targetTaskId) return;

    const tasks = [...state.tasks];
    const draggedIndex = tasks.findIndex((t) => t.id === draggedId);
    const targetIndex = tasks.findIndex((t) => t.id === targetTaskId);
    if (draggedIndex === -1 || targetIndex === -1) return;

    const [dragged] = tasks.splice(draggedIndex, 1);
    const target = tasks.find((t) => t.id === targetTaskId);
    if (!target) return;

    const newTargetIndex = tasks.findIndex((t) => t.id === targetTaskId);
    const isAfter = position ? position === 'after' : false;
    const finalIdx = isAfter ? newTargetIndex + 1 : newTargetIndex;

    const moved: TaskItem = {
      ...dragged,
      slot: target.slot,
      ctx: target.ctx,
      groupId: target.groupId || null,
      stale: false,
    };
    tasks.splice(finalIdx, 0, moved);

    setLastAddedTaskId(dragged.id);
    draggingTaskIdRef.current = null;
    setDraggingTaskId(null);
    triggerSave({ ...state, tasks });
    setTimeout(() => {
      setLastAddedTaskId((prev) => (prev === dragged.id ? null : prev));
    }, 1400);
  };

  // Export & Import
  const handleExport = () => {
    try {
      const blob = new Blob([JSON.stringify(state, null, 2)], {
        type: 'application/json',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const [y, m, d] = dstr().split('-');
      a.download = `bitacora-${d}${m}${y}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
      addToast('Respaldo descargado');
    } catch (_) {
      addToast('No se pudo exportar');
    }
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        if (!parsed || !Array.isArray(parsed.tasks)) throw new Error();
        const backup = { ...stateRef.current };
        const normalized = normalize(parsed);
        const { state: rolled } = checkRollover(normalized);
        triggerSave(rolled);
        addToast(
          `Importado: ${rolled.tasks.length} tareas · ${rolled.notes.length} notas`,
          {
            label: 'Deshacer',
            fn: () => triggerSave(backup),
          }
        );
      } catch (_) {
        addToast('El archivo no parece un respaldo válido');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Global loading state: blocks UI and login redirection until onAuthStateChanged has resolved for the first time
  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#1A1712] flex flex-col items-center justify-center p-6 text-[#ECE5D3] font-mono select-none">
        <div className="flex flex-col items-center gap-4 text-center max-w-xs">
          <div className="w-8 h-8 border-2 border-[rgba(236,229,211,0.18)] border-t-[#E67347] rounded-full animate-spin" />
          <div className="text-xs font-semibold tracking-widest uppercase text-[#ECE5D3]">
            Iniciando Bitácora…
          </div>
          <div className="text-[11px] text-[#ABA28A] tracking-wider">
            Verificando sesión segura
          </div>
        </div>
      </div>
    );
  }

  // If not logged in and not in guest/trial mode, show AuthScreen
  if (!user && !isGuest) {
    return (
      <>
        <AuthScreen
          onLoginGoogle={handleGoogleLogin}
          onContinueGuest={handleContinueGuest}
          onOpenPrivacy={() => {
            setPrivacyRequiresAck(false);
            setShowPrivacyModal(true);
          }}
          isLoading={isAuthLoading}
          errorMessage={authError}
        />
        <PrivacyModal
          isOpen={showPrivacyModal}
          requireAcknowledgement={privacyRequiresAck}
          onAccept={handleAcceptPrivacy}
          onClose={() => setShowPrivacyModal(false)}
        />
      </>
    );
  }

  const activeContext = state.ctx.find((c) => c.id === currentView);
  const activePageForModal = (state.pages || []).find((p) => p.id === selectedPageId) || null;
  const activeContextForModal = activePageForModal
    ? state.ctx.find((c) => c.id === activePageForModal.ctx) || null
    : activeContext || null;

  return (
    <div className="app">
      <Sidebar
        state={state}
        currentView={currentView}
        onSelectView={handleSelectView}
        onAddContext={handleAddContext}
        onReorderContexts={handleReorderContexts}
        user={user}
        isGuest={isGuest}
        onLoginClick={handleGoogleLogin}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      <main className="main">
        <Header
          state={state}
          currentView={currentView}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onClearSearch={handleClearSearch}
          onRenameContext={handleRenameContext}
          onDeleteContext={handleDeleteContext}
          saveStatus={saveStatus}
          saveCountdown={saveCountdown}
          isGuest={isGuest}
          onRetrySave={handleManualRetrySave}
        />

        <section className="view" id="view">
          {/* TODAY (NOTAS RÁPIDAS) VIEW */}
          {currentView === 'today' && (
            <div>
              <AddTaskForm
                contexts={state.ctx}
                defaultCtxId={null}
                showCtxSelect={false}
                placeholder="¿Qué hay que hacer? (Mis notas)"
                onAddTask={handleAddTask}
              />

              {/* 01 PARA HOY */}
              {(() => {
                const hoyTasks = state.tasks.filter((t) => !t.done && t.slot === 'hoy' && !t.ctx);
                return (
                  <section
                    className="grp"
                    data-slot="hoy"
                    onDragOver={(e) => {
                      e.preventDefault();
                      try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                    }}
                    onDrop={(e) => handleDropOnZone(e, 'hoy', null, null)}
                  >
                    <h3 className="grp-h">
                      <span className="gi">01</span>
                      PARA HOY
                      <span className="gc">{hoyTasks.length}</span>
                    </h3>
                    {hoyTasks.length > 0 ? (
                      <ul
                        className="tlist"
                        onDragOver={(e) => {
                          e.preventDefault();
                          try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                        }}
                        onDrop={(e) => handleDropOnZone(e, 'hoy', null, null)}
                      >
                        {hoyTasks.map((t) => (
                          <TaskRow
                            key={t.id}
                            task={t}
                            isDragging={draggingTaskId === t.id}
                            availableContexts={state.ctx}
                            onSendToContext={handleSendTaskToContext}
                            isFocused={state.focus === t.id}
                            isNew={lastAddedTaskId === t.id}
                            onToggle={handleToggleTask}
                            onFocus={handleFocusTask}
                            onMoveSlot={handleMoveTaskSlot}
                            onUpdate={handleUpdateTask}
                            onDelete={handleDeleteTask}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            onDragOverTask={() => {}}
                            onDropOnTask={handleDropOnTask}
                          />
                        ))}
                      </ul>
                    ) : (
                      <p className="hintline">
                        {state.tasks.some((t) => !t.done && !t.ctx)
                          ? 'Nada para hoy todavía. Lo de «Mañana» y «Algún día» está más abajo.'
                          : 'No hay notas pendientes.'}
                      </p>
                    )}
                  </section>
                );
              })()}

              {/* 02 MAÑANA */}
              {(() => {
                const manTasks = state.tasks.filter((t) => !t.done && t.slot === 'manana' && !t.ctx);
                const isOpen = !collapsedSections['man'];
                return (
                  <section
                    className="grp"
                    data-slot="manana"
                    onDragOver={(e) => {
                      e.preventDefault();
                      try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                    }}
                    onDrop={(e) => handleDropOnZone(e, 'manana', null, null)}
                  >
                    <h3
                      className="grp-h cl"
                      onClick={() => handleToggleCollapse('man')}
                    >
                      <span className="chev">
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </span>
                      <span className="gi">02</span>
                      MAÑANA
                      <span className="gc">{manTasks.length}</span>
                    </h3>
                    {isOpen && (
                      <div className="fb">
                        {manTasks.length > 0 ? (
                          <ul
                            className="tlist"
                            onDragOver={(e) => {
                              e.preventDefault();
                              try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                            }}
                            onDrop={(e) => handleDropOnZone(e, 'manana', null, null)}
                          >
                            {manTasks.map((t) => (
                              <TaskRow
                                key={t.id}
                                task={t}
                                isDragging={draggingTaskId === t.id}
                                availableContexts={state.ctx}
                                onSendToContext={handleSendTaskToContext}
                                isFocused={state.focus === t.id}
                                isNew={lastAddedTaskId === t.id}
                                onToggle={handleToggleTask}
                                onFocus={handleFocusTask}
                                onMoveSlot={handleMoveTaskSlot}
                                onUpdate={handleUpdateTask}
                                onDelete={handleDeleteTask}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                                onDragOverTask={() => {}}
                                onDropOnTask={handleDropOnTask}
                              />
                            ))}
                          </ul>
                        ) : (
                          <p className="hintline">
                            Vacío — arrastra tareas hasta aquí o pulsa la flecha de una tarea para traerlas.
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* 03 ALGÚN DÍA */}
              {(() => {
                const desTasks = state.tasks.filter((t) => !t.done && t.slot === 'despues' && !t.ctx);
                const isOpen = !collapsedSections['des'];
                return (
                  <section
                    className="grp"
                    data-slot="despues"
                    onDragOver={(e) => {
                      e.preventDefault();
                      try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                    }}
                    onDrop={(e) => handleDropOnZone(e, 'despues', null, null)}
                  >
                    <h3
                      className="grp-h cl"
                      onClick={() => handleToggleCollapse('des')}
                    >
                      <span className="chev">
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </span>
                      <span className="gi">03</span>
                      ALGÚN DÍA
                      <span className="gc">{desTasks.length}</span>
                    </h3>
                    {isOpen && (
                      <div className="fb">
                        {desTasks.length > 0 ? (
                          <ul
                            className="tlist"
                            onDragOver={(e) => {
                              e.preventDefault();
                              try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                            }}
                            onDrop={(e) => handleDropOnZone(e, 'despues', null, null)}
                          >
                            {desTasks.map((t) => (
                              <TaskRow
                                key={t.id}
                                task={t}
                                isDragging={draggingTaskId === t.id}
                                availableContexts={state.ctx}
                                onSendToContext={handleSendTaskToContext}
                                isFocused={state.focus === t.id}
                                isNew={lastAddedTaskId === t.id}
                                onToggle={handleToggleTask}
                                onFocus={handleFocusTask}
                                onMoveSlot={handleMoveTaskSlot}
                                onUpdate={handleUpdateTask}
                                onDelete={handleDeleteTask}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                                onDragOverTask={() => {}}
                                onDropOnTask={handleDropOnTask}
                              />
                            ))}
                          </ul>
                        ) : (
                          <p className="hintline">Vacío — el cajón de «algún día».</p>
                        )}
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* 04 COMPLETADAS HOY */}
              {(() => {
                const today = dstr();
                const doneToday = state.tasks.filter((t) => t.done && t.doneAt === today && !t.ctx);
                if (!doneToday.length) return null;
                const isOpen = !collapsedSections['done'];
                return (
                  <section className="grp">
                    <h3
                      className="grp-h cl"
                      onClick={() => handleToggleCollapse('done')}
                    >
                      <span className="chev">
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </span>
                      <span className="gi">04</span>
                      COMPLETADAS HOY
                      <span className="gc">{doneToday.length}</span>
                    </h3>
                    {isOpen && (
                      <div className="fb">
                        <ul className="tlist">
                          {doneToday.map((t) => (
                            <TaskRow
                              key={t.id}
                              task={t}
                              isFocused={false}
                              onToggle={handleToggleTask}
                              onFocus={() => {}}
                              onMoveSlot={() => {}}
                              onUpdate={handleUpdateTask}
                              onDelete={handleDeleteTask}
                              onDragStart={() => {}}
                              onDragEnd={() => {}}
                              onDragOverTask={() => {}}
                              onDropOnTask={() => {}}
                            />
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                );
              })()}

            </div>
          )}

          {/* CONTEXT VIEW */}
          {activeContext && currentView !== 'today' && currentView !== 'search' && (
            <div>
              <AddTaskForm
                contexts={state.ctx}
                defaultCtxId={activeContext.id}
                showCtxSelect={false}
                hideSlotSelect={true}
                placeholder={`Añadir nota a «${activeContext.name}»…`}
                onAddTask={handleAddTask}
              />

              {/* Context Mis Notas (Lista única, sin división hoy/mañana/algún día) */}
              {(() => {
                const ctxTasks = state.tasks.filter(
                  (t) => !t.done && t.ctx === activeContext.id && !t.groupId
                );
                return (
                  <section
                    className="grp"
                    onDragOver={(e) => {
                      e.preventDefault();
                      try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                    }}
                    onDrop={(e) => handleDropOnZone(e, 'hoy', activeContext.id, null)}
                  >
                    <h3 className="grp-h">
                      <span className="gi">01</span>
                      MIS NOTAS
                      <span className="gc">{ctxTasks.length}</span>
                    </h3>
                    {ctxTasks.length > 0 ? (
                      <ul
                        className="tlist"
                        onDragOver={(e) => {
                          e.preventDefault();
                          try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                        }}
                        onDrop={(e) => handleDropOnZone(e, 'hoy', activeContext.id, null)}
                      >
                        {ctxTasks.map((t) => (
                          <TaskRow
                            key={t.id}
                            task={t}
                            context={activeContext}
                            isDragging={draggingTaskId === t.id}
                            isFocused={state.focus === t.id}
                            isNew={lastAddedTaskId === t.id}
                            showSlotArrow={false}
                            showSlotTag={false}
                            onToggle={handleToggleTask}
                            onFocus={handleFocusTask}
                            onMoveSlot={handleMoveTaskSlot}
                            onUpdate={handleUpdateTask}
                            onDelete={handleDeleteTask}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            onDragOverTask={() => {}}
                            onDropOnTask={handleDropOnTask}
                          />
                        ))}
                      </ul>
                    ) : (
                      <p className="hintline">
                        No hay notas en «{activeContext.name}». Escribe arriba para añadir una.
                      </p>
                    )}
                  </section>
                );
              })()}

              {/* 02 PÁGINAS DEL CONTEXTO (Documentos extensos y snippets) */}
              {(() => {
                const ctxPages = (state.pages || []).filter(
                  (p) => p.ctx === activeContext.id && !p.groupId
                );
                return (
                  <section className="grp">
                    <h3 className="grp-h">
                      <span className="gi">02</span>
                      PÁGINAS DEL CONTEXTO
                      <span className="gc">{ctxPages.length}</span>
                      <button
                        type="button"
                        className="mini"
                        onClick={() => handleCreatePage(activeContext.id, null)}
                        title="Crear nueva página o documento en este contexto"
                      >
                        <Plus size={10} />
                        PÁGINA
                      </button>
                    </h3>
                    {ctxPages.length > 0 ? (
                      <div className="page-cards-grid">
                        {ctxPages.map((p) => (
                          <PageCard
                            key={p.id}
                            page={p}
                            onOpen={handleOpenPage}
                            onDelete={handleDeletePage}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="hintline">
                        Sin páginas en «{activeContext.name}». Pulsa «+ PÁGINA» para redactar un documento extenso.
                      </p>
                    )}
                  </section>
                );
              })()}

              {/* 03 GRUPOS */}
              {(() => {
                return (
                  <section className="grp">
                    <h3 className="grp-h">
                      <span className="gi">03</span>
                      GRUPOS
                      <span className="gc">{activeContext.groups.length}</span>
                      <button
                        type="button"
                        className="mini"
                        onClick={() => setIsAddingGroup(true)}
                      >
                        <Plus size={10} />
                        GRUPO
                      </button>
                    </h3>

                    {isAddingGroup && (
                      <div className="gh">
                        <input
                          id="newgrp-in"
                          placeholder="Nombre del nuevo grupo (ej. Fiverr, Reuniones, Proyectos)…"
                          maxLength={24}
                          value={newGroupName}
                          autoFocus
                          onChange={(e) => setNewGroupName(e.target.value)}
                          onBlur={handleCommitAddGroup}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCommitAddGroup();
                            } else if (e.key === 'Escape') {
                              setIsAddingGroup(false);
                              setNewGroupName('');
                            }
                          }}
                        />
                      </div>
                    )}

                    {activeContext.groups.length > 0 ? (
                      <div className="mt-3">
                        {activeContext.groups.map((g) => {
                          const isGroupOpen = !!expandedGroups[g.id];
                          const isEditingGroup = editingGroupId === g.id;

                          // Group quick tasks
                          const groupTasks = state.tasks.filter(
                            (t) => t.ctx === activeContext.id && t.groupId === g.id
                          );
                          // Group pages
                          const groupPages = (state.pages || []).filter(
                            (p) => p.ctx === activeContext.id && p.groupId === g.id
                          );

                          return (
                            <div key={g.id} className="grp-collapsible">
                              {isEditingGroup ? (
                                <div className="gh px-3 py-2">
                                  <input
                                    id="rengrp-in"
                                    value={editingGroupName}
                                    maxLength={24}
                                    autoFocus
                                    onChange={(e) => setEditingGroupName(e.target.value)}
                                    onBlur={handleCommitRenameGroup}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleCommitRenameGroup();
                                      } else if (e.key === 'Escape') {
                                        setEditingGroupId(null);
                                      }
                                    }}
                                  />
                                </div>
                              ) : (
                                <div
                                  className="grp-collapsible-h"
                                  onClick={() => handleToggleGroup(g.id)}
                                >
                                  <span className="chev">
                                    {isGroupOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                  </span>
                                  <span className="gh-n">{g.name.toUpperCase()}</span>
                                  <span className="gc">
                                    [{groupTasks.length} {groupTasks.length === 1 ? 'nota' : 'notas'}
                                    {groupPages.length > 0
                                      ? ` · ${groupPages.length} ${groupPages.length === 1 ? 'pág' : 'págs'}`
                                      : ''}]
                                  </span>
                                  <div
                                    className="ml-auto flex items-center gap-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      className="a"
                                      title="Renombrar grupo"
                                      onClick={() => {
                                        setEditingGroupId(g.id);
                                        setEditingGroupName(g.name);
                                      }}
                                    >
                                      <PencilLine size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="a"
                                      title="Eliminar grupo"
                                      onClick={() => handleDeleteGroup(g.id)}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </div>
                              )}

                              {isGroupOpen && (
                                <div
                                  className="grp-collapsible-body"
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                                  }}
                                  onDrop={(e) => handleDropOnZone(e, 'hoy', activeContext.id, g.id)}
                                >
                                  {/* Quick task form inside group */}
                                  <form
                                    className="grp-quick-form mb-3"
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const val = groupQuickInputs[g.id] || '';
                                      if (val.trim()) {
                                        handleAddGroupQuickTask(activeContext.id, g.id, val);
                                        setGroupQuickInputs((prev) => ({ ...prev, [g.id]: '' }));
                                      }
                                    }}
                                  >
                                    <input
                                      className="grp-quick-input"
                                      placeholder={`Añadir nota a «${g.name}» (pulsa Enter)…`}
                                      value={groupQuickInputs[g.id] || ''}
                                      onChange={(e) =>
                                        setGroupQuickInputs((prev) => ({ ...prev, [g.id]: e.target.value }))
                                      }
                                    />
                                    <button type="submit" className="mini">
                                      <Plus size={10} />
                                      AÑADIR
                                    </button>
                                  </form>

                                  {groupTasks.length > 0 ? (
                                    <ul
                                      className="tlist mb-3"
                                      onDragOver={(e) => {
                                        e.preventDefault();
                                        try { e.dataTransfer.dropEffect = 'move'; } catch (_) {}
                                      }}
                                      onDrop={(e) => handleDropOnZone(e, 'hoy', activeContext.id, g.id)}
                                    >
                                      {groupTasks.map((t) => (
                                        <TaskRow
                                          key={t.id}
                                          task={t}
                                          context={activeContext}
                                          isDragging={draggingTaskId === t.id}
                                          isFocused={state.focus === t.id}
                                          isNew={lastAddedTaskId === t.id}
                                          showSlotArrow={false}
                                          showSlotTag={false}
                                          onToggle={handleToggleTask}
                                          onFocus={handleFocusTask}
                                          onMoveSlot={handleMoveTaskSlot}
                                          onUpdate={handleUpdateTask}
                                          onDelete={handleDeleteTask}
                                          onDragStart={handleDragStart}
                                          onDragEnd={handleDragEnd}
                                          onDragOverTask={() => {}}
                                          onDropOnTask={handleDropOnTask}
                                        />
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="hintline mb-3">
                                      Sin notas en este grupo. Escribe arriba para anotar algo al vuelo.
                                    </p>
                                  )}

                                  {/* PÁGINAS DEL GRUPO */}
                                  <div className="group-pages-section">
                                    <div className="group-pages-header">
                                      <span className="group-pages-title">
                                        PÁGINAS DE {g.name.toUpperCase()}
                                        <span className="gc">{groupPages.length}</span>
                                      </span>
                                      <button
                                        type="button"
                                        className="mini"
                                        onClick={() => handleCreatePage(activeContext.id, g.id)}
                                        title={`Crear nueva página en ${g.name}`}
                                      >
                                        <Plus size={10} />
                                        PÁGINA
                                      </button>
                                    </div>

                                    {groupPages.length > 0 ? (
                                      <div className="page-cards-grid">
                                        {groupPages.map((p) => (
                                          <PageCard
                                            key={p.id}
                                            page={p}
                                            onOpen={handleOpenPage}
                                            onDelete={handleDeletePage}
                                          />
                                        ))}
                                      </div>
                                    ) : (
                                      <p className="hintline">
                                        Sin páginas en este grupo. Pulsa «+ PÁGINA» para redactar un documento aquí.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="blank">
                        <p>
                          Organiza aquí tus grupos (ej: «Clientes», «Proyectos», «Reuniones»). Cada grupo cuenta con sus propias notas y páginas. Pulsa «+ GRUPO» arriba para comenzar.
                        </p>
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* 04 COMPLETADAS */}
              {(() => {
                const doneRec = state.tasks
                  .filter((t) => t.done && t.ctx === activeContext.id && !t.groupId)
                  .sort((a, b) => String(b.doneAt || '').localeCompare(String(a.doneAt || '')))
                  .slice(0, 10);

                if (!doneRec.length) return null;
                const isOpen = !collapsedSections[`done:${activeContext.id}`];

                return (
                  <section className="grp">
                    <h3
                      className="grp-h cl"
                      onClick={() => handleToggleCollapse(`done:${activeContext.id}`)}
                    >
                      <span className="chev">
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      </span>
                      <span className="gi">04</span>
                      COMPLETADAS
                      <span className="gc">{doneRec.length}</span>
                    </h3>
                    {isOpen && (
                      <div className="fb">
                        <ul className="tlist">
                          {doneRec.map((t) => (
                            <TaskRow
                              key={t.id}
                              task={t}
                              context={activeContext}
                              isFocused={false}
                              showSlotArrow={false}
                              showSlotTag={false}
                              onToggle={handleToggleTask}
                              onFocus={() => {}}
                              onMoveSlot={() => {}}
                              onUpdate={handleUpdateTask}
                              onDelete={handleDeleteTask}
                              onDragStart={() => {}}
                              onDragEnd={() => {}}
                              onDragOverTask={() => {}}
                              onDropOnTask={() => {}}
                            />
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                );
              })()}
            </div>
          )}



          {/* SEARCH VIEW */}
          {currentView === 'search' && (
            <SearchView
              state={state}
              query={searchQuery}
              onToggleTask={handleToggleTask}
              onFocusTask={handleFocusTask}
              onMoveSlot={handleMoveTaskSlot}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onOpenPage={handleOpenPage}
              onDeletePage={handleDeletePage}
            />
          )}

          {/* TRASH VIEW */}
          {currentView === 'trash' && (
            <TrashView
              state={state}
              onRestoreItem={handleRestoreTrashItem}
              onPermanentDeleteItem={handlePermanentDeleteTrashItem}
              onEmptyTrash={handleEmptyTrash}
            />
          )}

          {/* PRIVATE ADMIN DASHBOARD VIEW (Strictly rendered only for verified admin account) */}
          {currentView === 'admin' && isAdminUser(user) && (
            <AdminDashboardView
              adminEmail={user?.email || ADMIN_EMAIL}
              onBack={() => handleSelectView('today')}
              onToast={addToast}
            />
          )}
        </section>

        {/* FOOTER */}
        <footer className="foot">
          {user ? (
            <span>GUARDADO EN TU CUENTA · SINCRONIZADO</span>
          ) : (
            <span>DATOS SOLO EN ESTE EQUIPO</span>
          )}
          <span>·</span>
          <button type="button" className="lk" onClick={handleExport}>
            EXPORTAR RESPALDO
          </button>
          <span>·</span>
          <button
            type="button"
            className="lk"
            onClick={() => importFileInputRef.current?.click()}
          >
            IMPORTAR
          </button>
          <span>·</span>
          <button
            type="button"
            className="lk"
            onClick={() => setShowSettingsModal(true)}
          >
            AJUSTES
          </button>
          <span>·</span>
          <button
            type="button"
            className="lk"
            onClick={handleStartGuidedTour}
          >
            GUÍA
          </button>
          <span>·</span>
          <button
            type="button"
            className="lk"
            onClick={() => setShowSupportModal(true)}
          >
            SOPORTE
          </button>
          {isAdminUser(user) && (
            <>
              <span>·</span>
              <button
                type="button"
                className="lk"
                onClick={() => handleSelectView('admin')}
              >
                ADMIN
              </button>
            </>
          )}
          <span className="r">/ BUSCA · ARRASTRA PARA REORDENAR O APLAZAR</span>
        </footer>
      </main>

      {/* Hidden file input for import */}
      <input
        ref={importFileInputRef}
        type="file"
        id="importFile"
        accept="application/json,.json"
        hidden
        onChange={handleImportFileChange}
      />

      {/* STAMP OVERLAY */}
      <Stamp
        show={showStamp}
        dateStr={stampDate}
        onDismiss={() => setShowStamp(false)}
      />

      {/* TOASTS */}
      <div id="toasts">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast">
            <span>{toast.msg}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.fn();
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Confirmation Modal for Local Data Import upon login */}
      <ConfirmationModal
        isOpen={showImportLocalModal}
        tag="SINCRONIZACIÓN"
        title="¿Importar datos locales a tu cuenta?"
        description={`Se han encontrado ${pendingLocalState?.tasks.length || 0} tareas y ${pendingLocalState?.notes.length || 0} notas guardadas en este navegador. ¿Deseas incorporarlas a tu cuenta de Google o prefieres mantener intacto lo que ya tienes en la nube?`}
        confirmLabel="IMPORTAR A MI CUENTA"
        cancelLabel="CONSERVAR DATOS DE LA NUBE"
        onConfirm={handleConfirmImportLocal}
        onCancel={handleDeclineImportLocal}
      />

      {/* Conflict Resolution Modal for Pending vs Cloud */}
      <ConfirmationModal
        isOpen={showConflictModal}
        tag="CONFLICTO DE SINCRONIZACIÓN"
        title="¿Qué versión deseas conservar?"
        description="Hay cambios guardados en este navegador que no se subieron a la nube, pero tu cuaderno en la nube también tiene cambios más recientes realizados desde otro dispositivo."
        confirmLabel="CONSERVAR VERSIÓN DE ESTE NAVEGADOR"
        cancelLabel="CONSERVAR VERSIÓN DE LA NUBE"
        extraAction={{
          label: 'DESCARGAR COPIA LOCAL (.JSON)',
          onClick: downloadPendingJson,
        }}
        onConfirm={handleResolveConflictLocal}
        onCancel={handleResolveConflictCloud}
      />

      {/* Confirmation Modal for Account and Data Deletion */}
      <ConfirmationModal
        isOpen={showDeleteAccountModal}
        tag="ZONA DE PELIGRO"
        title="¿Eliminar tu cuenta y todos tus datos?"
        description="Esta acción es irreversible y definitiva. Se borrarán permanentemente tu cuaderno de trabajo de la nube en Firestore y se cancelará tu cuenta de usuario."
        confirmLabel="ELIMINAR DEFINITIVAMENTE"
        cancelLabel="CANCELAR"
        isDestructive
        onConfirm={handleDeleteAccount}
        onCancel={() => setShowDeleteAccountModal(false)}
      />

      {/* Privacy Policy Modal */}
      <PrivacyModal
        isOpen={showPrivacyModal}
        requireAcknowledgement={privacyRequiresAck}
        onAccept={handleAcceptPrivacy}
        onClose={() => {
          if (!privacyRequiresAck) setShowPrivacyModal(false);
        }}
      />

      {/* Settings & Preferences Modal */}
      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        user={user}
        isGuest={isGuest}
        onLoginClick={handleGoogleLogin}
        onLogoutClick={handleLogout}
        onDeleteAccountClick={() => setShowDeleteAccountModal(true)}
        onOpenPrivacy={() => {
          setPrivacyRequiresAck(false);
          setShowPrivacyModal(true);
        }}
        onExportJson={handleExport}
        onImportJson={() => importFileInputRef.current?.click()}
        confirmDeleteTask={confirmDeleteTask}
        onToggleConfirmDeleteTask={handleToggleConfirmDeleteTask}
        onStartTour={handleStartGuidedTour}
        onOpenSupport={() => setShowSupportModal(true)}
        isAdmin={isAdminUser(user)}
        onOpenAdmin={() => handleSelectView('admin')}
        stats={{
          totalTasks: state.tasks.length,
          openTasks: state.tasks.filter((t) => !t.done).length,
          completedTasks: state.tasks.filter((t) => t.done).length,
          contextsCount: state.ctx.length,
          groupsCount: state.ctx.reduce((acc, c) => acc + (c.groups?.length || 0), 0),
          pagesCount: (state.pages || []).length,
          trashCount: (state.trash || []).length,
        }}
      />

      {/* Support Modal */}
      <SupportModal
        isOpen={showSupportModal}
        onClose={() => setShowSupportModal(false)}
        user={user}
        currentView={currentView}
        onLoginClick={handleGoogleLogin}
        onToast={addToast}
      />

      {/* New User Guided Tour */}
      <GuidedTour
        isOpen={showGuidedTour}
        currentView={currentView}
        firstContextId={state.ctx[0]?.id || null}
        onSwitchView={handleSelectView}
        onClose={handleCloseGuidedTour}
      />

      {/* Page Editor & Reader Modal */}
      <PageEditorModal
        isOpen={isPageModalOpen}
        page={activePageForModal}
        context={activeContextForModal}
        groups={activeContextForModal?.groups || []}
        saveStatus={saveStatus}
        saveCountdown={saveCountdown}
        onClose={() => setIsPageModalOpen(false)}
        onSave={handleUpdatePage}
        onDelete={handleDeletePage}
      />

      {/* Optional Confirmation Modal for Note Deletion */}
      <ConfirmationModal
        isOpen={Boolean(taskToDelete)}
        tag="ELIMINAR NOTA"
        title="¿Eliminar esta nota?"
        description={taskToDelete ? `«${taskToDelete.text}»` : ''}
        confirmLabel="ELIMINAR NOTA"
        cancelLabel="CONSERVAR"
        isDestructive
        onConfirm={() => {
          if (taskToDelete) {
            performDeleteTask(taskToDelete.id);
            setTaskToDelete(null);
          }
        }}
        onCancel={() => setTaskToDelete(null)}
      />

      {/* Optional Confirmation Modal for Page Deletion */}
      <ConfirmationModal
        isOpen={Boolean(pageToDelete)}
        tag="ELIMINAR PÁGINA"
        title="¿Eliminar esta página?"
        description={pageToDelete ? `«${pageToDelete.title || 'Sin título'}»` : ''}
        confirmLabel="ELIMINAR PÁGINA"
        cancelLabel="CONSERVAR"
        isDestructive
        onConfirm={() => {
          if (pageToDelete) {
            performDeletePage(pageToDelete.id);
            setPageToDelete(null);
          }
        }}
        onCancel={() => setPageToDelete(null)}
      />

      {/* Prominent Session Expired / Re-authentication Modal */}
      <SessionExpiredModal
        isOpen={sessionExpired}
        onLogin={handleGoogleLogin}
        onDownloadBackup={handleDownloadCurrentStateJson}
        isLoading={isAuthLoading}
      />
    </div>
  );
}
