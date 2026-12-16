import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

interface AppletFirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

const optionalConfigModules = import.meta.glob<{ default: Partial<AppletFirebaseConfig> }>(
  '../../firebase-applet-config.json',
  { eager: true }
);

function resolveFirebaseConfig(): AppletFirebaseConfig | null {
  const envConfigRaw = import.meta.env.VITE_FIREBASE_CONFIG as string | undefined;
  if (envConfigRaw && envConfigRaw.trim()) {
    try {
      const parsed = JSON.parse(envConfigRaw) as Partial<AppletFirebaseConfig>;
      if (parsed.apiKey && parsed.projectId && parsed.appId) {
        return {
          apiKey: parsed.apiKey,
          authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
          projectId: parsed.projectId,
          appId: parsed.appId,
          storageBucket: parsed.storageBucket || `${parsed.projectId}.firebasestorage.app`,
          messagingSenderId: parsed.messagingSenderId || '',
          measurementId: parsed.measurementId || '',
          firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
        };
      }
    } catch {
      // Ignore malformed VITE_FIREBASE_CONFIG and continue fallback resolution
    }
  }

  const envApiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim();
  const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim();
  const envAppId = (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim();

  if (envApiKey && envProjectId && envAppId) {
    return {
      apiKey: envApiKey,
      authDomain:
        (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ||
        `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      appId: envAppId,
      storageBucket:
        (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ||
        `${envProjectId}.firebasestorage.app`,
      messagingSenderId:
        (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() || '',
      measurementId:
        (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined)?.trim() || '',
      firestoreDatabaseId:
        (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined)?.trim() || '(default)',
    };
  }

  const localModule = Object.values(optionalConfigModules)[0];
  const localConfig = localModule?.default;
  if (localConfig?.apiKey && localConfig?.projectId && localConfig?.appId) {
    return {
      apiKey: localConfig.apiKey,
      authDomain: localConfig.authDomain || `${localConfig.projectId}.firebaseapp.com`,
      projectId: localConfig.projectId,
      appId: localConfig.appId,
      storageBucket: localConfig.storageBucket || `${localConfig.projectId}.firebasestorage.app`,
      messagingSenderId: localConfig.messagingSenderId || '',
      measurementId: localConfig.measurementId || '',
      firestoreDatabaseId: localConfig.firestoreDatabaseId || '(default)',
    };
  }

  return null;
}

const resolvedConfig = resolveFirebaseConfig();

export const firebaseConfigured = Boolean(resolvedConfig);

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (resolvedConfig) {
  app = initializeApp(resolvedConfig);
  const databaseId = resolvedConfig.firestoreDatabaseId || '(default)';
  firestoreInstance = databaseId === '(default)' ? getFirestore(app) : getFirestore(app, databaseId);
  authInstance = getAuth(app);
}

export const db = firestoreInstance as Firestore;
export const auth = authInstance as Auth;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: authInstance?.currentUser?.uid,
      email: authInstance?.currentUser?.email,
      emailVerified: authInstance?.currentUser?.emailVerified,
      isAnonymous: authInstance?.currentUser?.isAnonymous,
      tenantId: authInstance?.currentUser?.tenantId,
      providerInfo:
        authInstance?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<{ ok: boolean; offline: boolean; message?: string }> {
  if (!firestoreInstance) {
    return {
      ok: false,
      offline: true,
      message: 'Firebase 설정이 아직 입력되지 않았습니다.',
    };
  }
  try {
    await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
    return { ok: true, offline: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { ok: false, offline: true, message: 'Firebase 연결 상태를 확인할 수 없습니다(오프라인 상태).' };
    }
    return { ok: true, offline: false };
  }
}
