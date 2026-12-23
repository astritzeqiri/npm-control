function DisableAllModal({
  open,
  mainDomain,
  disableHaOut,
  disableLan,
  onDisableHaOutChange,
  onDisableLanChange,
  onCancel,
  onConfirm
}) {
  return (
    <div className={`modal-backdrop ${open ? '' : 'hidden'}`} id="disableModal">
      <div className="modal">
        <div className="modal-title">Disable all proxies</div>
        <div className="modal-body">
          <label className="checkbox">
            <input type="checkbox" checked={disableHaOut} onChange={onDisableHaOutChange} /> Disable
            homeassistant out (ha.out.{mainDomain})?
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={disableLan} onChange={onDisableLanChange} /> Disable the
            ".lan.{mainDomain}" domains?
          </label>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={onConfirm}>
            Disable all
          </button>
        </div>
      </div>
    </div>
  );
}

export default DisableAllModal;
