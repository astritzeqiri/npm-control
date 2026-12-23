import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CreateProxyModal from './components/CreateProxyModal.jsx';
import DisableAllModal from './components/DisableAllModal.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import UpdateModal from './components/UpdateModal.jsx';

const ADDON_SLUG = 'npm_control_js';
const ADDON_PATH_RE = /\/hassio\/addon\/([^/]+)/i;
const INGRESS_PATH_RE = /^\/([^/]+)\/ingress/i;

const defaultCreateForm = {
  domains: '',
  scheme: 'http',
  host: '',
  port: '',
  cacheAssets: false,
  blockExploits: true,
  websockets: false,
  certificate: '0',
  forceSSL: false,
  http2: false,
  hsts: false,
  hstsSubdomains: false
};

function parseDomains(domainsRaw) {
  return String(domainsRaw || '')
    .split(',')
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);
}

function findMatchingCertificate(domains, certificates) {
  let bestCert = null;
  let bestScore = 0;

  certificates.forEach((cert) => {
    const certDomains = (cert.domain_names || []).map((domain) => domain.toLowerCase());
    let score = 0;

    domains.forEach((userDomain) => {
      certDomains.forEach((certDomain) => {
        if (certDomain === userDomain) {
          score += 10;
        } else if (certDomain.startsWith('*.')) {
          const suffix = certDomain.slice(1);
          if (userDomain.endsWith(suffix) && userDomain.length > suffix.length) {
            score += 5;
          }
        }
      });
    });

    if (score > bestScore) {
      bestScore = score;
      bestCert = cert;
    }
  });

  return bestCert ? bestCert.id : null;
}

