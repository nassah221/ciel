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
    throw new Error(await response.text());
  }
  return response;
};
