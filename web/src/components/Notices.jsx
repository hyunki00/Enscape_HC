import { Link, useSearchParams } from "react-router-dom";
import { CompanyLogo } from "./Layout.jsx";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Modal, ConfirmModal } from "./Modal.jsx";

export function NoticePage() {
  return (
    <>
      <header className="page home-brand">
        <CompanyLogo />
        <Link className="btn btn-s" to="/">홈으로</Link>
      </header>
      <main className="page notice-page"><Notices full /></main>
    </>
  );
}

export default function Notices({ admin = false, full = false }) {
  const [params] = useSearchParams();
  const selected = full ? params.get("id") : null;
  const preview = !admin && !full;
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState(null);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    function load() {
      api.notices().then(rows => {
        if (active) setItems(rows);
      }).catch(() => {
        if (active) setItems(false);
      });
    }
    load();
    if (!admin) window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, [admin]);

  function close() {
    if (busy) return;
    setDraft(null);
    setTarget(null);
    setError("");
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (target) {
        await api.deleteNotice(target.id);
        setItems(rows => rows.filter(item => item.id !== target.id));
      } else {
        const body = { title: draft.title.trim(), content: draft.content.trim() };
        const saved = await api.saveNotice(draft.id, body);
        setItems(rows => draft.id ? rows.map(item => item.id === saved.id ? saved : item) : [saved, ...rows]);
      }
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const Heading = preview ? "h2" : "h1";
  const rows = preview && items ? items.slice(0, 3) : items;
  return (
    <section className={admin ? "glass notice-admin" : "glass home-panel home-notices"} aria-labelledby="notice-title">
      <Heading id="notice-title" className="notice-line">
        {preview ? (
          <Link className="notice-link" to="/notices">공지사항<span>전체보기 ›</span></Link>
        ) : "공지사항"}
        {admin && <button className="btn btn-p" disabled={!items} onClick={() => setDraft({ title: "", content: "" })}>+ 공지 등록</button>}
      </Heading>
      {items === null && <div className="empty">조회 중…</div>}
      {items === false && <div role="alert" className="empty">공지사항을 불러오지 못했습니다</div>}
      {items?.length === 0 && <div className="empty">등록된 공지사항이 없습니다</div>}
      {rows && rows.map(item => (
        preview ? (
          <Link className="notice-link notice-item" key={item.id} to={`/notices?id=${item.id}`}>
            {item.title}<time>{item.updated_at.slice(0, 10)}</time>
          </Link>
        ) :
        <div className="notice-line notice-item" key={item.id}>
          <details open={String(item.id) === selected}>
            <summary>{item.title} <time>{item.updated_at.slice(0, 10)}</time></summary>
            <p>{item.content}</p>
          </details>
          {admin && <div className="record-actions">
            <button className="btn btn-s" onClick={() => setDraft(item)}>수정</button>
            <button className="btn btn-d" onClick={() => setTarget(item)}>삭제</button>
          </div>}
        </div>
      ))}
      {draft && <Modal title={draft.id ? "공지사항 수정" : "공지사항 등록"} onClose={close}
        actions={<button className="btn btn-p" disabled={busy || !draft.title.trim() || !draft.content.trim()} onClick={submit}>
          {draft.id ? "수정 저장" : "등록"}
        </button>}>
        <label className="field">제목
          <input autoFocus className="inp" maxLength={100} value={draft.title} disabled={busy}
            onChange={event => setDraft({ ...draft, title: event.target.value })} />
        </label>
        <label className="field notice-body">내용
          <textarea className="inp" maxLength={5000} value={draft.content} disabled={busy}
            onChange={event => setDraft({ ...draft, content: event.target.value })} />
        </label>
        {error && <p role="alert">{error}</p>}
      </Modal>}
      {target && <ConfirmModal title="공지사항 삭제" busy={busy} onCancel={close} onConfirm={submit}
        message={error || `‘${target.title}’ 공지를 삭제할까요?`} />}
    </section>
  );
}
