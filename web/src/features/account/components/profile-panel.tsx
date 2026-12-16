import { BadgeCheck, ChevronRight, ImagePlus, Mail, Pencil, Settings2, ShieldCheck, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { AccountAvatar } from '@/components/account-avatar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader } from '@/components/ui/dialog';
import { AccountAvatarDialog } from './account-avatar-dialog';
import { accountLayoutCopy, accountProfileCopy as profileCopy } from '@/locales/account';
import { ApiHttpError } from '@/lib/api/errors';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { authError, type Identity } from '@/features/auth/api/auth-api';
import type { Locale } from '@/locales';
import { authCopy } from '@/locales/auth';
import { updateProfile } from '../api/profile-api';

export function ProfilePanel({ identity, locale, updateIdentity, expireSession, controlsDisabled, saving, runSave, avatar, avatarChanged, email, emailVerified }: {
  avatar?: string; avatarChanged: (hasAvatar: boolean) => void; email?: ReactNode; emailVerified?: boolean;
  identity: Identity; updateIdentity: (identity: Identity) => void; saving: boolean;
  locale: Locale;
  expireSession: () => void;
  controlsDisabled: boolean;
  runSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const location = useLocation();
  const profile = profileCopy[locale];
  const t = accountLayoutCopy[locale];
  const [edit, setEdit] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<'photoSaved' | 'photoDeleted'>();
  const editTrigger = useRef<HTMLButtonElement>(null);
  const photoTrigger = useRef<HTMLButtonElement>(null);
  const editDescription = useId();
  const nameErrorId = useId();
  const usernameId = useId();
  const usernameHelpId = useId();
  const [name, setName] = useState(identity.name);
  const [username, setUsername] = useState(identity.username ?? '');
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [feedback, setFeedback] = useState<'saved' | 'invalid' | 'csrf' | 'forbidden' | 'limited' | 'saveFailed'>();
  const error = feedback === 'invalid' || feedback === 'saveFailed' ? profile[feedback]
    : feedback && feedback !== 'saved' ? authCopy[locale][feedback] : undefined;

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled) return;
    if (!name.trim()) {
      setFeedback('invalid');
      return;
    }

    void runSave(async () => {
      setFeedback(undefined);
      try {
        const saved = await updateProfile(name.trim(), identity.id, usernameEdited ? username.trim() || null : undefined);
        updateIdentity({ ...saved, username: saved.username });
        setName(saved.name);
        setUsername(saved.username ?? '');
        setUsernameEdited(false);
        setFeedback('saved');
        setEdit(false);
      } catch (error) {
        if (error instanceof ApiHttpError && (error.status === 401 || error.status === 409)) expireSession();
        else setFeedback(authError(error, 'saveFailed'));
      }
    });
  }

  return <div className="account-profile">
    <div className="account-profile-hero">
      <AccountAvatar name={identity.name} email={identity.email} src={avatar} locale={locale} />
      <div className="account-profile-intro">
        <h2><span>{identity.name}</span>{emailVerified && <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild><span className="account-profile-email-status" role="img" tabIndex={0} aria-label={t.emailVerified}>
              <BadgeCheck aria-hidden="true" />
            </span></TooltipTrigger>
            <TooltipContent>{t.emailVerified}</TooltipContent>
          </Tooltip>
        </TooltipProvider>}</h2>
        <p>{t.profileHint}</p>
      </div>
      <div className="account-actions">
        <Button ref={editTrigger} className="account-hero-edit" variant="secondary" disabled={controlsDisabled} onClick={() => {
          setName(identity.name); setUsername(identity.username ?? ''); setUsernameEdited(false); setFeedback(undefined); setPhotoStatus(undefined); setEdit(true);
        }}><Pencil size={15} aria-hidden="true" />{t.editProfile}</Button>
        <Button ref={photoTrigger} className="account-hero-photo" variant="secondary" disabled={controlsDisabled} onClick={() => setPhoto(true)}>
          <ImagePlus size={15} aria-hidden="true" />{identity.has_avatar ? t.managePhoto : t.addPhoto}</Button>
      </div>
    </div>
    {(feedback === 'saved' || photoStatus) && <Alert variant="success" role="status"><AlertDescription>
      {photoStatus ? t[photoStatus] : profile.saved}
    </AlertDescription></Alert>}
    <div className="account-profile-details">
      <section className="ui-panel account-identity">
        <header className="account-card-header"><h2>{t.identity}</h2><p>{t.identityHint}</p></header>
        <div className="account-identity-grid">
          {email ?? <div className="account-row"><span className="account-row-icon"><Mail aria-hidden="true" /></span>
            <span className="account-row-copy"><strong>{profile.email}</strong><small>{identity.email}</small></span></div>}
          <div className="account-row"><span className="account-row-icon"><UserRound aria-hidden="true" /></span>
            <span className="account-row-copy"><strong>{profile.username}</strong><small>{identity.username || t.unset}</small></span></div>
        </div>
      </section>
      <section className="ui-panel account-related">
        <header className="account-card-header"><h2>{t.relatedTitle}</h2><p>{t.relatedHint}</p></header>
        {([
          { key: 'security', icon: ShieldCheck, description: t.relatedSecurity },
          { key: 'appearance', icon: Settings2, description: t.relatedPreferences },
        ] as const).map(({ key, icon: Icon, description }) => (
          <Link key={key} className="account-row account-related-link" preventScrollReset
            to={{ pathname: location.pathname, search: location.search, hash: `#account-${key}` }}>
            <span className="account-row-icon"><Icon aria-hidden="true" /></span>
            <span className="account-row-copy"><strong>{t[key]}</strong><small>{description}</small></span>
            <ChevronRight size={16} className="account-related-chevron" aria-hidden="true" />
          </Link>
        ))}
      </section>
    </div>
    <Dialog open={edit} onOpenChange={(open) => { if (!saving) setEdit(open); }}>
      <DialogContent aria-describedby={editDescription} onCloseAutoFocus={(event) => { event.preventDefault(); editTrigger.current?.focus(); }}>
        <DialogHeader title={t.editProfile} closeLabel={t.close} />
        <div className="account-dialog-body">
          <DialogDescription id={editDescription}>{t.profileHint}</DialogDescription>
          <form className="ui-form" method="post" onSubmit={saveProfile} aria-busy={saving}>
            <label className="ui-field"><span>{profile.name}</span>
              <input className="ui-input" name="name" autoComplete="name" required maxLength={255}
                value={name} disabled={controlsDisabled} aria-invalid={feedback === 'invalid' || undefined}
                aria-describedby={feedback === 'invalid' ? nameErrorId : undefined} onChange={(event) => {
                  setName(event.target.value); setFeedback(undefined);
                }} />
            </label>
            <div className="ui-field"><label htmlFor={usernameId}>{profile.username}</label>
              <input className="ui-input" id={usernameId} name="username" autoComplete="username" autoCapitalize="none"
                spellCheck={false} maxLength={32} value={username} disabled={controlsDisabled}
                aria-describedby={usernameHelpId} onChange={(event) => {
                  setUsername(event.target.value); setUsernameEdited(true); setFeedback(undefined);
                }} />
              <small id={usernameHelpId}>{profile.usernameHint}</small>
            </div>
            <p className="account-dialog-note"><Mail aria-hidden="true" /><span>{identity.email} · {t.editEmailHint}</span></p>
            {error && <Alert id={nameErrorId} variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <div className="account-dialog-footer">
              <Button variant="secondary" disabled={saving} onClick={() => setEdit(false)}>{t.cancel}</Button>
              <Button type="submit" disabled={controlsDisabled}>{saving ? profile.saving : profile.save}</Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
    {photo && <AccountAvatarDialog avatar={avatar} name={identity.name} email={identity.email} hasAvatar={identity.has_avatar === true} accountId={identity.id} locale={locale} trigger={photoTrigger}
      onExpired={expireSession} close={() => setPhoto(false)} onChange={(hasAvatar) => {
        avatarChanged(hasAvatar); setPhotoStatus(hasAvatar ? 'photoSaved' : 'photoDeleted'); setPhoto(false);
      }} />}
  </div>;
}
