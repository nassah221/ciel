import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import { map } from '../../map/core/MapView';
import { toMapCoordinates } from '../../map/core/mapUtil';
import { speedFromKnots, speedUnitString } from '../../common/util/converter';
import { useAttributePreference } from '../../common/util/preferences';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useCatchCallback } from '../../reactHelper';
import fetchOrThrow from '../../common/util/fetchOrThrow';
import { animateSpring, project, rubberband } from '../../common/util/fluidPhysics';
import { triggerHaptic } from '../../common/util/haptics';
import { useSheetDrag } from '../../common/hooks/useSheetDrag';
import {
  BASE_INTERVAL_MS,
  SEEK_SECONDS,
  SPEED_CYCLE,
  buildReplayChapters,
  getCompassCardinal,
  isPositionAtRest,
} from './replayHelpers';

export const useReplayEngine = () => {
  const t = useTranslation();
  const timerRef = useRef();
  const [searchParams, setSearchParams] = useSearchParams();

  const defaultDeviceId = useSelector((state) => state.devices.selectedId);
  const devices = useSelector((state) => state.devices.items);

  const [positions, setPositions] = useState([]);
  const [index, setIndex] = useState(0);
  const firstAvailableDeviceId = useMemo(() => {
    const fromParam = Number(searchParams.get('deviceId'));
    if (fromParam) return fromParam;
    if (defaultDeviceId) return defaultDeviceId;
    const keys = Object.keys(devices || {});
    return keys.length > 0 ? Number(keys[0]) : null;
  }, [searchParams, defaultDeviceId, devices]);

  const [selectedDeviceId, setSelectedDeviceId] = useState(firstAvailableDeviceId);
  const [showCard, setShowCard] = useState(false);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const [playing, setPlaying] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speed, setSpeed] = useState(1);

  const speedUnit = useAttributePreference('speedUnit', 'kmh');
  const loaded = Boolean(from && to && !loading && positions.length > 0);

  useEffect(() => {
    if (!selectedDeviceId && firstAvailableDeviceId) {
      setSelectedDeviceId(firstAvailableDeviceId);
    }
  }, [selectedDeviceId, firstAvailableDeviceId]);

  // Auto-populate Today's range if user navigated to /replay without from/to
  useEffect(() => {
    if (!from && !to && firstAvailableDeviceId) {
      const next = new URLSearchParams(searchParams);
      next.set('deviceId', String(firstAvailableDeviceId));
      next.set('from', dayjs().startOf('day').toISOString());
      next.set('to', dayjs().endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    }
  }, [from, to, firstAvailableDeviceId, searchParams, setSearchParams]);

  const fetchReplayPositions = useCatchCallback(async (devId, queryFrom, queryTo) => {
    if (!devId || !queryFrom || !queryTo) return;
    setLoading(true);
    setPlaying(false);
    try {
      const query = new URLSearchParams({ deviceId: devId, from: queryFrom, to: queryTo });
      const response = await fetchOrThrow(`api/positions?${query.toString()}`);
      const data = await response.json();
      setIndex(0);
      setPositions(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const devId =
      Number(searchParams.get('deviceId')) || selectedDeviceId || firstAvailableDeviceId;
    if (devId && from && to) {
      setSelectedDeviceId(devId);
      fetchReplayPositions(devId, from, to);
    }
  }, [searchParams, from, to, selectedDeviceId, firstAvailableDeviceId, fetchReplayPositions]);

  const stepDay = useCallback(
    (deltaDays) => {
      const base = from ? dayjs(from) : dayjs();
      const target = base.add(deltaDays, 'day');
      if (target.startOf('day').isAfter(dayjs().startOf('day'))) return;
      const devId = selectedDeviceId || firstAvailableDeviceId;
      const next = new URLSearchParams(searchParams);
      if (devId) next.set('deviceId', String(devId));
      next.set('from', target.startOf('day').toISOString());
      next.set('to', target.endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    },
    [from, selectedDeviceId, firstAvailableDeviceId, searchParams, setSearchParams],
  );

  const selectDateString = useCallback(
    (yyyyMmDd) => {
      if (!yyyyMmDd) return;
      const target = dayjs(yyyyMmDd);
      if (!target.isValid()) return;
      const devId = selectedDeviceId || firstAvailableDeviceId;
      const next = new URLSearchParams(searchParams);
      if (devId) next.set('deviceId', String(devId));
      next.set('from', target.startOf('day').toISOString());
      next.set('to', target.endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    },
    [selectedDeviceId, firstAvailableDeviceId, searchParams, setSearchParams],
  );

  const isTodaySelected = useMemo(() => {
    if (!from) return true;
    return dayjs(from).isSame(dayjs(), 'day');
  }, [from]);

  const deviceName = useSelector((state) => {
    if (selectedDeviceId) {
      const device = state.devices.items[selectedDeviceId];
      if (device) return device.name;
    }
    return null;
  });

  const { chapters, parkedChapters } = useMemo(() => buildReplayChapters(positions), [positions]);

  useEffect(() => {
    if (playing && positions.length > 0) {
      const interval = Math.max(40, Math.round(BASE_INTERVAL_MS / speed));
      const stepPerTick = Math.max(1, Math.round(speed / 10));
      timerRef.current = setInterval(() => {
        setIndex((prev) => Math.min(prev + stepPerTick, positions.length - 1));
      }, interval);
    } else {
      clearInterval(timerRef.current);
    }
    return () => clearInterval(timerRef.current);
  }, [playing, speed, positions]);

  useEffect(() => {
    if (index >= positions.length - 1) {
      clearInterval(timerRef.current);
      setPlaying(false);
    }
  }, [index, positions]);

  const onPointClick = useCallback((_, newIndex) => {
    setIndex(newIndex);
  }, []);

  const dockCardRef = useRef(null);
  const infoWrapRef = useRef(null);
  const infoInnerRef = useRef(null);
  const showCardRef = useRef(showCard);
  showCardRef.current = showCard;
  const cancelSpringRef = useRef(null);
  const dockDragActiveRef = useRef(false);
  const dockDragLockedRef = useRef(false);
  const dockDragStateRef = useRef({
    interruptedSpring: false,
    fullH: 0,
    startH: 0,
    startTranslateY: 0,
  });

  const readDockTranslateY = () => {
    const tf = dockCardRef.current?.style.transform;
    if (!tf) return 0;
    const match3d = tf.match(/translate3d\([^,]+,\s*([-\d.]+)px/);
    if (match3d) return Number(match3d[1]) || 0;
    const matchY = tf.match(/translateY\(([-\d.]+)px\)/);
    return matchY ? Number(matchY[1]) || 0 : 0;
  };

  const cancelActiveSpring = useCallback(() => {
    if (!cancelSpringRef.current) return false;
    cancelSpringRef.current();
    cancelSpringRef.current = null;
    return true;
  }, []);

  const animateDockSpring = useCallback(
    (nextOpen, velocityPxPerSec = 0) => {
      cancelActiveSpring();
      const fullH = infoInnerRef.current?.offsetHeight ?? 0;
      const curH = infoWrapRef.current?.offsetHeight ?? 0;
      const curTranslateY = readDockTranslateY();
      const fromH = curH - curTranslateY;
      const toH = nextOpen ? fullH : 0;

      const finalize = () => {
        if (dockDragLockedRef.current) return;
        if (infoWrapRef.current) {
          infoWrapRef.current.style.height = nextOpen ? 'auto' : '0px';
          infoWrapRef.current.style.opacity = nextOpen ? '1' : '0';
          infoWrapRef.current.style.pointerEvents = nextOpen ? 'auto' : 'none';
        }
        if (dockCardRef.current) {
          dockCardRef.current.style.transition = '';
          dockCardRef.current.style.transform = '';
          dockCardRef.current.style.willChange = 'auto';
        }
      };

      if (Math.abs(toH - fromH) < 0.5 && Math.abs(velocityPxPerSec) < 10) {
        finalize();
        return;
      }

      if (dockCardRef.current) {
        dockCardRef.current.style.transition = 'none';
        dockCardRef.current.style.willChange = 'transform';
      }

      let settled = false;
      const cancel = animateSpring({
        from: fromH,
        to: toH,
        velocity: -velocityPxPerSec,
        dampingRatio: Math.abs(velocityPxPerSec) > 40 ? 0.85 : 0.94,
        response: 0.22,
        precision: 0.5,
        velocityPrecision: 8,
        onUpdate: (x) => {
          if (x < 0) {
            if (infoWrapRef.current) {
              infoWrapRef.current.style.height = '0px';
              infoWrapRef.current.style.opacity = '0';
            }
            if (dockCardRef.current) {
              dockCardRef.current.style.transform = `translate3d(0, ${(-x).toFixed(2)}px, 0)`;
            }
          } else {
            if (dockCardRef.current) {
              dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
            }
            if (infoWrapRef.current) {
              infoWrapRef.current.style.height = `${x.toFixed(2)}px`;
              infoWrapRef.current.style.opacity =
                fullH > 0
                  ? `${Math.min(1, x / Math.max(1, fullH * 0.65)).toFixed(3)}`
                  : nextOpen
                    ? '1'
                    : '0';
            }
          }
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          finalize();
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [cancelActiveSpring],
  );

  const setInfoDrawerOpen = useCallback(
    (nextOrFn) => {
      const next =
        typeof nextOrFn === 'function' ? nextOrFn(showCardRef.current) : Boolean(nextOrFn);
      if (next !== showCardRef.current) {
        triggerHaptic('snap');
      }
      setShowCard(next);
      animateDockSpring(next, 0);
    },
    [animateDockSpring],
  );

  useLayoutEffect(() => {
    if (!loaded || !infoWrapRef.current || dockDragActiveRef.current || cancelSpringRef.current) {
      return;
    }
    infoWrapRef.current.style.height = showCardRef.current ? 'auto' : '0px';
    infoWrapRef.current.style.opacity = showCardRef.current ? '1' : '0';
    infoWrapRef.current.style.pointerEvents = showCardRef.current ? 'auto' : 'none';
  }, [loaded]);

  const onMarkerClick = useCallback(
    (positionId) => {
      if (positionId) {
        setInfoDrawerOpen((prev) => !prev);
      }
    },
    [setInfoDrawerOpen],
  );

  const clampedIndex = Math.min(Math.max(index, 0), Math.max(positions.length - 1, 0));
  const currentPosition = positions[clampedIndex];
  const atEnd = index >= positions.length - 1;
  const seekFrames = Math.max(1, Math.round(((SEEK_SECONDS * 1000) / BASE_INTERVAL_MS) * speed));

  useEffect(() => {
    if (!currentPosition || !map) return undefined;
    const timer = setTimeout(
      () => {
        try {
          const coords = toMapCoordinates(currentPosition.longitude, currentPosition.latitude);
          const pt = map.project(coords);
          const dockEl = document.querySelector('[data-testid="replay-controls"]');
          const dockTop = dockEl ? dockEl.getBoundingClientRect().top : window.innerHeight - 180;
          if (pt.y > dockTop - 48 || pt.y < 48 || pt.x < 32 || pt.x > window.innerWidth - 32) {
            const bottomReserved = window.innerHeight - dockTop + 56;
            map.easeTo({
              center: coords,
              offset: [0, -Math.round(bottomReserved * 0.42)],
              duration: 260,
            });
          }
        } catch {
          // map not ready yet
        }
      },
      showCard ? 200 : 0,
    );
    return () => clearTimeout(timer);
  }, [currentPosition, showCard]);

  const activeParkedChapter = useMemo(
    () => parkedChapters.find((c) => clampedIndex >= c.startIdx && clampedIndex <= c.endIdx),
    [parkedChapters, clampedIndex],
  );

  const activeChapterIdx = useMemo(
    () => chapters.findIndex((c) => clampedIndex >= c.startIdx && clampedIndex <= c.endIdx),
    [chapters, clampedIndex],
  );

  const nextChapter =
    activeChapterIdx >= 0 && activeChapterIdx + 1 < chapters.length
      ? chapters[activeChapterIdx + 1]
      : null;

  const stepPrevChapterOrPoint = useCallback(() => {
    if (chapters.length > 1 && activeChapterIdx >= 0) {
      const cur = chapters[activeChapterIdx];
      if (clampedIndex > cur.startIdx + 2) {
        setIndex(cur.startIdx);
        return;
      }
      if (activeChapterIdx > 0) {
        setIndex(chapters[activeChapterIdx - 1].startIdx);
        return;
      }
    }
    setIndex((prev) => Math.max(prev - 1, 0));
  }, [chapters, activeChapterIdx, clampedIndex]);

  const stepNextChapterOrPoint = useCallback(() => {
    if (nextChapter) {
      setIndex(nextChapter.startIdx);
      return;
    }
    setIndex((prev) => Math.min(prev + 1, positions.length - 1));
  }, [nextChapter, positions.length]);

  const isCurrentlyAtRest = Boolean(activeParkedChapter || isPositionAtRest(currentPosition));
  const speedNumeric = currentPosition
    ? String(Math.round(speedFromKnots(currentPosition.speed || 0, speedUnit)))
    : '0';
  const speedUnitStr = speedUnitString(speedUnit, t);
  const compass = getCompassCardinal(currentPosition?.course);
  const rawPower =
    currentPosition?.attributes?.power ??
    (currentPosition?.attributes?.io7 != null ? Number(currentPosition.attributes.io7) / 10 : null);
  const voltage = rawPower != null && Number.isFinite(Number(rawPower)) ? Number(rawPower) : null;
  const ignition = Boolean(currentPosition?.attributes?.ignition);
  const rawStatus = currentPosition?.attributes?.status;
  const isFuelCut =
    rawStatus != null && !Number.isNaN(Number(rawStatus)) && (Number(rawStatus) & 0x08000000) === 0;
  const satCount = currentPosition?.attributes?.sat ?? currentPosition?.attributes?.io5 ?? null;

  const seekBy = useCallback(
    (direction) => {
      setIndex((prev) => {
        const target = prev + direction * seekFrames;
        return Math.min(Math.max(target, 0), positions.length - 1);
      });
    },
    [seekFrames, positions.length],
  );

  const togglePlay = useCallback(() => {
    if (!playing && index >= positions.length - 1) {
      setIndex(0);
      setPlaying(true);
    } else {
      setPlaying((prev) => !prev);
    }
  }, [playing, index, positions.length]);

  const cycleSpeed = useCallback(() => {
    setSpeed((prev) => {
      const idx = SPEED_CYCLE.indexOf(prev);
      return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    });
  }, []);

  /* Shneiderman rule 2 — keyboard accelerators for the transport row. Live only
     once positions are loaded and while no dialog/field owns the keyboard. */
  useEffect(() => {
    if (!loaded || dateModalOpen) {
      return undefined;
    }
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        event.target?.isContentEditable ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        setIndex((prev) => Math.max(prev - 1, 0));
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        setIndex((prev) => Math.min(prev + 1, positions.length - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loaded, dateModalOpen, positions.length, togglePlay]);

  const handleDownload = useCallback(() => {
    const query = new URLSearchParams({ deviceId: selectedDeviceId, from, to });
    window.location.assign(`api/positions/kml?${query.toString()}`);
  }, [selectedDeviceId, from, to]);

  // Whole-dock 1:1 vertical drag with rubber-band, momentum projection & interruptible spring
  const { dragHandlers: dockDragHandlers } = useSheetDrag({
    enabled: loaded,
    containerRef: dockCardRef,
    onDragStart: () => {
      dockDragActiveRef.current = true;
      dockDragLockedRef.current = false;
      const interruptedSpring = cancelActiveSpring();
      const fullH = infoInnerRef.current?.offsetHeight ?? 0;
      const startH = infoWrapRef.current?.offsetHeight ?? 0;
      const startTranslateY = readDockTranslateY();
      if (interruptedSpring && infoWrapRef.current) {
        infoWrapRef.current.style.height = `${startH}px`;
      }
      dockDragStateRef.current = {
        interruptedSpring,
        fullH,
        startH,
        startTranslateY,
      };
      return true;
    },
    onDragLock: () => {
      dockDragLockedRef.current = true;
      if (dockCardRef.current) {
        dockCardRef.current.style.transition = 'none';
        dockCardRef.current.style.willChange = 'transform';
      }
    },
    onDragMove: ({ dy }) => {
      const st = dockDragStateRef.current;
      const rawH = st.startH - st.startTranslateY - dy;
      if (rawH < 0) {
        if (infoWrapRef.current) {
          infoWrapRef.current.style.height = '0px';
          infoWrapRef.current.style.opacity = '0';
        }
        if (dockCardRef.current) {
          const pullDown = rubberband(-rawH, 160, 0.48);
          dockCardRef.current.style.transform = `translate3d(0, ${pullDown.toFixed(2)}px, 0)`;
        }
      } else if (rawH > st.fullH) {
        if (dockCardRef.current) {
          dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
        }
        if (infoWrapRef.current) {
          const overshootH = st.fullH + rubberband(rawH - st.fullH, 180, 0.5);
          infoWrapRef.current.style.height = `${overshootH.toFixed(2)}px`;
          infoWrapRef.current.style.opacity = '1';
        }
      } else {
        if (dockCardRef.current) {
          dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
        }
        if (infoWrapRef.current) {
          infoWrapRef.current.style.height = `${rawH.toFixed(2)}px`;
          infoWrapRef.current.style.opacity =
            st.fullH > 0 ? `${Math.min(1, rawH / Math.max(1, st.fullH * 0.65)).toFixed(3)}` : '0';
        }
      }
    },
    onDragEnd: ({ dy, vyPxPerSec, wasLocked }) => {
      dockDragActiveRef.current = false;
      dockDragLockedRef.current = false;
      const st = dockDragStateRef.current;
      const interruptedSpring = st.interruptedSpring;
      st.interruptedSpring = false;
      if (!wasLocked) {
        if (interruptedSpring) {
          animateDockSpring(showCardRef.current, 0);
        }
        return;
      }

      const liveH = Math.max(0, Math.min(st.fullH, st.startH - st.startTranslateY - dy));
      const projectedH = liveH + project(-vyPxPerSec, 0.996);

      const nextShowCard = showCardRef.current
        ? !(dy > 16 || vyPxPerSec > 130 || projectedH < st.fullH * 0.65)
        : dy < -16 || vyPxPerSec < -130 || projectedH > st.fullH * 0.28;

      if (nextShowCard !== showCardRef.current) {
        triggerHaptic('snap');
      }
      setShowCard(nextShowCard);
      animateDockSpring(nextShowCard, vyPxPerSec);
    },
    onDragCancel: ({ wasLocked }) => {
      dockDragActiveRef.current = false;
      dockDragLockedRef.current = false;
      const st = dockDragStateRef.current;
      const interruptedSpring = st.interruptedSpring;
      st.interruptedSpring = false;
      if (wasLocked || interruptedSpring) {
        animateDockSpring(showCardRef.current, 0);
      }
    },
  });

  useEffect(() => () => cancelActiveSpring(), [cancelActiveSpring]);

  return {
    positions,
    index,
    setIndex,
    selectedDeviceId,
    deviceName,
    showCard,
    setInfoDrawerOpen,
    dateModalOpen,
    setDateModalOpen,
    from,
    loaded,
    loading,
    playing,
    setPlaying,
    isScrubbing,
    setIsScrubbing,
    speed,
    speedUnit,
    speedNumeric,
    speedUnitStr,
    isTodaySelected,
    chapters,
    parkedChapters,
    activeParkedChapter,
    nextChapter,
    clampedIndex,
    currentPosition,
    atEnd,
    isCurrentlyAtRest,
    compass,
    voltage,
    ignition,
    isFuelCut,
    satCount,
    dockCardRef,
    infoWrapRef,
    infoInnerRef,
    dockDragHandlers,
    onPointClick,
    onMarkerClick,
    stepDay,
    selectDateString,
    stepPrevChapterOrPoint,
    stepNextChapterOrPoint,
    seekBy,
    togglePlay,
    cycleSpeed,
    handleDownload,
  };
};
