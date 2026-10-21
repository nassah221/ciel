import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { formatAddress } from '../util/formatter';
import { usePreference } from '../util/preferences';

const geocodeCache = new Map();

const AddressValue = ({ latitude, longitude, originalAddress }) => {
  const addressEnabled = useSelector((state) => state.session.server.geocoderEnabled);
  const coordinateFormat = usePreference('coordinateFormat');

  const cacheKey =
    latitude != null && longitude != null
      ? `${Number(latitude).toFixed(4)},${Number(longitude).toFixed(4)}`
      : null;

  const [address, setAddress] = useState(
    () => originalAddress || (cacheKey && geocodeCache.get(cacheKey)) || '',
  );

  useEffect(() => {
    if (originalAddress) {
      if (cacheKey) geocodeCache.set(cacheKey, originalAddress);
      setAddress(originalAddress);
      return undefined;
    }
    if (!cacheKey) {
      setAddress('');
      return undefined;
    }
    const cached = geocodeCache.get(cacheKey);
    if (cached) {
      setAddress(cached);
      return undefined;
    }
    if (!addressEnabled) {
      setAddress('');
      return undefined;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({ latitude, longitude });
    fetch(`/api/server/geocode?${query.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        const trimmed = (text || '').trim();
        if (trimmed) {
          geocodeCache.set(cacheKey, trimmed);
          setAddress(trimmed);
        }
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [latitude, longitude, originalAddress, cacheKey, addressEnabled]);

  if (address) {
    return address;
  }
  if (latitude != null && longitude != null) {
    return formatAddress({ latitude, longitude }, coordinateFormat);
  }
  return '—';
};

export default AddressValue;
