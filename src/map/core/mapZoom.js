/**
 * Zoom policy for the fleet map.
 *
 * ── Why this file exists ─────────────────────────────────────────────────────
 * The follow camera used to be written as `Math.max(map.getZoom(), 15)`, which can
 * only ever zoom IN. Combined with the server-persisted `user.zoom`, that made the
 * zoom a one-way ratchet: once the map reached z20 (the Google Road raster
 * `maxZoom`) it could never come back down, and every session opened on a
 * screen-filling building footprint (the MapLibre scale control read "5 m")
 * instead of a map.
 *
 * ── The rule ─────────────────────────────────────────────────────────────────
 * The camera may pull BACK from an over-zoomed map, but must never yank a
 * deliberately wide view inward. The opening view is always capped so the app
 * can never come up on a wall.
 */

export const MAP_ZOOM_MAX = 20;
export const MAP_ZOOM_MIN = 2;

/** Default opening zoom: the vehicle in street context. */
export const MAP_ZOOM_CONTEXT = 16;

/**
 * Hard ceiling for the opening view. Above ~16 you are looking at a building
 * footprint, not a map — the app must never come up on a wall.
 */
export const MAP_ZOOM_OPEN_MAX = 16;

/**
 * Hard ceiling for the follow camera. One step looser than the opening view so
 * that a deliberate zoom-in is not yanked back, but still well clear of the
 * z20 ratchet.
 */
export const MAP_ZOOM_FOLLOW_MAX = 17;

export const clampZoom = (zoom) => {
  if (!Number.isFinite(zoom)) {
    return MAP_ZOOM_CONTEXT;
  }
  return Math.min(MAP_ZOOM_MAX, Math.max(MAP_ZOOM_MIN, zoom));
};

/**
 * Zoom to open the map with.
 * - No saved view (or a nonsensical one) → the context zoom.
 * - A saved view → honoured, but capped at {@link MAP_ZOOM_OPEN_MAX}.
 */
export const openingZoom = (savedZoom) => {
  if (!Number.isFinite(savedZoom) || savedZoom <= 0) {
    return MAP_ZOOM_CONTEXT;
  }
  return Math.min(MAP_ZOOM_OPEN_MAX, clampZoom(savedZoom));
};

/**
 * Zoom to use when the camera moves to the vehicle.
 * - Unset / world-level zoom → jump to the context zoom.
 * - An over-zoomed map (the z20 ratchet) → pull back to the ceiling.
 * - A wide view the user chose → leave it alone.
 */
export const followZoom = (currentZoom) => {
  if (!Number.isFinite(currentZoom) || currentZoom <= MAP_ZOOM_MIN) {
    return MAP_ZOOM_CONTEXT;
  }
  return Math.min(MAP_ZOOM_FOLLOW_MAX, currentZoom);
};
