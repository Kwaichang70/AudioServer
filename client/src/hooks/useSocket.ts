import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  SOCKET_CONNECT_TIMEOUT,
  SOCKET_RECONNECT_DELAY,
  SOCKET_RECONNECT_DELAY_MAX,
  STORAGE_KEYS,
} from '../constants.js';
import { SESSION_LOST_EVENT } from '../context/AuthContext.js';
import { api, ApiError, getClientId } from '../api/client.js';
import type {
  DispatchStatus,
  PlaybackQueueEvent,
  PlaybackSnapshot,
  PlaybackStateEvent,
  PlaybackTrackChangedEvent,
  SleepTimer,
  RadioState,
  ZoneSummary,
} from '../api/types.js';

interface DevicePlaybackUpdate {
  deviceId: string;
  state: 'playing' | 'paused' | 'stopped';
  position: number;
  duration: number;
  volume: number;
}

export interface LibraryScanProgress {
  isScanning: boolean;
  phase: 'idle' | 'discovering' | 'scanning' | 'cleaning' | 'done';
  processedFiles: number;
  totalFiles: number;
  newTracks: number;
  updatedTracks: number;
  removedTracks: number;
  artists: number;
  albums: number;
  tracks: number;
  errors: number;
  currentDir?: string;
  currentFile?: string;
  relinkedTracks?: number;
  missingTracks?: number;
  recoveredTracks?: number;
  doubtfulTracks?: number;
  failedRoots?: Array<{ path: string; error: string; failedDirs: string[] }>;
}

interface ServerToClientEvents {
  'playback:snapshot': (snapshot: PlaybackSnapshot) => void;
  'playback:queue': (event: PlaybackQueueEvent) => void;
  'playback:state': (event: PlaybackStateEvent) => void;
  'playback:track-changed': (event: PlaybackTrackChangedEvent) => void;
  'playback:dispatch': (status: DispatchStatus) => void;
  'playback:sleep': (event: { zoneId: string; sleep: SleepTimer | null }) => void;
  'playback:radio': (event: RadioState & { zoneId: string }) => void;
  'device:playback-update': (update: DevicePlaybackUpdate) => void;
  'library:scan-progress': (progress: LibraryScanProgress) => void;
  'zones:changed': (zones: ZoneSummary[]) => void;
  'session:revoked': () => void;
}

interface ClientToServerEvents {
  'device:subscribe': (deviceId: string) => void;
  'device:unsubscribe': (deviceId: string) => void;
  'playback:sync': () => void;
}

interface UseSocketReturn {
  connected: boolean;
  /** The rooms the server knows about (V10). */
  zones: ZoneSummary[];
  deviceUpdate: DevicePlaybackUpdate | null;
  /** Full session state, delivered on every (re)connect and on requestSync(). */
  snapshot: PlaybackSnapshot | null;
  queueEvent: PlaybackQueueEvent | null;
  trackChanged: PlaybackTrackChangedEvent | null;
  /** Server-side dispatch progress/errors for the active device. */
  dispatch: DispatchStatus | null;
  /** The sleep timer of this room, pushed when any client sets or cancels one (E01). */
  sleep: { zoneId: string; sleep: SleepTimer | null } | null;
  /** This room's radio after a switch, a top-up or running dry (R08.1). */
  radio: (RadioState & { zoneId: string }) | null;
  scanProgress: LibraryScanProgress | null;
  subscribeDevice: (deviceId: string) => void;
  unsubscribeDevice: (deviceId: string) => void;
  requestSync: () => void;
  /** Try to connect now instead of waiting for the next attempt. */
  reconnect: () => void;
  /**
   * Only keep playback events of this room (V10). Every zone broadcasts on
   * the same socket; without the filter the kitchen's queue would land in the
   * living room's UI.
   */
  setZoneFilter: (zoneId: string | null) => void;
}

