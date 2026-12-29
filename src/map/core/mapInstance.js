let mapInstance = null;
const listeners = new Set();

export const getMap = () => mapInstance;

export const setMap = (instance) => {
  mapInstance = instance;
  if (instance) {
    listeners.forEach((listener) => listener(instance));
  }
};

export const onMapInstance = (listener) => {
  if (mapInstance) {
    listener(mapInstance);
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
};