function App() {
  const [uiConfig, setUiConfig] = useState({ mainDomain: '' });
  const [hosts, setHosts] = useState([]);
  const [hostsLoading, setHostsLoading] = useState(true);
  const [hostsError, setHostsError] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tokenExp, setTokenExp] = useState('');
  const [updateInfo, setUpdateInfo] = useState({ visible: false, details: '' });
  const [addonPath, setAddonPath] = useState('');

  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disableHaOut, setDisableHaOut] = useState(false);
  const [disableLan, setDisableLan] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('details');
  const [createForm, setCreateForm] = useState(defaultCreateForm);
  const [createErrors, setCreateErrors] = useState({ domains: false, host: false, port: false });
  const [createProxyError, setCreateProxyError] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [certificates, setCertificates] = useState([]);

  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const reloadTimerRef = useRef(null);

  const filteredHosts = useMemo(() => {
    const search = searchFilter.toLowerCase().trim();
    return hosts.filter((host) => {
      if (statusFilter === 'enabled' && !host.enabled) return false;
      if (statusFilter === 'disabled' && host.enabled) return false;
      if (!search) return true;

      const domains = (host.domain_names || []).join(' ').toLowerCase();
      const forward = `${host.forward_scheme}://${host.forward_host}:${host.forward_port}`.toLowerCase();
      return domains.includes(search) || forward.includes(search);
    });
  }, [hosts, searchFilter, statusFilter]);

  const loadHosts = useCallback(async () => {
    setHostsLoading(true);
    setHostsError(false);
    try {
      const response = await fetch('hosts');
      const data = await response.json();
      setHosts(Array.isArray(data) ? data : []);
    } catch {
      setHosts([]);
      setHostsError(true);
    } finally {
      setHostsLoading(false);
    }
  }, []);

  const scheduleReload = useCallback(() => {
    if (reloadTimerRef.current) {
      clearTimeout(reloadTimerRef.current);
    }
    reloadTimerRef.current = setTimeout(() => {
      loadHosts();
    }, 300);
  }, [loadHosts]);

  useEffect(() => {
    try {
      const parentDoc = window.parent?.document?.documentElement;
      if (parentDoc) {
        const cs = getComputedStyle(parentDoc);
        const vars = [
          '--primary-background-color',
          '--secondary-background-color',
          '--card-background-color',
          '--primary-text-color',
          '--secondary-text-color',
          '--divider-color',
          '--primary-color',
          '--accent-color',
          '--success-color',
          '--error-color'
        ];
        vars.forEach((v) => {
          const value = cs.getPropertyValue(v);
          if (value) document.documentElement.style.setProperty(v, value.trim());
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const pathname = window.parent?.location?.pathname || window.location.pathname || '';
      const addonMatch = String(pathname).match(ADDON_PATH_RE);
      const ingressMatch = String(pathname).match(INGRESS_PATH_RE);
      if (addonMatch?.[1]) {
        setAddonPath(addonMatch[1]);
      } else if (ingressMatch?.[1]) {
        setAddonPath(ingressMatch[1]);
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetch('ui-config')
      .then((res) => res.json())
      .then((data) => {
        setUiConfig({ mainDomain: String(data?.mainDomain || '').toLowerCase().trim() });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadHosts();
  }, [loadHosts]);

  useEffect(() => {
    fetch('auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (data?.exp) {
          const dt = new Date(data.exp * 1000);
          setTokenExp(`Token exp: ${dt.toLocaleString()}`);
        } else {
          setTokenExp('Token without exp');
        }
      })
      .catch(() => {
        setTokenExp('');
      });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch('update/check')
        .then((res) => res.json())
        .then((data) => {
          if (data?.available && data?.remoteVersion) {
            setUpdateInfo({
              visible: true,
              details: `Version ${data.remoteVersion} available`
            });
          } else {
            setUpdateInfo({ visible: false, details: '' });
          }
        })
        .catch(() => {});
    }, 1000);

    return () => clearTimeout(timer);
  }, []);
 

  const handleSseEvent = useCallback(
    (event) => {
      try {
        const payload = JSON.parse(event?.data || '{}');
        if (payload?.source === 'mqtt') {
          scheduleReload();
        }
      } catch {}
    },
    [scheduleReload]
  );

  useEffect(() => {
    let es;
    try {
      es = new EventSource('events');
      es.addEventListener('state', handleSseEvent);
      es.onmessage = handleSseEvent;
    } catch {}
    return () => {
      try {
        es?.close();
      } catch {}
    };
  }, [handleSseEvent]);

  useEffect(() => {
    let lastVersion = 0;
    const check = () => {
      fetch('version')
        .then((res) => res.json())
        .then((data) => {
          if (!lastVersion) {
            lastVersion = data?.v || 0;
            return;
          }
          if ((data?.v || 0) !== lastVersion) {
            window.location.reload();
          }
        })
        .catch(() => {});
    };
    const interval = setInterval(check, 3000);
    check();
    return () => clearInterval(interval);
  }, []);

  const toggleHost = async (id, enable) => {
    setHosts((prev) =>
      prev.map((host) => (host.id === id ? { ...host, enabled: enable } : host))
    );
    try {
      const response = await fetch(`toggle/${id}/${enable ? 'enable' : 'disable'}`, {
        method: 'POST'
      });
      if (!response.ok) {
        throw new Error('Toggle failed');
      }
    } catch {
      alert('Could not change this host. Check the add-on logs.');
      loadHosts();
    }
  };

  const refreshToken = async () => {
    const response = await fetch('auth/refresh', { method: 'POST' });
    if (response.ok) {
      window.location.reload();
    } else {
      console.log('Failed to refresh');
    }
  };

  const shouldDisableHost = useCallback(
    (host, options) => {
      if (!host || !host.enabled) return false;
      const mainDomain = uiConfig.mainDomain;
      if (!mainDomain) return false;
      const domains = (host.domain_names || []).map((domain) =>
        String(domain || '').toLowerCase().trim()
      );
      const haOut = `ha.out.${mainDomain}`;
      const hasHaOut = domains.includes(haOut);
      const hasLan = domains.some(
        (domain) => domain === `lan.${mainDomain}` || domain.endsWith(`.lan.${mainDomain}`)
      );
      if (!options.disableHaOut && hasHaOut) return false;
      if (!options.disableLan && hasLan) return false;
      return true;
    },
    [uiConfig.mainDomain]
  );

  const confirmDisableAll = async () => {
    const options = {
      disableHaOut,
      disableLan
    };
    setDisableModalOpen(false);
    setHosts((prev) =>
      prev.map((host) => (shouldDisableHost(host, options) ? { ...host, enabled: false } : host))
    );
    try {
      const response = await fetch('toggle/all/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options)
      });
      if (!response.ok) {
        let errText = '';
        try {
          errText = await response.text();
        } catch {}
        console.log('Disable all failed', errText || response.status);
        alert('Disable all failed. Check add-on logs.');
        loadHosts();
        return;
      }
      try {
        const data = await response.json();
        if (data?.failed) {
          alert(`Disable all completed with failures: ${data.failed}`);
          loadHosts();
        }
      } catch {}
    } catch (err) {
      console.log('Disable all error', err);
      alert('Disable all failed. Check add-on logs.');
      loadHosts();
    }
  };

  const openCreateProxyModal = () => {
    setCreateForm(defaultCreateForm);
    setCreateErrors({ domains: false, host: false, port: false });
    setCreateProxyError('');
    setActiveTab('details');
    setCreateModalOpen(true);
    loadCertificates();
  };

  const closeCreateProxyModal = () => {
    setCreateModalOpen(false);
    setCreateProxyError('');
  };

  const loadCertificates = useCallback(async () => {
    try {
      const response = await fetch('certificates');
      if (!response.ok) return;
      const data = await response.json();
      setCertificates(Array.isArray(data) ? data : []);
    } catch {
      console.log('Failed to load certificates');
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'ssl') return;
    if (createForm.certificate !== '0') return;
    const domains = parseDomains(createForm.domains);
    if (!domains.length || !certificates.length) return;
    const bestCertId = findMatchingCertificate(domains, certificates);
    if (bestCertId) {
      setCreateForm((prev) => ({ ...prev, certificate: String(bestCertId) }));
    }
  }, [activeTab, createForm.certificate, createForm.domains, certificates]);

  const validateCreateProxyForm = () => {
    const errors = {
      domains: !createForm.domains.trim(),
      host: !createForm.host.trim(),
      port: false
    };
    const portValue = parseInt(createForm.port, 10);
    errors.port = !portValue || portValue < 1 || portValue > 65535;
    setCreateErrors(errors);
    const valid = !errors.domains && !errors.host && !errors.port;
    if (!valid) {
      setCreateProxyError('Please fill in all required fields');
    }
    return valid;
  };

  const buildProxyPayload = () => {
    const payload = {
      domain_names: parseDomains(createForm.domains),
      forward_scheme: createForm.scheme,
      forward_host: createForm.host.trim(),
      forward_port: parseInt(createForm.port, 10),
      caching_enabled: createForm.cacheAssets,
      block_exploits: createForm.blockExploits,
      allow_websocket_upgrade: createForm.websockets,
      access_list_id: 0,
      advanced_config: '',
      meta: {},
      locations: [],
      certificate_id: 0,
      ssl_forced: createForm.forceSSL,
      http2_support: createForm.http2,
      hsts_enabled: createForm.hsts,
      hsts_subdomains: createForm.hstsSubdomains
    };
    if (createForm.certificate !== '0' && createForm.certificate !== 'new') {
      payload.certificate_id = parseInt(createForm.certificate, 10);
    } else if (createForm.certificate === 'new') {
      payload.certificate_id = 'new';
    }
    return payload;
  };

  const submitCreateProxy = async () => {
    if (!validateCreateProxyForm()) return;
    setCreateLoading(true);
    setCreateProxyError('');
    try {
      const payload = buildProxyPayload();
      const response = await fetch('proxy-hosts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        let errData = {};
        try {
          errData = await response.json();
        } catch {}
        throw new Error(errData.error || 'Failed to create proxy host');
      }
      closeCreateProxyModal();
      window.location.reload();
    } catch (err) {
      setCreateProxyError(err.message || 'Failed to create proxy host');
    } finally {
      setCreateLoading(false);
    }
  };

  const duplicateProxy = (id) => {
    const host = hosts.find((item) => item.id === id);
    if (!host) {
      alert('Host not found');
      return;
    }
    setCreateProxyError('');
    setCreateErrors({ domains: false, host: false, port: false });
    setActiveTab('details');
    setCreateModalOpen(true);
    setCreateForm({
      domains: (host.domain_names || []).join(', '),
      scheme: host.forward_scheme || 'http',
      host: host.forward_host || '',
      port: host.forward_port ? String(host.forward_port) : '',
      cacheAssets: !!host.caching_enabled,
      blockExploits: !!host.block_exploits,
      websockets: !!host.allow_websocket_upgrade,
      certificate: host.certificate_id ? String(host.certificate_id) : '0',
      forceSSL: !!host.ssl_forced,
      http2: !!host.http2_support,
      hsts: !!host.hsts_enabled,
      hstsSubdomains: !!host.hsts_subdomains
    });
    loadCertificates();
  };

  const handleCreateFormChange = (updates) => {
    setCreateForm((prev) => ({ ...prev, ...updates }));
  };

  return (
    <div className="wrap">
      <UpdateBanner
        visible={updateInfo.visible}
        details={updateInfo.details}
        settingsUrl={`/hassio/addon/${addonPath || ADDON_SLUG}/config`}
        onOpen={() => setUpdateModalOpen(true)}
      />

      <div className="top">
        <span className="ha-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" role="img" focusable="false">
            <path d="M12 3l9 8h-3v9h-4v-6H10v6H6v-9H3z"></path>
            <circle cx="12" cy="11" r="1.6"></circle>
          </svg>
        </span>
        <h2 className="title">Nginx Proxy Manager — Proxy Hosts</h2>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="muted" id="exp">
            {tokenExp || '\u00a0'}
          </div>
          <div className="actions">
            <button className="btn btn-primary" onClick={openCreateProxyModal}>
              New Proxy
            </button>
            <button className="btn btn-danger" onClick={() => setDisableModalOpen(true)}>
              Disable all
            </button>
            <button className="btn" onClick={refreshToken}>
              Refresh token
            </button>
          </div>
        </div>
        <div className="filters">
          <div className="filter-group">
            <label className="filter-label" htmlFor="searchFilter">
              Search:
            </label>
            <input
              type="text"
              id="searchFilter"
              className="filter-input"
              placeholder="Filter by domain or forward..."
              value={searchFilter}
              onChange={(event) => setSearchFilter(event.target.value)}
            />
          </div>
          <div className="filter-group">
            <label className="filter-label" htmlFor="statusFilter">
              Status:
            </label>
            <select
              id="statusFilter"
              className="filter-select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style={{ width: '72px' }}>ID</th>
              <th>Domains</th>
              <th>Forward</th>
              <th style={{ width: '120px' }}>Enabled</th>
              <th style={{ width: '180px' }}>Action</th>
            </tr>
          </thead>
          <tbody id="rows">
            {hostsLoading ? (
              <tr>
                <td colSpan="5" className="muted" style={{ padding: '18px' }}>
                  Loading…
                </td>
              </tr>
            ) : hostsError ? (
              <tr>
                <td colSpan="5" className="muted" style={{ padding: '18px' }}>
                  Failed to load hosts
                </td>
              </tr>
            ) : filteredHosts.length ? (
              filteredHosts.map((host) => (
                <tr key={host.id} data-id={host.id}>
                  <td>{host.id}</td>
                  <td className="domains">
                    {(host.domain_names || []).map((domain, idx) => (
                      <span key={domain}>
                        {idx > 0 ? ', ' : ''}
                        <a href={`https://${domain}`} target="_blank" rel="noopener noreferrer">
                          {domain}
                        </a>
                      </span>
                    ))}
                  </td>
                  <td>
                    {host.forward_scheme}://{host.forward_host}:{host.forward_port}
                  </td>
                  <td className="cell-status">
                    <span className="status">
                      <span className={`dot ${host.enabled ? 'ok' : 'err'}`}></span>
                      <span className="label">{host.enabled ? 'Enabled' : 'Disabled'}</span>
                    </span>
                  </td>
                  <td className="cell-action">
                    {host.enabled ? (
                      <button
                        className="btn btn-danger"
                        onClick={() => toggleHost(host.id, false)}
                      >
                        Disable
                      </button>
                    ) : (
                      <button
                        className="btn btn-primary"
                        onClick={() => toggleHost(host.id, true)}
                      >
                        Enable
                      </button>
                    )}{' '}
                    <button className="btn" onClick={() => duplicateProxy(host.id)}>
                      Duplicate
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="muted" style={{ padding: '18px' }}>
                  No hosts found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <DisableAllModal
        open={disableModalOpen}
        mainDomain={uiConfig.mainDomain}
        disableHaOut={disableHaOut}
        disableLan={disableLan}
        onDisableHaOutChange={(event) => setDisableHaOut(event.target.checked)}
        onDisableLanChange={(event) => setDisableLan(event.target.checked)}
        onCancel={() => setDisableModalOpen(false)}
        onConfirm={confirmDisableAll}
      />

      <CreateProxyModal
        open={createModalOpen}
        activeTab={activeTab}
        createForm={createForm}
        createErrors={createErrors}
        createProxyError={createProxyError}
        createLoading={createLoading}
        certificates={certificates}
        onTabChange={setActiveTab}
        onFormChange={handleCreateFormChange}
        onCancel={closeCreateProxyModal}
        onSubmit={submitCreateProxy}
      />

      <UpdateModal open={updateModalOpen} onClose={() => setUpdateModalOpen(false)} />
    </div>
  );
}

export default App;
