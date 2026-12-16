import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  fetchGoogleDriveProfile,
  type GoogleDriveProfile,
} from '../services/googleDriveApi';
import {
  clearGoogleDriveAccessToken,
  getGoogleDriveAccessToken,
  initGoogleDriveAuth,
  signInGoogleDrive,
  signOutGoogleDrive,
} from '../services/googleDriveAuth';

export interface GoogleDriveState {
  connected: boolean;
  connecting: boolean;
  user: User | null;
  accessToken: string | null;
  profile: GoogleDriveProfile | null;
  error: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  handleTokenExpired: () => void;
}

export function useGoogleDrive(): GoogleDriveState {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleDriveAccessToken()
  );
  const [profile, setProfile] = useState<GoogleDriveProfile | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async (token: string) => {
    try {
      const info = await fetchGoogleDriveProfile(token);
      setProfile(info);
      setError(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memuat profil Google Drive.';
      setError(msg);
      if (msg.includes('berakhir') || msg.includes('Izin Google Drive')) {
        clearGoogleDriveAccessToken();
        setAccessToken(null);
        setProfile(null);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleDriveAuth(
      (authUser, token) => {
        setUser(authUser);
        setAccessToken(token);
        void loadProfile(token);
      },
      (authUser) => {
        setUser(authUser);
        setAccessToken(null);
        setProfile(null);
      },
      (authError) => {
        setError(authError);
      }
    );
    return unsubscribe;
  }, [loadProfile]);

  const connect = useCallback(async (): Promise<string | null> => {
    setConnecting(true);
    setError(null);
    try {
      const result = await signInGoogleDrive();
      setUser(result.user);
      setAccessToken(result.accessToken);
      await loadProfile(result.accessToken);
      return result.accessToken;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Login Google Drive dibatalkan atau gagal.';
      setError(msg);
      return null;
    } finally {
      setConnecting(false);
    }
  }, [loadProfile]);

  const disconnect = useCallback(async () => {
    setError(null);
    try {
      await signOutGoogleDrive();
    } finally {
      setUser(null);
      setAccessToken(null);
      setProfile(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) return;
    await loadProfile(accessToken);
  }, [accessToken, loadProfile]);

  const handleTokenExpired = useCallback(() => {
    clearGoogleDriveAccessToken();
    setAccessToken(null);
    setProfile(null);
    setError('Sesi Google Drive berakhir. Silakan masuk ulang dengan Google.');
  }, []);

  return {
    connected: Boolean(accessToken),
    connecting,
    user,
    accessToken,
    profile,
    error,
    connect,
    disconnect,
    refreshProfile,
    handleTokenExpired,
  };
}
