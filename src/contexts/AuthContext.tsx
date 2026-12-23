'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { getFirebaseAuth } from '@/lib/firebase/client';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import {
  AUTH_INIT_DELAY_MS,
  authLifecycleIsPending,
  createAuthLifecycle,
  initialAuthLifecycleSnapshot,
  type AuthLifecycle,
  type AuthLifecyclePhase,
  type AuthLifecycleSnapshot,
} from '@/lib/firebase/authLifecycle';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  authStatus: AuthLifecyclePhase;
  configError: string | null;
  retryingAuth: boolean;
  retryAuth: () => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const INITIAL_AUTH: AuthLifecycleSnapshot<User> = initialAuthLifecycleSnapshot<User>();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthLifecycleSnapshot<User>>(INITIAL_AUTH);
  const lifecycleRef = useRef<AuthLifecycle<User> | null>(null);

  useEffect(() => {
    const lifecycle = createAuthLifecycle<User>({
      delayMs: AUTH_INIT_DELAY_MS,
      onChange: setAuthState,
      adapter: {
        isConfigured: isFirebaseConfigured,
        acquire: () => {
          const auth = getFirebaseAuth();
          return {
            subscribe: (onUser) => onAuthStateChanged(auth, onUser),
            currentUser: () => auth.currentUser,
            signOut: () => firebaseSignOut(auth),
          };
        },
        restart: () => {
          window.location.reload();
        },
        setTimer: (callback, ms) => window.setTimeout(callback, ms),
        clearTimer: (id) => window.clearTimeout(id as number),
      },
    });
    lifecycleRef.current = lifecycle;
    lifecycle.start();

    return () => {
      lifecycle.dispose();
      if (lifecycleRef.current === lifecycle) lifecycleRef.current = null;
    };
  }, []);

  const retryAuth = useCallback(() => {
    lifecycleRef.current?.retry();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    lifecycleRef.current?.beginSignIn();
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }, []);

  const signOut = useCallback(async () => {
    const lifecycle = lifecycleRef.current;
    if (lifecycle) {
      await lifecycle.signOut();
      return;
    }
    const auth = getFirebaseAuth();
    await firebaseSignOut(auth);
  }, []);

  const user = authState.user;
  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  const configError = authState.failure ? authState.failureMessage : null;

  const value = useMemo(
    () => ({
      user,
      loading: authLifecycleIsPending(authState.phase),
      authStatus: authState.phase,
      configError,
      retryingAuth: authState.retrying,
      retryAuth,
      signInWithGoogle,
      signOut,
      getIdToken,
    }),
    [user, authState.phase, authState.retrying, configError, retryAuth, signInWithGoogle, signOut, getIdToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
