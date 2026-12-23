function CreateProxyModal({
  open,
  activeTab,
  createForm,
  createErrors,
  createProxyError,
  createLoading,
  certificates,
  onTabChange,
  onFormChange,
  onCancel,
  onSubmit
}) {
  return (
    <div className={`modal-backdrop ${open ? '' : 'hidden'}`} id="createProxyModal">
      <div className="modal modal-lg">
        <div className="modal-title">Create New Proxy Host</div>
        <div className="tab-nav">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`}
            onClick={() => onTabChange('details')}
          >
            Details
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'ssl' ? 'active' : ''}`}
            onClick={() => onTabChange('ssl')}
          >
            SSL
          </button>
        </div>
        <div className={`tab-content ${activeTab === 'details' ? 'active' : ''}`} id="tab-details">
          <div className="form-group">
            <label className="form-label">
              Domain Names <span className="required">*</span>
            </label>
            <input
              type="text"
              id="proxyDomains"
              className={`form-input ${createErrors.domains ? 'error' : ''}`}
              placeholder="example.com, www.example.com"
              value={createForm.domains}
              onChange={(event) => onFormChange({ domains: event.target.value })}
            />
            <small className="form-hint">Comma-separated list of domains</small>
          </div>
          <div className="form-row">
            <div className="form-group" style={{ width: '100px' }}>
              <label className="form-label">Scheme</label>
              <select
                id="proxyScheme"
                className="form-select"
                value={createForm.scheme}
                onChange={(event) => onFormChange({ scheme: event.target.value })}
              >
                <option value="http">http</option>
                <option value="https">https</option>
              </select>
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label className="form-label">
                Forward Host / IP <span className="required">*</span>
              </label>
              <input
                type="text"
                id="proxyHost"
                className={`form-input ${createErrors.host ? 'error' : ''}`}
                placeholder="192.168.1.100"
                value={createForm.host}
                onChange={(event) => onFormChange({ host: event.target.value })}
              />
            </div>
            <div className="form-group" style={{ width: '100px' }}>
              <label className="form-label">
                Port <span className="required">*</span>
              </label>
              <input
                type="number"
                id="proxyPort"
                className={`form-input ${createErrors.port ? 'error' : ''}`}
                placeholder="80"
                min="1"
                max="65535"
                value={createForm.port}
                onChange={(event) => onFormChange({ port: event.target.value })}
              />
            </div>
          </div>
          <div className="form-toggles">
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyCacheAssets"
                checked={createForm.cacheAssets}
                onChange={(event) => onFormChange({ cacheAssets: event.target.checked })}
              />{' '}
              Cache Assets
            </label>
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyBlockExploits"
                checked={createForm.blockExploits}
                onChange={(event) => onFormChange({ blockExploits: event.target.checked })}
              />{' '}
              Block Common Exploits
            </label>
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyWebsockets"
                checked={createForm.websockets}
                onChange={(event) => onFormChange({ websockets: event.target.checked })}
              />{' '}
              Websockets Support
            </label>
          </div>
        </div>
        <div className={`tab-content ${activeTab === 'ssl' ? 'active' : ''}`} id="tab-ssl">
          <div className="form-group">
            <label className="form-label">SSL Certificate</label>
            <select
              id="proxyCertificate"
              className="form-select"
              value={createForm.certificate}
              onChange={(event) => onFormChange({ certificate: event.target.value })}
            >
              <option value="0">None</option>
              <option value="new">Request a new SSL Certificate</option>
              {certificates.map((cert) => (
                <option key={cert.id} value={cert.id}>
                  {cert.nice_name || (cert.domain_names || []).join(', ')}
                </option>
              ))}
            </select>
          </div>
          <div className="form-toggles">
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyForceSSL"
                checked={createForm.forceSSL}
                onChange={(event) => onFormChange({ forceSSL: event.target.checked })}
              />{' '}
              Force SSL
            </label>
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyHttp2"
                checked={createForm.http2}
                onChange={(event) => onFormChange({ http2: event.target.checked })}
              />{' '}
              HTTP/2 Support
            </label>
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyHSTS"
                checked={createForm.hsts}
                onChange={(event) => onFormChange({ hsts: event.target.checked })}
              />{' '}
              HSTS Enabled
            </label>
            <label className="toggle-item">
              <input
                type="checkbox"
                id="proxyHSTSSubdomains"
                checked={createForm.hstsSubdomains}
                onChange={(event) => onFormChange({ hstsSubdomains: event.target.checked })}
              />{' '}
              HSTS Subdomains
            </label>
          </div>
        </div>
        <div className="modal-actions">
          <span id="createProxyError" className="error-text">
            {createProxyError}
          </span>
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            className={`btn btn-primary ${createLoading ? 'loading' : ''}`}
            id="createProxySubmit"
            onClick={onSubmit}
          >
            {createLoading ? 'Creating...' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default CreateProxyModal;
