# Role definitions and access scopes

Spatie stores permission and role definitions. A system role such as
`super-admin` is an application-level definition, not a role in a special team.
With Teams enabled, an application role definition has a null team key; its user
assignment is stored in `platform_role_assignments`. Team role assignments use
Spatie's unmodified team pivot with an actual team ID. Application roles are
operator-managed, not editable or assignable from **Manage access**.

| Context | Authorization |
|---|---|
| Application (`active_team_id: null`) | Application endpoints check the application grant. A null value is not a wildcard and grants no access to team-scoped data. Own-account features stay scoped to the signed-in account. |
| Selected team, member | Only that team's assigned role and applicable permissions authorize team operations. The same role name in another team can have different permissions. |
| Selected team, observer | An authorized nonmember application administrator can use the read-only team directory. No export, role write, membership write, or automatic enrollment. |
| Teams disabled | There is no team picker. Application access continues to work independently of a team. |

The **Users** menu and **Manage access** action stay in the same place.
Application scope shows the actual system role as read-only. Team scope shows
the team name and follows the API's separate access-management capability; an
observer never sees team grant controls. Switching scope does not promote the
user, change memberships, or combine permissions.

## Custom definitions and assignment

Enable team role definition and assignment features in deployment configuration
and Instance Settings after the access catalog is synchronized. Use the explicit
`/api/v1/teams/{team}/access/roles` and team user assignment routes when the team
workspace is active. Application endpoints do not implicitly mutate the default
team in this mode. Deployments without the team workspace retain their existing
application custom-role flow subject to its separate authorization.

Team role definitions and grants are limited to the actor's team and permitted
role/catalog entries. Role mutations continue to require password confirmation
and a fresh authenticator code when required. The audit and mutation are
committed together. No authorization fallback, authentication proof, or password
is stored in the audit.

The Roles index is a catalogue: search within the displayed scope and open a
role to read its permission summary. The selected role uses the same short
accent and fading surface as the sidebar; merely hovering another role does not
select or highlight it. The team selector lives in the page header beside Create Role on wide
screens and below the title on narrow screens; the scope tabs stay separate. The detail shows the
role scope and permission count on the same metadata line above the named
permission groups. In the
Application workspace, the URL
keeps the catalogue tab (`tab=application` or `tab=team`) and selected team
(`team=<id>`); browsing is not a workspace switch. Create and Edit open
separate pages at `/roles/create` and `/roles/{role}/edit`. They keep the same
scope on return and use the existing write authorization and reauthentication.
For application role assignment, use **Manage roles** from Users; the index
does not list accounts or baseline access. The role detail header identifies
read-only system roles; long permission lists scroll independently below it.
The role list/detail and Edit header show the number of users assigned to that
role in the selected scope. This includes disabled and setup-pending accounts
with a remaining assignment and is not a count of effective access. Create
does not show a count for an unsaved role.

Account-wide session termination, verification email resend and sign-in
recovery are Application-only. Both the team permission resolver and team
catalogue exclude those grants even if older installations still store them on
the legacy Admin template. New team appointments do not grant them. Application
roles and the bootstrap catalogue are unchanged.

### Draft and review

The editor fills the workspace content width within its normal gutters. Wide
layouts show a fixed Read / Write / Other matrix per module, while narrow layouts use expandable
permission groups. A checkbox just before the label is the only selection marker.
Only the permissions body scrolls within the editor; the search and jump controls
stay outside it, with column headings pinned on wide layouts.
Review and verification dialogs keep a compact width.
Search never selects or clears a grant. **Presets** toggle only known view
permissions per module in the unsaved draft; export, portal access, write, and
unknown permissions stay individual. Existing drafts
display the number of added and removed grants. Review precedes identity
confirmation; no write is made
until the final Save. Review shows the definition diff only, not a predicted
per-account impact. The existing write endpoint verifies required proof and
applies the change atomically; it does not provide a separate verification
token or an Entra proof step. Navigation away from an edited, unsaved draft
requires discarding it.