export function useSocket(): UseSocketReturn {
  const socketRef = useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const [connected, setConnected] = useState(false);
  const [deviceUpdate, setDeviceUpdate] = useState<DevicePlaybackUpdate | null>(null);
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);
  const [queueEvent, setQueueEvent] = useState<PlaybackQueueEvent | null>(null);
  const [trackChanged, setTrackChanged] = useState<PlaybackTrackChangedEvent | null>(null);
  const [dispatch, setDispatch] = useState<DispatchStatus | null>(null);
  const [sleep, setSleep] = useState<{ zoneId: string; sleep: SleepTimer | null } | null>(null);
  const [radio, setRadio] = useState<(RadioState & { zoneId: string }) | null>(null);
  const [scanProgress, setScanProgress] = useState<LibraryScanProgress | null>(null);
  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const subscribedDeviceRef = useRef<string | null>(null);
  const zoneRef = useRef<string | null>(null);
  /** The login is gone: no attempt may follow until this hook is mounted again. */
  const stoppedRef = useRef(false);

  /** Events of another room are not ours; one without a zone is (pre-V10 server). */
  const mine = useCallback(
    <T extends { zoneId?: string }>(setter: Dispatch<SetStateAction<T | null>>) =>
      (event: T): void => {
        if (event.zoneId && zoneRef.current && event.zoneId !== zoneRef.current) return;
        setter(event);
      },
    [],
  );

  /**
   * Send only over a live connection. The library keeps what is sent while
   * offline and delivers it on reconnect, which would replay every room and
   * speaker chosen in between; `connect` below sends the current choice once.
   */
  const emitLive = useCallback((event: keyof ClientToServerEvents, deviceId?: string) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    if (event === 'playback:sync') socket.emit(event);
    else if (deviceId) socket.emit(event, deviceId);
  }, []);

  const reconnect = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.connected || stoppedRef.current) return;
    // connect() alone does nothing while the library waits out a delay.
    socket.disconnect();
    socket.connect();
  }, []);

  useEffect(() => {
    stoppedRef.current = false;
    // A function, not a value: every (re)connect sends the token as it is
    // now, so a renewed token is used after a reconnect (B06).
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
      auth: (cb) =>
        cb({ token: localStorage.getItem(STORAGE_KEYS.authToken), clientId: getClientId() }),
      reconnection: true,
      reconnectionDelay: SOCKET_RECONNECT_DELAY,
      reconnectionDelayMax: SOCKET_RECONNECT_DELAY_MAX,
      reconnectionAttempts: Infinity,
      timeout: SOCKET_CONNECT_TIMEOUT,
    });

    socketRef.current = socket;

    // The library retries a lost network by itself. It does not after the
    // server refused or closed the connection; those retries are ours, at
    // once the first time and then with the same growing, bounded delay.
    let refusals = 0;
    let retryTimer: number | undefined;
    const retryRefused = () => {
      if (stoppedRef.current) return;
      window.clearTimeout(retryTimer);
      const attempt = refusals++;
      if (attempt === 0) {
        socket.connect();
        return;
      }
      retryTimer = window.setTimeout(
        () => socket.connect(),
        Math.min(SOCKET_RECONNECT_DELAY * 2 ** (attempt - 1), SOCKET_RECONNECT_DELAY_MAX),
      );
    };

    socket.on('connect', () => {
      refusals = 0;
      setConnected(true);
      // Re-subscribe to device after reconnect. The server sends the rooms
      // and one snapshot per room by itself.
      const deviceId = subscribedDeviceRef.current;
      if (deviceId && deviceId !== 'browser') socket.emit('device:subscribe', deviceId);
    });

    socket.on('disconnect', (reason) => {
      setConnected(false);
      if (reason === 'io server disconnect') retryRefused();
    });

    // The server closes sockets whose login session was revoked (logout on
    // another device, admin reset). Tell AuthContext so the UI shows the
    // login screen instead of silently reconnecting forever.
    const sessionLost = () => {
      stoppedRef.current = true;
      window.clearTimeout(retryTimer);
      socket.disconnect();
      window.dispatchEvent(new Event(SESSION_LOST_EVENT));
    };
    socket.on('session:revoked', sessionLost);
    // A refused handshake may be an old token (renewed meanwhile) or a server
    // that is restarting: ask the server about the login itself before
    // signing out, and try again when it is still valid (B06).
    socket.on('connect_error', (err: Error) => {
      if (stoppedRef.current) return;
      if (!/authentication/i.test(err.message)) {
        // `active`: the library is already going to try again.
        if (!socket.active) retryRefused();
        return;
      }
      api
        .getMe()
        .then((me) => {
          if (me.data) retryRefused();
          else sessionLost();
        })
        .catch((e: unknown) => {
          if (e instanceof ApiError && e.isUnauthorized) sessionLost();
          else retryRefused();
        });
    });

    socket.on('device:playback-update', setDeviceUpdate);
    socket.on('playback:snapshot', mine(setSnapshot));
    socket.on('playback:queue', mine(setQueueEvent));
    socket.on('playback:track-changed', mine(setTrackChanged));
    socket.on('playback:dispatch', mine(setDispatch));
    socket.on('playback:sleep', mine(setSleep));
    socket.on('playback:radio', mine(setRadio));
    socket.on('zones:changed', setZones);
    socket.on('library:scan-progress', setScanProgress);

    return () => {
      stoppedRef.current = true;
      window.clearTimeout(retryTimer);
      socket.disconnect();
    };
    // `mine` is stable (useCallback with no dependencies); the socket is set
    // up once for the life of the provider.
  }, [mine]);

  const subscribeDevice = useCallback(
    (deviceId: string) => {
      // Unsubscribe from previous device
      if (subscribedDeviceRef.current && subscribedDeviceRef.current !== deviceId) {
        emitLive('device:unsubscribe', subscribedDeviceRef.current);
      }
      subscribedDeviceRef.current = deviceId;
      if (deviceId !== 'browser') {
        emitLive('device:subscribe', deviceId);
      }
    },
    [emitLive],
  );

  const unsubscribeDevice = useCallback(
    (deviceId: string) => {
      emitLive('device:unsubscribe', deviceId);
      if (subscribedDeviceRef.current === deviceId) {
        subscribedDeviceRef.current = null;
      }
    },
    [emitLive],
  );

  const requestSync = useCallback(() => emitLive('playback:sync'), [emitLive]);

  const setZoneFilter = useCallback(
    (zoneId: string | null) => {
      if (zoneRef.current === zoneId) return;
      zoneRef.current = zoneId;
      // The room changed: ask for its snapshot instead of showing the old one.
      emitLive('playback:sync');
    },
    [emitLive],
  );

  // Foreground again (V08.4): the phone may have missed every event while
  // asleep. Ask for a fresh snapshot instead of trusting stale state; a
  // socket that dropped meanwhile reconnects at once and gets one too. The
  // same when the network is back while the app stayed in view (a tablet).
  useEffect(() => {
    const wake = () => {
      if (socketRef.current?.connected) emitLive('playback:sync');
      else reconnect();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', wake);
    };
  }, [emitLive, reconnect]);

  return useMemo(
    () => ({
      connected,
      zones,
      deviceUpdate,
      snapshot,
      queueEvent,
      trackChanged,
      dispatch,
      sleep,
      radio,
      scanProgress,
      subscribeDevice,
      unsubscribeDevice,
      requestSync,
      reconnect,
      setZoneFilter,
    }),
    [
      connected,
      zones,
      deviceUpdate,
      snapshot,
      queueEvent,
      trackChanged,
      dispatch,
      sleep,
      radio,
      scanProgress,
      subscribeDevice,
      unsubscribeDevice,
      requestSync,
      reconnect,
      setZoneFilter,
    ],
  );
}
