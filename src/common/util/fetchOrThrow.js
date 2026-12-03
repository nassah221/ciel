export default async (input, init) => {
  let response;
  try {
    response = await fetch(input, init);
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error;
    }
    if (error instanceof TypeError) {
      throw new Error('Unable to reach server — check your connection', { cause: error });
    }
    throw error;
  }
  if (!response.ok) {
    const text = (await response.text()).trim();
    const statusLabel = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
    throw new Error(text || statusLabel);
  }
  return response;
};
