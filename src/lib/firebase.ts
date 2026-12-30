import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

// Use explicit provisioned Firestore database ID from ProvisionFirebase
const configWithDb = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};
export const FIRESTORE_DATABASE_ID =
  configWithDb.firestoreDatabaseId || 'ai-studio-bc2df6ed-b062-4a79-aa9c-f19a72a29bb1';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);

const driveProvider = new GoogleAuthProvider();
driveProvider.addScope(DRIVE_READONLY_SCOPE);
driveProvider.setCustomParameters({ prompt: 'select_account' });

const basicProvider = new GoogleAuthProvider();
basicProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatAuthError(err: unknown): {
  code: string;
  message: string;
  canTryBasic: boolean;
} {
  const rawCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err || '');

  switch (rawCode) {
    case 'auth/popup-blocked':
      return {
        code: rawCode,
        message: 'Pop-up was blocked by your browser (auth/popup-blocked). Allow pop-ups for this site, or open Boi Pora in its own browser tab.',
        canTryBasic: false,
      };
    case 'auth/popup-closed-by-user':
      return {
        code: rawCode,
        message: 'The Google sign-in window closed before finishing (auth/popup-closed-by-user). Try again, or sign in without Google Drive access if Drive consent was rejected.',
        canTryBasic: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        message: 'A previous sign-in window was already open (auth/cancelled-popup-request). Please try again.',
        canTryBasic: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        message: `This domain (${window.location.hostname}) is not authorized in Firebase Auth (auth/unauthorized-domain). Add it under Authorized domains in Firebase Console.`,
        canTryBasic: false,
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        message: 'Google Sign-In is disabled in Firebase Auth settings (auth/operation-not-allowed). Enable Google in Firebase Console > Authentication > Sign-in method.',
        canTryBasic: false,
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        message: 'Network error during Google Sign-In (auth/network-request-failed). Check your internet connection and try again.',
        canTryBasic: false,
      };
    case 'auth/web-storage-unsupported':
      return {
        code: rawCode,
        message: 'Browser storage/cookies are blocked inside this view (auth/web-storage-unsupported). Open Boi Pora in a standalone browser tab to sign in.',
        canTryBasic: false,
      };
    case 'auth/internal-error':
      return {
        code: rawCode,
        message: 'Google Sign-In encountered an internal error (auth/internal-error). You can try signing in without Google Drive access, or open this app in a standalone tab.',
        canTryBasic: true,
      };
    default:
      return {
        code: rawCode || 'unknown',
        message: rawCode
          ? `Google Sign-In failed (${rawCode}): ${rawMsg}`
          : `Google Sign-In failed: ${rawMsg || 'Unknown error'}`,
        canTryBasic: true,
      };
  }
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (onAuthSuccess && !isSigningIn) onAuthSuccess(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      if (onAuthFailure && !isSigningIn) onAuthFailure();
    }
  });
}

export async function googleSignIn(includeDriveScope = true): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const selectedProvider = includeDriveScope ? driveProvider : basicProvider;
    const result = await signInWithPopup(auth, selectedProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = includeDriveScope ? (credential?.accessToken ?? null) : null;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function connectGoogleDrive(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  return googleSignIn(true);
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
