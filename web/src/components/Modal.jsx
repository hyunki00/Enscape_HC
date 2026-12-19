import { useEffect } from "react";
import { createPortal } from "react-dom";

/* 공용 모달 (디자인 가이드 모달 규격). 바깥 클릭 · Esc로 닫힘. */
export function Modal({ title, onClose, wide, children, actions }) {
  useEffect(() => {
    const key = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // .glass의 backdrop-filter 안에서는 position:fixed가 패널 기준이 된다 → body로 꺼내서 그린다
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="btn btn-s" onClick={onClose}>닫기</button></div>
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>,
    document.body
  );
}

/* 삭제 · 취소처럼 되돌리기 어려운 동작 확인 */
export function ConfirmModal({ title, message, confirmLabel = "삭제", onCancel, onConfirm, busy }) {
  return (
    <Modal title={title} onClose={onCancel}
      actions={<><button className="btn btn-s" onClick={onCancel}>취소</button>
        <button className="btn btn-d" disabled={busy} onClick={onConfirm}>{confirmLabel}</button></>}>
      <p style={{ margin: 0 }}>{message}</p>
    </Modal>
  );
}

/* 사진 크게 보기 */
export function PhotoModal({ src, title, onClose }) {
  return (
    <Modal title={title} wide onClose={onClose}
      actions={<a className="btn btn-s" href={src} target="_blank" rel="noreferrer">원본 새 창으로</a>}>
      <img className="full" src={src} alt={title} />
    </Modal>
  );
}
