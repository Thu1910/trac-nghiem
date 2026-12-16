import { useEffect, useRef, useState } from 'react';
import { Upload, Download, Eye, Trash2, FileDown, Save, X, FileText, ListChecks, Wand2, Pencil } from 'lucide-react';
import { saveAs } from 'file-saver';
import { api, fmtDate } from '../../lib/api';
import { parseDocx } from '../../lib/docxParser';
import { downloadTemplate } from '../../lib/exporters';
import { readQuestionFile, readAnswerKey, applyAnswerKey, matchSections } from '../../lib/answerKey';
import Modal from '../../components/Modal';

function QuestionList({ questions }) {
  return questions.map((q, i) => (
    <div key={i} className="q-preview">
      <div><b>Câu {q.stt}.</b> {q.noi_dung}</div>
      {q.lua_chon.map((o) => (
        <div key={o.key} className={`opt ${o.key === q.dap_an ? 'key' : ''}`}><b>{o.key}.</b> {o.text}</div>
      ))}
    </div>
  ));
}

// Xem và sửa câu hỏi trước khi lưu (sửa lỗi chính tả do OCR, đổi đáp án)
function EditQuestions({ questions, onSave }) {
  const [qs, setQs] = useState(() => questions.map((q) => ({ ...q, lua_chon: q.lua_chon.map((o) => ({ ...o })) })));
  const [edit, setEdit] = useState(null);
  const upd = (i, f) => setQs(qs.map((q, j) => (j === i ? f(q) : q)));
  return (
    <>
      <p className="muted-sm mb-4">Đáp án đúng được tô xanh. Bấm <b>Sửa</b> ở câu cần chỉnh nội dung hoặc đáp án, xong bấm <b>Lưu thay đổi</b>.</p>
      {qs.map((q, i) => (
        <div key={i} className="q-preview">
          {edit === i ? (
            <div className="q-edit">
              <label className="field">Câu {q.stt}
                <textarea className="input-field" rows={3} value={q.noi_dung} onChange={(e) => upd(i, (x) => ({ ...x, noi_dung: e.target.value }))} /></label>
              {q.lua_chon.map((o, k) => (
                <div key={o.key} className="q-edit-opt">
                  <label title="Chọn làm đáp án đúng"><input type="radio" name={`da${i}`} checked={q.dap_an === o.key} onChange={() => upd(i, (x) => ({ ...x, dap_an: o.key }))} /> <b>{o.key}.</b></label>
                  <textarea className="input-field" rows={2} value={o.text} onChange={(e) => upd(i, (x) => ({ ...x, lua_chon: x.lua_chon.map((y, m) => (m === k ? { ...y, text: e.target.value } : y)) }))} />
                </div>
              ))}
              <button type="button" className="btn-secondary btn-sm" onClick={() => setEdit(null)}>Xong</button>
            </div>
          ) : (
            <>
              <div className="flex justify-between" style={{ gap: 8 }}>
                <div><b>Câu {q.stt}.</b> {q.noi_dung}</div>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(i)}><Pencil size={14} /> Sửa</button>
              </div>
              {q.lua_chon.map((o) => (
                <div key={o.key} className={`opt ${o.key === q.dap_an ? 'key' : ''}`}><b>{o.key}.</b> {o.text}</div>
              ))}
            </>
          )}
        </div>
      ))}
      <div className="modal-foot"><button type="button" className="btn-primary" onClick={() => onSave(qs.map((q) => ({ ...q, noi_dung: q.noi_dung.trim(), lua_chon: q.lua_chon.map((o) => ({ ...o, text: o.text.trim() })) })))}><Save size={16} /> Lưu thay đổi</button></div>
    </>
  );
}

function Pick({ label, hint, icon: Icon, file, refEl, accept, onPick }) {
  return (
    <div className={`file-pick ${file ? 'has' : ''}`} onClick={() => refEl.current.click()}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) onPick(e.dataTransfer.files[0]); }}>
      <Icon size={26} color="var(--primary)" />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>{label}</div>
        <div className="muted-sm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file ? `✓ ${file.name}` : hint}</div>
      </div>
      <input ref={refEl} type="file" accept={accept} hidden onChange={(e) => { if (e.target.files[0]) onPick(e.target.files[0]); e.target.value = ''; }} />
    </div>
  );
}

