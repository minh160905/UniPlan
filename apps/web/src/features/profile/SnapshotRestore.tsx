import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { SNAPSHOT_MAX_BYTES, type SnapshotPreview, type SnapshotReceipt } from '@uniplan/contracts';
import { api, errorMessage, formatDateTime, RequestError, sessionRevision } from '../../client';
import { useApiMutation, useApiQuery } from '../../lib/queries';
import { confirmDialog } from '../../ui/ConfirmDialog';
const localStamp = (iso: string) => formatDateTime(new Date(Date.parse(iso) + 7 * 3_600_000).toISOString());

export function SnapshotRestore() {
  const [snapshot, setSnapshot] = useState<unknown>(null);
  const [filename, setFilename] = useState('');
  const [preview, setPreview] = useState<SnapshotPreview | null>(null);
  const [receipt, setReceipt] = useState<SnapshotReceipt | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const selection = useRef(0), mounted = useRef(true);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const controller = useRef<AbortController | null>(null);
  const restore = useApiMutation<SnapshotReceipt>();
  const history = useApiQuery<SnapshotReceipt[]>('/imports/snapshots');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);
  const current = (revision: number, chosen: number) => mounted.current && sessionRevision() === revision && selection.current === chosen;
  const message = (err: unknown) => err instanceof RequestError && err.code === 'VALIDATION_ERROR'
    ? 'Tệp thiếu thông tin hoặc sai định dạng. Hãy chọn JSON được xuất từ UniPlan.' : errorMessage(err);
  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const chosen = ++selection.current, revision = sessionRevision();
    controller.current?.abort();
    setSnapshot(null); setPreview(null); setReceipt(null); setError(''); setFilename(file?.name ?? '');
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > SNAPSHOT_MAX_BYTES) throw new Error('Tệp sao lưu vượt quá 5 MB.');
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Tệp không phải bản sao lưu JSON UniPlan.');
      if (current(revision, chosen)) setSnapshot(parsed);
    } catch (err) {
      if (current(revision, chosen)) setError(err instanceof SyntaxError ? 'Tệp JSON không hợp lệ.' : errorMessage(err));
    } finally { if (current(revision, chosen)) setBusy(false); }
  };
  const inspect = async () => {
    const chosen = selection.current, revision = sessionRevision();
    controller.current?.abort(); controller.current = new AbortController();
    setBusy(true); setError(''); setPreview(null); setReceipt(null);
    try {
      const result = await api<SnapshotPreview>('/imports/snapshot/preview', { method: 'POST', data: { snapshot }, signal: controller.current.signal });
      if (current(revision, chosen)) setPreview(result);
    } catch (err) { if (current(revision, chosen) && !(err instanceof Error && err.name === 'AbortError')) setError(message(err)); }
    finally { if (current(revision, chosen)) setBusy(false); }
  };
  const confirm = async () => {
    if (!preview) return;
    const chosen = selection.current, revision = sessionRevision();
    if (!(await confirmDialog({ title: 'Nhập thêm dữ liệu học tập từ bản sao lưu này?', body: 'Dữ liệu đang có sẽ được giữ nguyên.', confirmLabel: 'Nhập dữ liệu' })) || !current(revision, chosen)) return;
    setBusy(true); setError('');
    try {
      const result = await restore.mutateAsync({ path: '/imports/snapshot', options: { method: 'POST', data: { snapshot, previewToken: preview.previewToken } } });
      if (current(revision, chosen)) {
        setReceipt(result); setPreview(null); setSnapshot(null); setFilename('');
        if (fileInput.current) fileInput.current.value = '';
      }
    } catch (err) {
      if (current(revision, chosen) && !(err instanceof Error && err.name === 'AbortError')) {
        setError(message(err)); setPreview(null);
      }
    } finally { if (current(revision, chosen)) setBusy(false); }
  };
  return <section className="panel data-panel snapshot-restore">
    <h3>Phục hồi từ JSON UniPlan</h3>
    <p>Nhập thêm học kỳ, môn học, lịch, deadline và checklist. Dữ liệu đang có, tài khoản và cài đặt được giữ nguyên. Tệp tối đa 5 MB.</p>
    <div className="inline-form">
      <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Bản sao lưu JSON UniPlan" disabled={busy || restore.isPending} onChange={readFile} />
      <button className="secondary-btn" disabled={snapshot === null || busy || restore.isPending} onClick={inspect}>Xem trước phục hồi</button>
    </div>
    {filename && <p className="snapshot-filename">Tệp: {filename}</p>}
    {busy && <p role="status">{restore.isPending ? 'Đang phục hồi dữ liệu…' : 'Đang kiểm tra tệp…'}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {preview && <div className="snapshot-preview" aria-label="Xem trước phục hồi">
      <p>Ngày xuất (giờ Việt Nam): {localStamp(preview.exportedAt)}</p>
      <p>{preview.counts.semesters} học kỳ · {preview.counts.subjects} môn học · {preview.counts.classSlots} buổi học · {preview.counts.deadlines} deadline · {preview.counts.checklistItems} bước checklist · {preview.counts.events} sự kiện</p>
      <table><thead><tr><th>Học kỳ trong tệp</th><th>Tên sau khi nhập</th><th>Trạng thái</th></tr></thead><tbody>
        {preview.semesters.map(term => <tr key={term.sourceId}><td>{term.sourceName}</td><td>{term.name}</td><td>{term.state === 'current' ? 'Hiện tại' : term.state === 'archived' ? 'Lưu trữ' : 'Sắp tới'}</td></tr>)}
      </tbody></table>
      {preview.warnings.length > 0 && <ul>{preview.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>}
      <p>Mỗi bản sao lưu chỉ nhập một lần cho tài khoản này để tránh tạo trùng. Vui lòng xác nhận trong 10 phút.</p>
      <div className="record-actions flex items-center gap-2 flex-wrap">
        <button className="secondary-btn" disabled={busy} onClick={() => setPreview(null)}>Hủy phục hồi</button>
        <button className="primary-btn" disabled={busy || restore.isPending} onClick={confirm}>Xác nhận phục hồi</button>
      </div>
    </div>}
    {receipt && <p role="status">Đã phục hồi {receipt.counts.semesters} học kỳ, {receipt.counts.subjects} môn học và {receipt.counts.deadlines} deadline.</p>}
    {history.data && history.data.length > 0 && <details className="snapshot-history"><summary>Lịch sử phục hồi JSON ({history.data.length} lần gần nhất)</summary><ul>
      {history.data.map(item => <li key={item.id}>{localStamp(item.importedAt)}: {item.counts.semesters} học kỳ, {item.counts.subjects} môn, {item.counts.deadlines} deadline</li>)}
    </ul></details>}
    {history.error && <p className="form-error">{history.error}</p>}
  </section>;
}
