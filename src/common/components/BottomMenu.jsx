import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import { Paper, Box, useTheme } from '@mui/material';

import MapOutlinedIcon from '@material-symbols/svg-600/rounded/map.svg?react';
import MapFilledIcon from '@material-symbols/svg-600/rounded/map-fill.svg?react';
import ReportsOutlinedIcon from '@material-symbols/svg-600/rounded/description.svg?react';
import ReportsFilledIcon from '@material-symbols/svg-600/rounded/description-fill.svg?react';
import SettingsOutlinedIcon from '@material-symbols/svg-600/rounded/settings.svg?react';
import SettingsFilledIcon from '@material-symbols/svg-600/rounded/settings-fill.svg?react';
import LogoutIcon from '@material-symbols/svg-600/rounded/logout.svg?react';

import { sessionActions } from '../../store';
import { useTranslation } from './LocalizationProvider';
import { useRestriction } from '../util/permissions';
import { nativePostMessage } from './NativeInterface';
import { cleanupCurrentSessionOnLogout } from '../util/linkedSessions';
import { getTotalPendingCount } from '../util/fuelLedger';
import {
  animateSpringWAAPI,
  prefersReducedMotion,
  project,
  readScaleY,
  readTranslateX,
  rubberband,
} from '../util/fluidPhysics';
import { triggerHaptic } from '../util/haptics';

const readScaleX = (element) => {
  if (!element || typeof getComputedStyle !== 'function') return 1;
  try {
    const transform = getComputedStyle(element).transform;
    if (!transform || transform === 'none') return 1;
    if (typeof DOMMatrixReadOnly !== 'undefined') {
      const matrix = new DOMMatrixReadOnly(transform);
      return Number.isFinite(matrix.a) && matrix.a > 0 ? matrix.a : 1;
    }
    const match = transform.match(/^matrix(?:3d)?\(([^)]+)\)$/);
    if (match) {
      const first = Number.parseFloat(match[1].split(',')[0]);
      return Number.isFinite(first) && first > 0 ? first : 1;
    }
  } catch {
    return 1;
  }
  return 1;
};

const getSlotCenter = (slot) => slot.left + slot.width / 2;