// Upload bằng 2 file: file đề (PDF/Word) + file bảng đáp án
function TwoFileUpload({ onParsed }) {
  const [de, setDe] = useState(null);
  const [da, setDa] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [err, setErr] = useState(null);
  const deRef = useRef();
  const daRef = useRef();

  const run = async () => {
    setBusy(true); setErr(null); setStep('Đang đọc file đề…');
    try {
      const qSecs = await readQuestionFile(de, (m) => setStep(`File đề: ${m}`));
      if (!qSecs.some((x) => x.questions.length)) throw new Error('Không tìm thấy câu hỏi nào trong file đề. Câu hỏi cần bắt đầu bằng "Câu 1.", "Câu 2:"...');
      setStep('Đang đọc bảng đáp án…');
      const kSecs = await readAnswerKey(da, (m) => setStep(`Bảng đáp án: ${m}`));
      const base = de.name.replace(/\.[a-z0-9]+$/i, '');
      const items = matchSections(qSecs, kSecs).map(({ q, k }, i) => {
        const label = q.so != null ? `Bộ đề số ${String(q.so).padStart(2, '0')}` : qSecs.length > 1 ? `Phần ${i + 1}` : '';
        const r = k ? applyAnswerKey(q, k.map) : { questions: q.questions.filter((x) => x.dap_an), errors: [...q.errors, 'Không tìm thấy bảng đáp án cho bộ đề này'] };
        return {
          file: de, keyFile: da, ten: qSecs.length > 1 ? `${base} - ${label}` : base, questions: r.questions, errors: r.errors,
          note: `${label ? label + ': ' : ''}đọc được ${q.questions.length} câu, ghép được ${r.questions.length} đáp án${k ? ` (bảng đáp án${k.so != null ? ' bộ số ' + k.so : ''}: ${k.map.size} câu)` : ''}.`,
        };
      });
      onParsed(items);
      setDe(null); setDa(null);
    } catch (e) { setErr(e.message); } finally {
      setBusy(false); setStep('');
      import('../../lib/ocr').then((m) => m.closeOcr()).catch(() => {});
    }
  };

  return (
    <>
      {err && <div className="alert alert-error">{err}</div>}
      <div className="two-file">
        <Pick label="1. File bộ đề" hint="PDF (cả bản scan), Word hoặc ảnh — câu hỏi dạng “Câu 1.”" icon={FileText} file={de} refEl={deRef} accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" onPick={setDe} />
        <Pick label="2. File bảng đáp án" hint="PDF, Word, Excel, .txt hoặc ảnh chụp bảng đáp án" icon={ListChecks} file={da} refEl={daRef} accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp" onPick={setDa} />
      </div>
      <div className="flex justify-between items-center mt-4" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className="muted-sm">{busy ? <b style={{ color: 'var(--primary)' }}>{step}</b> : <>Ghép đáp án theo số câu. Một file có nhiều bộ đề (“BỘ ĐỀ SỐ 01, 02…”) sẽ tự tách. File scan được nhận dạng chữ (OCR) nên cần <b>kiểm tra lại</b> trước khi lưu.</>}</span>
        <button className="btn-primary btn-sm" disabled={!de || !da || busy} onClick={run}><Wand2 size={16} /> {busy ? 'Đang đọc...' : 'Đọc và ghép đáp án'}</button>
      </div>
    </>
  );
}

