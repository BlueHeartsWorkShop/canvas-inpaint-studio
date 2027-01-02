/** Turns fetch/HTTP failures into messages a demo visitor can act on. */

const STATUS_HINTS: Record<number, string> = {
  401: '키(또는 인증 값)가 올바르지 않습니다.',
  403: '이 키로는 사용할 권한이 없습니다. OpenAI라면 조직 인증이 필요할 수 있습니다.',
  404: '주소나 모델을 찾을 수 없습니다.',
  429: '요청이 너무 많거나 잔액이 부족합니다. 결제 설정을 확인하세요.',
};

export async function errorFromResponse(res: Response, service: string): Promise<Error> {
  const raw = await res.text().catch(() => '');
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string; detail?: string };
    detail = (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ?? parsed.detail ?? raw;
  } catch {
    // not JSON
  }
  const hint = STATUS_HINTS[res.status] ?? (res.status >= 500 ? '서버 안에서 오류가 났습니다.' : '요청이 거절됐습니다.');
  const short = String(detail).slice(0, 200);
  return new Error(`${service} 오류 (${res.status}): ${hint}${short ? ` [${short}]` : ''}`);
}

/**
 * `fetch` reports CORS blocks and dead servers the same way. A no-cors probe
 * tells them apart: it succeeds whenever something is listening.
 */
export async function fetchOrExplain(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (init.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    const reachable = await fetch(url, { mode: 'no-cors', signal: init.signal }).then(
      () => true,
      () => false,
    );
    throw new Error(
      reachable
        ? `서버는 켜져 있지만 이 페이지(${origin})의 접속을 막고 있습니다. 서버의 CORS 허용 설정에 이 주소를 추가하세요.`
        : '서버에 연결할 수 없습니다. 서버가 켜져 있는지, 주소가 맞는지, 브라우저가 "로컬 네트워크 접근"을 차단하지 않았는지 확인하세요.',
    );
  }
}
