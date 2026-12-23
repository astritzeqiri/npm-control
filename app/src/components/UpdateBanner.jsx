function UpdateBanner({ visible, details, settingsUrl, onOpen }) {
  return (
    <div className={`update-banner ${visible ? 'visible' : ''}`} id="updateBanner">
      <div className="update-info">
        <strong>Update available!</strong>
        <span id="updateDetails">{details}</span>
      </div>
      <a className="btn btn-link" href={settingsUrl} target="_top" rel="noopener noreferrer">
        Open add-on settings
      </a>
      <button className="btn" onClick={onOpen}>
        How to update
      </button>
    </div>
  );
}

export default UpdateBanner;