const findNearestSlotIndex = (slots, centerX) => {
  if (!slots.length) return -1;
  let bestIdx = 0;
  let bestDist = Math.abs(getSlotCenter(slots[0]) - centerX);
  for (let i = 1; i < slots.length; i += 1) {
    const dist = Math.abs(getSlotCenter(slots[i]) - centerX);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
};

const interpolateSlotWidth = (slots, centerX) => {
  if (!slots.length) return 0;
  if (slots.length === 1 || centerX <= getSlotCenter(slots[0])) {
    return slots[0].width;
  }
  const last = slots.length - 1;
  if (centerX >= getSlotCenter(slots[last])) {
    return slots[last].width;
  }
  for (let i = 0; i < last; i += 1) {
    const c0 = getSlotCenter(slots[i]);
    const c1 = getSlotCenter(slots[i + 1]);
    if (centerX >= c0 && centerX <= c1) {
      const span = c1 - c0;
      const t = span > 0 ? (centerX - c0) / span : 0;
      return slots[i].width + (slots[i + 1].width - slots[i].width) * t;
    }
  }
  return slots[last].width;
};

const scrollActivePageToTop = () => {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = reduced ? 'auto' : 'smooth';
  const shell =
    document.querySelector('.page-scroll-shell') ||
    document.querySelector('[data-scroll-container="page"]');
  if (shell) {
    shell.scrollTo({ top: 0, behavior });
  }
};

// Material 3 Expressive NavigationBar:
// - 'docked': 64px edge-to-edge bar inside the desktop expanded sidebar
// - 'floating-pill': 64px centered mobile stadium capsule (vertical icon + label)
// - 'floating-horizontal': 52px compact desktop capsule (horizontal icon + label)
const BottomMenu = ({ floating = false, variant }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const t = useTranslation();

  const resolvedVariant = variant || (floating ? 'floating-horizontal' : 'docked');
  const isDocked = resolvedVariant === 'docked';
  const isHorizontal = resolvedVariant === 'floating-horizontal';

  const readonly = useRestriction('readonly');
  const disableReports = useRestriction('disableReports');
  const devices = useSelector((state) => state.devices.items);
  const user = useSelector((state) => state.session.user);
  const socket = useSelector((state) => state.session.socket);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const totalPendingCount = getTotalPendingCount(devices);

  const currentSelection = () => {
    if (location.pathname.startsWith('/settings')) {
      return 'settings';
    }
    if (location.pathname.startsWith('/reports')) {
      return 'reports';
    }
    if (location.pathname === '/') {
      return 'map';
    }
    return null;
  };

  const tabs = [
    {
      value: 'map',
      label: t('mapTitle'),
      OutlinedIcon: MapOutlinedIcon,
      FilledIcon: MapFilledIcon,
      dot: socket === false ? { color: tok.crimson.solid, srText: 'disconnected' } : null,
    },
    ...(disableReports
      ? []
      : [
          {
            value: 'reports',
            label: t('reportTitle'),
            OutlinedIcon: ReportsOutlinedIcon,
            FilledIcon: ReportsFilledIcon,
            dot:
              totalPendingCount > 0
                ? {
                    color: tok.amber.solid,
                    testId: 'reports-nav-pending-badge',
                    srText: `${totalPendingCount} unlogged ${totalPendingCount === 1 ? 'refuel' : 'refuels'}`,
                  }
                : null,
          },
        ]),
    ...(readonly
      ? [
          {
            value: 'logout',
            label: t('loginLogout'),
            OutlinedIcon: LogoutIcon,
            FilledIcon: LogoutIcon,
            dot: null,
          },
        ]
      : [
          {
            value: 'settings',
            label: t('settingsTitle'),
            OutlinedIcon: SettingsOutlinedIcon,
            FilledIcon: SettingsFilledIcon,
            dot: null,
          },
        ]),
  ];

  const [previewIndex, setPreviewIndex] = useState(null);
  const containerRef = useRef(null);
  const lensRef = useRef(null);
  const tabsRef = useRef([]);
  const slotsRef = useRef([]);
  const baseWidthRef = useRef(0);
  const prevLayoutKeyRef = useRef('');
  const currentLensRef = useRef({ left: 0, width: 0 });
  const hasPositionedRef = useRef(false);
  const cancelSpringRef = useRef(null);
  const springTargetIdxRef = useRef(null);
  const suppressClickUntilRef = useRef(0);
  const dragRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startLeft: 0,
    startWidth: 0,
    currentLeft: 0,
    currentWidth: 0,
    moved: false,
    samples: [],
    lastPreviewIdx: -1,
  });

  const selection = currentSelection();
  const activeIndex = tabs.findIndex((tab) => tab.value === selection);
  const prevActiveIndexRef = useRef(activeIndex);
  const displayActiveIndex = previewIndex ?? activeIndex;

  const buildLensTransform = useCallback((left, width, scale = 1) => {
    const baseW = baseWidthRef.current || width;
    const sx = baseW > 0 ? width / baseW : 1;
    const parts = [`translate3d(${left.toFixed(2)}px, 0, 0)`];
    if (Math.abs(sx - 1) >= 0.001) {
      parts.push(`scaleX(${sx.toFixed(4)})`);
    }
    if (Math.abs(scale - 1) >= 0.001) {
      parts.push(`scaleY(${scale.toFixed(4)})`);
    }
    return parts.join(' ');
  }, []);

  const applyLens = useCallback(
    (left, width, { scale = 1, opacity = 1, willChange = 'auto' } = {}) => {
      const lens = lensRef.current;
      if (!lens) return;
      currentLensRef.current = { left, width };
      lens.style.transform = buildLensTransform(left, width, scale);
      lens.style.opacity = String(opacity);
      lens.style.willChange = willChange;
    },
    [buildLensTransform],
  );

  const measureSlots = useCallback(() => {
    const next = [];
    for (let i = 0; i < tabs.length; i += 1) {
      const el = tabsRef.current[i];
      if (el) {
        next.push({ left: el.offsetLeft, width: el.offsetWidth });
      }
    }
    slotsRef.current = next;
    return next;
  }, [tabs.length]);

  const startLensSpring = useCallback(
    (
      toLeft,
      toWidth,
      { velocity = 0, dampingRatio = 0.88, response = 0.19, targetIdx = null } = {},
    ) => {
      const wasAnimating = Boolean(cancelSpringRef.current);
      cancelSpringRef.current?.();
      cancelSpringRef.current = null;
      springTargetIdxRef.current = targetIdx;

      const lens = lensRef.current;
      const baseW = baseWidthRef.current || toWidth;
      const hasComputed =
        lens &&
        typeof getComputedStyle === 'function' &&
        getComputedStyle(lens).transform &&
        getComputedStyle(lens).transform !== 'none';
      const fromLeft =
        wasAnimating && lens
          ? readTranslateX(lens)
          : hasComputed
            ? readTranslateX(lens)
            : currentLensRef.current.left;
      const fromWidth =
        wasAnimating && lens && baseW > 0
          ? baseW * readScaleX(lens)
          : currentLensRef.current.width || toWidth;
      const fromScaleY = lens && hasComputed ? readScaleY(lens) : 1;

      if (
        prefersReducedMotion() ||
        !lens ||
        currentLensRef.current.width <= 0 ||
        (Math.abs(fromLeft - toLeft) < 0.5 &&
          Math.abs(fromWidth - toWidth) < 0.5 &&
          Math.abs(fromScaleY - 1) < 0.001 &&
          Math.abs(velocity) < 10)
      ) {
        applyLens(toLeft, toWidth, { scale: 1, opacity: 1, willChange: 'auto' });
        springTargetIdxRef.current = null;
        return;
      }

      lens.style.opacity = '1';
      lens.style.willChange = 'transform';
      currentLensRef.current = { left: toLeft, width: toWidth };

      const deltaLeft = toLeft - fromLeft;
      const fromScaleX = baseW > 0 ? fromWidth / baseW : 1;
      const toScaleX = baseW > 0 ? toWidth / baseW : 1;
      const needsScaleX = Math.abs(fromScaleX - 1) >= 0.001 || Math.abs(toScaleX - 1) >= 0.001;
      const needsScaleY = Math.abs(fromScaleY - 1) >= 0.001;
      const buildTransform = (x) => {
        const progress =
          Math.abs(deltaLeft) > 0.5 ? Math.max(0, Math.min(1, (x - fromLeft) / deltaLeft)) : 1;
        const sx = fromScaleX + (toScaleX - fromScaleX) * progress;
        const sy = fromScaleY + (1 - fromScaleY) * progress;
        const parts = [`translate3d(${x.toFixed(2)}px, 0, 0)`];
        if (needsScaleX) {
          parts.push(`scaleX(${sx.toFixed(4)})`);
        }
        if (needsScaleY && Math.abs(sy - 1) >= 0.001) {
          parts.push(`scaleY(${sy.toFixed(4)})`);
        }
        return parts.join(' ');
      };

      cancelSpringRef.current = animateSpringWAAPI(lens, {
        from: fromLeft,
        to: toLeft,
        velocity,
        dampingRatio,
        response,
        buildTransform,
        onComplete: () => {
          applyLens(toLeft, toWidth, { scale: 1, opacity: 1, willChange: 'auto' });
          cancelSpringRef.current = null;
          springTargetIdxRef.current = null;
        },
      });
    },
    [applyLens],
  );

  useLayoutEffect(() => {
    if (isDocked) {
      hasPositionedRef.current = false;
      baseWidthRef.current = 0;
      prevLayoutKeyRef.current = '';
      prevActiveIndexRef.current = activeIndex;
      return undefined;
    }

    const layoutKey = `${resolvedVariant}:${tabs.length}`;
    const syncToActive = (allowSpring) => {
      const slots = measureSlots();
      if (dragRef.current.active) return;

      const needsBaseWidth =
        !allowSpring || baseWidthRef.current <= 0 || prevLayoutKeyRef.current !== layoutKey;
      if (needsBaseWidth && slots.length) {
        const baseIdx = activeIndex >= 0 && slots[activeIndex] ? activeIndex : 0;
        const nextBaseW = slots[baseIdx]?.width || 0;
        if (nextBaseW > 0) {
          baseWidthRef.current = nextBaseW;
          if (lensRef.current) {
            lensRef.current.style.width = `${nextBaseW}px`;
          }
        }
        prevLayoutKeyRef.current = layoutKey;
      }

      if (activeIndex < 0 || !slots[activeIndex]) {
        cancelSpringRef.current?.();
        cancelSpringRef.current = null;
        springTargetIdxRef.current = null;
        if (lensRef.current) {
          lensRef.current.style.opacity = '0';
          lensRef.current.style.willChange = 'auto';
        }
        prevActiveIndexRef.current = activeIndex;
        return;
      }

      const targetSlot = slots[activeIndex];
      if (springTargetIdxRef.current === activeIndex && cancelSpringRef.current) {
        if (allowSpring || Math.abs(targetSlot.width - baseWidthRef.current) < 0.5) {
          prevActiveIndexRef.current = activeIndex;
          return;
        }
      }

      const shouldSnap =
        !allowSpring ||
        !hasPositionedRef.current ||
        prevActiveIndexRef.current < 0 ||
        prefersReducedMotion();

      if (shouldSnap) {
        cancelSpringRef.current?.();
        cancelSpringRef.current = null;
        springTargetIdxRef.current = null;
        applyLens(targetSlot.left, targetSlot.width, {
          scale: 1,
          opacity: 1,
          willChange: 'auto',
        });
        hasPositionedRef.current = true;
      } else if (prevActiveIndexRef.current !== activeIndex) {
        startLensSpring(targetSlot.left, targetSlot.width, {
          velocity: 0,
          dampingRatio: 0.88,
          response: 0.19,
          targetIdx: activeIndex,
        });
      }
      prevActiveIndexRef.current = activeIndex;
    };

    syncToActive(true);

    const containerEl = containerRef.current;
    if (!containerEl || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const ro = new ResizeObserver(() => {
      syncToActive(false);
    });
    ro.observe(containerEl);
    return () => ro.disconnect();
  }, [
    isDocked,
    activeIndex,
    resolvedVariant,
    tabs.length,
    measureSlots,
    applyLens,
    startLensSpring,
  ]);

  useEffect(
    () => () => {
      cancelSpringRef.current?.();
      cancelSpringRef.current = null;
    },
    [],
  );

  const handleLogout = async () => {
    await cleanupCurrentSessionOnLogout(user).catch(() => {});

    await fetch('api/session', { method: 'DELETE' });
    nativePostMessage('logout');
    navigate('/login');
    dispatch(sessionActions.updateUser(null));
  };

  const handleSelection = (value, skipSpring = false) => {
    if (!isDocked && !skipSpring) {
      const nextIdx = tabs.findIndex((tab) => tab.value === value);
      const nextSlot = nextIdx >= 0 ? slotsRef.current[nextIdx] : null;
      if (nextSlot && activeIndex >= 0 && nextIdx !== activeIndex) {
        startLensSpring(nextSlot.left, nextSlot.width, {
          velocity: 0,
          dampingRatio: 0.88,
          response: 0.19,
          targetIdx: nextIdx,
        });
      }
    }

    if (value === selection) {
      if (value === 'map') {
        window.dispatchEvent(new CustomEvent('traccar-nav-retap-map'));
        return;
      }
      if (value === 'settings' && location.pathname !== '/settings/preferences') {
        navigate('/settings/preferences');
        return;
      }
      scrollActivePageToTop();
      return;
    }

    switch (value) {
      case 'map':
        navigate('/');
        break;
      case 'reports': {
        const id = selectedDeviceId ?? Object.keys(devices)[0];
        if (id != null) {
          navigate(`/reports/combined?deviceId=${id}`);
        } else {
          navigate('/reports/combined');
        }
        break;
      }
      case 'settings':
        navigate('/settings/preferences');
        break;
      case 'logout':
        handleLogout();
        break;
      default:
        break;
    }
  };

  const handleTrackPointerDown = (e) => {
    if (isDocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const slots = slotsRef.current.length ? slotsRef.current : measureSlots();
    if (!slots.length) return;

    const wasAnimating = Boolean(cancelSpringRef.current);
    cancelSpringRef.current?.();
    cancelSpringRef.current = null;
    springTargetIdxRef.current = null;

    let startLeft;
    let startWidth;
    let initialIdx;
    if (activeIndex >= 0 && slots[activeIndex]) {
      const lens = lensRef.current;
      const baseW = baseWidthRef.current || slots[activeIndex].width;
      const hasComputed =
        lens &&
        typeof getComputedStyle === 'function' &&
        getComputedStyle(lens).transform &&
        getComputedStyle(lens).transform !== 'none';
      startLeft =
        currentLensRef.current.width > 0
          ? hasComputed
            ? readTranslateX(lens)
            : currentLensRef.current.left
          : slots[activeIndex].left;
      startWidth =
        wasAnimating && lens && baseW > 0
          ? baseW * readScaleX(lens)
          : currentLensRef.current.width > 0
            ? currentLensRef.current.width
            : slots[activeIndex].width;
      currentLensRef.current = { left: startLeft, width: startWidth };
      initialIdx = activeIndex;
    } else {
      const relX = e.clientX - e.currentTarget.getBoundingClientRect().left;
      const nearIdx = Math.max(0, findNearestSlotIndex(slots, relX));
      startLeft = slots[nearIdx].left;
      startWidth = slots[nearIdx].width;
      initialIdx = nearIdx;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startLeft,
      startWidth,
      currentLeft: startLeft,
      currentWidth: startWidth,
      moved: false,
      samples: [{ x: e.clientX, t: performance.now() }],
      lastPreviewIdx: initialIdx,
    };
  };

  const handleTrackPointerMove = (e) => {
    const st = dragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;

    const dx = e.clientX - st.startX;
    if (!st.moved) {
      if (Math.abs(dx) <= 5) return;
      st.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    const now = performance.now();
    st.samples.push({ x: e.clientX, t: now });
    while (st.samples.length > 2 && now - st.samples[0].t > 90) {
      st.samples.shift();
    }

    const slots = slotsRef.current;
    const trackWidth = containerRef.current?.clientWidth ?? 0;
    const rawLeft = st.startLeft + dx;
    const rawCenter = rawLeft + st.currentWidth / 2;
    const lensWidth = interpolateSlotWidth(slots, rawCenter) || st.currentWidth;
    const minLeft = slots[0]?.left ?? 0;
    const maxLeft = Math.max(minLeft, trackWidth - lensWidth);
    const rubberDimension = Math.max(80, trackWidth * 0.35);

    let clampedLeft = rawLeft;
    if (rawLeft < minLeft) {
      clampedLeft = minLeft + rubberband(rawLeft - minLeft, rubberDimension);
    } else if (rawLeft > maxLeft) {
      clampedLeft = maxLeft + rubberband(rawLeft - maxLeft, rubberDimension);
    }

    st.currentLeft = clampedLeft;
    st.currentWidth = lensWidth;
    applyLens(clampedLeft, lensWidth, { scale: 1.035, opacity: 1, willChange: 'transform' });

    const slotIdx = findNearestSlotIndex(slots, clampedLeft + lensWidth / 2);
    if (slotIdx >= 0 && slotIdx !== st.lastPreviewIdx) {
      st.lastPreviewIdx = slotIdx;
      setPreviewIndex(slotIdx);
      triggerHaptic('selection');
    }
  };

  const handleTrackPointerEnd = (e) => {
    const st = dragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    st.active = false;

    if (st.moved && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!st.moved) {
      if (lensRef.current) {
        lensRef.current.style.willChange = 'auto';
      }
      setPreviewIndex(null);
      return;
    }

    suppressClickUntilRef.current = performance.now() + 260;

    let vxPxPerSec = 0;
    if (e.type !== 'pointercancel' && st.samples.length >= 2) {
      const first = st.samples[0];
      const last = st.samples[st.samples.length - 1];
      const dtMs = last.t - first.t;
      if (dtMs > 8) {
        vxPxPerSec = ((last.x - first.x) / dtMs) * 1000;
      }
    }

    const slots = slotsRef.current;
    const currentCenter = st.currentLeft + st.currentWidth / 2;
    const projectedCenter = currentCenter + project(vxPxPerSec, 0.996);
    const destIdx = findNearestSlotIndex(slots, projectedCenter);

    setPreviewIndex(null);

    if (destIdx >= 0 && slots[destIdx]) {
      triggerHaptic('snap');
      startLensSpring(slots[destIdx].left, slots[destIdx].width, {
        velocity: vxPxPerSec,
        dampingRatio: 0.84,
        response: 0.19,
        targetIdx: destIdx,
      });
      handleSelection(tabs[destIdx].value, true);
    }
  };

  const handleTrackClickCapture = (e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const badgeRingColor = isDocked ? tok.surface.deck : tok.surface.raised;
  const isFloatingPill = resolvedVariant === 'floating-pill';
  const iconSize = isHorizontal ? 20 : isFloatingPill ? 22 : 24;
  const iconGlyphStyle = {
    width: iconSize,
    height: iconSize,
    display: 'block',
    fill: 'currentColor',
  };

  const glassSurfaceSx = {
    pointerEvents: 'auto',
    borderRadius: '999px',
    backgroundColor: tok.surface.navGlass,
    backdropFilter: tok.glass.chromeFilter,
    WebkitBackdropFilter: tok.glass.chromeFilter,
    border: 'none',
    boxShadow: tok.shadow.floatingNav,
    overflow: 'hidden',
    padding: '4px',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: tok.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      boxShadow: tok.shadow.modal,
    },
    '@media (prefers-contrast: more)': {
      backgroundColor: tok.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      border: tok.glass.contrastBorder,
    },
  };

  const paperSxByVariant = {
    docked: {
      backgroundColor: tok.surface.deck,
      boxShadow: `inset 0 ${tok.lineWidth} 0 0 ${tok.hairline}`,
      paddingBottom: 'env(safe-area-inset-bottom)',
    },
    'floating-pill': {
      ...glassSurfaceSx,
      width: `min(calc(100vw - 24px), ${theme.dimensions.mobileFloatingMaxWidth}px)`,
    },
    'floating-horizontal': {
      ...glassSurfaceSx,
      width: 'fit-content',
    },
  };

  return (
    <Paper
      component="nav"
      aria-label="Main navigation"
      square={isDocked}
      elevation={0}
      sx={paperSxByVariant[resolvedVariant]}
    >
      <Box
        ref={containerRef}
        onPointerDown={!isDocked ? handleTrackPointerDown : undefined}
        onPointerMove={!isDocked ? handleTrackPointerMove : undefined}
        onPointerUp={!isDocked ? handleTrackPointerEnd : undefined}
        onPointerCancel={!isDocked ? handleTrackPointerEnd : undefined}
        onClickCapture={!isDocked ? handleTrackClickCapture : undefined}
        sx={
          isHorizontal
            ? {
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                height: theme.dimensions.desktopFloatingNavHeight - 8,
                touchAction: 'none',
              }
            : {
                position: 'relative',
                display: 'grid',
                gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
                height: isFloatingPill
                  ? theme.dimensions.floatingNavHeight - 8
                  : theme.dimensions.bottomBarHeight,
                alignItems: 'stretch',
                ...(isFloatingPill ? { touchAction: 'none' } : {}),
              }
        }
      >
        {!isDocked && (
          <Box
            ref={lensRef}
            aria-hidden="true"
            className="m3-nav-sliding-pill"
            sx={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: 0,
              borderRadius: '999px',
              backgroundColor: tok.surface.navPill,
              boxShadow: tok.shadow.navPill,
              pointerEvents: 'none',
              opacity: 0,
              transformOrigin: 'left center',
              transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
              '@media (prefers-contrast: more)': {
                backgroundColor: tok.accent.soft,
                border: tok.glass.contrastBorder,
              },
            }}
          />
        )}
        {tabs.map(({ value, label, OutlinedIcon, FilledIcon, dot }, idx) => {
          const committedActive = selection === value;
          const active = isDocked ? committedActive : idx === displayActiveIndex;
          const hoverScrimEl = (
            <Box
              aria-hidden="true"
              className="m3-nav-hover-scrim"
              sx={{
                position: 'absolute',
                inset: 0,
                borderRadius: '999px',
                backgroundColor: tok.surface.hoverSoft,
                opacity: 0,
                pointerEvents: 'none',
                transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
              }}
            />
          );
          const activePillEl = isDocked ? (
            <Box
              aria-hidden="true"
              className="m3-nav-pill"
              sx={{
                position: 'absolute',
                inset: 0,
                borderRadius: '999px',
                backgroundColor: tok.accent.soft,
                pointerEvents: 'none',
                opacity: active ? 1 : 0,
                transform: active ? 'scaleX(1)' : 'scaleX(0.35)',
                transition: active
                  ? `transform ${tok.motion.duration.base}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`
                  : `transform ${tok.motion.duration.exit}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
                ...(active && {
                  '@supports (transition-timing-function: linear(0, 1))': {
                    transition: `transform ${tok.motion.spring.expressiveFastDuration}ms ${tok.motion.spring.expressiveFast}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  },
                }),
              }}
            />
          ) : null;
          const iconSlotEl = (
            <Box
              className="m3-nav-icon-slot"
              sx={{
                position: 'relative',
                width: iconSize,
                height: iconSize,
                color: active
                  ? !isDocked
                    ? tok.accent.onGlassText
                    : tok.accent.text
                  : !isDocked
                    ? tok.text.onGlassSecondary
                    : tok.text.secondary,
                transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                flexShrink: 0,
              }}
            >
              <Box
                component="span"
                className="m3-nav-icon-out"
                sx={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: active ? 0 : 1,
                  transform: active ? 'scale(0.92)' : 'scale(1)',
                  transition: `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (prefers-reduced-motion: reduce)': {
                    transform: 'none',
                  },
                }}
              >
                <OutlinedIcon aria-hidden="true" style={iconGlyphStyle} />
              </Box>
              <Box
                component="span"
                className="m3-nav-icon-fill"
                sx={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: active ? 1 : 0,
                  transform: active ? 'scale(1)' : 'scale(0.84)',
                  transition: active
                    ? `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`
                    : `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  ...(active && {
                    '@supports (transition-timing-function: linear(0, 1))': {
                      transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.spring.expressiveFastDuration}ms ${tok.motion.spring.expressiveFast}`,
                    },
                  }),
                  '@media (prefers-reduced-motion: reduce)': {
                    transform: 'none',
                  },
                }}
              >
                <FilledIcon aria-hidden="true" style={iconGlyphStyle} />
              </Box>
              {dot && (
                <Box
                  component="span"
                  data-testid={dot.testId}
                  aria-hidden="true"
                  sx={{
                    position: 'absolute',
                    top: -1,
                    right: -3,
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    backgroundColor: dot.color,
                    boxShadow: `0 0 0 2px ${badgeRingColor}`,
                    pointerEvents: 'none',
                  }}
                />
              )}
            </Box>
          );

          return (
            <Box
              key={value}
              ref={(el) => {
                tabsRef.current[idx] = el;
              }}
              component="button"
              type="button"
              className="m3-nav-item"
              data-active={committedActive ? 'true' : 'false'}
              aria-current={committedActive ? 'page' : undefined}
              onClick={() => handleSelection(value)}
              sx={{
                appearance: 'none',
                position: 'relative',
                zIndex: 1,
                height: isHorizontal ? theme.dimensions.desktopFloatingNavHeight - 8 : '100%',
                minWidth: 0,
                border: 'none',
                borderRadius: isDocked ? 0 : '999px',
                background: 'transparent',
                cursor: 'pointer',
                padding: isHorizontal ? '0 16px' : isFloatingPill ? 0 : '6px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'inherit',
                WebkitTapHighlightColor: 'transparent',
                touchAction: isDocked ? 'manipulation' : 'none',
                '&:active .m3-nav-inner': {
                  transform: tok.press.button,
                },
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover .m3-nav-hover-scrim': {
                    opacity: active ? 0 : 1,
                  },
                  '&:hover .m3-nav-label': {
                    color: active
                      ? !isDocked
                        ? tok.accent.onGlassText
                        : tok.accent.text
                      : tok.text.primary,
                  },
                  '&:hover .m3-nav-icon-slot': {
                    color: active
                      ? !isDocked
                        ? tok.accent.onGlassText
                        : tok.accent.text
                      : tok.text.primary,
                  },
                },
              }}
            >
              {!isDocked && hoverScrimEl}
              <Box
                className="m3-nav-inner"
                sx={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: isHorizontal ? 'row' : 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: isHorizontal ? '8px' : isFloatingPill ? '2px' : '4px',
                  width: isHorizontal ? 'auto' : '100%',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                }}
              >
                {!isDocked ? (
                  iconSlotEl
                ) : (
                  <Box
                    sx={{
                      position: 'relative',
                      width: 56,
                      height: 32,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {hoverScrimEl}
                    {activePillEl}
                    {iconSlotEl}
                  </Box>
                )}

                <Box
                  component="span"
                  className="m3-nav-label"
                  sx={{
                    fontSize: isHorizontal ? '0.8125rem' : isFloatingPill ? '0.6875rem' : '0.75rem',
                    lineHeight: isHorizontal ? '18px' : isFloatingPill ? '13px' : '16px',
                    letterSpacing: isFloatingPill ? '0.02em' : '0.01em',
                    fontWeight: active ? (isFloatingPill ? 650 : 700) : 500,
                    color: active
                      ? !isDocked
                        ? tok.accent.onGlassText
                        : tok.accent.text
                      : !isDocked
                        ? tok.text.onGlassSecondary
                        : tok.text.secondary,
                    whiteSpace: 'nowrap',
                    transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  }}
                >
                  {label}
                  {dot?.srText && (
                    <Box
                      component="span"
                      sx={{
                        position: 'absolute',
                        width: 1,
                        height: 1,
                        padding: 0,
                        margin: -1,
                        overflow: 'hidden',
                        clip: 'rect(0, 0, 0, 0)',
                        whiteSpace: 'nowrap',
                        border: 0,
                      }}
                    >
                      {`, ${dot.srText}`}
                    </Box>
                  )}
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
};

export default BottomMenu;
