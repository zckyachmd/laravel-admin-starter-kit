<?php

// Structural compatibility snapshot of the frozen 000072 schema.
return [
    'common' => [
        'account_email_verifications' => [
            'columns' => ['digest', 'email', 'expires_at', 'identity_version', 'user_id'],
            'keys' => [[['user_id'], 'primary']],
            'foreign' => [[['user_id'], 'users', ['id'], 'cascade']],
        ],
        'activity_log' => [
            'columns' => ['attribute_changes', 'causer_id', 'causer_type', 'created_at', 'description', 'event', 'id', 'log_name', 'properties', 'subject_id', 'subject_type', 'team_id', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['log_name', 'event', 'id'], 'index'], [['team_id', 'log_name', 'event', 'id'], 'index'], [['causer_type', 'causer_id'], 'index'], [['subject_type', 'subject_id'], 'index']],
            'foreign' => [],
        ],
        'audit_log' => [
            'columns' => ['attribute_changes', 'causer_id', 'causer_type', 'created_at', 'description', 'event', 'id', 'legacy_id', 'legacy_source', 'log_name', 'properties', 'subject_id', 'subject_type', 'team_id', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['causer_type', 'causer_id'], 'index'], [['created_at', 'id'], 'index'], [['legacy_source', 'legacy_id'], 'unique'], [['subject_type', 'subject_id'], 'index'], [['team_id', 'log_name', 'created_at', 'id'], 'index']],
            'foreign' => [],
        ],
        'cache' => [
            'columns' => ['expiration', 'key', 'value'],
            'keys' => [[['key'], 'primary'], [['expiration'], 'index']],
            'foreign' => [],
        ],
        'cache_locks' => [
            'columns' => ['expiration', 'key', 'owner'],
            'keys' => [[['key'], 'primary'], [['expiration'], 'index']],
            'foreign' => [],
        ],
        'failed_jobs' => [
            'columns' => ['connection', 'exception', 'failed_at', 'id', 'payload', 'queue', 'uuid'],
            'keys' => [[['id'], 'primary'], [['connection', 'queue', 'failed_at'], 'index'], [['uuid'], 'unique']],
            'foreign' => [],
        ],
        'job_batches' => [
            'columns' => ['cancelled_at', 'created_at', 'failed_job_ids', 'failed_jobs', 'finished_at', 'id', 'name', 'options', 'pending_jobs', 'total_jobs'],
            'keys' => [[['id'], 'primary']],
            'foreign' => [],
        ],
        'jobs' => [
            'columns' => ['attempts', 'available_at', 'created_at', 'id', 'payload', 'queue', 'reserved_at'],
            'keys' => [[['id'], 'primary'], [['queue'], 'index']],
            'foreign' => [],
        ],
        'notification_alert_deliveries' => [
            'columns' => ['channel', 'lease_expires_at', 'notification_id', 'receipt_hash', 'recipient_key'],
            'keys' => [[['notification_id', 'recipient_key'], 'primary']],
            'foreign' => [[['notification_id'], 'notifications', ['id'], 'cascade']],
        ],
        'notification_dispatches' => [
            'columns' => ['created_at', 'cursor', 'id', 'initiator_user_id', 'max_user_id', 'team_id'],
            'keys' => [[['id'], 'primary']],
            'foreign' => [],
        ],
        'passkeys' => [
            'columns' => ['created_at', 'credential', 'credential_id', 'id', 'last_used_at', 'name', 'updated_at', 'user_id'],
            'keys' => [[['id'], 'primary'], [['credential_id'], 'unique'], [['user_id'], 'index']],
            'foreign' => [[['user_id'], 'users', ['id'], 'cascade']],
        ],
        'password_reset_tokens' => [
            'columns' => ['created_at', 'email', 'token'],
            'keys' => [[['email'], 'primary']],
            'foreign' => [],
        ],
        'permissions' => [
            'columns' => ['created_at', 'guard_name', 'id', 'name', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['name', 'guard_name'], 'unique']],
            'foreign' => [],
        ],
        'platform_role_assignments' => [
            'columns' => ['role_id', 'user_id'],
            'keys' => [[['user_id'], 'primary']],
            'foreign' => [[['role_id'], 'roles', ['id'], 'restrict'], [['user_id'], 'users', ['id'], 'cascade']],
        ],
        'role_has_permissions' => [
            'columns' => ['permission_id', 'role_id'],
            'keys' => [[['permission_id', 'role_id'], 'primary']],
            'foreign' => [[['permission_id'], 'permissions', ['id'], 'cascade'], [['role_id'], 'roles', ['id'], 'cascade']],
        ],
        'sessions' => [
            'columns' => ['id', 'ip_address', 'last_activity', 'payload', 'user_agent', 'user_id'],
            'keys' => [[['id'], 'primary'], [['last_activity'], 'index'], [['user_id'], 'index']],
            'foreign' => [],
        ],
        'settings' => [
            'columns' => ['created_at', 'group', 'id', 'locked', 'name', 'payload', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['group', 'name'], 'unique']],
            'foreign' => [],
        ],
        'user_preferences' => [
            'columns' => ['locale', 'theme', 'timezone', 'user_id', 'web_push_enabled'],
            'keys' => [[['user_id'], 'primary']],
            'foreign' => [[['user_id'], 'users', ['id'], 'cascade']],
        ],
        'users' => [
            'columns' => ['avatar_key', 'created_at', 'email', 'email_verified_at', 'id', 'is_admin', 'is_disabled', 'name', 'password', 'remember_token', 'requires_setup', 'two_factor_confirmed_at', 'two_factor_recovery_codes', 'two_factor_secret', 'updated_at', 'username'],
            'keys' => [[['id'], 'primary'], [['email'], 'unique'], [['username'], 'unique']],
            'foreign' => [],
        ],
        'web_push_subscriptions' => [
            'columns' => ['auth', 'created_at', 'endpoint', 'endpoint_hash', 'expires_at', 'id', 'p256dh', 'updated_at', 'user_id', 'vapid_fingerprint'],
            'keys' => [[['id'], 'primary'], [['endpoint_hash'], 'unique'], [['user_id', 'vapid_fingerprint'], 'index']],
            'foreign' => [[['user_id'], 'users', ['id'], 'cascade']],
        ],
    ],
    'on' => [
        'model_has_permissions' => [
            'columns' => ['model_id', 'model_type', 'permission_id', 'team_id'],
            'keys' => [[['team_id', 'permission_id', 'model_id', 'model_type'], 'primary'], [['model_id', 'model_type'], 'index'], [['team_id'], 'index']],
            'foreign' => [[['permission_id'], 'permissions', ['id'], 'cascade']],
        ],
        'model_has_roles' => [
            'columns' => ['model_id', 'model_type', 'role_id', 'team_id'],
            'keys' => [[['team_id', 'role_id', 'model_id', 'model_type'], 'primary'], [['model_id', 'model_type'], 'index'], [['team_id'], 'index']],
            'foreign' => [[['role_id'], 'roles', ['id'], 'cascade']],
        ],
        'notifications' => [
            'columns' => ['created_at', 'data', 'id', 'notifiable_id', 'notifiable_type', 'read_at', 'team_id', 'type', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['notifiable_id', 'notifiable_type', 'type', 'created_at'], 'index'], [['team_id', 'notifiable_id', 'notifiable_type', 'type', 'created_at'], 'index'], [['team_id', 'notifiable_id', 'notifiable_type', 'type', 'read_at'], 'index'], [['notifiable_id', 'notifiable_type', 'type', 'read_at'], 'index']],
            'foreign' => [[['team_id'], 'teams', ['id'], 'cascade'], [['notifiable_id'], 'users', ['id'], 'cascade']],
        ],
        'roles' => [
            'columns' => ['created_at', 'guard_name', 'id', 'name', 'team_id', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['team_id'], 'index'], [['team_id', 'name', 'guard_name'], 'unique']],
            'foreign' => [],
        ],
        'team_invitations' => [
            'columns' => ['accepted_at', 'declined_at', 'expires_at', 'id', 'issued_by_instance', 'issuer_id', 'origin_digest', 'recipient_digest', 'team_id', 'token_digest'],
            'keys' => [[['id'], 'primary'], [['expires_at'], 'index'], [['team_id', 'recipient_digest'], 'unique'], [['token_digest'], 'unique']],
            'foreign' => [[['team_id'], 'teams', ['id'], 'restrict'], [['issuer_id'], 'users', ['id'], 'set null']],
        ],
        'team_memberships' => [
            'columns' => ['team_id', 'user_id'],
            'keys' => [[['team_id', 'user_id'], 'primary']],
            'foreign' => [[['team_id'], 'teams', ['id'], 'cascade'], [['user_id'], 'users', ['id'], 'cascade']],
        ],
        'teams' => [
            'columns' => ['archived_at', 'created_at', 'id', 'name', 'slug', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['slug'], 'unique']],
            'foreign' => [],
        ],
        'user_access_requests' => [
            'columns' => ['id', 'pending_user_id', 'reason', 'requested_at', 'resolved_at', 'scope_key', 'team_id', 'user_id'],
            'keys' => [[['id'], 'primary'], [['scope_key', 'pending_user_id'], 'unique'], [['team_id', 'resolved_at', 'id'], 'index'], [['resolved_at', 'id'], 'index'], [['user_id', 'id'], 'index']],
            'foreign' => [[['team_id'], 'teams', ['id'], 'restrict'], [['user_id'], 'users', ['id'], 'cascade']],
        ],
    ],
    'off' => [
        'model_has_permissions' => [
            'columns' => ['model_id', 'model_type', 'permission_id'],
            'keys' => [[['permission_id', 'model_id', 'model_type'], 'primary'], [['model_id', 'model_type'], 'index']],
            'foreign' => [[['permission_id'], 'permissions', ['id'], 'cascade']],
        ],
        'model_has_roles' => [
            'columns' => ['model_id', 'model_type', 'role_id'],
            'keys' => [[['role_id', 'model_id', 'model_type'], 'primary'], [['model_id', 'model_type'], 'index']],
            'foreign' => [[['role_id'], 'roles', ['id'], 'cascade']],
        ],
        'notifications' => [
            'columns' => ['created_at', 'data', 'id', 'notifiable_id', 'notifiable_type', 'read_at', 'team_id', 'type', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['notifiable_id', 'notifiable_type', 'type', 'created_at'], 'index'], [['team_id', 'notifiable_id', 'notifiable_type', 'type', 'created_at'], 'index'], [['team_id', 'notifiable_id', 'notifiable_type', 'type', 'read_at'], 'index'], [['notifiable_id', 'notifiable_type', 'type', 'read_at'], 'index']],
            'foreign' => [[['notifiable_id'], 'users', ['id'], 'cascade']],
        ],
        'roles' => [
            'columns' => ['created_at', 'guard_name', 'id', 'name', 'updated_at'],
            'keys' => [[['id'], 'primary'], [['name', 'guard_name'], 'unique']],
            'foreign' => [],
        ],
        'user_access_requests' => [
            'columns' => ['id', 'pending_user_id', 'reason', 'requested_at', 'resolved_at', 'scope_key', 'team_id', 'user_id'],
            'keys' => [[['id'], 'primary'], [['scope_key', 'pending_user_id'], 'unique'], [['team_id', 'resolved_at', 'id'], 'index'], [['resolved_at', 'id'], 'index'], [['user_id', 'id'], 'index']],
            'foreign' => [[['user_id'], 'users', ['id'], 'cascade']],
        ],
    ],
];
