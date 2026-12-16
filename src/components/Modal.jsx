import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Render ra document.body để không bị giới hạn bởi khung cha có transform/animation
export default function Modal({ title, onClose, children, wide = true }) {
  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal-content ${wide ? 'modal-wide' : ''}`}>
        <div className="modal-head">
          <h3>{title}</h3>
          {onClose && <button className="btn-ghost" onClick={onClose}><X size={20} /></button>}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
