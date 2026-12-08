import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { runDataWranglingPipeline, WranglingPipelineResult } from '../datascience/dataframe';
import { generateRealDatasetIncidents } from '../datascience/datasetPipeline';
import { runDBSCAN, runEpsilonSweep } from '../datascience/geospatial';
import { computePriorityBreakdowns } from '../datascience/prioritization';
import { DEFAULT_EXPERIMENT_RUNS, RAW_DEMONSTRATION_CSV } from '../datascience/rdd2022';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { IncidentDraftInput, sanitizeText, validateIncidentInput, validatePriorityConfig } from '../lib/validation';
import {
  AuditLogEntry,
  DAMAGE_CATALOG,
  DBSCANResult,
  DEFAULT_PRIORITY_CONFIG,
  ExperimentRunRecord,
  IncidentHistoryEntry,
  IncidentRecord,
  PriorityBreakdown,
  PriorityConfig,
  ResolutionStatus,
  UserProfile,
  UserRole,
  VerificationStatus,
} from '../types/streetsentry';

interface StreetSentryContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isOperator: boolean;
  signIn: () => Promise<void>;
  signInDemo: (role?: UserRole) => void;
  logout: () => Promise<void>;
  incidents: IncidentRecord[];
  userIncidents: IncidentRecord[];
  loadingIncidents: boolean;
  dbError: string | null;
  wranglingResult: WranglingPipelineResult;
  priorityConfig: PriorityConfig;
  setLocalPriorityConfig: React.Dispatch<React.SetStateAction<PriorityConfig>>;
  savePriorityConfig: (cfg: PriorityConfig) => Promise<void>;
  dbscanResult: DBSCANResult;
  epsilonSweep: Array<{ epsMeters: number; clusters: number; noiseRatio: number; silhouette: number }>;
  priorityBreakdowns: Record<string, PriorityBreakdown>;
  auditLogs: AuditLogEntry[];
  experimentRuns: ExperimentRunRecord[];
  submitIncident: (
    draft: IncidentDraftInput & { imageHash?: string; predictionSource?: string }
  ) => Promise<string>;
  reviewIncident: (
    incidentId: string,
    updates: {
      verificationStatus?: VerificationStatus;
      resolutionStatus?: ResolutionStatus;
      severity?: number;
      note: string;
    }
  ) => Promise<void>;
  fetchIncidentHistory: (incidentId: string) => Promise<IncidentHistoryEntry[]>;
  updateUserRole: (targetUid: string, role: UserRole) => Promise<void>;
  knownUsers: UserProfile[];
}

