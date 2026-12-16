import { getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'consent select_account',
});

let isSigningIn = false;
// Cache OAuth access token strictly in memory (never in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/popup-blocked':
      return 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini atau buka aplikasi langsung di tab browser baru.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login Google dibatalkan sebelum selesai. Silakan klik tombol Sign in with Google untuk mencoba kembali.';
    case 'auth/unauthorized-domain':
      return `Domain ${typeof window !== 'undefined' ? window.location.hostname : 'aplikasi'} belum terdaftar di Firebase Auth. Hubungi pengelola untuk menambahkan domain ini.`;
    case 'auth/network-request-failed':
      return 'Koneksi ke layanan login Google terputus. Periksa jaringan internet Anda lalu coba kembali.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Browser dalam aplikasi tidak mendukung pop-up login. Buka tautan ini di Chrome atau Safari lalu coba masuk kembali.';
    default:
      if (err instanceof Error && err.message && !err.message.startsWith('Firebase:')) {
        return err.message;
      }
      return 'Login Google Drive gagal atau dibatalkan. Silakan coba masuk kembali.';
  }
}

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthMissing?: (user: User | null) => void,
  onAuthError?: (message: string) => void
): () => void {
  void getRedirectResult(auth)
    .then((result) => {
      if (!result) return;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        onAuthSuccess?.(result.user, cachedAccessToken);
      }
    })
    .catch((err) => {
      onAuthError?.(formatFirebaseAuthError(err));
    });

  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
      return;
    }
    if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthMissing?.(user ?? null);
    }
  });
}

export async function signInGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Gagal mendapatkan token akses Google Drive. Pastikan semua izin Google Drive dicentang saat masuk.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
    if (
      isTopLevelWindow &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, provider);
      throw new Error('Mengalihkan ke halaman login Google...');
    }
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleDriveAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}
