import { useState } from 'react';
import { Download, Share, PlusSquare, MoreVertical } from 'lucide-react';
import Modal from './Modal';
import { usePwaInstall, isIOS } from '../lib/pwa';

// Nút "Cài ứng dụng": Android/Chrome/Edge mở hộp thoại cài; iPhone/iPad hiện hướng dẫn
export default function InstallButton({ className = 'btn-ghost', label = 'Cài ứng dụng', compact = false }) {
  const { installed, canPrompt, prompt } = usePwaInstall();
  const [guide, setGuide] = useState(false);
  if (installed) return null;

  const click = async () => {
    if (canPrompt) await prompt();
    else setGuide(true);
  };
  const ios = isIOS();

  return (
    <>
      <button type="button" className={`${className} install-btn`} onClick={click} title="Cài đặt ứng dụng lên máy">
        <Download size={18} /> <span className={compact ? 'hide-mobile' : ''}>{label}</span>
      </button>
      {guide && (
        <Modal title="Cài đặt ứng dụng" onClose={() => setGuide(false)} wide={false}>
          <div className="install-guide">
            <img src="/icon-192.png" alt="" width="72" height="72" />
            <p>Cài <b>Thi trắc nghiệm</b> lên màn hình chính để mở nhanh như một ứng dụng.</p>
            {ios ? (
              <ol>
                <li>Mở trang này bằng <b>Safari</b>.</li>
                <li>Bấm nút <b>Chia sẻ</b> <Share size={16} /> ở thanh dưới.</li>
                <li>Chọn <b>Thêm vào MH chính</b> <PlusSquare size={16} /> rồi bấm <b>Thêm</b>.</li>
              </ol>
            ) : (
              <ol>
                <li>Mở trang này bằng <b>Chrome</b> hoặc <b>Edge</b>.</li>
                <li>Bấm nút menu <MoreVertical size={16} /> ở góc trên.</li>
                <li>Chọn <b>Cài đặt ứng dụng</b> hoặc <b>Thêm vào màn hình chính</b>.</li>
              </ol>
            )}
          </div>
          <div className="modal-foot"><button className="btn-primary" onClick={() => setGuide(false)}>Đã hiểu</button></div>
        </Modal>
      )}
    </>
  );
}