export default function Banks() {
  const [banks, setBanks] = useState([]);
  const [pending, setPending] = useState([]); // file đang chờ lưu
  const [view, setView] = useState(null);
  const [msg, setMsg] = useState(null);
  const [drag, setDrag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState('word'); // word | two
  const fileRef = useRef();

  const load = () => api('/admin/banks').then(setBanks).catch((e) => setMsg({ err: e.message }));
  useEffect(() => { load(); }, []);

  const addFiles = async (files) => {
    const items = [];
    for (const file of files) {
      if (!/\.docx$/i.test(file.name)) {
        items.push({ file, ten: file.name, questions: [], errors: ['Chỉ hỗ trợ file .docx (Word 2007 trở lên). File .doc hãy mở bằng Word và "Lưu thành" .docx'] });
        continue;
      }
      try {
        const r = await parseDocx(file);
        items.push({ file, ten: file.name.replace(/\.docx$/i, ''), ...r });
      } catch (e) {
        items.push({ file, ten: file.name, questions: [], errors: [e.message] });
      }
    }
    setPending((p) => [...p, ...items]);
  };

  const saveAll = async () => {
    setSaving(true); setMsg(null);
    const left = [];
    let ok = 0;
    for (const it of pending) {
      if (!it.questions.length) { left.push(it); continue; }
      const fd = new FormData();
      fd.append('ten', it.ten);
      fd.append('file', it.file);
      fd.append('questions', JSON.stringify(it.questions));
      try { await api('/admin/banks', { method: 'POST', body: fd }); ok++; }
      catch (e) { left.push({ ...it, errors: [...it.errors, 'Lỗi lưu: ' + e.message] }); }
    }
    setPending(left);
    setSaving(false);
    if (ok) setMsg({ ok: `Đã lưu ${ok} bộ đề.` });
    load();
  };

  const del = async (b) => {
    if (!window.confirm(`Xóa bộ đề "${b.ten}" (${b.so_cau} câu)? Không thể hoàn tác.`)) return;
    try { await api(`/admin/banks/${b.id}`, { method: 'DELETE' }); load(); } catch (e) { setMsg({ err: e.message }); }
  };

  const original = async (b) => {
    try { saveAs(await (await api(`/admin/banks/${b.id}/file`, { raw: true })).blob(), b.ten_file || `${b.ten}.${/\.pdf$/.test(b.file_key || '') ? 'pdf' : 'docx'}`); }
    catch (e) { setMsg({ err: e.message }); }
  };

  return (
    <>
      {msg?.err && <div className="alert alert-error">{msg.err}</div>}
      {msg?.ok && <div className="alert alert-ok">{msg.ok}</div>}

      <div className="glass-panel mb-8">
        <div className="toolbar">
          <h3 className="text-h3" style={{ margin: 0 }}>Upload bộ đề</h3>
          <button className="btn-outline-primary btn-sm" onClick={downloadTemplate}><Download size={15} />&nbsp;Tải file mẫu</button>
        </div>
        <div className="seg mb-4">
          <button type="button" className={mode === 'word' ? 'on' : ''} onClick={() => setMode('word')}><FileText size={15} /> File Word (gạch chân đáp án)</button>
          <button type="button" className={mode === 'two' ? 'on' : ''} onClick={() => setMode('two')}><ListChecks size={15} /> File đề + bảng đáp án</button>
        </div>
        {mode === 'two' ? <TwoFileUpload onParsed={(items) => setPending((p) => [...p, ...items])} /> : <>
        <div className={`dropzone ${drag ? 'drag' : ''}`} onClick={() => fileRef.current.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]); }}>
          <Upload size={32} color="var(--primary)" />
          <p style={{ fontWeight: 600, marginTop: 8 }}>Kéo thả hoặc bấm để chọn file .docx (chọn được nhiều file)</p>
          <p className="muted-sm">Mỗi file là một bộ đề. Đáp án đúng là chữ cái phương án được gạch chân.</p>
        </div>
        <input ref={fileRef} type="file" accept=".docx" multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
        </>}

        {pending.map((it, i) => (
          <div key={i} className="upload-item">
            <div className="row">
              <input className="input-field input-sm" style={{ flex: 1, minWidth: 200 }} value={it.ten}
                onChange={(e) => setPending(pending.map((x, j) => (j === i ? { ...x, ten: e.target.value } : x)))} />
              <span className={`badge ${it.questions.length ? 'badge-success' : 'badge-danger'}`}>{it.questions.length} câu hợp lệ</span>
              {it.errors.length > 0 && <span className="badge badge-danger">{it.errors.length} lỗi</span>}
              {it.questions.length > 0 && <button className="btn-secondary btn-sm" onClick={() => setView({ ten: it.ten, cau_hoi: it.questions, pendingIdx: i })}><Eye size={14} /> Xem / sửa</button>}
              <button className="btn-ghost" onClick={() => setPending(pending.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
            <div className="muted-sm">{it.file.name}{it.keyFile ? ` + đáp án: ${it.keyFile.name}` : ''}</div>
            {it.note && <div className="muted-sm" style={{ color: '#15803D' }}>{it.note}</div>}
            {it.errors.length > 0 && (
              <ul className="muted-sm" style={{ color: '#B91C1C', paddingLeft: 18, marginTop: 6, maxHeight: 120, overflowY: 'auto' }}>
                {it.errors.map((e, k) => <li key={k}>{e}</li>)}
              </ul>
            )}
          </div>
        ))}
        {pending.some((x) => x.questions.length) && (
          <div className="flex justify-between items-center mt-4" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className="muted-sm">Câu bị lỗi sẽ bị bỏ qua. Sửa file rồi upload lại nếu cần đủ câu. Bấm <b>Xem</b> để kiểm tra đáp án trước khi lưu.</span>
            <button className="btn-primary" disabled={saving} onClick={saveAll}><Save size={18} /> {saving ? 'Đang lưu...' : 'Lưu các bộ đề'}</button>
          </div>
        )}
      </div>

      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="data">
            <thead><tr><th>Tên bộ đề</th><th>File gốc</th><th>Số câu</th><th>Dùng trong</th><th>Ngày tạo</th><th></th></tr></thead>
            <tbody>
              {banks.map((b) => (
                <tr key={b.id}>
                  <td data-label="Tên"><b>{b.ten}</b></td>
                  <td data-label="File" className="muted-sm">{b.ten_file}</td>
                  <td data-label="Số câu">{b.so_cau}</td>
                  <td data-label="Dùng trong">{b.so_bai_thi} bài thi</td>
                  <td data-label="Ngày tạo" className="muted-sm">{fmtDate(b.created_at)}</td>
                  <td className="actions">
                    <button className="btn-secondary btn-sm" title="Xem câu hỏi" onClick={() => api(`/admin/banks/${b.id}`).then(setView)}><Eye size={14} /></button>
                    {b.file_key && <button className="btn-secondary btn-sm" title="Tải file gốc" onClick={() => original(b)}><FileDown size={14} /></button>}
                    <button className="btn-danger btn-sm" title="Xóa" onClick={() => del(b)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!banks.length && <div className="empty">Chưa có bộ đề nào.</div>}
        </div>
      </div>

      {view && (
        <Modal title={`${view.ten} — ${view.cau_hoi.length} câu`} onClose={() => setView(null)}>
          {view.pendingIdx != null ? (
            <EditQuestions questions={view.cau_hoi} onSave={(qs) => {
              setPending((p) => p.map((x, j) => (j === view.pendingIdx ? { ...x, questions: qs } : x)));
              setView(null);
            }} />
          ) : (
            <>
              <p className="muted-sm mb-4">Đáp án đúng được tô xanh.</p>
              <QuestionList questions={view.cau_hoi} />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
