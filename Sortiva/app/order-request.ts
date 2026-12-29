// Reuse the serialized payload and its key after a gateway failure.
export async function orderRequest(
  url: string,
  init: RequestInit & { body: string },
  retry?: (status: number) => void,
) {
  const op = JSON.parse(init.body).op;
  for (let attempt = 0; ; attempt++) {
    const result = await fetch(url, init);
    if (
      attempt >= 2 ||
      !["reserve", "recover"].includes(op) ||
      ![502, 503, 504].includes(result.status) ||
      result.headers.get("content-type")?.includes("application/json")
    )
      return result;
    retry?.(result.status);
    await result.body?.cancel();
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        350 * 2 ** attempt + crypto.getRandomValues(new Uint8Array(1))[0],
      ),
    );
  }
}
