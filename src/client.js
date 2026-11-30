import { useEffect, useState } from 'react';

export class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', data, signal } = {}) {
  let response;
  try {
    response = await fetch('/api' + path, {
      method, signal, credentials: 'same-origin',
      headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new RequestError('Không kết nối được với máy chủ UniPlan.', 0);
  }
  if (response.status === 204) return;
  const json = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : null;
  if (!response.ok || json === null) {
    if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('uniplan:unauthenticated'));
    throw new RequestError(json?.message ?? 'Máy chủ UniPlan chưa sẵn sàng.', response.status);
  }
  return json;
}

export function useResource(path, version = 0) {
  const [state, setState] = useState({ path: null, data: null, error: '' });
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    api(path, { signal: abort.signal })
      .then((data) => { if (!abort.signal.aborted) setState({ path, data, error: '' }); })
      .catch((error) => { if (!abort.signal.aborted) setState({ path, data: null, error: error.message }); });
    return () => abort.abort();
  }, [path, version]);
  return state.path === path ? state : { data: null, error: '' };
}

export const param = (path, filters) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
  return query.size ? `${path}?${query}` : path;
};
export const labels = {
  status: { pending: 'Chưa làm', in_progress: 'Đang làm', completed: 'Hoàn thành', overdue: 'Quá hạn' },
  type: { assignment: 'Bài tập', project: 'Đồ án', quiz: 'Kiểm tra', exam: 'Thi', presentation: 'Thuyết trình' },
  priority: { low: 'Thấp', medium: 'Trung bình', high: 'Cao' },
  state: { current: 'Hiện tại', upcoming: 'Sắp tới', archived: 'Đã lưu trữ' },
  delivery: { campus: 'Trực tiếp', online: 'Trực tuyến', hybrid: 'Kết hợp' },
  kind: { exam: 'Lịch thi', review: 'Ôn tập', consultation: 'Tư vấn', workshop: 'Workshop' },
};
export const percent = (done, total) => total ? Math.round(done * 100 / total) : 0;
export const formatDate = (date) => date ? date.slice(0, 10).split('-').reverse().join('/') : '';
export const formatDateTime = (date) => date ? `${formatDate(date)} · ${date.slice(11, 16)}` : '';
export const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
export const shiftDate = (date, days) => new Date(Date.parse(date + 'T00:00Z') + days * 86_400_000).toISOString().slice(0, 10);
export const activeTerm = (terms, selected) => terms.find((term) => String(term.id) === String(selected))
  || terms.find((term) => term.state === 'current') || terms[0];