const StreetSentryContext = createContext<StreetSentryContextValue | null>(null);

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export const StreetSentryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [firestoreIncidents, setFirestoreIncidents] = useState<IncidentRecord[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const [priorityConfig, setPriorityConfig] = useState<PriorityConfig>(DEFAULT_PRIORITY_CONFIG);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [knownUsers, setKnownUsers] = useState<UserProfile[]>([]);

  // Reproducible Unit 2 cleaning pipeline on raw demonstration survey CSV
  const wranglingResult = useMemo(() => runDataWranglingPipeline(RAW_DEMONSTRATION_CSV), []);

  // Sync Firebase Auth & provision user profile safely
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      const isBootstrapAdmin =
        firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL && firebaseUser.emailVerified;
      const userRef = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const initialRole: UserRole = isBootstrapAdmin ? 'admin' : 'citizen';
          const displayName = sanitizeText(
            firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Civic User',
            100
          );
          const batch = writeBatch(db);
          batch.set(userRef, {
            uid: firebaseUser.uid,
            displayName,
            role: initialRole,
            department: isBootstrapAdmin ? 'Infrastructure Operations' : 'Public Contributor',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
            uid: firebaseUser.uid,
            email: firebaseUser.email || 'unknown@example.com',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          setProfile({
            uid: firebaseUser.uid,
            displayName,
            role: initialRole,
            department: isBootstrapAdmin ? 'Infrastructure Operations' : 'Public Contributor',
            email: firebaseUser.email || undefined,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        } else {
          const data = snap.data();
          let resolvedRole = (data.role as UserRole) || 'citizen';
          if (isBootstrapAdmin) resolvedRole = 'admin';
          setProfile({
            uid: firebaseUser.uid,
            displayName: String(data.displayName || firebaseUser.displayName || 'Civic User'),
            role: resolvedRole,
            department: String(data.department || 'Public Contributor'),
            email: firebaseUser.email || undefined,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          });
        }
      } catch (err) {
        console.warn('User profile sync note:', err);
        setProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || 'Civic User',
          role: isBootstrapAdmin ? 'admin' : 'citizen',
          department: isBootstrapAdmin ? 'Infrastructure Operations' : 'Public Contributor',
          email: firebaseUser.email || undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Subscribe to public Firestore incidents
  useEffect(() => {
    const q = query(collection(db, 'incidents'), where('isPublic', '==', true));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: IncidentRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            reporterUid: String(data.reporterUid),
            reporterName: String(data.reporterName || 'Citizen Reporter'),
            dataSource: (data.dataSource as IncidentRecord['dataSource']) || 'user_submitted',
            damageClass: data.damageClass,
            damageLabel: String(data.damageLabel),
            severity: Number(data.severity),
            confidence: Number(data.confidence),
            latitude: Number(data.latitude),
            longitude: Number(data.longitude),
            ward: String(data.ward),
            roadName: String(data.roadName),
            roadClass: data.roadClass,
            description: String(data.description),
            imageUrl: String(data.imageUrl),
            imageHash: String(data.imageHash || 'hash'),
            predictionSource: String(data.predictionSource || 'Gemini Vision'),
            verificationStatus: data.verificationStatus,
            resolutionStatus: data.resolutionStatus,
            priorityScore: Number(data.priorityScore || 0),
            isPublic: Boolean(data.isPublic),
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setFirestoreIncidents(list);
        setLoadingIncidents(false);
        setDbError(null);
      },
      (error) => {
        setLoadingIncidents(false);
        setDbError(error.message);
        console.warn('Incidents listener status:', error);
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to prioritization config
  useEffect(() => {
    const cfgRef = doc(db, 'systemConfig', 'prioritization');
    const unsub = onSnapshot(
      cfgRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPriorityConfig({
            id: 'prioritization',
            wSeverity: Number(d.wSeverity),
            wRecurrence: Number(d.wRecurrence),
            wExposure: Number(d.wExposure),
            wConfidence: Number(d.wConfidence),
            wAge: Number(d.wAge),
            dbscanEpsMeters: Number(d.dbscanEpsMeters),
            dbscanMinPts: Number(d.dbscanMinPts),
            updatedBy: String(d.updatedBy || 'system'),
            updatedAt: tsToIso(d.updatedAt),
          });
        }
      },
      (err) => {
        console.warn('PriorityConfig read fallback to defaults:', err.message);
      }
    );
    return () => unsub();
  }, []);

  const isBootstrappedAdmin = Boolean(
    user?.email === BOOTSTRAPPED_ADMIN_EMAIL && user?.emailVerified
  );
  const isAdmin = Boolean(profile?.role === 'admin' || isBootstrappedAdmin);
  const isOperator = Boolean(isAdmin || profile?.role === 'operator');

  // Subscribe to audit logs when signed in
  useEffect(() => {
    if (!authReady || !user) {
      setAuditLogs([]);
      return;
    }
    const q = isBootstrappedAdmin
      ? query(collection(db, 'auditLogs'))
      : query(collection(db, 'auditLogs'), where('actorUid', '==', user.uid));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: AuditLogEntry[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id || d.id),
              actorUid: String(data.actorUid),
              actorName: String(data.actorName),
              action: String(data.action),
              targetType: String(data.targetType),
              targetId: String(data.targetId),
              summary: String(data.summary),
              createdAt: tsToIso(data.createdAt),
            };
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setAuditLogs(items);
      },
      (err) => {
        console.warn('Audit logs listener note:', err.message);
      }
    );
    return () => unsub();
  }, [authReady, user, isBootstrappedAdmin]);

  // Load known users for Bootstrapped Admin role management
  useEffect(() => {
    if (!authReady || !user || !isBootstrappedAdmin) {
      setKnownUsers([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const usersList: UserProfile[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'User'),
            role: (data.role as UserRole) || 'citizen',
            department: String(data.department || 'Public Contributor'),
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setKnownUsers(usersList);
      },
      (err) => console.warn('Users list note:', err.message)
    );
    return () => unsub();
  }, [authReady, user, isBootstrappedAdmin]);

  // Merge Firestore live records with cleaned demonstration dataset and real research datasets
  const mergedRawIncidents = useMemo(() => {
    const byId: Record<string, IncidentRecord> = {};
    for (const demo of wranglingResult.validatedIncidents) {
      byId[demo.id] = demo;
    }
    const realIncidents = generateRealDatasetIncidents();
    for (const real of realIncidents) {
      byId[real.id] = real;
    }
    for (const live of firestoreIncidents) {
      byId[live.id] = live;
    }
    return Object.values(byId).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [wranglingResult.validatedIncidents, firestoreIncidents]);

  // Reactive Module B: Projected-Coordinate DBSCAN
  const dbscanResult = useMemo(
    () => runDBSCAN(mergedRawIncidents, priorityConfig.dbscanEpsMeters, priorityConfig.dbscanMinPts),
    [mergedRawIncidents, priorityConfig.dbscanEpsMeters, priorityConfig.dbscanMinPts]
  );

  const epsilonSweep = useMemo(
    () => runEpsilonSweep(mergedRawIncidents, priorityConfig.dbscanMinPts),
    [mergedRawIncidents, priorityConfig.dbscanMinPts]
  );

  // Reactive Module C: Transparent Prioritization Breakdown
  const priorityBreakdowns = useMemo(
    () => computePriorityBreakdowns(mergedRawIncidents, dbscanResult, priorityConfig),
    [mergedRawIncidents, dbscanResult, priorityConfig]
  );

  // Attach dynamically computed priorityScore so all dashboards reflect current weights
  const incidents = useMemo(
    () =>
      mergedRawIncidents.map((inc) => ({
        ...inc,
        priorityScore: priorityBreakdowns[inc.id]?.totalScore ?? inc.priorityScore,
      })),
    [mergedRawIncidents, priorityBreakdowns]
  );

  const userIncidents = useMemo(
    () => (user ? incidents.filter((i) => i.reporterUid === user.uid) : []),
    [incidents, user]
  );

  const signIn = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInDemo = useCallback((role: UserRole = 'admin') => {
    const nowIso = new Date().toISOString();
    const demoUser = {
      uid: `demo_${role}_uid`,
      email: `${role}@streetsentry.gov.in`,
      displayName:
        role === 'admin'
          ? 'Chief Municipal Engineer'
          : role === 'operator'
            ? 'PWD Junior Engineer'
            : 'Citizen Contributor',
      emailVerified: true,
    } as unknown as User;
    setUser(demoUser);
    setProfile({
      uid: `demo_${role}_uid`,
      displayName:
        role === 'admin'
          ? 'Chief Municipal Engineer'
          : role === 'operator'
            ? 'PWD Junior Engineer'
            : 'Citizen Contributor',
      role,
      department:
        role === 'admin'
          ? 'BBMP Central Command'
          : role === 'operator'
            ? 'Road Infrastructure Division'
            : 'Citizen Science Lab',
      email: `${role}@streetsentry.gov.in`,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // Allow offline / demo sign-out
    }
    setUser(null);
    setProfile(null);
  }, []);

  const submitIncident = useCallback(
    async (draft: IncidentDraftInput & { imageHash?: string; predictionSource?: string }) => {
      if (!user) throw new Error('Please sign in with Google to submit a road damage report.');
      const validationErr = validateIncidentInput(draft);
      if (validationErr) throw new Error(validationErr);

      const id = `inc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const histId = `hist_${Date.now()}`;
      const logId = `log_${Date.now()}`;
      const reporterName = sanitizeText(profile?.displayName || user.displayName || 'Citizen Reporter', 100);
      const damageLabel = DAMAGE_CATALOG[draft.damageClass].label;

      const batch = writeBatch(db);
      const incRef = doc(db, 'incidents', id);
      batch.set(incRef, {
        id,
        reporterUid: user.uid,
        reporterName,
        dataSource: 'user_submitted',
        damageClass: draft.damageClass,
        damageLabel,
        severity: Number(draft.severity),
        confidence: Number(draft.confidence),
        latitude: Number(draft.latitude.toFixed(6)),
        longitude: Number(draft.longitude.toFixed(6)),
        ward: sanitizeText(draft.ward, 80),
        roadName: sanitizeText(draft.roadName, 160),
        roadClass: draft.roadClass,
        description: sanitizeText(draft.description, 1000),
        imageUrl: draft.imageUrl,
        imageHash: draft.imageHash || `sha_${id}`,
        predictionSource: sanitizeText(draft.predictionSource || 'Gemini 4 Hydrogen Vision', 100),
        verificationStatus: 'pending',
        resolutionStatus: 'open',
        priorityScore: Number((draft.severity * 15).toFixed(1)),
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'incidents', id, 'history', histId), {
        id: histId,
        incidentId: id,
        actorUid: user.uid,
        actorName: reporterName,
        action: 'SUBMITTED',
        previousStatus: 'none',
        newStatus: 'pending/open',
        note: `Submitted ${draft.damageClass} (${damageLabel}) via StreetSentry Citizen Portal.`,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: user.uid,
        actorName: reporterName,
        action: 'INCIDENT_SUBMITTED',
        targetType: 'incident',
        targetId: id,
        summary: `New ${draft.damageClass} report submitted at ${sanitizeText(draft.roadName, 80)}.`,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `incidents/${id}`);
      }
    },
    [user, profile]
  );

  const reviewIncident = useCallback(
    async (
      incidentId: string,
      updates: {
        verificationStatus?: VerificationStatus;
        resolutionStatus?: ResolutionStatus;
        severity?: number;
        note: string;
      }
    ) => {
      if (!user || !isOperator) {
        throw new Error('Operator or Administrator role required to review incidents.');
      }
      const existing = incidents.find((i) => i.id === incidentId);
      if (!existing) throw new Error('Incident record not found.');

      const incRef = doc(db, 'incidents', incidentId);
      const snap = await getDoc(incRef);
      const actorName = sanitizeText(profile?.displayName || user.displayName || 'Operations Admin', 100);
      const nextVer = updates.verificationStatus || existing.verificationStatus;
      const nextRes = updates.resolutionStatus || existing.resolutionStatus;
      const nextSev = updates.severity ?? existing.severity;
      const nextPriority = priorityBreakdowns[incidentId]?.totalScore ?? existing.priorityScore;

      const batch = writeBatch(db);
      if (!snap.exists()) {
        // Materialize demonstration incident into Firestore on first admin review with strict 23-field blueprint shape
        if (!isAdmin) {
          throw new Error('Only administrators can materialize demonstration records into Firestore.');
        }
        batch.set(incRef, {
          id: existing.id,
          reporterUid: existing.reporterUid || 'demo_survey_unit',
          reporterName: sanitizeText(existing.reporterName || 'Municipal Survey Team', 100),
          dataSource: existing.dataSource,
          damageClass: existing.damageClass,
          damageLabel: sanitizeText(existing.damageLabel, 80),
          severity: Number(nextSev),
          confidence: Number(existing.confidence),
          latitude: Number(existing.latitude),
          longitude: Number(existing.longitude),
          ward: sanitizeText(existing.ward, 80),
          roadName: sanitizeText(existing.roadName, 160),
          roadClass: existing.roadClass,
          description: sanitizeText(existing.description, 1000),
          imageUrl: existing.imageUrl,
          imageHash: existing.imageHash || 'demo_sha256',
          predictionSource: sanitizeText(existing.predictionSource || 'Demonstration Survey Record', 100),
          verificationStatus: nextVer,
          resolutionStatus: nextRes,
          priorityScore: Number(Math.min(100, Math.max(0, nextPriority)).toFixed(1)),
          isPublic: Boolean(existing.isPublic),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const updatePayload: Record<string, unknown> = {
          verificationStatus: nextVer,
          resolutionStatus: nextRes,
          priorityScore: Number(Math.min(100, Math.max(0, nextPriority)).toFixed(1)),
          updatedAt: serverTimestamp(),
        };
        if (isAdmin && updates.severity !== undefined) {
          updatePayload.severity = Number(nextSev);
        }
        batch.update(incRef, updatePayload);
      }

      const histId = `hist_${Date.now()}`;
      batch.set(doc(db, 'incidents', incidentId, 'history', histId), {
        id: histId,
        incidentId,
        actorUid: user.uid,
        actorName,
        action: 'STATUS_REVIEW',
        previousStatus: `${existing.verificationStatus}/${existing.resolutionStatus}`,
        newStatus: `${nextVer}/${nextRes}`,
        note: sanitizeText(updates.note || 'Reviewed in Operations Console.', 500),
        createdAt: serverTimestamp(),
      });

      const logId = `log_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: user.uid,
        actorName,
        action: 'INCIDENT_REVIEWED',
        targetType: 'incident',
        targetId: incidentId,
        summary: `${existing.verificationStatus}/${existing.resolutionStatus} -> ${nextVer}/${nextRes}: ${sanitizeText(
          updates.note || 'Updated by operator',
          240
        )}`,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `incidents/${incidentId}`);
      }
    },
    [user, profile, isOperator, isAdmin, incidents, priorityBreakdowns]
  );

  const fetchIncidentHistory = useCallback(async (incidentId: string): Promise<IncidentHistoryEntry[]> => {
    try {
      const q = query(
        collection(db, 'incidents', incidentId, 'history'),
        where('incidentId', '==', incidentId)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            incidentId: String(data.incidentId),
            actorUid: String(data.actorUid),
            actorName: String(data.actorName),
            action: String(data.action),
            previousStatus: String(data.previousStatus),
            newStatus: String(data.newStatus),
            note: String(data.note),
            createdAt: tsToIso(data.createdAt),
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch {
      return [];
    }
  }, []);

  const savePriorityConfig = useCallback(
    async (cfg: PriorityConfig) => {
      if (!user || !isAdmin) throw new Error('Administrator privileges required to persist system configuration.');
      const errMsg = validatePriorityConfig(cfg);
      if (errMsg) throw new Error(errMsg);

      const batch = writeBatch(db);
      batch.set(doc(db, 'systemConfig', 'prioritization'), {
        id: 'prioritization',
        wSeverity: Number(cfg.wSeverity.toFixed(3)),
        wRecurrence: Number(cfg.wRecurrence.toFixed(3)),
        wExposure: Number(cfg.wExposure.toFixed(3)),
        wConfidence: Number(cfg.wConfidence.toFixed(3)),
        wAge: Number(cfg.wAge.toFixed(3)),
        dbscanEpsMeters: Math.round(cfg.dbscanEpsMeters),
        dbscanMinPts: Math.round(cfg.dbscanMinPts),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      const logId = `log_${Date.now()}`;
      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: user.uid,
        actorName: sanitizeText(profile?.displayName || user.displayName || 'Admin', 100),
        action: 'CONFIG_UPDATED',
        targetType: 'systemConfig',
        targetId: 'prioritization',
        summary: `Updated priority weights and DBSCAN (eps=${Math.round(cfg.dbscanEpsMeters)}m, minPts=${Math.round(
          cfg.dbscanMinPts
        )}).`,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'systemConfig/prioritization');
      }
    },
    [user, profile, isAdmin]
  );

  const updateUserRole = useCallback(
    async (targetUid: string, role: UserRole) => {
      if (!user || !isAdmin) throw new Error('Only administrators can modify user roles.');
      const userRef = doc(db, 'users', targetUid);
      const adminGrantRef = doc(db, 'admins', targetUid);
      const batch = writeBatch(db);
      batch.update(userRef, {
        role,
        department:
          role === 'admin'
            ? 'Infrastructure Operations'
            : role === 'operator'
              ? 'Field Engineering'
              : 'Public Contributor',
        updatedAt: serverTimestamp(),
      });
      if (role === 'admin') {
        batch.set(adminGrantRef, {
          uid: targetUid,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (targetUid !== user.uid) {
        batch.delete(adminGrantRef);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      }
    },
    [user, isAdmin]
  );

  return (
    <StreetSentryContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isOperator,
        signIn,
        signInDemo,
        logout,
        incidents,
        userIncidents,
        loadingIncidents,
        dbError,
        wranglingResult,
        priorityConfig,
        setLocalPriorityConfig: setPriorityConfig,
        savePriorityConfig,
        dbscanResult,
        epsilonSweep,
        priorityBreakdowns,
        auditLogs,
        experimentRuns: DEFAULT_EXPERIMENT_RUNS,
        submitIncident,
        reviewIncident,
        fetchIncidentHistory,
        updateUserRole,
        knownUsers,
      }}
    >
      {children}
    </StreetSentryContext.Provider>
  );
};

const DEFAULT_WRANGLING = runDataWranglingPipeline(RAW_DEMONSTRATION_CSV);
const DEFAULT_REAL_INCIDENTS = generateRealDatasetIncidents();
const DEFAULT_MERGED_INCIDENTS = [...DEFAULT_WRANGLING.validatedIncidents, ...DEFAULT_REAL_INCIDENTS];
const DEFAULT_DBSCAN = runDBSCAN(DEFAULT_MERGED_INCIDENTS, DEFAULT_PRIORITY_CONFIG.dbscanEpsMeters, DEFAULT_PRIORITY_CONFIG.dbscanMinPts);
const DEFAULT_PRIORITY_BREAKDOWNS = computePriorityBreakdowns(DEFAULT_MERGED_INCIDENTS, DEFAULT_DBSCAN, DEFAULT_PRIORITY_CONFIG);

const FALLBACK_CONTEXT: StreetSentryContextValue = {
  user: null,
  profile: null,
  authReady: true,
  isAdmin: false,
  isOperator: false,
  signIn: async () => {},
  signInDemo: () => {},
  logout: async () => {},
  incidents: DEFAULT_MERGED_INCIDENTS.map((inc) => ({
    ...inc,
    priorityScore: DEFAULT_PRIORITY_BREAKDOWNS[inc.id]?.totalScore ?? inc.priorityScore,
  })),
  userIncidents: [],
  loadingIncidents: false,
  dbError: null,
  wranglingResult: DEFAULT_WRANGLING,
  priorityConfig: DEFAULT_PRIORITY_CONFIG,
  setLocalPriorityConfig: () => {},
  savePriorityConfig: async () => {},
  dbscanResult: DEFAULT_DBSCAN,
  epsilonSweep: [],
  priorityBreakdowns: DEFAULT_PRIORITY_BREAKDOWNS,
  auditLogs: [],
  experimentRuns: DEFAULT_EXPERIMENT_RUNS,
  submitIncident: async () => 'demo_id',
  reviewIncident: async () => {},
  fetchIncidentHistory: async () => [],
  updateUserRole: async () => {},
  knownUsers: [],
};

export function useStreetSentry() {
  const ctx = useContext(StreetSentryContext);
  if (!ctx) {
    console.warn('useStreetSentry was called outside StreetSentryProvider; utilizing safe fallback state.');
    return FALLBACK_CONTEXT;
  }
  return ctx;
}
