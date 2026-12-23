function UpdateModal({ open, onClose }) {
  return (
    <div className={`modal-backdrop ${open ? '' : 'hidden'}`} id="updateModal">
      <div className="modal">
        <div className="modal-title">How to Update</div>
        <div className="modal-body">
          <p style={{ margin: '0 0 8px', color: 'var(--secondary-text-color)' }}>
            Open Home Assistant and go to:
          </p>
          <ol style={{ margin: 0, paddingLeft: '18px', color: 'var(--secondary-text-color)' }}>
            <li>Settings</li>
            <li>Add-ons</li>
            <li>Nginx Proxy Manager Control</li>
            <li>Update</li>
          </ol>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default UpdateModal;
