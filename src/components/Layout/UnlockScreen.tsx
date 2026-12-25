import { useState, useEffect } from 'react';
import { useSecurityStore } from '../../stores/securityStore';
import { SecurityService } from '../../utils/securityService';
import { Loader, Lock } from 'lucide-react';
import ManiacLogo from '../Common/ManiacLogo';

export default function UnlockScreen() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const unlock = useSecurityStore(s => s.unlock);
  const setInitialized = useSecurityStore(s => s.setInitialized);

  const handleUnlock = async (e, autoPassword = null) => {
    if (e) e.preventDefault();
    const pwToUse = autoPassword || password;
    if (!pwToUse || isVerifying) return;

    setIsVerifying(true);
    setError('');

    try {
      const verifier = localStorage.getItem('maniac_verifier');
      let key;
      if (!verifier) {
        const keys = await SecurityService.deriveKeysFromPassword(pwToUse);
        key = keys;
        const { hasAnyEncryptedData, verifyKeyAgainstEncryptedData } = await import('../../utils/vaultMigration');
        const hasEncrypted = await hasAnyEncryptedData();
        if (hasEncrypted) {
          const ok = await verifyKeyAgainstEncryptedData(keys.aesKey);
          if (!ok) {
            setError('Incorrect password. Existing encrypted data could not be decrypted.');
            setIsVerifying(false);
            return;
          }
        }
        const newVerifier = await SecurityService.createVerifierWithKey(keys.aesKey);
        localStorage.setItem('maniac_verifier', newVerifier);
        localStorage.setItem('maniac_initialized', 'true');
      } else {
        const valid = await SecurityService.verifyPassword(pwToUse, verifier);
        if (!valid) {
          setError('Incorrect password. Please try again.');
          setIsVerifying(false);
          return;
        }
        key = await SecurityService.deriveKeysFromPassword(pwToUse);
      }

      unlock(key);
    } catch {
      setError('Verification failed. Please try again.');
      setIsVerifying(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const checkInit = async () => {
      const hasMaster = localStorage.getItem('maniac_initialized') === 'true';
      let hasEncrypted = false;
      try {
        const { hasAnyEncryptedData } = await import('../../utils/vaultMigration');
        hasEncrypted = await hasAnyEncryptedData();
      } catch {
        hasEncrypted = false;
      }
      if (cancelled) return;
      const initialized = hasMaster || hasEncrypted;
      setInitialized(initialized);
      setIsSettingUp(!initialized);
    };
    checkInit();
    return () => { cancelled = true; };
  }, [setInitialized]);

  const handleSetup = async (e) => {
    e.preventDefault();
    if (isVerifying) return;

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setIsVerifying(true);
    setError('');

    try {
      const verifier = await SecurityService.createVerifier(password);
      localStorage.setItem('maniac_verifier', verifier);
      localStorage.setItem('maniac_initialized', 'true');

      const keys = await SecurityService.deriveKeysFromPassword(password);

      setInitialized(true);
      unlock(keys);
    } catch (err) {
      setError('Setup failed: ' + err.message);
      setIsVerifying(false);
    }
  };

  return (
    <div className="unlock-screen">
      <div className="unlock-grid-bg" aria-hidden="true" />
      <div className="unlock-card">
        <span className="unlock-crosshair tl" aria-hidden="true" />
        <span className="unlock-crosshair tr" aria-hidden="true" />
        <span className="unlock-crosshair bl" aria-hidden="true" />
        <span className="unlock-crosshair br" aria-hidden="true" />

        <div className="unlock-status-bar">
          <span className="unlock-status-left">
            <Lock size={11} />
            <span>{isSettingUp ? 'VAULT // INIT' : 'VAULT // LOCKED'}</span>
          </span>
          <span className="unlock-status-right">AES-256-GCM</span>
        </div>

        <div className="unlock-body">
          <div className="unlock-icon-wrapper">
            <ManiacLogo size="md" />
          </div>

          <h1>{isSettingUp ? 'Initialize your vault' : 'Unlock your vault'}</h1>
          <p>
            {isSettingUp
              ? 'Set a master password to encrypt your local IndexedDB vault. It cannot be recovered if lost.'
              : 'Enter your master password to decrypt and access your local workspace.'}
          </p>

          <form onSubmit={isSettingUp ? handleSetup : handleUnlock}>
            <div className="input-group">
              <input
                type="password"
                placeholder="Master password"
                aria-label="Master password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                autoFocus
                disabled={isVerifying}
              />
            </div>

            {isSettingUp && (
              <div className="input-group">
                <input
                  type="password"
                  placeholder="Confirm password"
                  aria-label="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }}
                  disabled={isVerifying}
                />
              </div>
            )}

            {error && <div className="unlock-error" role="alert">{error}</div>}

            <button type="submit" className="unlock-btn" disabled={isVerifying}>
              {isVerifying ? (
                <>
                  <Loader size={15} className="spin-animation" />
                  <span>{isSettingUp ? 'Initializing...' : 'Verifying...'}</span>
                </>
              ) : (
                isSettingUp ? 'Set Password & Initialize' : 'Unlock Vault'
              )}
            </button>
          </form>
        </div>

        <div className="unlock-footer">
          <span>MANIAC · LOCAL INDEXEDDB</span>
          <span>ZERO NETWORK</span>
        </div>
      </div>
    </div>
  );
}
