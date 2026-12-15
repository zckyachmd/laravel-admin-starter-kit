<?php

namespace App\Platform\Auth\Access;

enum PortalCapability: string
{
    case Access = 'portal.access';
    case ManageOwnAccount = 'account.manage-own';
    case ReadUsers = 'users.read';
    case ExportUsers = 'users.export';
    case ImportUsers = 'users.import';
    case ChangeMemberStatus = 'users.change-member-status';
    case InviteMember = 'users.invite-member';
    case ReadAccessCatalog = 'access.read';
    case ReadActivity = 'activity.read';
    case ReadDiagnostics = 'diagnostics.read';
}
