import type { Identity } from '@/features/auth';
import { accountSectionHash } from '@/features/account/account-sections';
import { ActivityIcon, CircleHelpIcon, ClipboardListIcon, MonitorIcon, ShieldCheckIcon, UserRoundIcon } from 'lucide-react';
import type { CommandSection } from '@/components/command-matches';
import { PortalNavIcon, type PortalNavigationSection } from '@/layouts/portal-layout';
import type { Locale } from '@/locales';
import { workspaceToolsCopy } from '@/locales/workspace-tools';
import { workspaceCopy } from '@/locales/workspace';
import { workspacePaths } from './portal-paths';
import { workspaceAccess, workspacePages } from './workspace-routes';

export function workspaceNavigation(locale: Locale, identity: Pick<Identity, 'active_team_read_only' | 'active_team_id' | 'navigation' | 'teams'>) {
  const readOnly = identity.active_team_read_only === true;
  const { activity, audit_trail, settings, diagnostics } = identity.navigation ?? {};
  const access = workspaceAccess(identity);
  const t = workspaceCopy[locale];
  const tools = workspaceToolsCopy[locale];
  const sections: PortalNavigationSection[] = [
    { label: t.workspace, items: [{
      name: workspacePages.dashboard.title(locale),
      path: workspacePaths.dashboard,
      icon: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    }] },
    { label: t.access, items: [
      ...(access.users ? [{ name: workspacePages.users.title(locale), path: workspacePaths.users, icon: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></> }] : []),
      ...(access.roles ? [{ name: workspacePages.roles.title(locale), path: workspacePaths.roles, icon: <><path d="m12 3 7 3v5c0 4-2.7 7-7 10-4.3-3-7-6-7-10V6z"/><path d="m9 12 2 2 4-4"/></> }] : []),
      ...(access.teams ? [{ name: workspacePages.teams.title(locale), path: workspacePaths.teams, icon: <><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 1 1 0 6m2 3a5 5 0 0 1 3 5v2"/></> }] : []),
      ...(access.accessRequests ? [{ name: workspacePages.accessRequests.title(locale), path: workspacePaths.accessRequests, icon: <><rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 4h6v3H9zm0 8h6m-6 4h6"/></> }] : []),
    ] },
    { label: t.monitoring, items: [...(!readOnly && activity === true ? [{
      name: workspacePages.activity.title(locale),
      path: workspacePaths.activity,
      icon: <ActivityIcon aria-hidden="true" size={17} />,
    }] : []), ...(!readOnly && audit_trail === true ? [{
      name: workspacePages.auditTrail.title(locale),
      path: workspacePaths.auditTrail,
      icon: <ClipboardListIcon aria-hidden="true" size={17} />,
    }] : [])] },
    { label: t.administration, items: [...(settings === true ? [{
      name: workspacePages.settings.title(locale),
      path: workspacePaths.settings,
      icon: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--panel)"/><circle cx="15" cy="17" r="2" fill="var(--panel)"/></>,
    }] : []), ...(diagnostics === true ? [{
      name: workspacePages.diagnostics.title(locale),
      path: workspacePaths.diagnostics,
      icon: <path d="M3 12h4l3-6 4 12 3-6h4" />,
    }] : [])] },
  ].filter(({ items }) => items.length > 0);

  const appearanceItem = { name: tools.appearance, path: workspacePaths.account + accountSectionHash('appearance'), icon: <MonitorIcon aria-hidden="true" /> };
  const helpItem = { name: workspacePages.help.title(locale), path: workspacePaths.help, icon: <CircleHelpIcon aria-hidden="true" size={17} /> };
  const accountLinks = [
    { name: tools.profile, path: workspacePaths.account + accountSectionHash('profile'), icon: <UserRoundIcon aria-hidden="true" /> },
    { name: tools.security, path: workspacePaths.account + accountSectionHash('security'), icon: <ShieldCheckIcon aria-hidden="true" /> },
  ];
  const accountItems = [...accountLinks, helpItem];
  const commandSections = [
    ...sections.map(({ label, items }) => ({ label, items: items.flatMap<CommandSection['items'][number]>(({ name, path, children, icon }) => children
      ? children.map((item) => ({ ...item, group: name }))
      : [{ name, path, icon: <PortalNavIcon>{icon}</PortalNavIcon> }]) })),
    { label: workspacePages.account.title(locale), items: [...accountLinks, appearanceItem] },
    { label: t.workspace, items: [helpItem] },
  ];

  const sectionFor = (path: string) => sections.find((section) => section.items.some((item) => item.path === path))?.label;
  const destinationFor = (path: string) => commandSections.flatMap(({ items }) => items).find((item) => item.path === path);

  return { sections, accountItems, commandSections, sectionFor, destinationFor,
    adminLinks: {
      users: sectionFor(workspacePaths.users) ? workspacePaths.users : undefined,
      settings: sectionFor(workspacePaths.settings) ? workspacePaths.settings : undefined,
    },
  };
}
